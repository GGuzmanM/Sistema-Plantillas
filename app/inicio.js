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
// fecha de las listas: hoy, ayer, "11 dic" (con el año si es de otro)
const fechaDia = iso => {
  if (!iso) return '';
  const d = new Date(iso), h = new Date(), dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), k = Math.round((dia(h) - dia(d)) / 864e5);
  if (k === 0) return 'hoy'; if (k === 1) return 'ayer';
  return d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short', ...(d.getFullYear() !== h.getFullYear() ? { year: 'numeric' } : {}) }).replace('.', '');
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
// Archivo compartido (auditoría 2026-12-21): null = todavía no existe; si existe pero no se puede leer (dañado o a medio
// sincronizar) da error, para no tomarlo por vacío y después guardar encima.
async function leerCompartido(dir, nombre) {
  let f; try { f = await (await dir.getFileHandle(nombre)).getFile(); } catch (e) { if (e?.name === 'NotFoundError') return null; throw e; }
  const t = await f.text();
  try { const j = JSON.parse(t); if (j && typeof j === 'object') return j; } catch { /* abajo */ }
  throw new Error(`"${nombre}" está dañado o a medio sincronizar`);
}
// Junta lo que cambió esta PC con lo que hay ahora en el archivo (lo pudo cambiar otra PC). base = lo último que esta PC
// leyó o guardó. Listas por id (o por el texto mismo, como los favoritos); lo que esta PC no tocó queda como en el disco.
export function juntar(base, mio, disco) {
  const r = { ...disco }, txt = v => JSON.stringify(v ?? null), clave = x => (x && typeof x === 'object' ? x.id : x);
  for (const k of new Set([...Object.keys(base ?? {}), ...Object.keys(mio)])) {
    const b = base?.[k], m = mio[k], d = disco[k];
    if (Array.isArray(m) && (Array.isArray(d) || d == null)) {
      const mapa = l => new Map((Array.isArray(l) ? l : []).map(x => [clave(x), x])), B = mapa(b), M = mapa(m), D = mapa(d), out = [];
      for (const [i, x] of M) if (!B.has(i) || txt(B.get(i)) !== txt(x)) out.push(x); else if (D.has(i)) out.push(D.get(i));
      for (const [i, x] of D) if (!M.has(i) && !B.has(i)) out.push(x);
      r[k] = out;
    } else if (txt(m) !== txt(b)) { if (m === undefined) delete r[k]; else r[k] = m; }
  }
  return r;
}
async function subcarpetas(dir) {
  const r = []; for await (const [n, h] of dir.entries()) if (h.kind === 'directory') r.push([n, h]);
  return r.sort((a, b) => a[0].localeCompare(b[0], 'es'));
}

