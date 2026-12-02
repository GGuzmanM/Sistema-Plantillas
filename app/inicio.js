// Pantalla de inicio (como la de LutraCAD) y carpeta de trabajo compartida (Ernesto, 2026-11-13).
//
// Los diseños se guardan en una carpeta de OneDrive que ven las tres PC ("Programa Plantillas - Datos
// compartidos"). Antes de guardar, cada PC indica una vez cuál es esa carpeta; el navegador la recuerda.
//
// Dentro de la carpeta:
//   Diseños/<Diseñador>/<Paciente>/<Paciente - fecha>/proyecto.json   ← cada diseño (se guarda solo) y sus datos
//   Diseños/<Diseñador>/<Paciente>/<Paciente - fecha>/*.stl, hoja, receta ← lo que se exporta de ese diseño
//   Biblioteca/                                                       ← elementos, hormas y máquinas propias
// 2026-11-22 (Ernesto): cada paciente es una carpeta dentro del diseñador, con uno o varios diseños (a veces lleva
// tres pares distintos). Cada diseño lleva su material y su tipo de calzado (escrito a mano).
// Los proyectos de antes (Diseños/<Diseñador>/<Paciente - fecha>/proyecto.json, sin carpeta del paciente) se siguen
// viendo: se juntan con los del mismo paciente y no se mueven.

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// nombre válido de carpeta en Windows (auditoría 2026-11-16): sin caracteres prohibidos, sin puntos ni espacios al
// final (Windows los quita y la carpeta queda con otro nombre) y sin nombres reservados (CON, PRN, AUX, NUL, COM1…)
const limpioNombre = s => {
  let n = String(s ?? '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(n)) n += '_';
  return n.slice(0, 120);
};
const fechaCorta = iso => iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '';

// ---- La carpeta elegida se recuerda en el navegador (IndexedDB guarda el permiso de la carpeta) ----
const BD = 'plantillas-lima-blue', TABLA = 'ajustes';
function bd() {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLA);
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
}
async function leerAjuste(k) { try { const b = await bd(); return await new Promise(ok => { const r = b.transaction(TABLA).objectStore(TABLA).get(k); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); } catch { return null; } }
async function ponerAjuste(k, v) { try { const b = await bd(); await new Promise(ok => { const t = b.transaction(TABLA, 'readwrite'); t.objectStore(TABLA).put(v, k); t.oncomplete = ok; t.onerror = ok; }); } catch { /* sin almacenamiento */ } }

// ---- Archivos dentro de la carpeta ----
async function carpetaEn(dir, partes, crear = false) {
  for (const p of partes) dir = await dir.getDirectoryHandle(p, { create: crear });
  return dir;
}
async function escribir(dir, nombre, cuerpo) {
  const f = await dir.getFileHandle(nombre, { create: true }), w = await f.createWritable();
  await w.write(cuerpo); await w.close();
}
async function leerJSON(dir, nombre) {
  try { return JSON.parse(await (await (await dir.getFileHandle(nombre)).getFile()).text()); } catch { return null; }
}
async function subcarpetas(dir) {
  const r = []; for await (const [n, h] of dir.entries()) if (h.kind === 'directory') r.push([n, h]);
  return r.sort((a, b) => a[0].localeCompare(b[0], 'es'));
}

import { pintarBiblioteca } from './biblioteca.js';
import { pintarMaquinas, listaMaquinas } from './maquinas.js';
import { pintarFresado } from './fresado.js';
import { pintarImpresion, soltarImpresion } from './impresion.js';

// Pacientes de un diseñador: { nombre, carpeta (la del paciente, o null si solo tiene diseños de antes), disenos: [{
// ruta ("Paciente/Diseño" o, los de antes, "Paciente - fecha"), dir, datos }] }. Mismo paciente = mismo nombre.
async function leerPacientes(dirDis) {
  const mapa = new Map(), de = n => { const k = n.toLocaleLowerCase('es'); if (!mapa.has(k)) mapa.set(k, { nombre: n, carpeta: null, disenos: [] }); return mapa.get(k); };
  for (const [n, h] of await subcarpetas(dirDis)) {
    const p = await leerJSON(h, 'proyecto.json');
    if (p) { de(p.paciente || n).disenos.push({ ruta: n, dir: h, datos: p }); continue; }   // diseño de antes
    const pac = de(n); pac.carpeta = n; pac.nombre = n;
    for (const [m, hd] of await subcarpetas(h)) {
      const d = await leerJSON(hd, 'proyecto.json');
      if (d) pac.disenos.push({ ruta: n + '/' + m, dir: hd, datos: d });
    }
  }
  const lista = [...mapa.values()];
  for (const p of lista) p.disenos.sort((a, b) => String(a.datos.creado ?? '').localeCompare(String(b.datos.creado ?? '')));
  const ultimo = p => p.disenos.reduce((m, d) => (String(d.datos.modificado ?? '') > m ? String(d.datos.modificado) : m), '');
  return lista.sort((a, b) => ultimo(b).localeCompare(ultimo(a)) || a.nombre.localeCompare(b.nombre, 'es'));
}

// biblioteca: { catalogo(), miniatura(def, canvas), aplicar(datos) } — aplicar suma los propios al programa
// antesDeSalir(): pasa ya al guardado el último cambio del diseño que todavía esperaba (auditoría 2026-11-16)
// ponerMaterial(id): el material se cambió desde Inicio en el diseño que está abierto (para que la pantalla lo tome)
export function crearInicio({ aplicarReceta, recetaNueva, mensaje, alAbrir, biblioteca, antesDeSalir, abrirCarpeta, elegirCarpetaPaciente, olvidarProyecto, ponerMaterial }) {
  let datosBib = { elementos: [], favoritos: [] };   // Biblioteca/elementos.json de la carpeta compartida
  let datosHormas = { hormas: [] };                   // Biblioteca/hormas.json (hormas propias y modificadas, 2026-11-17)
  async function cargarBiblioteca() {
    if (!raiz) return;
    const dir = await carpetaEn(raiz, ['Biblioteca'], true);
    datosBib = (await leerJSON(dir, 'elementos.json')) ?? { elementos: [], favoritos: [] };
    biblioteca?.aplicar(datosBib);
    datosHormas = (await leerJSON(dir, 'hormas.json')) ?? { hormas: [] };
    biblioteca?.aplicarHormas?.(datosHormas);
    datosMaquinas = (await leerJSON(dir, 'maquinas.json')) ?? { mesas: [], materiales: [], resinas: [], impresoras: [], cintas: [] };
    biblioteca?.aplicarMaquinas?.(datosMaquinas);
  }
  // Máquinas (2026-11-19): mesas de trabajo de la fresadora e impresoras 3D, en Biblioteca/maquinas.json
  let datosMaquinas = { mesas: [], impresoras: [] };
  async function guardarMaquinas(d) {
    datosMaquinas = { ...d, modificado: new Date().toISOString() };
    biblioteca?.aplicarMaquinas?.(datosMaquinas);
    try { await escribir(await carpetaEn(raiz, ['Biblioteca'], true), 'maquinas.json', JSON.stringify(datosMaquinas, null, 2)); }
    catch (e) { alert('No se pudo guardar la máquina: ' + e.message); }
  }
  async function guardarHormas(d) {
    datosHormas = { ...d, modificado: new Date().toISOString() };
    biblioteca?.aplicarHormas?.(datosHormas);
    try { await escribir(await carpetaEn(raiz, ['Biblioteca'], true), 'hormas.json', JSON.stringify(datosHormas, null, 2)); }
    catch (e) { alert('No se pudo guardar la horma: ' + e.message); }
  }
  async function guardarBiblioteca(d) {
    datosBib = { ...d, modificado: new Date().toISOString() };
    biblioteca?.aplicar(datosBib);
    try { await escribir(await carpetaEn(raiz, ['Biblioteca'], true), 'elementos.json', JSON.stringify(datosBib, null, 2)); }
    catch (e) { alert('No se pudo guardar la biblioteca: ' + e.message); }
  }
  let raiz = null;          // carpeta de trabajo (con permiso)
  let guardada = null;      // la recordada, aunque falte confirmar el permiso
  let disenador = null;     // nombre del diseñador abierto en la pantalla de inicio
  let paciente = null;      // nombre del paciente abierto en la pantalla de inicio (sus diseños)
  let proyecto = null;      // { disenador, carpeta (ruta dentro del diseñador), dir, datos } del diseño abierto
  let vista = 'disenadores';

  // en pruebas (sin ventana para elegir carpeta) se usa el almacenamiento propio del navegador
  const PRUEBA = new URLSearchParams(location.search).has('almacenPrueba');

  async function iniciar() {
    if (PRUEBA) { raiz = await navigator.storage.getDirectory(); }
    else {
      guardada = await leerAjuste('carpeta');
      if (guardada && (await guardada.queryPermission({ mode: 'readwrite' })) === 'granted') raiz = guardada;
    }
    await cargarBiblioteca();
    mostrar(true);
  }
  const CARPETA_COMPARTIDA = 'Programa Plantillas - Datos compartidos';
  const tieneSub = async (dir, n) => { try { await dir.getDirectoryHandle(n); return true; } catch { return false; } };
  async function elegirCarpeta() {
    if (!window.showDirectoryPicker) { alert('Este navegador no deja elegir carpetas. Use Google Chrome o Microsoft Edge actualizados.'); return; }
    let h;
    try { h = await window.showDirectoryPicker({ id: 'plantillas-datos', mode: 'readwrite' }); }
    catch (e) {
      if (e.name === 'AbortError') return;   // canceló
      // algunos navegadores no dejan pedir el permiso de edición en el mismo paso: se elige y se pide aparte
      try { h = await window.showDirectoryPicker(); if ((await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('no se dio permiso para guardar en la carpeta'); }
      catch (e2) { if (e2.name !== 'AbortError') alert(`No se pudo usar la carpeta: ${e2.name}: ${e2.message} (primer intento: ${e.name}: ${e.message})`); return; }
    }
    try {
      // si se eligió "Diseños" o "Biblioteca" por error, se avisa (el navegador no deja subir a la carpeta de arriba)
      if (/^(diseños|biblioteca)$/i.test(h.name)) alert(`Eligió la carpeta "${h.name}". Elija la carpeta de arriba, "Programa Plantillas - Datos compartidos" (la que contiene Diseños y Biblioteca).`);
      // otra carpeta que no es la compartida y que todavía no tiene diseños (2026-11-14: en una PC quedó elegida
      // "Plantillas personalizadas de Office" por error y los diseños se guardaron ahí): se pregunta antes de usarla
      else if (h.name !== CARPETA_COMPARTIDA && !(await tieneSub(h, 'Diseños')) &&
               !confirm(`La carpeta elegida es "${h.name}", no "${CARPETA_COMPARTIDA}".\n\nSi la usa, los diseños de esta PC se guardan ahí y las otras PC no los ven. ¿Usarla igual?`)) { /* eligió no usarla */ }
      else {
        raiz = guardada = h; await ponerAjuste('carpeta', h);
        await carpetaEn(raiz, ['Diseños'], true); await carpetaEn(raiz, ['Biblioteca'], true);
        await cargarBiblioteca();
      }
      pintar();
    } catch (e) { alert(`No se pudo usar la carpeta: ${e.name}: ${e.message}`); }
  }
  async function conectar() {
    if (!guardada) return elegirCarpeta();
    if ((await guardada.requestPermission({ mode: 'readwrite' })) === 'granted') { raiz = guardada; await cargarBiblioteca(); pintar(); }
  }

  // ---- Pantalla ----
  function mostrar(si) {
    $('inicio').hidden = !si;
    document.body.classList.toggle('en-inicio', si);
    if (si) pintar(); else { soltarImpresion(); pintarCabecera(); }
  }
  function pintarCabecera() {
    $('inicioCarpeta').textContent = raiz ? `Carpeta: ${PRUEBA ? '(prueba)' : raiz.name}` : 'Sin carpeta de trabajo';
    $('inicioVolver').hidden = !proyecto;
    document.querySelectorAll('[data-inicio-vista]').forEach(b => b.classList.toggle('activo', b.dataset.inicioVista === vista));
    // en el diseño: diseñador › paciente
    $('proyectoActual').textContent = proyecto ? `${proyecto.disenador} › ${proyecto.datos.paciente || proyecto.carpeta}` : 'Sin proyecto (no se guarda)';
    $('proyectoActual').classList.toggle('sin-proyecto', !proyecto);
  }
  async function pintar() {
    soltarImpresion();   // la vista 3D de Impresión suelta la placa de video al cambiar de pantalla
    pintarCabecera();
    const cuerpo = $('inicioCuerpo');
    if (!raiz) {
      cuerpo.innerHTML = `<div class="inicio-aviso">
        <h3>${guardada ? 'Conectar con la carpeta de trabajo' : 'Elija la carpeta de trabajo'}</h3>
        <p>Los diseños, los STL y las hojas se guardan en la carpeta compartida de OneDrive
        <b>"Programa Plantillas - Datos compartidos"</b>, así las tres PC ven lo mismo.
        ${!guardada ? 'Se elige una sola vez en cada PC.'
          : guardada.name === CARPETA_COMPARTIDA ? `Esta PC ya la tiene elegida (<b>${esc(guardada.name)}</b>); el navegador pide confirmar el permiso.`
          : `<span class="aviso-carpeta">Ojo: esta PC tiene elegida otra carpeta, <b>${esc(guardada.name)}</b>, no la compartida. Use "Elegir otra carpeta…" y elija "${CARPETA_COMPARTIDA}" (en la raíz de OneDrive).</span>`}</p>
        <button class="primario" id="inicioElegir">${guardada ? 'Conectar con ' + esc(guardada.name) : 'Elegir carpeta…'}</button>
        ${guardada ? '<button id="inicioOtra">Elegir otra carpeta…</button>' : ''}
      </div>`;
      $('inicioElegir').onclick = guardada ? conectar : elegirCarpeta;
      if ($('inicioOtra')) $('inicioOtra').onclick = elegirCarpeta;
      return;
    }
    if (vista === 'biblioteca') {
      pintarBiblioteca(cuerpo, { catalogo: biblioteca.catalogo, miniatura: biblioteca.miniatura, recuadro: biblioteca.recuadro, vista3D: biblioteca.vista3D, hormas: biblioteca.hormas, editorHorma: biblioteca.editorHorma,
        datosHormas: () => datosHormas, guardarHormas, datos: () => datosBib, guardar: guardarBiblioteca });
      return;
    }
    if (vista === 'maquinas') { pintarMaquinas(cuerpo, { datos: () => datosMaquinas, guardar: guardarMaquinas }); return; }
    if (vista === 'fresado') {
      pintarFresado(cuerpo, { leerCola: colaFresado.leer, guardarEnCola: colaFresado.escribir, quitarDeCola: colaFresado.quitar, guardarGcode: colaFresado.guardarGcode,
        maquinas: () => listaMaquinas(datosMaquinas), carpeta: () => `${PRUEBA ? '(prueba)' : raiz.name}\\Fresado\\G-code` });
      return;
    }
    if (vista === 'impresion') {
      pintarImpresion(cuerpo, { leerCola: colaImpresion.leer, guardarEnCola: colaImpresion.escribir, quitarDeCola: colaImpresion.quitar, guardarGcode: colaImpresion.guardarGcode,
        maquinas: () => listaMaquinas(datosMaquinas), carpeta: () => `${PRUEBA ? '(prueba)' : raiz.name}\\Impresion\\G-code` });
      return;
    }
    if (!disenador) return pintarDisenadores(cuerpo);
    if (paciente) return pintarDisenos(cuerpo);
    return pintarPacientes(cuerpo);
  }
  async function pintarDisenadores(cuerpo) {
    const dis = await carpetaEn(raiz, ['Diseños'], true), lista = await subcarpetas(dis);
    const tarjetas = await Promise.all(lista.map(async ([n, h]) => [n, (await leerPacientes(h)).length]));
    cuerpo.innerHTML = `<div class="inicio-titulo"><h2>Diseñadores</h2></div>
      <div class="tarjetas">
        ${tarjetas.map(([n, k]) => `<div class="tarjeta">
          <div class="tarjeta-cab">● Activo</div>
          <div class="tarjeta-nombre">${esc(n)}</div>
          <div class="tarjeta-dato">Pacientes: ${k}</div>
          <button class="abrir" data-disenador="${esc(n)}">Abrir</button></div>`).join('')}
        <div class="tarjeta nueva">
          <div class="tarjeta-nombre">Nuevo diseñador</div>
          <input type="text" id="nuevoDisenador" placeholder="Nombre" aria-label="Nombre del nuevo diseñador">
          <button class="abrir" id="crearDisenador">Crear</button></div>
      </div>`;
    cuerpo.querySelectorAll('[data-disenador]').forEach(b => b.onclick = () => { disenador = b.dataset.disenador; paciente = null; pintar(); });
    const crear = async () => {
      const n = limpioNombre($('nuevoDisenador').value); if (!n) { $('nuevoDisenador').focus(); return; }
      try { await carpetaEn(raiz, ['Diseños', n], true); } catch (e) { alert(`No se pudo crear el diseñador "${n}": ${e.message}`); return; }
      disenador = n; paciente = null; pintar();
    };
    $('crearDisenador').onclick = crear;
    $('nuevoDisenador').onkeydown = e => { if (e.key === 'Enter') crear(); };
  }
  const mismoNombre = (a, b) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');
  // ---- Pacientes del diseñador (2026-11-22) ----
  async function pintarPacientes(cuerpo) {
    const dir = await carpetaEn(raiz, ['Diseños', disenador], true), lista = await leerPacientes(dir);
    const ultimo = p => p.disenos.reduce((m, d) => (String(d.datos.modificado ?? '') > m ? String(d.datos.modificado) : m), '');
    cuerpo.innerHTML = `<div class="inicio-titulo">
        <button class="volver" id="inicioDisenadores">‹ Diseñadores</button><h2>${esc(disenador)}</h2>
        <input type="search" id="buscarProyecto" placeholder="Buscar paciente…" aria-label="Buscar paciente">
      </div>
      <div class="nuevo-proyecto">
        <input type="text" id="nuevoPaciente" placeholder="Nombre del paciente" aria-label="Nombre del nuevo paciente">
        <button class="primario" id="crearProyecto">+ Nuevo paciente</button>
        <button id="crearDesdeCarpeta" title="Elegir la carpeta del paciente: toma el nombre de la carpeta y se cargan su escaneo y sus muestras. Si el paciente ya existe, se le suma un diseño">📁 Nuevo desde carpeta…</button>
        <input type="file" id="archivoNuevoCarpeta" webkitdirectory multiple hidden>
      </div>
      <table class="proyectos"><thead><tr><th>Paciente</th><th>Diseños</th><th>Creado</th><th>Modificado</th><th></th></tr></thead>
      <tbody>${lista.map((p, i) => `<tr data-buscar="${esc(p.nombre.toLowerCase())}"><td>📁 ${esc(p.nombre)}</td><td>${p.disenos.length}</td>
        <td>${fechaCorta(p.disenos[0]?.datos.creado)}</td><td>${fechaCorta(ultimo(p))}</td>
        <td class="acciones-proyecto"><button data-paciente="${i}">Abrir</button>${p.disenos.length ? '' : `<button class="peligro" data-quitar="${i}" title="Quitar la carpeta vacía de este paciente">Eliminar</button>`}</td></tr>`).join('')
        || '<tr><td colspan="5" class="vacio">Todavía no hay pacientes.</td></tr>'}</tbody></table>`;
    $('inicioDisenadores').onclick = () => { disenador = null; paciente = null; pintar(); };
    $('buscarProyecto').oninput = e => { const q = e.target.value.trim().toLowerCase(); cuerpo.querySelectorAll('[data-buscar]').forEach(tr => { tr.hidden = q && !tr.dataset.buscar.includes(q); }); };
    cuerpo.querySelectorAll('[data-paciente]').forEach(b => b.onclick = () => { paciente = lista[+b.dataset.paciente].nombre; pintar(); });
    // un paciente sin diseños (se eliminaron todos): se puede quitar su carpeta, que está vacía
    cuerpo.querySelectorAll('[data-quitar]').forEach(b => b.onclick = async () => {
      const p = lista[+b.dataset.quitar]; if (!p?.carpeta || !confirm(`¿Quitar la carpeta de "${p.nombre}"? No tiene diseños.`)) return;
      try { await dir.removeEntry(p.carpeta); } catch (e) { alert('No se pudo quitar (¿tiene otros archivos?): ' + e.message); }
      pintar();
    });
    // archivos = carpeta del paciente (Nuevo desde carpeta): el nombre sale de la carpeta y después se cargan su escaneo y muestras
    const crear = (archivos = null, handle = null) => {
      const desdeCarpeta = archivos?.length ? (archivos[0].webkitRelativePath || '').split('/')[0].replace(/\s*-\s*\d{6,}\s*$/, '') : null;
      const nombre = limpioNombre(desdeCarpeta ?? $('nuevoPaciente').value);
      if (!nombre) { if (archivos) alert('No se pudo leer el nombre de la carpeta.'); else $('nuevoPaciente').focus(); return; }
      return nuevoDiseno(nombre, { archivos, handle });
    };
    $('crearProyecto').onclick = () => crear();
    $('nuevoPaciente').onkeydown = e => { if (e.key === 'Enter') crear(); };
    // Nuevo desde carpeta (Ernesto, 2026-11-19): sin escribir el nombre; sale de la carpeta del paciente
    // con Chrome/Edge la carpeta se elige recordándola (al volver a abrir el proyecto se relee, 2026-11-19)
    $('crearDesdeCarpeta').onclick = async () => {
      const r = await elegirCarpetaPaciente?.();
      if (r?.cancelado) return;
      if (r?.archivos?.length) crear(r.archivos, r.handle); else if (r?.archivos) alert('La carpeta elegida está vacía.'); else if (!r) $('archivoNuevoCarpeta').click();
    };
    $('archivoNuevoCarpeta').onchange = ev => { const fs = [...ev.target.files]; ev.target.value = ''; if (fs.length) crear(fs); };
  }

  // ---- Diseños de un paciente: material y tipo de calzado de cada uno (2026-11-22) ----
  async function pintarDisenos(cuerpo) {
    const dirDis = await carpetaEn(raiz, ['Diseños', disenador], true);
    const pac = (await leerPacientes(dirDis)).find(p => mismoNombre(p.nombre, paciente));
    if (!pac) { paciente = null; return pintar(); }
    // EVA (fresado) y resinas (impresión 3D, 2026-11-22), en dos grupos
    const { materiales: eva, resinas } = listaMaquinas(datosMaquinas);
    const grupo = (etq, lista, sel) => `<optgroup label="${etq}">${lista.map(m => `<option value="${esc(m.id)}"${m.id === sel ? ' selected' : ''}>${esc(m.nombre)}</option>`).join('')}</optgroup>`;
    const opciones = sel => '<option value="">—</option>' + grupo('EVA', eva, sel) + grupo('Impresión 3D', resinas, sel);
    // el material del diseño: el elegido (receta.material); en los de antes, el EVA si lo tenían
    const materialDe = r => r?.material ?? r?.materialEva ?? '';
    cuerpo.innerHTML = `<div class="inicio-titulo">
        <button class="volver" id="inicioPacientes">‹ ${esc(disenador)}</button><h2>${esc(pac.nombre)}</h2>
      </div>
      <div class="nuevo-proyecto"><button class="primario" id="crearDiseno">+ Nuevo diseño</button></div>
      <div class="tabla-ancha"><table class="proyectos disenos"><thead><tr><th>Diseño</th><th>Paciente</th><th>Material</th><th>Tipo de calzado</th><th>Creado</th><th>Modificado</th><th>Estado</th><th></th></tr></thead>
      <tbody>${pac.disenos.map((d, i) => `<tr><td>Diseño ${i + 1}</td><td>${esc(d.datos.paciente || pac.nombre)}</td>
        <td><select data-material="${i}" aria-label="Material del diseño ${i + 1}">${opciones(materialDe(d.datos.receta))}</select></td>
        <td><input type="text" data-calzado="${i}" value="${esc(d.datos.tipoCalzado ?? '')}" maxlength="60" placeholder="Zapatilla, botín, escolar…" aria-label="Tipo de calzado del diseño ${i + 1}"></td>
        <td>${fechaCorta(d.datos.creado)}</td><td>${fechaCorta(d.datos.modificado)}</td>
        <td><span class="estado ${d.datos.estado === 'Exportado' ? 'ok' : ''}">${esc(d.datos.estado || 'En diseño')}</span></td>
        <td class="acciones-proyecto"><button data-abrir="${i}">Abrir</button><button data-duplicar="${i}" title="Nuevo diseño de este paciente que empieza igual a este (material y calzado incluidos)">Duplicar</button><button class="peligro" data-eliminar="${i}" title="Mover este diseño a la Papelera">Eliminar</button></td></tr>`).join('')
        || '<tr><td colspan="8" class="vacio">Este paciente todavía no tiene diseños.</td></tr>'}</tbody></table></div>`;
    $('inicioPacientes').onclick = () => { paciente = null; pintar(); };
    $('crearDiseno').onclick = () => nuevoDiseno(pac.nombre);
    // guarda en el proyecto.json del diseño; si es el que está abierto, también en sus datos en memoria (si no, el
    // guardado siguiente del diseño pisaría el cambio)
    const guardarDatos = async (d, cambios, receta = null) => {
      const abierto = proyecto && proyecto.disenador === disenador && proyecto.carpeta === d.ruta;
      for (const x of abierto ? [d.datos, proyecto.datos] : [d.datos]) { Object.assign(x, cambios); if (receta) x.receta = { ...x.receta, ...receta }; }
      await escribir(d.dir, 'proyecto.json', JSON.stringify(abierto ? proyecto.datos : d.datos, null, 2));
      return abierto;
    };
    cuerpo.querySelectorAll('[data-material]').forEach(s => s.onchange = async () => {
      const d = pac.disenos[+s.dataset.material];
      // también en el campo de su tipo, así el G-code (EVA) o la impresión usan el elegido
      const v = s.value, cambio = { material: v };
      if (eva.some(m => m.id === v)) cambio.materialEva = v; else if (resinas.some(m => m.id === v)) cambio.materialResina = v;
      try { if (await guardarDatos(d, {}, cambio)) ponerMaterial?.(v); }
      catch (e) { alert('No se pudo guardar el material: ' + e.message); }
    });
    cuerpo.querySelectorAll('[data-calzado]').forEach(inp => inp.onchange = async () => {
      const d = pac.disenos[+inp.dataset.calzado], v = inp.value.replace(/\s+/g, ' ').trim().slice(0, 60);
      inp.value = v;
      try { await guardarDatos(d, { tipoCalzado: v }); } catch (e) { alert('No se pudo guardar el tipo de calzado: ' + e.message); }
    });
    cuerpo.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => abrirProyecto(disenador, pac.disenos[+b.dataset.abrir].ruta));
    cuerpo.querySelectorAll('[data-duplicar]').forEach(b => b.onclick = () => {
      const d = pac.disenos[+b.dataset.duplicar];
      nuevoDiseno(pac.nombre, { receta: JSON.parse(JSON.stringify(d.datos.receta)), tipoCalzado: d.datos.tipoCalzado ?? '' });
    });
    cuerpo.querySelectorAll('[data-eliminar]').forEach(b => b.onclick = async () => {
      const i = +b.dataset.eliminar, d = pac.disenos[i];
      if (!confirm(`¿Eliminar el diseño ${i + 1} de "${pac.nombre}" (creado ${fechaCorta(d.datos.creado)})?\n\nSe mueve a la carpeta "Papelera" de la carpeta compartida, con su STL, hoja y receta. De ahí se puede recuperar.`)) return;
      b.disabled = true;
      try { await eliminarProyecto(disenador, d.ruta); mensaje(`Diseño ${i + 1} de ${pac.nombre} movido a la Papelera.`); }
      catch (e) { alert('No se pudo eliminar: ' + e.message); }
      pintar();
    });
  }

  // Nuevo diseño de un paciente: va a su carpeta (la que ya existe con ese nombre, o una nueva) y se abre.
  // op = { archivos, handle } (desde la carpeta del paciente) o { receta, tipoCalzado } (Duplicar)
  let creando = false;
  async function nuevoDiseno(nombre, op = {}) {
    if (creando) return; creando = true;   // doble clic o Enter repetido: un solo diseño
    try {
      antesDeSalir?.(); await guardarYa();   // lo pendiente del proyecto anterior va a su carpeta
      const dirDis = await carpetaEn(raiz, ['Diseños', disenador], true);
      const pac = (await leerPacientes(dirDis)).find(p => mismoNombre(p.nombre, nombre));
      const nombrePac = pac?.nombre ?? nombre, carpPac = pac?.carpeta ?? nombrePac;
      const dirPac = await dirDis.getDirectoryHandle(carpPac, { create: true });
      const ahora = new Date(), sello = ahora.toISOString().slice(0, 16).replace('T', ' ').replace(':', '');
      // mismo paciente en el mismo minuto (auditoría 2026-11-16): lleva (2), (3)… y no pisa al primero
      let carpeta = `${nombrePac} - ${sello}`;
      for (let k = 2; await tieneSub(dirPac, carpeta); k++) carpeta = `${nombrePac} - ${sello} (${k})`;
      const h = await dirPac.getDirectoryHandle(carpeta, { create: true });
      const receta = op.receta ? { ...op.receta, paciente: nombrePac } : recetaNueva(nombrePac);
      const datos = { paciente: nombrePac, disenador, creado: ahora.toISOString(), modificado: ahora.toISOString(), estado: 'En diseño',
                      tipoCalzado: op.tipoCalzado ?? '', exportes: [], receta };
      await escribir(h, 'proyecto.json', JSON.stringify(datos, null, 2));
      paciente = nombrePac;
      proyecto = { disenador, carpeta: carpPac + '/' + carpeta, dir: h, datos };
      aplicarReceta(datos.receta, !op.receta); mostrar(false); alAbrir?.(proyecto, true);
      const n = (pac?.disenos.length ?? 0) + 1;
      mensaje(`${op.receta ? 'Copia lista' : 'Diseño nuevo'}: ${nombrePac}, diseño ${n} (${disenador}). ` +
        (op.archivos?.length ? 'Se cargan el escaneo y la muestra de la carpeta del paciente.' : 'Abra la carpeta del paciente para cargar el escaneo y la muestra. El diseño se guarda solo.'));
      if (op.archivos?.length && abrirCarpeta) await abrirCarpeta(op.archivos, op.handle);
    } catch (e) { alert('No se pudo crear el diseño: ' + e.message); }
    finally { creando = false; }
  }
  // Eliminar un diseño (Ernesto, 2026-11-14): no se borra de una, se mueve a Papelera/<diseñador>/<proyecto> dentro
  // de la carpeta compartida (copia de todos sus archivos y después se quita la carpeta original).
  async function copiarCarpeta(de, a) {
    for await (const [n, h] of de.entries()) {
      if (h.kind === 'directory') await copiarCarpeta(h, await a.getDirectoryHandle(n, { create: true }));
      else { const f = await h.getFile(), w = await (await a.getFileHandle(n, { create: true })).createWritable(); await w.write(f); await w.close(); }
    }
  }
  // carpeta = ruta dentro del diseñador ("Paciente/Diseño", o "Paciente - fecha" en los de antes)
  async function eliminarProyecto(dis, carpeta) {
    const partes = carpeta.split('/'), nombre = partes.pop();
    const padre = await carpetaEn(raiz, ['Diseños', dis, ...partes]), h = await padre.getDirectoryHandle(nombre);
    let destino = nombre, papelera = await carpetaEn(raiz, ['Papelera', dis, ...partes], true);
    // si ya hay uno con ese nombre en la Papelera, se le suma la hora
    try { await papelera.getDirectoryHandle(destino); destino += ' (eliminado ' + new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '') + ')'; } catch { /* no existe */ }
    await copiarCarpeta(h, await papelera.getDirectoryHandle(destino, { create: true }));
    await padre.removeEntry(nombre, { recursive: true });
    // auditoría 2026-11-19: también se olvida el acceso recordado a la carpeta del paciente y su escaneo en memoria
    olvidarProyecto?.(dis + '/' + carpeta);
    // si era el proyecto abierto, deja de guardarse ahí
    const esEse = p => p?.disenador === dis && p?.carpeta === carpeta;
    if (esEse(pendiente?.p)) { pendiente = null; clearTimeout(tGuardar); }
    if (esEse(proyecto)) { proyecto = null; pintarCabecera(); }
  }
  async function abrirProyecto(dis, carpeta) {
    antesDeSalir?.(); await guardarYa();   // lo pendiente del proyecto anterior va a su carpeta, no a este
    const h = await carpetaEn(raiz, ['Diseños', dis, ...carpeta.split('/')]), datos = await leerJSON(h, 'proyecto.json');
    if (!datos?.receta) { alert('Este proyecto no tiene diseño guardado (falta proyecto.json).'); return; }
    proyecto = { disenador: dis, carpeta, dir: h, datos };
    let repuestos = false;
    try { repuestos = aplicarReceta(datos.receta, false); } catch (e) { alert('No se pudo abrir el diseño: ' + e.message); return; }
    mostrar(false); alAbrir?.(proyecto, false);
    // el escaneo y la muestra no se guardan en el proyecto: si ya se habían abierto en esta sesión vuelven solos
    mensaje(`Proyecto abierto: ${datos.paciente} (${dis}). ` + (repuestos ? 'Se volvieron a poner el escaneo y la muestra que tenía abiertos.'
      : 'Para ver el escaneo y la muestra, use "Abrir carpeta del paciente…".'));
  }

  // ---- Guardado del diseño en su proyecto (solo, al cambiar) ----
  // se guarda 0,6 s después del último cambio, y enseguida al ir a Inicio o al dejar la página
  // `pendiente` = { p: proyecto al que pertenece, receta }: así un cambio que espera nunca se escribe en otro
  // proyecto abierto después (auditoría 2026-11-16)
  let tGuardar = null, pendiente = null;
  async function guardarYa() {
    clearTimeout(tGuardar); if (!pendiente) return;
    const { p, receta } = pendiente; pendiente = null;
    if (!p) return;
    const d = p.datos;
    d.receta = receta; d.modificado = new Date().toISOString(); if (receta.paciente) d.paciente = receta.paciente;
    try { await escribir(p.dir, 'proyecto.json', JSON.stringify(d, null, 2)); if (p === proyecto) $('proyectoActual').title = 'Guardado ' + fechaCorta(d.modificado); }
    catch (e) { mensaje('No se pudo guardar el proyecto: ' + e.message, false); }
    pintarCabecera();
  }
  function alCambiar(receta) {
    if (!proyecto) return;
    pendiente = { p: proyecto, receta }; clearTimeout(tGuardar); tGuardar = setTimeout(guardarYa, 250);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarYa(); });
  // cerrar o recargar con un cambio sin guardar: se guarda y el navegador pregunta antes de salir
  window.addEventListener('beforeunload', e => { if (pendiente && proyecto) { guardarYa(); e.preventDefault(); e.returnValue = ''; } });
  const guardarAhora = receta => { if (!proyecto) return; pendiente = { p: proyecto, receta }; return guardarYa(); };
  // Archivos que se generan (STL, hoja, receta): van a la carpeta del proyecto. Sin proyecto no se guarda.
  async function guardarArchivo(nombre, cuerpo) {
    if (!proyecto) throw new Error('primero abra o cree el proyecto del paciente en Inicio (los archivos se guardan en su carpeta)');
    await escribir(proyecto.dir, nombre, cuerpo);
  }
  async function exportado(archivos) {
    if (!proyecto) return;
    const d = proyecto.datos; d.estado = 'Exportado'; d.exportes = [...(d.exportes ?? []), { fecha: new Date().toISOString(), archivos }];
    d.modificado = new Date().toISOString();
    await escribir(proyecto.dir, 'proyecto.json', JSON.stringify(d, null, 2));
  }

  // ---- Cola de fresado (módulo Fresado, beta; Ernesto 2026-11-23) ----
  // Fresado/Cola/<id>.json: cada diseño enviado desde 4. Exportar, con la forma de sus plantillas (así el taco se arma
  // sin volver a abrir cada diseño). Fresado/G-code/: el G-code de cada taco. Ernesto marca a mano lo que ya se fresó.
  // Impresión (beta, 2026-11-24) usa lo mismo en Impresion/Cola e Impresion/G-code; lo hecho queda en estado 'impresa'.
  function crearCola(modulo, hecho) {
    const dir = () => carpetaEn(raiz, [modulo, 'Cola'], true);
    async function leer() {
      if (!raiz) return [];
      const d = await dir(), r = [];
      for await (const [n, h] of d.entries()) {
        if (h.kind !== 'file' || !n.endsWith('.json')) continue;
        try { const j = JSON.parse(await (await h.getFile()).text()); if (j?.id && j.izq && j.der) r.push(j); } catch { /* archivo dañado: se salta */ }
      }
      return r.sort((a, b) => String(a.creado).localeCompare(String(b.creado)));
    }
    const escribirItem = async item => escribir(await dir(), item.id + '.json', JSON.stringify(item));
    async function quitar(id) { await (await dir()).removeEntry(id + '.json'); }
    async function guardarGcode(nombre, texto) { await escribir(await carpetaEn(raiz, [modulo, 'G-code'], true), nombre, texto); }
    // desde el diseño abierto: si ese diseño ya estaba en la cola sin hacer, se reemplaza (se mandó otra vez corregido)
    async function enviar(datos) {
      if (!raiz) throw new Error('primero elija la carpeta de trabajo en Inicio');
      const lista = await leer(), de = proyecto ? { disenador: proyecto.disenador, carpeta: proyecto.carpeta } : {};
      const antes = proyecto ? lista.find(x => x.estado !== hecho && x.disenador === de.disenador && x.carpeta === de.carpeta) : null;
      const item = { id: antes?.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, creado: antes?.creado ?? new Date().toISOString(),
        enviado: new Date().toISOString(), estado: 'pendiente', pies: antes?.pies ?? 'ambos', ...de, ...datos };
      await escribirItem(item);
      return { reemplazo: !!antes, total: lista.filter(x => x.estado !== hecho).length + (antes ? 0 : 1) };
    }
    return { leer, escribir: escribirItem, quitar, guardarGcode, enviar };
  }
  const colaFresado = crearCola('Fresado', 'fresado'), colaImpresion = crearCola('Impresion', 'impresa');
  const enviarACola = colaFresado.enviar, enviarAColaImpresion = colaImpresion.enviar;

  // al volver a Inicio desde un diseño se ven los diseños de ese paciente
  $('irInicio').onclick = async () => { antesDeSalir?.(); await guardarYa(); vista = 'disenadores'; if (proyecto) { disenador = proyecto.disenador; paciente = proyecto.carpeta.includes('/') ? proyecto.carpeta.split('/')[0] : proyecto.datos.paciente || null; } mostrar(true); };
  $('inicioVolver').onclick = () => mostrar(false);
  document.querySelectorAll('[data-inicio-vista]').forEach(b => b.onclick = () => { vista = b.dataset.inicioVista; if (vista === 'disenadores') { disenador = null; paciente = null; } pintar(); });
  iniciar();

  return {
    guardarArchivo, exportado, alCambiar, guardarAhora, enviarACola, enviarAColaImpresion,
    // "Añadir a la biblioteca" desde el diseño (necesita la carpeta de trabajo)
    agregarABiblioteca: async def => {
      if (!raiz) throw new Error('primero elija la carpeta de trabajo en Inicio');
      await guardarBiblioteca({ ...datosBib, elementos: [...(datosBib.elementos ?? []).filter(e => e.id !== def.id), def] });
    },
    proyecto: () => proyecto,
    // Varios diseños nuevos del paciente del proyecto abierto, sin abrirlos (2026-12-02: uno por cada muestra de la
    // carpeta). lista = [{ receta, tipoCalzado }]. Devuelve la clave de cada uno ("diseñador/carpeta").
    agregarDisenos: async lista => {
      if (!proyecto || !raiz) throw new Error('primero abra o cree el diseño del paciente en Inicio');
      const dis = proyecto.disenador, nombre = proyecto.datos.paciente || proyecto.carpeta.split('/')[0];
      const dirDis = await carpetaEn(raiz, ['Diseños', dis], true);
      const pac = (await leerPacientes(dirDis)).find(p => mismoNombre(p.nombre, nombre));
      const nombrePac = pac?.nombre ?? nombre, carpPac = pac?.carpeta ?? nombrePac;
      const dirPac = await dirDis.getDirectoryHandle(carpPac, { create: true }), claves = [];
      for (const it of lista) {
        const ahora = new Date(), sello = ahora.toISOString().slice(0, 16).replace('T', ' ').replace(':', '');
        let carpeta = `${nombrePac} - ${sello}`;
        for (let k = 2; await tieneSub(dirPac, carpeta); k++) carpeta = `${nombrePac} - ${sello} (${k})`;
        const h = await dirPac.getDirectoryHandle(carpeta, { create: true });
        const datos = { paciente: nombrePac, disenador: dis, creado: ahora.toISOString(), modificado: ahora.toISOString(), estado: 'En diseño',
                        tipoCalzado: (it.tipoCalzado ?? '').slice(0, 60), exportes: [], receta: { ...it.receta, paciente: nombrePac } };
        await escribir(h, 'proyecto.json', JSON.stringify(datos, null, 2));
        claves.push(dis + '/' + carpPac + '/' + carpeta);
      }
      return claves;
    },
    // tipo de calzado del diseño abierto (lo que se ve en Inicio)
    ponerTipoCalzado: async v => {
      if (!proyecto) return;
      await guardarYa();   // lo que esperaba guardarse va primero (así no se escribe una receta vieja)
      proyecto.datos.tipoCalzado = String(v ?? '').slice(0, 60);
      await escribir(proyecto.dir, 'proyecto.json', JSON.stringify(proyecto.datos, null, 2));
    },
    carpetaProyecto: () => proyecto ? `${raiz?.name ?? ''}\\Diseños\\${proyecto.disenador}\\${proyecto.carpeta.replace(/\//g, '\\')}` : null,
  };
}