import { pintarBiblioteca } from './biblioteca.js';
import { pintarMaquinas, listaMaquinas, MATERIALES_34, opcionesCalzado, calzadoDeLista, valorCalzado, verCalzado, vaciarCalzado, CALZADO_OTRO } from './maquinas.js';
import { pintarFresado } from './fresado.js';
import { pintarAlarsis, soltarAlarsis } from './alarsis.js';
import { pintarImpresion, soltarImpresion } from './impresion.js';
import { pintarFuse, soltarFuse } from './fuse.js';
import { pintarBambu } from './bambu.js';
import { pintarReportes } from './reportes.js';
import { montarPortada } from './portada.js';
// Plantilla fija de la portada (Ernesto, 2026-12-16): ya no el último diseño, sino una de muestra con oliva, como su foto
const MUESTRA_PORTADA = { version: 1, producto: 'resina', horma: 'guia_tallas', tipoArco: 'neutro', elementos: [{ id: 'oliva', izq: 4, der: 4 }] };
import { api, exigirSesion, puede, esAdmin, usuario as usuarioSesion, cerrar as cerrarSesion, pedirCambioClave, cambiosDeSesion } from './sesion.js';
import { pintarUsuarios } from './usuarios.js';
import { montarAviso, pintarEnMaquina, soltarEnMaquina } from './enMaquina.js';
import { vigilarFuse } from './fuseAvisos.js';
const recordar = (k, v) => { try { localStorage.setItem('plantillas.' + k, v); } catch { /* sin almacenamiento */ } };
const recordado = k => { try { return localStorage.getItem('plantillas.' + k); } catch { return null; } };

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
export function crearInicio({ aplicarReceta, recetaNueva, mensaje, alAbrir, biblioteca, antesDeSalir, abrirCarpeta, elegirCarpetaPaciente, olvidarProyecto, renombrarProyecto, ponerMaterial, piesDeReceta }) {
  let datosBib = { elementos: [], favoritos: [] };   // Biblioteca/elementos.json de la carpeta compartida
  let datosHormas = { hormas: [] };                   // Biblioteca/hormas.json (hormas propias y modificadas, 2026-11-17)
  async function cargarBiblioteca() {
    if (!raiz) return;
    const dir = await carpetaEn(raiz, ['Biblioteca'], true);
    const mal = [];
    const leer = async (nombre, vacio) => {
      let d = vacio;
      try { d = (await leerCompartido(dir, nombre)) ?? vacio; } catch (e) { mal.push(e.message); }
      base[nombre] = JSON.stringify(d); return d;
    };
    datosBib = await leer('elementos.json', { elementos: [], favoritos: [] });
    biblioteca?.aplicar(datosBib);
    datosHormas = await leer('hormas.json', { hormas: [] });
    biblioteca?.aplicarHormas?.(datosHormas);
    datosMaquinas = await leer('maquinas.json', { mesas: [], materiales: [], resinas: [], impresoras: [], cintas: [] });
    biblioteca?.aplicarMaquinas?.(datosMaquinas);
    if (mal.length) alert(`No se pudo leer de la carpeta Biblioteca: ${mal.join('; ')}.\n\nPor ahora se usa lo que trae el programa, sin lo propio de Lima Blue. No se guarda encima de ese archivo. Espere a que OneDrive termine y recargue la página.`);
  }
  // Guardar uno de esos archivos (auditoría 2026-12-21): antes se escribía entero lo que esta PC leyó al abrir, y se perdía
  // lo que otra PC había agregado mientras tanto. Ahora se vuelve a leer y se junta; si no se puede leer, no se pisa.
  const base = {};   // nombre → texto de lo último leído o guardado
  let filaBib = Promise.resolve();
  function guardarCompartido(nombre, mio, actual, poner) {
    const r = filaBib.then(async () => {
      const dir = await carpetaEn(raiz, ['Biblioteca'], true), disco = await leerCompartido(dir, nombre);
      const todo = disco ? { ...juntar(JSON.parse(base[nombre] ?? '{}'), mio, disco), modificado: mio.modificado } : mio;
      await escribir(dir, nombre, JSON.stringify(todo, null, 2));
      if (actual() === mio) { base[nombre] = JSON.stringify(todo); if (JSON.stringify(todo) !== JSON.stringify(mio)) poner(todo); }
      else base[nombre] = JSON.stringify(mio);   // ya hay otro cambio esperando, hecho sobre lo mío
    });
    filaBib = r.catch(() => {}); return r;
  }
  // Máquinas (2026-11-19): mesas de trabajo de la fresadora e impresoras 3D, en Biblioteca/maquinas.json
  let datosMaquinas = { mesas: [], impresoras: [] };
  async function guardarMaquinas(d) {
    if (!permiso('maquinas', 'modificar')) return pintar();
    datosMaquinas = { ...d, modificado: new Date().toISOString() };
    biblioteca?.aplicarMaquinas?.(datosMaquinas);
    try { await guardarCompartido('maquinas.json', datosMaquinas, () => datosMaquinas, x => { datosMaquinas = x; biblioteca?.aplicarMaquinas?.(x); }); }
    catch (e) { alert('No se pudo guardar la máquina: ' + e.message); }
  }
  async function guardarHormas(d) {
    if (!permiso('biblioteca', 'modificar')) return pintar();
    datosHormas = { ...d, modificado: new Date().toISOString() };
    biblioteca?.aplicarHormas?.(datosHormas);
    try { await guardarCompartido('hormas.json', datosHormas, () => datosHormas, x => { datosHormas = x; biblioteca?.aplicarHormas?.(x); }); }
    catch (e) { alert('No se pudo guardar la horma: ' + e.message); }
  }
  async function guardarBiblioteca(d) {
    // agregar un elemento, cambiarlo o quitarlo piden cada uno su permiso
    const ids = x => new Set((x?.elementos ?? []).map(e => e.id)), a = ids(datosBib), b = ids(d);
    const accion = [...a].some(i => !b.has(i)) ? 'eliminar' : [...b].some(i => !a.has(i)) ? 'agregar' : 'modificar';
    if (!permiso('biblioteca', accion)) { if (vista === 'biblioteca' && !$('inicio').hidden) pintar(); return; }
    datosBib = { ...d, modificado: new Date().toISOString() };
    biblioteca?.aplicar(datosBib);
    try { await guardarCompartido('elementos.json', datosBib, () => datosBib, x => { datosBib = x; biblioteca?.aplicar(x); }); }
    catch (e) { alert('No se pudo guardar la biblioteca: ' + e.message); }
  }
  // ---- usuarios y permisos (2026-12-15, app/sesion.js): cada pantalla de Inicio es de un módulo ----
  // 'maquinas' va al final: desde el 16/12 no está en el menú (sus ajustes van dentro de Fresado e Impresión); queda
  // como pantalla solo para un rol que vea Máquinas y ni Fresado ni Impresión
  const MODULO_DE = { disenadores: 'pacientes', pacientes: 'pacientes', biblioteca: 'biblioteca', fresado: 'fresado', impresion: 'impresion', reportes: 'reportes', maquinas: 'maquinas' };
  const NOMBRE_MOD = { pacientes: 'Pacientes y diseños', biblioteca: 'Biblioteca', maquinas: 'Máquinas', fresado: 'Fresado', impresion: 'Impresión', reportes: 'Reportes' };
  const sinPermiso = (m, a) => `su usuario no tiene permiso para ${a} en ${NOMBRE_MOD[m] ?? m}. Si lo necesita, pídaselo al administrador`;
  const permiso = (m, a) => { if (puede(m, a)) return true; alert(sinPermiso(m, a)[0].toUpperCase() + sinPermiso(m, a).slice(1) + '.'); return false; };
  // quién creó el diseño: con eso un diseñador solo elimina los suyos (los de otros, solo el administrador)
  const autor = () => { const u = usuarioSesion(); return u ? { creadoPorId: u.id, creadoPor: u.usuario } : {}; };
  const esMio = d => !!d?.datos?.creadoPorId && d.datos.creadoPorId === usuarioSesion()?.id;
  const puedeEliminarDiseno = d => puede('pacientes', 'eliminar') && (esAdmin() || esMio(d));
  // nombre del usuario, cambiar contraseña y salir (arriba a la derecha de Inicio)
  function pintarSesion() {
    const u = usuarioSesion(), caja = $('menuUsuario'); if (!caja) return;
    caja.hidden = !u; if (!u) return;
    caja.querySelector('summary').textContent = u.nombre || u.usuario;
    caja.querySelector('.usu-rol').textContent = `${u.usuario} · ${u.rolNombre}`;
  }
  $('usuCambiarClave')?.addEventListener('click', () => pedirCambioClave(false));
  $('usuSalir')?.addEventListener('click', async () => { antesDeSalir?.(); await guardarYa(); cerrarSesion(); });
  let raiz = null;          // carpeta de trabajo (con permiso)
  let guardada = null;      // la recordada, aunque falte confirmar el permiso
  let disenador = null;     // nombre del diseñador abierto en la pantalla de inicio
  let paciente = null;      // nombre del paciente abierto en la pantalla de inicio (sus diseños)
  let proyecto = null;      // { disenador, carpeta (ruta dentro del diseñador), dir, datos } del diseño abierto
  // pantallas (rediseño 2026-12-14): 'disenadores' = Inicio (portada, quién diseña, lo más reciente) y 'pacientes' =
  // los pacientes de un diseñador (el último que se abrió en esta PC) o, con `paciente`, sus diseños
  let vista = 'disenadores';
  let abrirNuevo = false;   // al entrar a Pacientes, con la casilla de "Nuevo paciente" ya abierta
  let filtroMat = null;     // Pacientes: material por el que se filtra (su nombre; '' = sin material, null = todos)
  let nuevaCuenta = false;  // al entrar a Usuarios, con la ventana de usuario nuevo ya abierta
  // Fresado e Impresión (estructura del 16/12, pruebas/maqueta_estructura.html): arriba la máquina, abajo sus pestañas
  // (Preparar · En la máquina · Ajustes). Los ajustes son los de la antigua pantalla Máquinas, sin cambiar ningún campo.
  let frMaq = 'vx1r';        // Fresado: 'vx1r', 'alarsis' (maqueta de 2 caras) o 'matEva' (materiales EVA)
  let impMaq = 'cinta';      // Impresión: 'cinta', 'fuse' (Formlabs Fuse 1, demo), 'bambu' (Bambu Lab H2D) o 'mat3d'
  const pestDe = {};         // pestaña elegida en cada máquina
  let turno = 0;            // cada pintar() suma uno: lo que termina de leerse tarde no pisa la pantalla que se abrió después
  // Diseñadores = cuentas activas con rol Diseñador (Ernesto, 2026-12-19). `disenador` sigue siendo el nombre de la
  // carpeta en Diseños/; aquí se sabe de qué cuenta es. Una carpeta con pacientes pero sin cuenta (dada de baja, por
  // ejemplo) se sigue mostrando como "sin cuenta" para no perder de vista sus diseños; vacía, no se muestra.
  let cuentas = null;       // [{ id, usuario, nombre, carpeta }]; null = el servidor todavía no las sabe dar: van las carpetas
  async function leerCuentas() { try { cuentas = await api('/api/disenadores'); } catch (e) { console.warn('Sin la lista de diseñadores:', e.message); } }
  const igual = (a, b) => String(a).toLocaleLowerCase('es') === String(b).toLocaleLowerCase('es');
  const nombreDis = carpeta => cuentas?.find(c => igual(c.carpeta, carpeta))?.nombre ?? carpeta;
  const miCarpeta = () => cuentas?.find(c => c.id === usuarioSesion()?.id)?.carpeta ?? null;
  // carpetas = [{ nombre, pacientes }] → las que se muestran, con `titulo` (nombre de la cuenta) y `sinCuenta`
  function conCuentas(carpetas) {
    if (!cuentas) return carpetas.map(d => ({ ...d, titulo: d.nombre }));
    return [...cuentas.map(c => ({ nombre: c.carpeta, pacientes: [], ...carpetas.find(d => igual(d.nombre, c.carpeta)), titulo: c.nombre })),
      ...carpetas.filter(d => d.pacientes.length && !cuentas.some(c => igual(c.carpeta, d.nombre))).map(d => ({ ...d, titulo: d.nombre, sinCuenta: true }))];
  }
  const ponerDisenador = n => { disenador = n; if (n) recordar('disenador', n); };

  // en pruebas (sin ventana para elegir carpeta) se usa el almacenamiento propio del navegador
  const PRUEBA = new URLSearchParams(location.search).has('almacenPrueba');

  async function iniciar() {
    await exigirSesion();   // usuario y contraseña antes de todo (app/sesion.js)
    cambiosDeSesion(s => { pintarSesion(); if (s) guardarYa(); if (!$('inicio').hidden) pintar(); });
    pintarSesion();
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
    $('inicioCarpeta').textContent = raiz ? `Carpeta de trabajo: ${PRUEBA ? '(prueba)' : raiz.name}` : 'Sin carpeta de trabajo';
    $('inicioVolver').hidden = !proyecto;
    document.querySelectorAll('[data-inicio-vista]').forEach(b => {
      b.classList.toggle('activo', b.dataset.inicioVista === vista);
      b.hidden = b.dataset.inicioVista === 'usuarios' ? !esAdmin() : !puede(MODULO_DE[b.dataset.inicioVista], 'ver');
      // Máquinas solo aparece en el menú si el rol ve los ajustes pero ni Fresado ni Impresión (donde están ahora)
      if (b.dataset.fueraMenu != null) b.hidden = !puede('maquinas', 'ver') || puede('fresado', 'ver') || puede('impresion', 'ver');
    });
    // en el diseño: diseñador › paciente
    $('proyectoActual').textContent = proyecto ? `${proyecto.disenador} › ${proyecto.datos.paciente || proyecto.carpeta}` : 'Sin proyecto (no se guarda)';
    $('proyectoActual').classList.toggle('sin-proyecto', !proyecto);
  }
  async function pintar() {
    const t = ++turno;
    soltarImpresion();   // la vista 3D de Impresión suelta la placa de video al cambiar de pantalla
    soltarEnMaquina();
    soltarAlarsis();
    soltarFuse();
    if (!usuarioSesion()) return;   // sin sesión: está la pantalla de entrada
    // un módulo que su rol no puede ver: va al primero que sí
    if (vista === 'usuarios' ? !esAdmin() : !puede(MODULO_DE[vista], 'ver'))
      vista = Object.keys(MODULO_DE).find(v => puede(MODULO_DE[v], 'ver')) ?? 'ninguno';
    pintarCabecera();
    if (puede('reportes', 'ver')) contarReportes();
    const cuerpo = $('inicioCuerpo');
    if (vista === 'usuarios') { pintarUsuarios(cuerpo, { nuevo: nuevaCuenta }); nuevaCuenta = false; return; }
    if (vista === 'ninguno') { cuerpo.innerHTML = '<div class="lb"><div class="zona-gris"><p>Su rol todavía no tiene ningún módulo habilitado. Pídale al administrador que le dé permisos.</p></div></div>'; return; }
    // aviso arriba cuando el rol solo puede mirar este módulo
    const soloVer = !['agregar', 'modificar', 'eliminar'].some(a => puede(MODULO_DE[vista], a));
    const avisoVer = () => { if (soloVer && !cuerpo.querySelector('.aviso-permiso')) cuerpo.insertAdjacentHTML('afterbegin', '<p class="aviso-permiso">Su rol solo puede <b>ver</b> este módulo: los cambios no se guardan.</p>'); };
    if (!raiz) {
      cuerpo.innerHTML = `<div class="lb"><div class="portada campo-azul sola"><div class="txt">
        <h1 class="tit">${guardada ? 'Conectar con<br><b>la carpeta de trabajo</b>' : 'Elija<br><b>la carpeta de trabajo</b>'}<i></i></h1>
        <p>Los diseños, los STL y las hojas se guardan en la carpeta compartida de OneDrive
        <b>"${CARPETA_COMPARTIDA}"</b>, así las tres PC ven lo mismo.
        ${!guardada ? 'Se elige una sola vez en cada PC.'
          : guardada.name === CARPETA_COMPARTIDA ? 'Esta PC ya la tiene elegida; el navegador pide confirmar el permiso.'
          : `<br><br><b>Ojo:</b> esta PC tiene elegida otra carpeta, <b>${esc(guardada.name)}</b>, no la compartida. Use "Elegir otra carpeta…" y elija "${CARPETA_COMPARTIDA}" (en la raíz de OneDrive).`}</p>
        <div class="fila-b"><button class="pil negra" id="inicioElegir">${guardada ? 'Conectar' : 'Elegir carpeta…'}</button>
        ${guardada ? '<button class="pil borde" id="inicioOtra">Elegir otra carpeta…</button>' : ''}</div>
      </div></div></div>`;
      $('inicioElegir').onclick = guardada ? conectar : elegirCarpeta;
      if ($('inicioOtra')) $('inicioOtra').onclick = elegirCarpeta;
      return;
    }
    if (vista === 'biblioteca') {
      const bibv = pintarBiblioteca(cuerpo, { uso: () => usoElementos, catalogo: biblioteca.catalogo, miniatura: biblioteca.miniatura, recuadro: biblioteca.recuadro, vista3D: biblioteca.vista3D, hormas: biblioteca.hormas, editorHorma: biblioteca.editorHorma,
        datosHormas: () => datosHormas, guardarHormas, datos: () => datosBib, guardar: guardarBiblioteca });
      // cuántos diseños usan cada elemento: se cuenta de nuevo cada vez que se entra
      const antes = JSON.stringify([...(usoElementos ?? [])]);
      leerTodo().then(() => { if (t === turno && JSON.stringify([...usoElementos]) !== antes) bibv.refrescar(); }).catch(() => {});
      avisoVer(); return;
    }
    if (vista === 'maquinas') { pintarMaquinas(cuerpo, { datos: () => datosMaquinas, guardar: guardarMaquinas }); avisoVer(); return; }
    if (vista === 'fresado' || vista === 'impresion') {
      // máquinas y pestañas: los Ajustes (y las máquinas o materiales que solo tienen Ajustes) piden ver Máquinas
      const verAj = puede('maquinas', 'ver');
      const AJ = (tipos, titulo) => ({ k: 'ajustes', n: tipos[0] === 'materiales' || tipos[0] === 'resinas' ? 'Materiales' : 'Ajustes', tipos, titulo });
      const MAQS = vista === 'fresado' ? [
          { id: 'vx1r', n: 'Sensor Medica VX1R', pest: [{ k: 'preparar', n: 'Preparar' }, AJ(['mesas'], 'Ajustes · VX1R')] },
          { id: 'alarsis', n: 'Alarsis FH250 · 2 caras (maqueta)', pest: [{ k: 'preparar', n: 'Preparar' }, { k: 'ajustes', n: 'Ajustes', titulo: 'Ajustes · Alarsis FH250', nota: 'Todavía no tiene ajustes propios: la Alarsis es una maqueta. Cuando tenga su G-code real, su perfil irá aquí, igual que el de la VX1R.' }] },
          { id: 'matEva', n: 'Materiales EVA', comun: true, pest: [AJ(['materiales'], 'Materiales EVA')] },
        ] : [
          { id: 'cinta', n: 'Cinta PodoTec3D', pest: [{ k: 'preparar', n: 'Preparar' }, { k: 'maquina', n: 'En la máquina' }, AJ(['cintas'], 'Ajustes · impresora de cinta')] },
          { id: 'fuse', n: 'Fuse 1 · beta', pest: [{ k: 'preparar', n: 'Preparar' }, { k: 'maquina', n: 'En la máquina' }] },
          { id: 'bambu', n: 'Bambu Lab H2D', pest: [{ k: 'maquina', n: 'En la máquina' }, AJ(['impresoras'], 'Ajustes · Bambu Lab H2D')] },
          { id: 'mat3d', n: 'Materiales impresión 3D', comun: true, pest: [AJ(['resinas'], 'Materiales impresión 3D')] },
        ];
      for (const m of MAQS) m.pest = m.pest.filter(p => p.k !== 'ajustes' || verAj);
      const maqs = MAQS.filter(m => m.pest.length);
      const elegida = vista === 'fresado' ? frMaq : impMaq;
      const m = maqs.find(x => x.id === elegida) ?? maqs[0];
      const p = m.pest.find(x => x.k === pestDe[m.id]) ?? m.pest[0];
      const chip = x => `<button class="pil mini ${x.id === m.id ? 'si' : 'gris'}" role="tab" aria-selected="${x.id === m.id}" data-maq-de="${x.id}">${esc(x.n)}</button>`;
      const partes = `<div class="maq-filas"><div class="lb imp-partes" role="tablist" aria-label="Máquina">${maqs.filter(x => !x.comun).map(chip).join('')}${maqs.some(x => x.comun) ? '<span class="imp-sep"></span>' : ''}${maqs.filter(x => x.comun).map(chip).join('')}</div>`
        + (m.pest.length > 1 ? `<div class="lb maq-subpest" role="tablist" aria-label="${esc(m.n)}">${m.pest.map(x => `<button role="tab" aria-selected="${x === p}" class="${x === p ? 'si' : ''}" data-pest-de="${x.k}">${esc(x.n)}</button>`).join('')}</div>` : '') + '</div>';
      const conectarPartes = () => {
        cuerpo.querySelectorAll('[data-maq-de]').forEach(b => b.onclick = () => { if (vista === 'fresado') frMaq = b.dataset.maqDe; else impMaq = b.dataset.maqDe; pintar(); });
        cuerpo.querySelectorAll('[data-pest-de]').forEach(b => b.onclick = () => { pestDe[m.id] = b.dataset.pestDe; pintar(); });
      };
      if (p.k === 'ajustes') {
        cuerpo.innerHTML = partes + '<div id="maqAjustes"></div>'; conectarPartes();
        if (p.nota) { $('maqAjustes').innerHTML = `<div class="lb maq-sinaj"><h3>${esc(p.titulo ?? 'Ajustes')}</h3><p>${esc(p.nota)}</p></div>`; return; }
        pintarMaquinas($('maqAjustes'), { datos: () => datosMaquinas, guardar: guardarMaquinas, tipos: p.tipos, titulo: p.titulo });
        if (!['agregar', 'modificar', 'eliminar'].some(a => puede('maquinas', a))) $('maqAjustes').insertAdjacentHTML('afterbegin', '<p class="aviso-permiso">Su rol solo puede <b>ver</b> los ajustes de las máquinas: los cambios no se guardan.</p>');
        return;
      }
      if (vista === 'fresado') {
        if (m.id === 'alarsis') { cuerpo.innerHTML = partes + '<div id="frAlarsis"></div>'; conectarPartes(); pintarAlarsis($('frAlarsis')); return; }
        await pintarFresado(cuerpo, { leerCola: colaFresado.leer, guardarEnCola: colaFresado.escribir, quitarDeCola: colaFresado.quitar, guardarGcode: colaFresado.guardarGcode,
          maquinas: () => listaMaquinas(datosMaquinas), carpeta: () => `${PRUEBA ? '(prueba)' : raiz.name}\\Fresado\\G-code` });
        if (t !== turno) return;
        cuerpo.insertAdjacentHTML('afterbegin', partes); conectarPartes();
        avisoVer(); return;
      }
      if (m.id === 'fuse') {
        cuerpo.innerHTML = partes + '<div id="impFuse"></div>'; conectarPartes();
        pintarFuse($('impFuse'), { leerCola: colaImpresion.leer, ...lotesFuse, usuario: () => usuarioSesion()?.usuario ?? '' }, p.k === 'preparar' ? 'preparar' : 'maquina'); avisoVer(); return;
      }
      if (p.k === 'maquina') {
        cuerpo.innerHTML = partes + '<div id="impMaquina"></div>'; conectarPartes();
        (m.id === 'bambu' ? pintarBambu : pintarEnMaquina)($('impMaquina')); return;
      }
      // pintarImpresion lee la cola y después reescribe la pantalla: la barra de partes va cuando terminó (si no, la borra)
      await pintarImpresion(cuerpo, { leerCola: colaImpresion.leer, guardarEnCola: colaImpresion.escribir, quitarDeCola: colaImpresion.quitar, guardarGcode: colaImpresion.guardarGcode,
        maquinas: () => listaMaquinas(datosMaquinas), carpeta: () => `${PRUEBA ? '(prueba)' : raiz.name}\\Impresion\\G-code` });
      if (t !== turno) return;
      cuerpo.insertAdjacentHTML('afterbegin', partes); conectarPartes();
      avisoVer(); return;
    }
    if (vista === 'reportes') {
      pintarReportes(cuerpo, { leer: reportes.leer, guardar: r => reportes.guardar(r), imagen: reportes.imagen, alCambiar: contarReportes,
        abrirDiseno: abrirDisenoDeReporte });
      avisoVer(); return;
    }
    try {
      if (vista === 'pacientes') {
        await leerCuentas();
        const carpetas = await Promise.all((await subcarpetas(await carpetaEn(raiz, ['Diseños'], true))).map(async ([nombre, h]) => ({ nombre, pacientes: cuentas ? await subcarpetas(h) : [] })));
        if (t !== turno) return;
        const dis = conCuentas(carpetas).map(d => d.nombre);
        if (!dis.includes(disenador)) { paciente = null; disenador = [miCarpeta(), recordado('disenador')].find(n => dis.includes(n)) ?? dis[0] ?? null; }
        if (disenador) return await (paciente ? pintarDisenos(cuerpo, t) : pintarPacientes(cuerpo, t, dis));
        vista = 'disenadores'; pintarCabecera();   // todavía no hay diseñadores
      }
      await pintarPortada(cuerpo, t);
    } catch (e) {
      if (t !== turno) return;
      cuerpo.innerHTML = `<div class="lb"><div class="zona-gris"><p>No se pudo leer la carpeta de trabajo: ${esc(e.message)}</p><br><button class="pil negra" id="inicioReintentar">Probar de nuevo</button></div></div>`;
      $('inicioReintentar').onclick = () => pintar();
    }
  }
  // Todos los diseños de la carpeta: [{ nombre (diseñador), pacientes }]. De paso cuenta en cuántos diseños está cada
  // elemento (la Biblioteca pone primero, y en azul, los que más se usan; Ernesto, 2026-12-14).
  let usoElementos = null;
  async function leerTodo() {
    const lista = await subcarpetas(await carpetaEn(raiz, ['Diseños'], true));
    const todo = await Promise.all(lista.map(async ([nombre, h]) => ({ nombre, pacientes: await leerPacientes(h) })));
    const uso = new Map();
    for (const d of todo) for (const p of d.pacientes) for (const x of p.disenos) {
      const els = x.datos.receta?.elementos;
      for (const id of new Set(Array.isArray(els) ? els.map(e => e?.id).filter(Boolean) : [])) uso.set(id, (uso.get(id) ?? 0) + 1);
      if (Array.isArray(x.datos.receta?.zonas) && x.datos.receta.zonas.some(z => z?.apofisis === true)) uso.set('descarga_apofisis', (uso.get('descarga_apofisis') ?? 0) + 1);
    }
    usoElementos = uso;
    return todo;
  }
  const modificado = d => String(d.datos.modificado ?? d.datos.creado ?? '');
  const ultimoDe = p => p.disenos.reduce((m, d) => (modificado(d) > m ? modificado(d) : m), '');
  // el material del diseño: el elegido (receta.material); en los de antes, el EVA si lo tenían
  // (2026-12-11) un material de otro método (Class TPU en un fresado EVA, de antes de que fueran juntos) se muestra
  // como lo abre el diseño: el material de su método (el EVA o la resina que tenía elegidos, o el primero)
  function materialDe(r) {
    const { materiales: eva, resinas } = listaMaquinas(datosMaquinas), m = r?.material ?? r?.materialEva ?? '';
    if (!r || r.tresCuartos || !m) return m;
    const eva1 = r.producto === 'eva_urbana', lista = eva1 ? eva : r.producto === 'resina' ? resinas : null;
    if (!lista || lista.some(x => x.id === m)) return m;
    const suyo = eva1 ? r.materialEva : r.materialResina;
    return lista.some(x => x.id === suyo) ? suyo : lista[0]?.id ?? m;
  }
  const nombreMaterial = r => {
    const id = materialDe(r), { materiales, resinas } = listaMaquinas(datosMaquinas);
    return [...materiales, ...resinas, ...MATERIALES_34].find(m => m.id === id)?.nombre ?? '';
  };
  // fila de un paciente: su nombre abre sus diseños; cada pastilla abre ese diseño
  const CHIPS = 4;
  const filaPaciente = (p, i, { nota = fechaDia(ultimoDe(p)), opciones = '', quien = '' } = {}) => `<div class="pac${quien ? ' con-quien' : ''}" data-buscar="${esc(p.nombre.toLocaleLowerCase('es'))}">
      <button class="abre" data-paciente="${i}">${esc(p.nombre)}</button>
      <span class="chips">${p.disenos.map((d, k) => {   // van todas; las de antes de las últimas CHIPS, ocultas (el filtro por material las puede mostrar)
        const ok = d.datos.estado === 'Exportado', txt = [d.datos.tipoCalzado, nombreMaterial(d.datos.receta)].map(v => String(v ?? '').trim()).filter(Boolean).join(' · ') || `Diseño ${k + 1}`;
        return `<button class="chip ${ok ? '' : 'falta'}" data-chip="${i}:${k}" data-mat="${esc(nombreMaterial(d.datos.receta))}"${k < p.disenos.length - CHIPS ? ' hidden' : ''} title="Abrir el diseño ${k + 1} (${ok ? 'exportado' : 'sin exportar'})">${esc(txt)}</button>`;
      }).join('')}${p.disenos.length > CHIPS ? `<span class="chip mas">+${p.disenos.length - CHIPS}</span>` : ''}${p.disenos.length ? '' : '<span class="nota">sin diseños</span>'}</span>
      <span class="nota">${quien ? `<span class="quien" title="Diseñador">${esc(quien)}</span>` : ''}${esc(nota)}</span><span class="fin">${opciones}<span class="va" aria-hidden="true">→</span></span></div>`;
  const LEYENDA = '<p class="nota ley-puntos">Punto lleno: exportado. Punto vacío: falta exportar.</p>';
  // lista[i] = { disenador, p }
  function conectarFilas(cuerpo, lista) {
    cuerpo.querySelectorAll('[data-paciente]').forEach(b => b.onclick = () => { const { disenador: d, p } = lista[+b.dataset.paciente]; ponerDisenador(d); paciente = p.nombre; vista = 'pacientes'; pintar(); });
    cuerpo.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => { const [i, k] = b.dataset.chip.split(':'), { disenador: d, p } = lista[+i]; abrirSeguro(d, p.disenos[+k].ruta); });
  }
  async function abrirSeguro(dis, ruta) {
    try { ponerDisenador(dis); await abrirProyecto(dis, ruta); }
    catch (e) { alert('No se pudo abrir el diseño (¿se movió o se eliminó desde otra PC?): ' + e.message); pintar(); }
  }
  // ---- Inicio (rediseño 2026-12-14): portada con el último diseño en 3D, quién diseña y lo más reciente ----
  async function pintarPortada(cuerpo, t) {
    await leerCuentas();
    const todo = conCuentas(await leerTodo()); if (t !== turno) return;
    const disenos = todo.flatMap(d => d.pacientes.flatMap(p => p.disenos.map(x => ({ disenador: d.nombre, p, x }))));
    const ult = disenos.reduce((m, d) => (!m || modificado(d.x) > modificado(m.x) ? d : m), null);
    const nombre = ult ? String(ult.x.datos.paciente || ult.p.nombre) : '', corto = nombre.split(/[ ,]+/)[0];
    const pila = corto.charAt(0).toLocaleUpperCase('es') + corto.slice(1).toLocaleLowerCase('es');
    // portada de la empresa (Ernesto, 2026-12-15: "algo que sea de la empresa", sin pendientes ni pacientes); la
    // plantilla 3D sigue siendo la del último diseño
    const titulo = !todo.length ? ['Cree su', 'primer diseñador'] : ['Plantillas a la medida', 'de cada pie'];
    const texto = !todo.length ? 'Cree un diseñador y después su primer paciente. Cada diseño se guarda solo en la carpeta compartida.'
      : 'En Lima Blue diseñamos y fabricamos plantillas personalizadas: del escaneo del pie y la indicación del doctor a la plantilla fresada o impresa en 3D.';
    const suyo = miCarpeta() ?? recordado('disenador') ?? ult?.disenador;   // un diseñador, siempre lo suyo
    const azul = todo.some(d => d.nombre === suyo) ? suyo : todo[0]?.nombre;
    disenador ??= azul ?? null;   // Pacientes abre con el que se usó último
    const filas = todo.flatMap(d => d.pacientes.filter(p => p.disenos.length).map(p => ({ disenador: d.nombre, p }))).sort((a, b) => ultimoDe(b.p).localeCompare(ultimoDe(a.p))).slice(0, 4);
    // con cuentas, un diseñador nuevo es una cuenta nueva: la crea el administrador en Usuarios
    const puedeNuevo = cuentas ? esAdmin() : puede('pacientes', 'agregar');
    cuerpo.innerHTML = `<div class="lb">
      <div class="portada campo-azul" id="portada"><div class="txt"><h1 class="tit">${titulo[0]}<br><b>${titulo[1]}</b><i></i></h1><p>${esc(texto)}</p>
        <div class="fila-b">${ult ? `<button class="pil negra" id="seguirUltimo" title="Abrir el último diseño (${esc(pila)})">Seguir diseñando</button>` : ''}${todo.length ? `<button class="pil ${ult ? 'borde' : 'negra'}" id="portadaNuevo"${puede('pacientes', 'agregar') ? '' : ' hidden'}>Nuevo paciente</button>` : `<button class="pil negra" id="portadaDisenador"${puedeNuevo ? '' : ' hidden'}>Nuevo diseñador</button>`}</div></div>
        <div class="lugar" id="portadaLugar"></div></div>
      <div class="bloque"><div class="bloque-cab"><h2 class="tit"><b>Diseñadores</b><i></i></h2></div><div class="disenadores">
        ${todo.map(d => `<button class="dis ${d.nombre === azul ? 'campo-azul' : ''}" data-disenador="${esc(d.nombre)}"><span class="num">${d.pacientes.length}</span><strong>${esc(d.titulo)}</strong><span>${d.pacientes.length === 1 ? 'paciente' : 'pacientes'}${d.sinCuenta ? ' · sin cuenta' : ''}</span></button>`).join('')}
        <button class="dis" id="nuevoDis"${puedeNuevo ? '' : ' hidden'}><span class="num">+</span><strong>Nuevo diseñador</strong><span>${cuentas ? 'crea su cuenta' : 'crea su carpeta'}</span></button>
        <div class="dis" id="nuevoDisCaja" hidden><input type="text" class="campo-nombre" id="nuevoDisenador" placeholder="Nombre" aria-label="Nombre del nuevo diseñador"><button class="pil negra mini" id="crearDisenador">Crear</button></div></div></div>
      ${filas.length ? `<div class="zona-gris abajo"><div class="bloque-cab"><h2 class="tit">Lo más <b>reciente</b><i></i></h2><div class="der"><button class="pil blanca" id="verPacientes">Ver todos</button></div></div>
        <div class="filas">${filas.map(({ disenador: d, p }, i) => filaPaciente(p, i, { nota: fechaDia(ultimoDe(p)) + (todo.length > 1 ? ' · ' + nombreDis(d) : '') })).join('')}</div>${LEYENDA}</div>` : ''}</div>`;
    const irPacientes = nuevo => { paciente = null; vista = 'pacientes'; abrirNuevo = nuevo; pintar(); };
    if ($('seguirUltimo')) $('seguirUltimo').onclick = () => abrirSeguro(ult.disenador, ult.x.ruta);
    if ($('portadaNuevo')) $('portadaNuevo').onclick = () => { ponerDisenador(azul); irPacientes(true); };
    if ($('verPacientes')) $('verPacientes').onclick = () => { ponerDisenador(azul); irPacientes(false); };
    cuerpo.querySelectorAll('[data-disenador]').forEach(b => b.onclick = () => { ponerDisenador(b.dataset.disenador); irPacientes(false); });
    conectarFilas(cuerpo, filas);
    const pedirNombre = () => {
      if (cuentas) { vista = 'usuarios'; nuevaCuenta = true; pintar(); return; }
      $('nuevoDis').hidden = true; $('nuevoDisCaja').hidden = false; $('nuevoDisenador').focus();
    };
    $('nuevoDis').onclick = pedirNombre; if ($('portadaDisenador')) $('portadaDisenador').onclick = pedirNombre;
    const crear = async () => {
      if (!permiso('pacientes', 'agregar')) return;
      const n = limpioNombre($('nuevoDisenador').value); if (!n) { $('nuevoDisenador').focus(); return; }
      try { await carpetaEn(raiz, ['Diseños', n], true); } catch (e) { alert(`No se pudo crear el diseñador "${n}": ${e.message}`); return; }
      ponerDisenador(n); irPacientes(false);
    };
    $('crearDisenador').onclick = crear;
    $('nuevoDisenador').onkeydown = e => { if (e.key === 'Enter') crear(); else if (e.key === 'Escape') { $('nuevoDis').hidden = false; $('nuevoDisCaja').hidden = true; $('nuevoDis').focus(); } };
    // la plantilla de muestra; un momento después, para que el texto salga enseguida
    setTimeout(() => {
      if (t !== turno || $('inicio').hidden) return;
      try { montarPortada($('portada'), piesDeReceta?.(MUESTRA_PORTADA)); } catch (e) { console.warn('Portada sin 3D:', e); }
    }, 30);
  }
  const mismoNombre = (a, b) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');
  // ---- Pacientes del diseñador (2026-11-22) ----
  async function pintarPacientes(cuerpo, t, disenadores) {
    const dir = await carpetaEn(raiz, ['Diseños', disenador], true), lista = await leerPacientes(dir);
    if (t !== turno) return;
    cuerpo.innerHTML = `<div class="lb"><div class="zona-gris"><div class="bloque-cab"><h1 class="tit">Pacientes de <b>${esc(nombreDis(disenador))}</b><i></i></h1>
        <div class="der"><input type="search" class="buscar" id="buscarProyecto" placeholder="Buscar paciente" aria-label="Buscar paciente">
          <button class="pil blanca" id="crearDesdeCarpeta"${puede('pacientes', 'agregar') ? '' : ' hidden'} title="Elegir la carpeta del paciente: toma el nombre de la carpeta y se cargan su escaneo y sus muestras. Si el paciente ya existe, se le suma un diseño">Desde carpeta</button>
          <button class="pil negra" id="nuevoBoton"${puede('pacientes', 'agregar') ? '' : ' hidden'}>Nuevo paciente</button>
          <span id="nuevoCaja" class="der" hidden><input type="text" class="campo-nombre" id="nuevoPaciente" placeholder="Nombre del paciente" aria-label="Nombre del nuevo paciente"><button class="pil negra" id="crearProyecto">Crear</button></span>
          <input type="file" id="archivoNuevoCarpeta" webkitdirectory multiple hidden></div></div>
      ${disenadores.length > 1 ? `<div class="cambiar" role="group" aria-label="Diseñador">${disenadores.map(n => `<button class="pil mini ${n === disenador ? 'si' : 'blanca'}" data-cambiar="${esc(n)}" aria-pressed="${n === disenador}">${esc(nombreDis(n))}</button>`).join('')}</div>` : ''}
      <div class="cambiar filtro-mat" id="filtroMat" role="group" aria-label="Filtrar por material" hidden></div>
      <div class="filas" id="filasPropias">${lista.map((p, i) => filaPaciente(p, i, { opciones: `<details class="menu"${puede('pacientes', 'modificar') || (puede('pacientes', 'eliminar') && p.disenos.every(puedeEliminarDiseno)) ? '' : ' hidden'}><summary aria-label="Opciones de ${esc(p.nombre)}" title="Renombrar o eliminar">⋯</summary><div>
          <button data-renombrar="${i}"${puede('pacientes', 'modificar') ? '' : ' hidden'} title="Cambiar el nombre del paciente (su carpeta y sus diseños)">Renombrar</button>
          <button class="peligro" data-quitar="${i}"${p.disenos.every(puedeEliminarDiseno) && puede('pacientes', 'eliminar') ? '' : ' hidden'} title="${p.disenos.length ? 'Mover este paciente con todos sus diseños a la Papelera (de ahí se puede recuperar)' : 'Quitar la carpeta vacía de este paciente'}">Eliminar</button></div></details>` })).join('')
        || '<p class="vacio">Todavía no hay pacientes.</p>'}</div>
      <div class="filas" id="filasTodos" hidden></div><p class="vacio" id="sinCoincidencias" hidden></p>${lista.length ? LEYENDA : ''}</div></div>`;
    cuerpo.querySelectorAll('[data-cambiar]').forEach(b => b.onclick = () => { ponerDisenador(b.dataset.cambiar); pintar(); });
    const pedirNombre = () => { $('nuevoBoton').hidden = true; $('nuevoCaja').hidden = false; $('nuevoPaciente').focus(); };
    $('nuevoBoton').onclick = pedirNombre;
    if (abrirNuevo) { abrirNuevo = false; pedirNombre(); }
    // Buscar (Ernesto, 2026-12-15): busca en las carpetas de TODOS los diseñadores y cada resultado dice de quién es.
    // Sin tildes ni mayúsculas ("maria" encuentra "María"); todas las palabras tienen que estar en el nombre.
    const simple = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
    let todos = null, buscando = 0;
    // Filtro por material (Ernesto, 2026-12-21): un botón por cada material que tienen los pacientes, con cuántos son.
    // Vale para la lista del diseñador y para lo que se busca; de cada paciente quedan a la vista sus diseños de ese
    // material y el resto se cuenta en "+N". Se recuerda al abrir un paciente y volver.
    const tieneMat = (p, m) => p.disenos.some(d => nombreMaterial(d.datos.receta) === m);
    if (filtroMat !== null && !lista.some(p => tieneMat(p, filtroMat))) filtroMat = null;
    function filtrarMaterial(caja, ps) {
      const { materiales, resinas } = listaMaquinas(datosMaquinas);
      const mats = [...new Set([...resinas, ...materiales, ...MATERIALES_34].map(m => m.nombre)), '']
        .map(m => [m, ps.filter(p => tieneMat(p, m)).length]).filter(([m, n]) => n || m === filtroMat);
      const boton = (m, texto, n) => `<button class="pil mini ${filtroMat === m ? 'si' : 'blanca'}" data-fmat="${m === null ? '*' : esc(m)}" aria-pressed="${filtroMat === m}">${esc(texto)} <small>${n}</small></button>`;
      $('filtroMat').hidden = mats.length < 2 && filtroMat === null;
      $('filtroMat').innerHTML = '<span class="nota">Material</span>' + boton(null, 'Todos', ps.length) + mats.map(([m, n]) => boton(m, m || 'Sin material', n)).join('');
      $('filtroMat').querySelectorAll('[data-fmat]').forEach(b => b.onclick = () => {
        const v = b.dataset.fmat; filtroMat = v === '*' || v === filtroMat ? null : v;
        filtrarMaterial(caja, ps);
        [...$('filtroMat').querySelectorAll('[data-fmat]')].find(x => x.dataset.fmat === v)?.focus();
      });
      let quedan = 0;
      caja.querySelectorAll('.pac').forEach(f => {
        const todas = [...f.querySelectorAll('[data-chip]')], van = filtroMat === null ? todas : todas.filter(c => c.dataset.mat === filtroMat);
        f.hidden = filtroMat !== null && !van.length; if (!f.hidden) quedan++;
        const ver = van.slice(-CHIPS), resto = todas.length - ver.length;
        todas.forEach(c => { c.hidden = !ver.includes(c); });
        let mas = f.querySelector('.chip.mas');
        if (resto && !mas) { mas = document.createElement('span'); mas.className = 'chip mas'; f.querySelector('.chips').append(mas); }
        if (mas) { mas.hidden = !resto; mas.textContent = '+' + resto; mas.title = resto === 1 ? '1 diseño más' : resto + ' diseños más'; }
      });
      const buscado = caja.id === 'filasTodos';
      $('sinCoincidencias').textContent = 'Ningún paciente de ningún diseñador coincide con la búsqueda' + (filtroMat === null || !ps.length ? '.' : ` y tiene plantillas ${filtroMat ? 'de ' + filtroMat : 'sin material'}.`);
      $('sinCoincidencias').hidden = !buscado || quedan > 0;
    }
    $('buscarProyecto').oninput = async e => {
      const q = simple(e.target.value).split(/\s+/).filter(Boolean), yo = ++buscando;
      $('filasPropias').hidden = !!q.length; $('filasTodos').hidden = !q.length;
      if (!q.length) { filtrarMaterial($('filasPropias'), lista); return; }
      try { todos ??= await leerTodo(); } catch (err) { $('filasTodos').innerHTML = `<p class="vacio">No se pudo leer las carpetas: ${esc(err.message)}</p>`; return; }
      if (yo !== buscando || t !== turno) return;   // ya se escribió otra cosa o se cambió de pantalla
      const hall = todos.flatMap(d => d.pacientes.filter(p => q.every(w => simple(p.nombre).includes(w))).map(p => ({ disenador: d.nombre, p })))
        .sort((a, b) => ultimoDe(b.p).localeCompare(ultimoDe(a.p)));
      $('filasTodos').innerHTML = hall.map(({ disenador: d, p }, i) => filaPaciente(p, i, { quien: nombreDis(d) })).join('');
      filtrarMaterial($('filasTodos'), hall.map(h => h.p));
      conectarFilas($('filasTodos'), hall);
    };
    conectarFilas(cuerpo, lista.map(p => ({ disenador, p })));
    filtrarMaterial($('filasPropias'), lista);
    // Renombrar un paciente (Ernesto, 2026-12-07)
    cuerpo.querySelectorAll('[data-renombrar]').forEach(b => b.onclick = async () => {
      const p = lista[+b.dataset.renombrar]; if (!p || !permiso('pacientes', 'modificar')) return;
      const r = prompt(`Nuevo nombre para "${p.nombre}":`, p.nombre); if (r == null) return;
      const nuevo = limpioNombre(r);
      if (!nuevo || nuevo === p.nombre) return;
      if (!mismoNombre(nuevo, p.nombre) && lista.some(o => o !== p && mismoNombre(o.nombre, nuevo))) { alert(`Ya hay un paciente "${nuevo}". Elija otro nombre.`); return; }
      b.disabled = true; b.textContent = 'Renombrando…';
      try { await renombrarPaciente(disenador, p, nuevo); mensaje(`Paciente renombrado: ${p.nombre} → ${nuevo}.`); }
      catch (e) { alert('No se pudo renombrar: ' + e.message + `\n\nLos diseños de "${p.nombre}" siguen donde estaban; revise si quedó una carpeta "${nuevo}" a medias.`); }
      pintar();
    });
    // Eliminar un paciente (Ernesto, 2026-12-07: "eliminar carpetas directamente desde acá"): con diseños, el paciente
    // entero va a la Papelera (de ahí se recupera); sin diseños, se quita su carpeta vacía
    cuerpo.querySelectorAll('[data-quitar]').forEach(b => b.onclick = async () => {
      const p = lista[+b.dataset.quitar]; if (!p) return;
      if (!puede('pacientes', 'eliminar') || !p.disenos.every(puedeEliminarDiseno)) { alert('Tiene diseños que solo pueden eliminar quien los creó o el administrador.'); return; }
      const n = p.disenos.length;
      if (!n) {
        if (!p.carpeta || !confirm(`¿Quitar la carpeta de "${p.nombre}"? No tiene diseños.`)) return;
        try { await dir.removeEntry(p.carpeta); } catch (e) { alert('No se pudo quitar (¿tiene otros archivos?): ' + e.message); }
        return pintar();
      }
      if (!confirm(`¿Eliminar al paciente "${p.nombre}" con ${n === 1 ? 'su diseño' : `sus ${n} diseños`}?\n\nSe mueve a la carpeta "Papelera" de la carpeta compartida, con sus STL, hojas y archivos del diseño. De ahí se puede recuperar.`)) return;
      b.disabled = true; b.textContent = 'Eliminando…';
      try { await eliminarPaciente(disenador, p); mensaje(`Paciente ${p.nombre} movido a la Papelera (${n === 1 ? '1 diseño' : n + ' diseños'}).`); }
      catch (e) { alert('No se pudo eliminar todo el paciente: ' + e.message + '\n\nLo que ya se movió está en la Papelera.'); }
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
    $('nuevoPaciente').onkeydown = e => { if (e.key === 'Enter') crear(); else if (e.key === 'Escape') { $('nuevoBoton').hidden = false; $('nuevoCaja').hidden = true; $('nuevoBoton').focus(); } };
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
  async function pintarDisenos(cuerpo, t) {
    const dirDis = await carpetaEn(raiz, ['Diseños', disenador], true);
    const pac = (await leerPacientes(dirDis)).find(p => mismoNombre(p.nombre, paciente));
    if (t !== turno) return;
    if (!pac) { paciente = null; return pintar(); }
    // EVA (fresado) y resinas (impresión 3D, 2026-11-22), en dos grupos
    const { materiales: eva, resinas } = listaMaquinas(datosMaquinas);
    const grupo = (etq, lista, sel) => `<optgroup label="${etq}">${lista.map(m => `<option value="${esc(m.id)}"${m.id === sel ? ' selected' : ''}>${esc(m.nombre)}</option>`).join('')}</optgroup>`;
    const opciones = sel => '<option value="">—</option>' + grupo('EVA', eva, sel) + grupo('Impresión 3D', resinas, sel) + grupo('3/4', MATERIALES_34, sel);
    cuerpo.innerHTML = `<div class="lb"><div class="zona-gris"><div class="bloque-cab"><h1 class="tit">Diseños de <b>${esc(pac.nombre)}</b><i></i></h1>
        <div class="der"><button class="pil blanca" id="inicioPacientes">← Pacientes de ${esc(nombreDis(disenador))}</button><button class="pil negra" id="crearDiseno"${puede('pacientes', 'agregar') ? '' : ' hidden'}>Nuevo diseño</button></div></div>
      <div class="tabla-ancha"><table class="proyectos disenos"><thead><tr><th>Diseño</th><th>Paciente</th><th>Material</th><th>Tipo de calzado</th><th>Creado</th><th>Modificado</th><th>Estado</th><th></th></tr></thead>
      <tbody>${pac.disenos.map((d, i) => `<tr><td>Diseño ${i + 1}</td><td>${esc(d.datos.paciente || pac.nombre)}</td>
        <td><select data-material="${i}"${puede('pacientes', 'modificar') ? '' : ' disabled'} aria-label="Material del diseño ${i + 1}">${opciones(materialDe(d.datos.receta))}</select></td>
        <td><div class="calzado-ctrl"><select data-calzado="${i}"${puede('pacientes', 'modificar') ? '' : ' disabled'} aria-label="Tipo de calzado del diseño ${i + 1}"${!calzadoDeLista(d.datos.tipoCalzado) && (d.datos.tipoCalzado ?? '').trim() ? ' hidden' : ''}>${opcionesCalzado(d.datos.tipoCalzado)}</select>
          <input type="text" data-calzado-otro="${i}"${puede('pacientes', 'modificar') ? '' : ' disabled'} value="${calzadoDeLista(d.datos.tipoCalzado) ? '' : esc(d.datos.tipoCalzado ?? '')}" maxlength="60" placeholder="Escriba el calzado" aria-label="Otro tipo de calzado del diseño ${i + 1}"${!calzadoDeLista(d.datos.tipoCalzado) && (d.datos.tipoCalzado ?? '').trim() ? '' : ' hidden'}></div></td>
        <td>${fechaCorta(d.datos.creado)}</td><td>${fechaCorta(d.datos.modificado)}</td>
        <td><span class="estado ${d.datos.estado === 'Exportado' ? 'ok' : ''}">${esc(d.datos.estado || 'En diseño')}</span></td>
        <td class="acciones-proyecto"><button class="pil negra mini" data-abrir="${i}">Abrir</button><button class="pil gris mini" data-duplicar="${i}"${puede('pacientes', 'agregar') ? '' : ' hidden'} title="Nuevo diseño de este paciente que empieza igual a este (material y calzado incluidos)">Duplicar</button>${puedeEliminarDiseno(d) ? `<button class="pil gris mini peligro" data-eliminar="${i}" title="Mover este diseño a la Papelera">Eliminar</button>` : `<button class="pil gris mini" disabled title="${puede('pacientes', 'eliminar') ? `Solo lo puede eliminar quien lo creó${d.datos.creadoPor ? ` (${esc(d.datos.creadoPor)})` : ''} o el administrador` : 'Su rol no puede eliminar diseños'}">Eliminar</button>`}</td></tr>`).join('')
        || '<tr><td colspan="8" class="vacio">Este paciente todavía no tiene diseños.</td></tr>'}</tbody></table></div></div></div>`;
    $('inicioPacientes').onclick = () => { paciente = null; pintar(); };
    $('crearDiseno').onclick = () => nuevoDiseno(pac.nombre);
    // guarda en el proyecto.json del diseño; si es el que está abierto, también en sus datos en memoria (si no, el
    // guardado siguiente del diseño pisaría el cambio)
    const guardarDatos = async (d, cambios, receta = null) => {
      if (!puede('pacientes', 'modificar')) throw new Error(sinPermiso('pacientes', 'modificar'));
      const abierto = proyecto && proyecto.disenador === disenador && proyecto.carpeta === d.ruta;
      // el que no está abierto se vuelve a leer: otra PC lo pudo cambiar desde que se pintó la lista (auditoría 2026-12-21)
      if (!abierto) d.datos = (await leerCompartido(d.dir, 'proyecto.json')) ?? d.datos;
      for (const x of abierto ? [d.datos, proyecto.datos] : [d.datos]) { Object.assign(x, cambios); if (receta) x.receta = { ...x.receta, ...receta }; }
      const p = proyecto;
      await (abierto ? enFila(() => escribirEnProyecto(p, 'proyecto.json', JSON.stringify(p.datos, null, 2))) : escribir(d.dir, 'proyecto.json', JSON.stringify(d.datos, null, 2)));
      return abierto;
    };
    cuerpo.querySelectorAll('[data-material]').forEach(s => s.onchange = async () => {
      const d = pac.disenos[+s.dataset.material];
      // también en el campo de su tipo, así el G-code (EVA) o la impresión usan el elegido
      const v = s.value, cambio = { material: v };
      if (eva.some(m => m.id === v)) cambio.materialEva = v; else if (resinas.some(m => m.id === v)) cambio.materialResina = v;
      // material de 3/4 (2026-12-10): el diseño pasa a ser 3/4 (Motion impreso, polipropileno fresado); con otro material vuelve a ser completo
      const r0 = d.datos.receta ?? {};
      const m34 = MATERIALES_34.find(m => m.id === v);
      if (m34) { cambio.producto = m34.producto; if (!r0.tresCuartos) cambio.tresCuartos = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9 }; }
      else if (v && r0.tresCuartos && !eva.some(m => m.id === v)) cambio.tresCuartos = null;   // en EVA sigue siendo 3/4 y se fresa (21/12)
      // material y método van juntos (2026-12-11): uno de EVA pasa el diseño a fresado EVA, uno de impresión a resina
      if (!m34 && eva.some(m => m.id === v)) cambio.producto = 'eva_urbana';
      else if (!m34 && resinas.some(m => m.id === v)) cambio.producto = 'resina';
      try { if (await guardarDatos(d, {}, cambio)) ponerMaterial?.(v); }
      catch (e) { alert('No se pudo guardar el material: ' + e.message); }
    });
    // tipo de calzado (2026-12-11): desplegable con la lista y "Otro" que abre la casilla para escribirlo
    cuerpo.querySelectorAll('[data-calzado]').forEach(sel => {
      const i = +sel.dataset.calzado, inp = cuerpo.querySelector(`[data-calzado-otro="${i}"]`);
      const guardar = async () => {
        const v = valorCalzado(sel, inp);
        try { await guardarDatos(pac.disenos[i], { tipoCalzado: v }); } catch (e) { alert('No se pudo guardar el tipo de calzado: ' + e.message); }
      };
      sel.onchange = () => {
        verCalzado(sel, inp);
        if (sel.value === CALZADO_OTRO) { inp.focus(); if (inp.value.trim()) guardar(); } else guardar();
      };
      inp.onchange = () => { vaciarCalzado(sel, inp); guardar(); };
      inp.onblur = () => vaciarCalzado(sel, inp);   // Otro sin escribir nada: vuelve la lista
    });
    cuerpo.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => abrirSeguro(disenador, pac.disenos[+b.dataset.abrir].ruta));
    cuerpo.querySelectorAll('[data-duplicar]').forEach(b => b.onclick = () => {
      const d = pac.disenos[+b.dataset.duplicar];
      nuevoDiseno(pac.nombre, { receta: JSON.parse(JSON.stringify(d.datos.receta)), tipoCalzado: d.datos.tipoCalzado ?? '' });
    });
    cuerpo.querySelectorAll('[data-eliminar]').forEach(b => b.onclick = async () => {
      const i = +b.dataset.eliminar, d = pac.disenos[i];
      if (!puedeEliminarDiseno(d)) { alert('Este diseño solo lo puede eliminar quien lo creó o el administrador.'); return; }
      if (!confirm(`¿Eliminar el diseño ${i + 1} de "${pac.nombre}" (creado ${fechaCorta(d.datos.creado)})?\n\nSe mueve a la carpeta "Papelera" de la carpeta compartida, con su STL, hoja y archivo del diseño. De ahí se puede recuperar.`)) return;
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
    if (!permiso('pacientes', 'agregar')) return;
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
      const datos = { paciente: nombrePac, disenador, creado: ahora.toISOString(), modificado: ahora.toISOString(), estado: 'En diseño', ...autor(),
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
  // antes de borrar el original: todo tiene que estar en la copia y con el mismo tamaño (auditoría 2026-12-21)
  async function revisarCopia(de, a) {
    for await (const [n, h] of de.entries()) {
      if (h.kind === 'directory') { await revisarCopia(h, await a.getDirectoryHandle(n)); continue; }
      const x = await h.getFile(), y = await (await a.getFileHandle(n)).getFile();
      if (x.size !== y.size) throw new Error(`la copia de "${n}" no quedó completa; no se borró nada`);
    }
  }
  // carpeta = ruta dentro del diseñador ("Paciente/Diseño", o "Paciente - fecha" en los de antes)
  async function eliminarProyecto(dis, carpeta) {
    const partes = carpeta.split('/'), nombre = partes.pop();
    const padre = await carpetaEn(raiz, ['Diseños', dis, ...partes]), h = await padre.getDirectoryHandle(nombre);
    let destino = nombre, papelera = await carpetaEn(raiz, ['Papelera', dis, ...partes], true);
    // si ya hay uno con ese nombre en la Papelera, se le suma la hora
    try { await papelera.getDirectoryHandle(destino); destino += ' (eliminado ' + new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '') + ')'; } catch { /* no existe */ }
    const copia = await papelera.getDirectoryHandle(destino, { create: true });
    await copiarCarpeta(h, copia); await revisarCopia(h, copia);
    await padre.removeEntry(nombre, { recursive: true });
    // auditoría 2026-11-19: también se olvida el acceso recordado a la carpeta del paciente y su escaneo en memoria
    olvidarProyecto?.(dis + '/' + carpeta);
    // si era el proyecto abierto, deja de guardarse ahí
    const esEse = p => p?.disenador === dis && p?.carpeta === carpeta;
    for (const p of [...pendientes.keys()]) if (esEse(p)) pendientes.delete(p);
    if (esEse(proyecto)) { proyecto = null; pintarCabecera(); }
  }
  // Un paciente entero a la Papelera: cada diseño como en eliminarProyecto (así queda Papelera/<diseñador>/<paciente>/
  // <diseño>) y después lo que quede suelto en la carpeta del paciente (si había otros archivos, también se copian)
  async function eliminarPaciente(dis, pac) {
    for (const d of pac.disenos) await eliminarProyecto(dis, d.ruta);
    if (!pac.carpeta) return;
    const dirDis = await carpetaEn(raiz, ['Diseños', dis]), h = await dirDis.getDirectoryHandle(pac.carpeta);
    let hay = false; for await (const _ of h.entries()) { hay = true; break; }
    if (hay) { const copia = await carpetaEn(raiz, ['Papelera', dis, pac.carpeta], true); await copiarCarpeta(h, copia); await revisarCopia(h, copia); }
    await dirDis.removeEntry(pac.carpeta, { recursive: true });
  }
  // Renombrar un paciente: la carpeta del paciente y la de cada diseño ("Paciente - fecha") pasan a llevar el nombre
  // nuevo, y también el paciente de cada proyecto.json. El navegador no deja renombrar carpetas: se copia todo a la
  // carpeta nueva y recién al final se quitan las de antes (si algo falla a mitad, lo de antes queda entero).
  // Los STL, hojas y recetas ya exportados conservan su nombre de archivo.
  async function renombrarPaciente(dis, pac, nuevo) {
    antesDeSalir?.(); await guardarYa();   // lo pendiente del diseño abierto va primero
    const dirDis = await carpetaEn(raiz, ['Diseños', dis]);
    // solo cambian mayúsculas: en Windows es la misma carpeta, así que se pasa por una carpeta temporal
    const soloMayus = mismoNombre(pac.nombre, nuevo), tmp = `${nuevo} (renombrando)`;
    const destino = await dirDis.getDirectoryHandle(soloMayus ? tmp : nuevo, { create: true });
    const cambios = [];   // [ruta vieja, nombre de la carpeta del diseño nueva]
    for (const d of pac.disenos) {
      const nd = d.ruta.split('/').pop();
      const nn = nd.toLocaleLowerCase('es').startsWith(pac.nombre.toLocaleLowerCase('es')) ? nuevo + nd.slice(pac.nombre.length) : nd;
      const h = await destino.getDirectoryHandle(nn, { create: true });
      await copiarCarpeta(d.dir, h); await revisarCopia(d.dir, h);
      const datos = await leerJSON(h, 'proyecto.json');
      if (datos) { datos.paciente = nuevo; if (datos.receta) datos.receta.paciente = nuevo; await escribir(h, 'proyecto.json', JSON.stringify(datos, null, 2)); }
      cambios.push([d.ruta, nn]);
    }
    if (pac.carpeta) {   // lo demás de la carpeta del paciente: archivos sueltos y carpetas que no son diseños (o cuyo proyecto.json no se
      // pudo leer). Auditoría 2026-12-21: esas carpetas no se copiaban y se borraban con la de antes.
      const h = await dirDis.getDirectoryHandle(pac.carpeta), yaVan = new Set(pac.disenos.map(d => d.ruta).filter(r => r.includes('/')).map(r => r.split('/').pop()));
      for await (const [n, x] of h.entries()) if (x.kind === 'directory') { if (!yaVan.has(n)) { const a = await destino.getDirectoryHandle(n, { create: true }); await copiarCarpeta(x, a); await revisarCopia(x, a); } } else { const w = await (await destino.getFileHandle(n, { create: true })).createWritable(); await w.write(await x.getFile()); await w.close(); }
    }
    // todo copiado: se quita lo de antes
    for (const d of pac.disenos) if (!d.ruta.includes('/')) await dirDis.removeEntry(d.ruta, { recursive: true });   // diseños de antes, sueltos
    if (pac.carpeta) await dirDis.removeEntry(pac.carpeta, { recursive: true });
    let final = destino;
    if (soloMayus) {
      final = await dirDis.getDirectoryHandle(nuevo, { create: true });
      await copiarCarpeta(destino, final); await revisarCopia(destino, final); await dirDis.removeEntry(tmp, { recursive: true });
    }
    // el diseño abierto, el escaneo en memoria y la carpeta del paciente recordada siguen al nombre nuevo
    for (const [vieja, nn] of cambios) {
      const nueva = nuevo + '/' + nn;
      if (proyecto?.disenador === dis && proyecto.carpeta === vieja) {
        proyecto.carpeta = nueva; proyecto.dir = await final.getDirectoryHandle(nn);
        proyecto.datos.paciente = nuevo; if (proyecto.datos.receta) proyecto.datos.receta.paciente = nuevo;
      }
      await renombrarProyecto?.(dis + '/' + vieja, dis + '/' + nueva, nuevo);
    }
    if (paciente && mismoNombre(paciente, pac.nombre)) paciente = nuevo;
    pintarCabecera();
  }
  async function abrirProyecto(dis, carpeta) {
    antesDeSalir?.(); await guardarYa();   // lo pendiente del proyecto anterior va a su carpeta, no a este
    const h = await carpetaEn(raiz, ['Diseños', dis, ...carpeta.split('/')]), datos = await leerJSON(h, 'proyecto.json');
    if (!datos?.receta) { alert('Este proyecto no tiene diseño guardado (falta proyecto.json o no se puede leer).'); return; }
    // un cambio de este mismo diseño que no se había podido guardar es más nuevo que el del disco
    for (const [p, receta] of [...pendientes]) if (p.disenador === dis && p.carpeta === carpeta) { datos.receta = receta; pendientes.delete(p); }
    proyecto = { disenador: dis, carpeta, dir: h, datos };
    let repuestos = false;
    // si no se puede abrir, no queda como proyecto abierto: en pantalla sigue el diseño anterior y su próximo cambio se
    // guardaba encima de este (auditoría 2026-12-21)
    const cambios = await leerJSON(h, 'cambios.json');   // historial del diseño (2026-12-22); los de antes no lo tienen
    try { repuestos = aplicarReceta(datos.receta, false, cambios); } catch (e) { proyecto = null; pintarCabecera(); alert('No se pudo abrir el diseño: ' + e.message); return; }
    mostrar(false); alAbrir?.(proyecto, false);
    // el escaneo y la muestra no se guardan en el proyecto: si ya se habían abierto en esta sesión vuelven solos
    mensaje(`Proyecto abierto: ${datos.paciente} (${dis}). ` + (repuestos ? 'Se volvieron a poner el escaneo y la muestra que tenía abiertos.'
      : 'Para ver el escaneo y la muestra, use "Abrir carpeta del paciente…".'));
  }

  // ---- Guardado del diseño en su proyecto (solo, al cambiar) ----
  // se guarda 0,6 s después del último cambio, y enseguida al ir a Inicio o al dejar la página
  // `pendientes` = proyecto al que pertenece → receta: así un cambio que espera nunca se escribe en otro proyecto abierto
  // después (auditoría 2026-11-16). Auditoría 2026-12-21: si no se pudo escribir, o venció la sesión, el cambio sigue
  // pendiente y se reintenta (antes se perdía); y las escrituras van de a una (enFila), nunca dos a la vez.
  let tGuardar = null, fila = Promise.resolve();
  const pendientes = new Map();
  const enFila = f => { const r = fila.then(f); fila = r.catch(() => {}); return r; };
  // Escribe en la carpeta del diseño. Si el acceso guardado ya no la encuentra (NotFoundError: OneDrive la volvió a
  // crear al sincronizar, o se movió, renombró o eliminó, por ejemplo desde otra pestaña), se la busca de nuevo por su
  // ruta y se reintenta una vez; si de verdad ya no está, el mensaje dice qué hacer (Ernesto, 2026-12-03).
  // Ruta muy larga (2026-12-03): Windows no deja pasar de 260 caracteres en total y la carpeta de un diseño ya ocupa
  // ~190 (OneDrive + carpeta compartida + diseñador + paciente + diseño). Con el nombre completo del archivo (paciente,
  // material, calzado, talla) se pasaba y Chrome daba NotFoundError. Si la carpeta sí está, se acorta el comienzo del
  // nombre (se conserva el final: " izq.stl", " receta.json"...) hasta que entre. Devuelve el nombre con que quedó.
  const finalNombre = n => n.match(/( (izq|der|receta|hoja))?\.[A-Za-z0-9]+$/)?.[0] ?? '';
  async function escribirEnProyecto(p, nombre, cuerpo) {
    try { await escribir(p.dir, nombre, cuerpo); return nombre; }
    catch (e) { if (e?.name !== 'NotFoundError') throw e; }
    // ¿está la carpeta? (si OneDrive la volvió a crear, el acceso viejo ya no sirve: se la busca por su ruta)
    let dir = null;
    try { if (raiz) dir = await carpetaEn(raiz, ['Diseños', p.disenador, ...p.carpeta.split('/')]); } catch { /* ya no está */ }
    if (!dir) throw Object.assign(new Error(`no se encontró la carpeta de este diseño ("${p.carpeta}"): se eliminó, se movió o se le cambió el nombre, quizá desde otra pestaña. Vuelva a abrir el diseño desde Inicio (si se eliminó, está en la Papelera).`), { sinCarpeta: true });
    p.dir = dir;
    try { await escribir(dir, nombre, cuerpo); return nombre; }
    catch (e) { if (e?.name !== 'NotFoundError') throw e; }
    // la carpeta está pero el archivo no entra: ruta demasiado larga
    const fin = finalNombre(nombre), cuerpoNombre = nombre.slice(0, nombre.length - fin.length);
    for (const largo of [60, 45, 32, 20, 10]) {
      if (cuerpoNombre.length <= largo) continue;
      let c = cuerpoNombre.slice(0, largo);
      if (cuerpoNombre[largo] !== ' ' && c.lastIndexOf(' ') > 0) c = c.slice(0, c.lastIndexOf(' '));   // sin cortar palabras
      const corto = c.trim() + fin;
      try { await escribir(dir, corto, cuerpo); return corto; }
      catch (e) { if (e?.name !== 'NotFoundError') throw e; }
    }
    throw new Error(`la ruta de la carpeta de este diseño es demasiado larga para Windows (más de 260 caracteres) y "${nombre}" no entra ni acortado.`);
  }
  // Historial del diseño: cambios.json, al lado de proyecto.json. Va 3 s después del último cambio o al salir. Si no se
  // puede escribir no se avisa: el diseño está en proyecto.json y al reabrir lo que falte entra como un solo paso.
  let tPasos = null; const pasosPend = new Map();
  function alCambiarPasos(hacer) { if (!proyecto) return; pasosPend.set(proyecto, hacer); clearTimeout(tPasos); tPasos = setTimeout(escribirPasos, 3000); }
  async function escribirPasos() {
    clearTimeout(tPasos); if (!pasosPend.size || !usuarioSesion()) return;
    const lista = [...pasosPend]; pasosPend.clear(); if (!puede('pacientes', 'modificar')) return;
    for (const [p, hacer] of lista) { try { const t = hacer(); await enFila(() => escribirEnProyecto(p, 'cambios.json', t)); } catch (e) { console.warn('Sin guardar el historial del diseño:', e.message); } }
  }
  async function guardarYa(soloReceta = false) {
    clearTimeout(tGuardar);
    if (soloReceta !== true) escribirPasos();
    if (!usuarioSesion()) return;   // sesión vencida: queda pendiente y se guarda al volver a entrar
    const lista = [...pendientes]; pendientes.clear();
    if (lista.length && !puede('pacientes', 'modificar')) {
      const p = lista.at(-1)[0];
      if (avisadoSoloVer !== p) { avisadoSoloVer = p; mensaje('Su rol solo puede ver los diseños: los cambios que haga aquí no se guardan.', false); }
      return;
    }
    for (const [p, receta] of lista) {
      const d = p.datos;
      d.receta = receta; d.modificado = new Date().toISOString(); if (receta.paciente) d.paciente = receta.paciente;
      try { await enFila(() => escribirEnProyecto(p, 'proyecto.json', JSON.stringify(d, null, 2))); if (p === proyecto) $('proyectoActual').title = 'Guardado ' + fechaCorta(d.modificado); }
      catch (e) {
        mensaje('No se pudo guardar el proyecto: ' + e.message + (e.sinCarpeta ? '' : '. Se vuelve a intentar solo; no cierre la página.'), false);
        if (!e.sinCarpeta) { if (!pendientes.has(p)) pendientes.set(p, receta); clearTimeout(tGuardar); tGuardar = setTimeout(() => guardarYa(true), 5000); }
      }
    }
    await fila;   // también lo que otra llamada estaba escribiendo
    if (lista.length) pintarCabecera();
  }
  let avisadoSoloVer = null;
  function alCambiar(receta) {
    if (!proyecto) return;
    pendientes.set(proyecto, receta); clearTimeout(tGuardar); tGuardar = setTimeout(() => guardarYa(true), 250);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarYa(); });
  // cerrar o recargar con un cambio sin guardar: se guarda y el navegador pregunta antes de salir
  window.addEventListener('beforeunload', e => { if (pendientes.size) { guardarYa(); e.preventDefault(); e.returnValue = ''; } });
  const guardarAhora = receta => { if (!proyecto) return; pendientes.set(proyecto, receta); return guardarYa(); };
  // Archivos que se generan (STL, hoja, receta): van a la carpeta del proyecto. Sin proyecto no se guarda.
  async function guardarArchivo(nombre, cuerpo) {
    if (!proyecto) throw new Error('primero abra o cree el proyecto del paciente en Inicio (los archivos se guardan en su carpeta)');
    return escribirEnProyecto(proyecto, nombre, cuerpo);
  }
  async function exportado(archivos) {
    if (!proyecto) return;
    const p = proyecto, d = p.datos; d.estado = 'Exportado'; d.exportes = [...(d.exportes ?? []), { fecha: new Date().toISOString(), archivos }];
    d.modificado = new Date().toISOString();
    await enFila(() => escribirEnProyecto(p, 'proyecto.json', JSON.stringify(d, null, 2)));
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
    const mod = modulo.toLowerCase();
    const escribirItem = async item => { if (!puede(mod, 'modificar') && !puede(mod, 'agregar')) throw new Error(sinPermiso(mod, 'modificar')); return escribir(await dir(), item.id + '.json', JSON.stringify(item)); };
    async function quitar(id) { if (!puede(mod, 'eliminar')) throw new Error(sinPermiso(mod, 'eliminar')); await (await dir()).removeEntry(id + '.json'); }
    async function guardarGcode(nombre, texto) { if (!puede(mod, 'agregar') && !puede(mod, 'modificar')) throw new Error(sinPermiso(mod, 'agregar')); await escribir(await carpetaEn(raiz, [modulo, 'G-code'], true), nombre, texto); }
    // desde el diseño abierto: si ese diseño ya estaba en la cola sin hacer, se reemplaza (se mandó otra vez corregido)
    async function enviar(datos) {
      if (!raiz) throw new Error('primero elija la carpeta de trabajo en Inicio');
      if (!puede(mod, 'agregar')) throw new Error(sinPermiso(mod, 'agregar'));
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

  // ---- Fuse 1 (2026-12-16, app/fuse.js): cada lote en Fuse/Lotes/<nombre>/ con un STL por pieza y lote.json ----
  const lotesFuse = {
    async guardarLote(nombre, archivos, datos) {
      if (!puede('impresion', 'agregar')) throw new Error(sinPermiso('impresion', 'agregar'));
      if (!raiz) throw new Error('primero elija la carpeta de trabajo en Inicio');
      const lotes = await carpetaEn(raiz, ['Fuse', 'Lotes'], true);
      let n = nombre, k = 2; while (await tieneSub(lotes, n)) n = `${nombre} (${k++})`;
      const dir = await carpetaEn(lotes, [n], true);
      for (const a of archivos) await escribir(dir, a.nombre, a.cuerpo);
      await escribir(dir, 'lote.json', JSON.stringify({ ...datos, nombre: n, guardadoPor: usuarioSesion()?.usuario ?? '' }, null, 2));
      return `${PRUEBA ? '(prueba)' : raiz.name}\\Fuse\\Lotes\\${n}`;
    },
    async leerLotes() {
      if (!raiz) return [];
      const r = [];
      for (const [n, h] of await subcarpetas(await carpetaEn(raiz, ['Fuse', 'Lotes'], true))) { const j = await leerJSON(h, 'lote.json'); if (j) r.push({ ...j, carpeta: n }); }
      return r.sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
    },
    async leerPieza(carpeta, archivo) { return (await (await (await carpetaEn(raiz, ['Fuse', 'Lotes', carpeta])).getFileHandle(archivo)).getFile()).arrayBuffer(); },
    async marcarLote(carpeta, cambios) {
      if (!puede('impresion', 'modificar')) throw new Error(sinPermiso('impresion', 'modificar'));
      const dir = await carpetaEn(raiz, ['Fuse', 'Lotes', carpeta]), j = await leerJSON(dir, 'lote.json');
      if (!j) throw new Error('no se encontró lote.json de ese lote');
      await escribir(dir, 'lote.json', JSON.stringify({ ...j, ...(typeof cambios === 'function' ? cambios(j) : cambios) }, null, 2));
    },
    // fallas (2026-12-23, app/fuseLotes.js): Fuse/Fallas/<id>.json y <id>.jpg. Al quitarlas solo se marcan.
    async leerFallas() {
      if (!raiz) return [];
      const d = await carpetaEn(raiz, ['Fuse', 'Fallas'], true), r = [];
      for await (const [n, h] of d.entries()) { if (h.kind !== 'file' || !n.endsWith('.json')) continue; try { const j = JSON.parse(await (await h.getFile()).text()); if (j?.id && !j.quitada) r.push(j); } catch { /* a medio sincronizar */ } }
      return r.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    },
    async guardarFalla(f, foto = null) {
      if (!puede('impresion', 'modificar')) throw new Error(sinPermiso('impresion', 'modificar'));
      const d = await carpetaEn(raiz, ['Fuse', 'Fallas'], true);
      if (foto) await escribir(d, f.id + '.jpg', foto);
      await escribir(d, f.id + '.json', JSON.stringify(f, null, 2));
    },
    async fotoFalla(id) { return URL.createObjectURL(await (await (await carpetaEn(raiz, ['Fuse', 'Fallas'])).getFileHandle(id + '.jpg')).getFile()); },
    async quitarFalla(f) {
      if (!puede('impresion', 'eliminar')) throw new Error(sinPermiso('impresion', 'eliminar'));
      await escribir(await carpetaEn(raiz, ['Fuse', 'Fallas']), f.id + '.json', JSON.stringify({ ...f, quitada: { fecha: new Date().toISOString(), quien: usuarioSesion()?.usuario ?? '' } }, null, 2));
    },
  };

  // ---- Reportes de problemas (2026-12-07, app/reportes.js): Reportes/<id>.json y Reportes/<id> vista.png ----
  const reportes = {
    dir: () => carpetaEn(raiz, ['Reportes'], true),
    async leer() {
      if (!raiz) return [];
      const d = await reportes.dir(), r = [];
      for await (const [n, h] of d.entries()) {
        if (h.kind !== 'file' || !n.endsWith('.json')) continue;
        try { const j = JSON.parse(await (await h.getFile()).text()); if (j?.id) r.push(j); } catch { /* archivo dañado o a medio sincronizar: se salta */ }
      }
      return r;
    },
    async guardar(r, imagen = null) {
      if (!puede('reportes', 'agregar') && !puede('reportes', 'modificar')) throw new Error(sinPermiso('reportes', 'agregar'));
      if (!raiz) throw new Error('primero elija la carpeta de trabajo en Inicio (ahí se guardan los reportes)');
      const d = await reportes.dir();
      if (imagen) await escribir(d, `${r.id} vista.png`, await (await fetch(imagen)).blob());
      await escribir(d, r.id + '.json', JSON.stringify(r, null, 2));
    },
    async imagen(id) {
      try { return URL.createObjectURL(await (await (await reportes.dir()).getFileHandle(`${id} vista.png`)).getFile()); } catch { return null; }
    },
  };
  // los pendientes se cuentan en la pestaña "Reportes" de Inicio
  async function contarReportes() {
    const b = document.querySelector('[data-inicio-vista="reportes"] .rep-cuenta'); if (!b) return;
    const n = raiz ? (await reportes.leer().catch(() => [])).filter(r => r.estado !== 'resuelto').length : 0;
    b.textContent = n || ''; b.hidden = !n;
  }
  // "Abrir el diseño" de un reporte: si ya no está (se eliminó o movió), se avisa en vez de fallar
  async function abrirDisenoDeReporte(dis, carpeta) {
    try { await carpetaEn(raiz, ['Diseños', dis, ...carpeta.split('/')]); }
    catch { alert(`El diseño de este reporte ya no está en Diseños\\${dis}\\${carpeta.replace(/\//g, '\\')}.\n\nSi se eliminó, está en la carpeta Papelera de la carpeta compartida.`); return; }
    if (proyecto?.disenador === dis && proyecto?.carpeta === carpeta) { mostrar(false); mensaje(`Diseño del reporte: ${proyecto.datos.paciente} (${dis}), ya estaba abierto.`); return; }
    await abrirProyecto(dis, carpeta);
  }
  const enviarACola = colaFresado.enviar, enviarAColaImpresion = colaImpresion.enviar;

  // al volver a Inicio desde un diseño se ven los diseños de ese paciente
  $('irInicio').onclick = async () => { antesDeSalir?.(); await guardarYa(); vista = 'disenadores'; if (proyecto) { vista = 'pacientes'; ponerDisenador(proyecto.disenador); paciente = proyecto.carpeta.includes('/') ? proyecto.carpeta.split('/')[0] : proyecto.datos.paciente || null; } mostrar(true); };
  $('inicioVolver').onclick = () => mostrar(false);
  // aviso de la impresora de cinta (en vivo) en la barra de Inicio y en la del diseño: lleva a Impresión → En la máquina
  const irAMaquina = async () => { antesDeSalir?.(); await guardarYa(); vista = 'impresion'; impMaq = 'cinta'; pestDe.cinta = 'maquina'; paciente = null; if ($('inicio').hidden) mostrar(true); else pintar(); };
  montarAviso($('avisoMaquinaInicio'), irAMaquina);
  montarAviso($('avisoMaquinaDiseno'), irAMaquina);
  vigilarFuse();
  document.querySelectorAll('[data-inicio-vista]').forEach(b => b.onclick = () => { vista = b.dataset.inicioVista; paciente = null; $('inicio').scrollTop = 0; pintar(); });
  // el menú ⋯ de una fila o tarjeta se cierra al hacer clic en otra parte o con Esc
  document.addEventListener('click', e => document.querySelectorAll('#inicio .menu[open]').forEach(m => { if (!m.contains(e.target) || e.target.closest('button')) m.open = false; }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('#inicio .menu[open]').forEach(m => { m.open = false; m.querySelector('summary').focus(); }); });
  iniciar().catch(e => { console.error(e); alert('No se pudo terminar de abrir el programa: ' + e.message + '\n\nRecargue la página.'); });

  return {
    guardarArchivo, exportado, alCambiar, alCambiarPasos, guardarAhora, enviarACola, enviarAColaImpresion,
    // reporte de un problema (app/reportes.js): se guarda en Reportes de la carpeta compartida
    enviarReporte: async (r, imagen) => { await reportes.guardar(r, imagen); contarReportes(); },
    // "Añadir a la biblioteca" desde el diseño (necesita la carpeta de trabajo)
    agregarABiblioteca: async def => {
      if (!raiz) throw new Error('primero elija la carpeta de trabajo en Inicio');
      await guardarBiblioteca({ ...datosBib, elementos: [...(datosBib.elementos ?? []).filter(e => e.id !== def.id), def] });
    },
    proyecto: () => proyecto,
    // Varios diseños nuevos del paciente del proyecto abierto, sin abrirlos (2026-12-02: uno por cada muestra de la
    // carpeta). lista = [{ receta, tipoCalzado }]. Devuelve la clave de cada uno ("diseñador/carpeta").
    agregarDisenos: async lista => {
      if (!puede('pacientes', 'agregar')) throw new Error(sinPermiso('pacientes', 'agregar'));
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
        const datos = { paciente: nombrePac, disenador: dis, creado: ahora.toISOString(), modificado: ahora.toISOString(), estado: 'En diseño', ...autor(),
                        tipoCalzado: (it.tipoCalzado ?? '').slice(0, 60), exportes: [], receta: { ...it.receta, paciente: nombrePac } };
        await escribir(h, 'proyecto.json', JSON.stringify(datos, null, 2));
        claves.push(dis + '/' + carpPac + '/' + carpeta);
      }
      return claves;
    },
    // tipo de calzado del diseño abierto (lo que se ve en Inicio)
    ponerTipoCalzado: async v => {
      if (!proyecto || !puede('pacientes', 'modificar')) return;
      const p = proyecto;
      await guardarYa();   // lo que esperaba guardarse va primero (así no se escribe una receta vieja)
      p.datos.tipoCalzado = String(v ?? '').slice(0, 60);
      await enFila(() => escribirEnProyecto(p, 'proyecto.json', JSON.stringify(p.datos, null, 2)));
    },
    carpetaProyecto: () => proyecto ? `${raiz?.name ?? ''}\\Diseños\\${proyecto.disenador}\\${proyecto.carpeta.replace(/\//g, '\\')}` : null,
  };
}
