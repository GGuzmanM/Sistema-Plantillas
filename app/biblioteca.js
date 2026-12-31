// Biblioteca de elementos (apartado de la pantalla de inicio, Ernesto 2026-11-13).
// Tarjetas por categoría con el dibujo de cada elemento, favoritos, y elementos propios de Lima Blue: se crean desde
// una forma base (gota, óvalo, cuñas, barra) o duplicando uno que ya existe, con campos entendibles y vista previa.
// Los propios y los favoritos se guardan en la carpeta compartida (Biblioteca/elementos.json).

import { curvaPuntos } from '../motor/plantilla.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CATEGORIAS = ['Cuñas', 'Barras y olivas', 'Arcos', 'Talón', 'Otros'];
// Siluetas planas como las de la lista de LutraCAD (Ernesto, 2026-12-14): solo el dibujo de la lista de la Biblioteca, la
// forma que se aplica no cambia. Los demás (descargas y propios) se dibujan con su forma real.
const CON_IMAGEN = ['cuna_ext_antepie', 'cuna_int_antepie', 'cuna_ext_retropie', 'cuna_int_retropie', 'cuna_antisupinacion', 'arco_lateral', 'oliva', 'barra_metatarsal'];
const copia = o => JSON.parse(JSON.stringify(o));

// Formas base para crear un elemento nuevo
const BASES = {
  gota: { nombre: 'Gota', categoria: 'Barras y olivas', altura: 4, suavizado: 2.5,
          pieza: { frente: 0.72, largo: 0.25, ancho: 0.5, centro: 0.52, anchoMax: 0.72, pico: 0.73, cola: 1.6, caida: 2.2, boveda: 3.5, giro: 0 } },
  ovalo: { nombre: 'Óvalo', categoria: 'Otros', altura: 3, suavizado: 3,
           pieza: { frente: 0.6, largo: 0.22, ancho: 0.45, centro: 0.5, anchoMax: 0.5, pico: 0.5, cola: 1.6, caida: 1.6, boveda: 3, giro: 0 } },
  cunaRetro: { nombre: 'Cuña de retropié', categoria: 'Cuñas', altura: 4, suavizado: 6,
               largo: { tipo: 'talon', hasta: 0.37, rampa: 0.17, diagonal: 0.1 }, ancho: { tipo: 'cuna', lado: 'interno', hasta: 0.95 } },
  cunaAnte: { nombre: 'Cuña de antepié', categoria: 'Cuñas', altura: 3, suavizado: 6, relleno: true,
              largo: { tipo: 'frente', desde: 0.57, rampa: 0.06, diagonal: 0.14 }, ancho: { tipo: 'cuna', lado: 'interno', hasta: 1, perfil: 'degradado', finSuave: 0.08 } },
  cunaLarga: { nombre: 'Cuña larga', categoria: 'Cuñas', altura: 3, suavizado: 6,
               largo: { tipo: 'lente', desde: 0.02, hasta: 0.76, meseta: 0.4 }, ancho: { tipo: 'cuna', lado: 'externo', hasta: 0.55 } },
  arcoLateral: { nombre: 'Arco lateral', categoria: 'Arcos', altura: 3, suavizado: 5,
                 largo: { tipo: 'arco', desde: 0.24, hasta: 0.62, pico: 0.5, punta: 0.7, subida: 2 },
                 ancho: { tipo: 'cuna', lado: 'externo', hasta: 0.37, perfil: 'degradado', finSuave: 0.3 } },
  barraMeta: { nombre: 'Barra metatarsal', categoria: 'Barras y olivas', altura: 3, suavizado: 3,
               pieza: { planta: 'campana', frente: 0.72, largo: 0.22, ancho: 0.66, centro: 0.5, pico: 0.6, cola: 1.6, caida: 2.2, boveda: 3,
                        hombro: 0.79, cupula: 0.26, concavo: 0.1, angosta: 0.07, giro: 0 } },
  barra: { nombre: 'Barra', categoria: 'Barras y olivas', altura: 3, suavizado: 7,
           largo: { tipo: 'rampa', desde: 0.47, pico: 0.64, hasta: 0.73 }, ancho: { tipo: 'plano', borde: 0 } },
};
// Formas base para una descarga nueva (hunden la plantilla; altura = profundidad)
const BASES_DESCARGA = {
  dOvalo: { nombre: 'Descarga ovalada', categoria: 'Descargas', descarga: true, altura: 1.5, suavizado: 2.5,
            pieza: { frente: 0.78, largo: 0.12, ancho: 0.32, centro: 0.5, anchoMax: 0.5, pico: 0.5, cola: 1.6, caida: 1.6, boveda: 3.5, giro: 0 } },
  dGota: { nombre: 'Descarga en gota', categoria: 'Descargas', descarga: true, altura: 1.5, suavizado: 2.5,
           pieza: { frente: 0.78, largo: 0.14, ancho: 0.3, centro: 0.5, anchoMax: 0.7, pico: 0.6, cola: 1.6, caida: 2.2, boveda: 3.5, giro: 0 } },
  dTalon: { nombre: 'Descarga de talón', categoria: 'Descargas', descarga: true, altura: 2, suavizado: 3,
            pieza: { frente: 0.2, largo: 0.13, ancho: 0.45, centro: 0.5, anchoMax: 0.5, pico: 0.5, cola: 1.6, caida: 1.6, boveda: 3, giro: 0 } },
};
const NOMBRE_BASE_DESCARGA = { dOvalo: 'Ovalada', dGota: 'En gota', dTalon: 'De talón' };
const NOMBRE_BASE = { gota: 'Gota (como la oliva)', ovalo: 'Óvalo', cunaRetro: 'Cuña de retropié', cunaAnte: 'Cuña de antepié', cunaLarga: 'Cuña larga', arcoLateral: 'Arco lateral', barraMeta: 'Barra metatarsal (pad)', barra: 'Barra de lado a lado' };

// Campos que se pueden cambiar según el tipo de elemento. pct = se muestra en % (se guarda como fracción).
const pct = (ruta, etq, min, max) => ({ ruta, etq, min, max, paso: 1, pct: true });
const num = (ruta, etq, min, max, paso) => ({ ruta, etq, min, max, paso });
function camposDe(def) {
  const comunes = [def.descarga ? num('altura', 'Profundidad por defecto (mm)', 0.5, 6, 0.5) : num('altura', 'Altura por defecto (mm)', 0.5, 15, 0.5),
                   num('suavizado', 'Suavidad del borde (mm)', 1, 12, 0.5)];
  if (def.pieza) return [...comunes,
    pct('pieza.largo', 'Largo (% del largo de la plantilla)', 5, 60), pct('pieza.ancho', 'Ancho (% del ancho)', 10, 100),
    pct('pieza.frente', 'Punta de adelante (% desde el talón)', 15, 98), pct('pieza.centro', 'Centro a lo ancho (0 externo · 100 interno)', 0, 100),
    ...(def.pieza.planta === 'campana'
      ? [pct('pieza.hombro', 'Hombros (% del largo de la pieza)', 50, 98), pct('pieza.cupula', 'Ancho de la cúpula (%)', 5, 50),
         pct('pieza.concavo', 'Curva del borde de atrás (%)', 0, 30), pct('pieza.angosta', 'Más angosta atrás (%)', 0, 30)]
      : [pct('pieza.anchoMax', 'Parte más ancha (50 = óvalo · 72 = gota)', 30, 90)]),
    pct('pieza.pico', 'Parte más alta (% desde atrás)', 20, 90),
    num('pieza.boveda', 'Llenura (más = más plana arriba)', 1.5, 8, 0.5), num('pieza.giro', 'Giro (°, + punta hacia interno)', -60, 60, 1),
    num('pieza.cola', 'Subida desde atrás (más = sube más rápido)', 1, 4, 0.1), num('pieza.caida', 'Bajada hacia adelante (más = baja más tarde)', 1, 5, 0.1)];
  const L = def.largo ?? {}, r = [...comunes];
  if (def.ancho?.tipo === 'cuna') r.push({ ruta: 'ancho.lado', etq: 'Lado', opciones: [['interno', 'Interno'], ['externo', 'Externo']] },
                                        pct('ancho.hasta', 'Alcance a lo ancho (%)', 15, 100));
  if (L.tipo === 'talon') r.push(pct('largo.hasta', 'Llega hasta (% desde el talón)', 10, 70), pct('largo.rampa', 'Bajada al frente (% del largo)', 2, 40));
  if (L.tipo === 'frente') r.push(pct('largo.desde', 'Empieza en (% desde el talón)', 30, 90), pct('largo.rampa', 'Subida (% del largo)', 2, 30));
  if (L.tipo === 'lente') r.push(pct('largo.desde', 'Desde (% desde el talón)', 0, 80), pct('largo.hasta', 'Hasta (% desde el talón)', 20, 100), pct('largo.meseta', 'Parte pareja (%)', 0, 90));
  if (L.tipo === 'arco') r.push(pct('largo.desde', 'Empieza en (% desde el talón)', 0, 80), pct('largo.hasta', 'Termina en (% desde el talón)', 20, 100),
                                pct('largo.pico', 'Parte más ancha (% del tramo)', 15, 85), num('largo.punta', 'Puntas (más = más finas)', 0.2, 2, 0.1),
                                num('largo.subida', 'Alto a lo largo (más = solo alto en el medio)', 0, 4, 0.1));
  if (L.tipo === 'banda') r.push(pct('largo.desde', 'Atrás, al centro (% desde el talón)', 20, 80), pct('largo.hasta', 'Adelante, al centro (% desde el talón)', 40, 95),
                                 pct('largo.bajaFrente', 'Cuánto baja adelante hacia los bordes (%)', 0, 20), pct('largo.bajaAtras', 'Cuánto baja atrás hacia los bordes (%)', 0, 15),
                                 pct('largo.pico', 'Parte más alta (% desde atrás)', 20, 90));
  if (L.tipo === 'talon' || L.tipo === 'frente') r.push(pct('largo.diagonal', 'Borde en diagonal (% del largo, 0 = recto)', 0, 30));
  if (L.tipo === 'rampa') r.push(pct('largo.desde', 'Desde (% desde el talón)', 20, 90), pct('largo.pico', 'Más alta en (% desde el talón)', 25, 95), pct('largo.hasta', 'Hasta (% desde el talón)', 30, 100));
  return r;
}
const leerRuta = (o, r) => r.split('.').reduce((a, k) => a?.[k], o);
const ponerRuta = (o, r, v) => { const k = r.split('.'), u = k.pop(); k.reduce((a, x) => (a[x] ??= {}), o)[u] = v; };

// ctx: { uso() → Map(id → en cuántos diseños está) o null si todavía no se contó, catalogo(), datos() → { elementos, favoritos }, guardar(datos), miniatura(def, canvas) }
export function pintarBiblioteca(cuerpo, ctx) {
  let editando = null;   // { def, origen }
  let filtro = '';
  // Menú a la izquierda como la biblioteca de LutraCAD (Ernesto, 2026-11-16): Hormas, y en Elementos dos tipos,
  // Elementos y Descargas. La sección elegida se recuerda.
  let seccion = (() => { try { return localStorage.getItem('plantillas.bibSeccion') || 'elementos'; } catch { return 'elementos'; } })();
  const esDescarga = e => e.descarga === true || e.categoria === 'Descargas';

  function pintar() {
    const lista = ctx.catalogo(), { favoritos = [] } = ctx.datos();
    const hormas = ctx.hormas ? ctx.hormas() : [];
    // Rediseño (Ernesto, 2026-12-14): tarjetas ordenadas por uso; las dos que más se usan en los diseños van en azul.
    // Se cuenta solo, con los diseños guardados (ver leerTodo en inicio.js).
    const uso = ctx.uso?.() ?? null, veces = e => uso?.get(e.id) ?? 0;
    const orden = lista.filter(e => (seccion === 'descargas') === esDescarga(e)).sort((a, b) => veces(b) - veces(a) || a.nombre.localeCompare(b.nombre, 'es'));
    const usadas = orden.slice(0, 2).filter(e => veces(e) > 0).map(e => e.id);
    const visibles = orden.filter(e => !filtro || e.nombre.toLowerCase().includes(filtro));
    const item = (id, nombre) => `<button class="pil ${seccion === id ? 'si' : 'gris'}" data-seccion="${id}" aria-pressed="${seccion === id}">${nombre}</button>`;
    const menu = (nombre, botones) => botones ? `<details class="menu"><summary aria-label="Opciones de ${esc(nombre)}" title="Más opciones">⋯</summary><div>${botones}</div></details>` : '';
    const ficha = e => `<div class="ficha ${usadas.includes(e.id) ? 'usada' : ''}">
        <div class="esq"><button class="estrella ${favoritos.includes(e.id) ? 'si' : ''}" data-fav="${esc(e.id)}" title="Favorito: sale primero en Agregar elemento" aria-label="Favorito: ${esc(e.nombre)}" aria-pressed="${favoritos.includes(e.id)}">★</button>${menu(e.nombre, e.propio
          ? `<button data-duplicar="${esc(e.id)}" title="Hacer una copia con otro nombre">Duplicar</button><button data-borrar="${esc(e.id)}" class="peligro">Borrar</button>`
          : e.modificado ? `<button data-original="${esc(e.id)}" title="Deshacer la modificación: vuelve a la forma con que viene el programa">Volver al original</button>` : '')}</div>
        <i class="sil" ${CON_IMAGEN.includes(e.id) ? `style="--im:url(../biblioteca/imagenes/${e.id}.png)"` : `data-mini="${esc(e.id)}"`}></i>
        ${e.zona ? `<b class="abre" title="Se agrega en 2. Diseño → Agregar elemento: un clic marca su lugar y sus medidas se cambian en su panel">${esc(e.nombre)}</b>` : `<button class="abre" data-editar="${esc(e.id)}" title="${e.propio ? 'Propio de Lima Blue' : e.modificado ? 'Del programa (modificado)' : 'Del programa'} · Editar: al guardar elige si es un elemento nuevo o si sobrescribe este">${esc(e.nombre)}</button>`}
        <span class="pie-f"><span>${!uso ? '' : !veces(e) ? 'sin usar' : veces(e) === 1 ? 'en 1 diseño' : `en ${veces(e)} diseños`}</span><span class="num">${String(e.altura).replace('.', ',')} mm</span></span></div>`;
    const contenido = seccion === 'hormas' ? pintarHormas(menu)
      : `<div class="bento">${visibles.map(ficha).join('')}</div>${visibles.length ? '' : `<p class="nota">${filtro ? 'Nada coincide con la búsqueda.' : seccion === 'descargas' ? 'Todavía no hay descargas.' : 'Todavía no hay elementos.'}</p>`}
        <p class="nota" style="margin-top:16px">${usadas.length ? `En azul, ${usadas.length === 1 ? (seccion === 'descargas' ? 'la descarga que más se usa' : 'el elemento que más se usa') : seccion === 'descargas' ? 'las dos descargas que más se usan' : 'los dos elementos que más se usan'} en los diseños. El orden se actualiza solo. ` : ''}${seccion === 'descargas' ? 'Las descargas hunden la plantilla para quitar presión. ' : ''}★ sale primero en "Agregar elemento". Los propios y los favoritos los ven las tres PC.</p>`;
    cuerpo.innerHTML = `<div class="lb"><div class="bloque primero"><div class="bloque-cab"><h1 class="tit">${{ hormas: 'Hormas', elementos: 'Elementos', descargas: 'Descargas' }[seccion]} de la <b>biblioteca</b><i></i></h1>
          <div class="der">${seccion === 'hormas' ? '' : `<input type="search" class="buscar" id="buscarElemento" placeholder="Buscar ${seccion === 'descargas' ? 'descarga' : 'elemento'}" aria-label="Buscar" value="${esc(filtro)}">`}
            ${item('elementos', 'Elementos')}${item('hormas', 'Hormas')}${item('descargas', 'Descargas')}
            ${seccion === 'hormas' ? (hormas.some(h => h.editable) ? '<button class="pil negra" id="nuevaHorma" title="Crear una horma a partir de la forma que más se le parece">Nueva horma</button>' : '') : `<button class="pil negra" id="nuevoElemento" data-descarga="${seccion === 'descargas'}">${seccion === 'descargas' ? 'Nueva descarga' : 'Nuevo elemento'}</button>`}</div></div>
          ${contenido}</div></div>
      <div id="editorElemento"></div>`;
    cuerpo.querySelectorAll('[data-seccion]').forEach(b => b.onclick = () => {
      seccion = b.dataset.seccion; filtro = ''; try { localStorage.setItem('plantillas.bibSeccion', seccion); } catch { /* sin almacenamiento */ }
      pintar();
    });
    cuerpo.querySelectorAll('[data-mini-horma]').forEach(cv => ctx.hormas().find(h => h.id === cv.dataset.miniHorma)?.dibujar(cv));
    // siluetas sin imagen (descargas y propios): se dibujan con su forma real, de a una para no trabar la pantalla, y se
    // pintan del color de la tarjeta
    const minis = [...cuerpo.querySelectorAll('[data-mini]')];
    const sig = () => {
      const s = minis.shift(); if (!s || !s.isConnected) return;
      const cv = document.createElement('canvas'); cv.width = cv.height = 220;
      ctx.miniatura(lista.find(e => e.id === s.dataset.mini), cv, { silueta: true, margen: 26 });
      const c2 = cv.getContext('2d'); for (let k = 0; k < 3; k++) c2.drawImage(cv, 0, 0);   // cierra las rayitas entre celdas
      s.style.setProperty('--im', `url(${cv.toDataURL()})`); requestAnimationFrame(sig);
    };
    requestAnimationFrame(sig);
    const buscar = cuerpo.querySelector('#buscarElemento');
    if (buscar) buscar.oninput = e => { filtro = e.target.value.trim().toLowerCase(); const p = e.target.selectionStart; pintar(); const b = cuerpo.querySelector('#buscarElemento'); b.focus(); b.setSelectionRange(p, p); };
    const nuevo = cuerpo.querySelector('#nuevoElemento'); if (nuevo) nuevo.onclick = () => elegirBase(nuevo.dataset.descarga === 'true');
    const nuevaH = cuerpo.querySelector('#nuevaHorma'); if (nuevaH) nuevaH.onclick = elegirBaseHorma;
    cuerpo.querySelectorAll('[data-fav]').forEach(b => b.onclick = () => {
      const d = ctx.datos(), f = new Set(d.favoritos ?? []), id = b.dataset.fav;
      f.has(id) ? f.delete(id) : f.add(id); ctx.guardar({ ...d, favoritos: [...f] }); pintar();
    });
    const sinMarcas = o => { const def = copia(o); delete def.propio; delete def.modificado; delete def.id; return def; };
    cuerpo.querySelectorAll('[data-duplicar]').forEach(b => b.onclick = () => {
      const o = lista.find(e => e.id === b.dataset.duplicar), def = sinMarcas(o);
      def.nombre = 'Copia de ' + o.nombre; abrirEditor(def, null);
    });
    // Editar (Ernesto, 2026-11-14): cualquier elemento; al guardar se elige "Guardar como nuevo" o "Sobrescribir"
    cuerpo.querySelectorAll('[data-editar]').forEach(b => b.onclick = () => {
      const o = lista.find(e => e.id === b.dataset.editar);
      abrirEditor(sinMarcas(o), { id: o.id, nombre: o.nombre, programa: !o.propio });
    });
    cuerpo.querySelectorAll('[data-original]').forEach(b => b.onclick = () => {
      const o = lista.find(e => e.id === b.dataset.original);
      if (!confirm(`¿Volver "${o.nombre}" a la forma con que viene el programa? Los diseños que lo usan cambian al abrirse.`)) return;
      const d = ctx.datos(); ctx.guardar({ ...d, elementos: (d.elementos ?? []).filter(e => e.id !== o.id) }); pintar();
    });
    // hormas (2026-11-17): editar, duplicar, borrar las propias y volver al original las del programa
    const nombreH = id => ctx.hormas().find(h => h.id === id)?.nombre ?? id;
    cuerpo.querySelectorAll('[data-editar-horma]').forEach(b => b.onclick = () => {
      const id = b.dataset.editarHorma; abrirEditorHorma(ctx.editorHorma.def(id), { id, nombre: nombreH(id), programa: !ctx.hormas().find(h => h.id === id)?.propia });
    });
    cuerpo.querySelectorAll('[data-duplicar-horma]').forEach(b => b.onclick = () => {
      const id = b.dataset.duplicarHorma, def = ctx.editorHorma.def(id); def.nombre = 'Copia de ' + nombreH(id); delete def.id; abrirEditorHorma(def, null);
    });
    cuerpo.querySelectorAll('[data-borrar-horma]').forEach(b => b.onclick = () => {
      const id = b.dataset.borrarHorma; if (!confirm(`¿Borrar la horma "${nombreH(id)}"? Los diseños que la usan pasan a la guía de tallas al abrirse.`)) return;
      const d = ctx.datosHormas(); ctx.guardarHormas({ ...d, hormas: (d.hormas ?? []).filter(h => h.id !== id) }); pintar();
    });
    cuerpo.querySelectorAll('[data-original-horma]').forEach(b => b.onclick = () => {
      const id = b.dataset.originalHorma; if (!confirm(`¿Volver "${nombreH(id)}" a la forma con que viene el programa? Los diseños que la usan cambian al abrirse.`)) return;
      const d = ctx.datosHormas(); ctx.guardarHormas({ ...d, hormas: (d.hormas ?? []).filter(h => h.id !== id) }); pintar();
    });
    cuerpo.querySelectorAll('[data-borrar]').forEach(b => b.onclick = () => {
      const o = lista.find(e => e.id === b.dataset.borrar);
      if (!confirm(`¿Borrar "${o.nombre}" de la biblioteca? Los diseños que ya lo usan lo pierden al abrirse.`)) return;
      const d = ctx.datos();
      ctx.guardar({ ...d, elementos: (d.elementos ?? []).filter(e => e.id !== o.id), favoritos: (d.favoritos ?? []).filter(id => id !== o.id) }); pintar();
    });
    if (editando) pintarEditor();
  }

  // Hormas (2026-11-16): delgadas, estándar y las que sirven para las dos. Se eligen en el diseño ("Horma").
  function pintarHormas(menu) {
    if (!ctx.hormas) return '';
    const hs = ctx.hormas(); if (!hs.length) return '<p class="nota">Todavía no hay hormas.</p>';
    const n1 = v => String(v).replace('.', ',');
    return [...new Set(hs.map(h => h.tipoNombre))].map(gn => {
      const lista = hs.filter(h => h.tipoNombre === gn), calz = lista[0].calzados;
      return `<h2 class="bib-tipo">${esc(gn)}${calz.length ? ` <small>${esc(calz.join(', '))}</small>` : ''}</h2>
        <div class="bento">${lista.map(h => `<div class="ficha" title="${h.propia ? 'Propia de Lima Blue' : h.modificado ? 'Del programa (modificada)' : 'Del programa'}${h.nota ? ' — ' + esc(h.nota) : ''}">
          <div class="esq">${h.editable ? menu(h.nombre, `<button data-duplicar-horma="${esc(h.id)}" title="Hacer una horma nueva a partir de esta">Duplicar</button>${h.propia ? `<button data-borrar-horma="${esc(h.id)}" class="peligro">Borrar</button>`
            : h.modificado ? `<button data-original-horma="${esc(h.id)}" title="Deshacer la modificación: vuelve a la forma con que viene el programa">Volver al original</button>` : ''}`) : ''}</div>
          <canvas width="184" height="260" data-mini-horma="${esc(h.id)}" aria-label="Dibujo de la horma ${esc(h.nombre)}"></canvas>
          ${h.editable ? `<button class="abre" data-editar-horma="${esc(h.id)}" title="Editar el contorno y el relieve; al guardar elige si es una horma nueva o si sobrescribe esta">${esc(h.nombre)}</button>` : `<b class="abre">${esc(h.nombre)}</b>`}
          <span class="pie-f"><span>copa ${n1(h.copa)} · espesor ${n1(h.antepie)} mm</span><span>arco al ${Math.round(h.arcoPos * 100)} %</span></span></div>`).join('')}</div>`;
    }).join('') + '<p class="nota" style="margin-top:16px">La horma se elige en el diseño ("Horma"). Delgadas: copa 7 y espesor 1,5 mm; estándar: copa 14 y espesor 2 mm.</p>';
  }

  // ---- Editor de hormas (Ernesto, 2026-11-17): como el de elementos, en pantalla completa ----
  // Arriba: el contorno; se arrastran los puntos azules y la línea se mueve suave alrededor (radio en mm). Costado:
  // rojo = lo más alto del lado interno, amarillo = el borde externo; se arrastran los puntos para subir o bajar en
  // ese tramo (cambia los factores de relieve de la horma). La copa y el arco quedan en los valores del diseño:
  // lo que cambia es la forma entre ellos. Guardar como nueva o sobrescribir (en la carpeta compartida).
  function abrirEditorHorma(def, origen) {
    const E = ctx.editorHorma, caja = cuerpo.querySelector('#editorElemento');
    def = JSON.parse(JSON.stringify(def)); def.valores ??= {}; def.relieve ??= {};
    const tipos = E.tipos(), hist = [];
    const guardarPaso = () => { hist.push(JSON.stringify({ puntos: def.puntos, relieve: def.relieve, valores: def.valores, tipo: def.tipo })); if (hist.length > 40) hist.shift(); };
    caja.innerHTML = `<div class="editor-elem completo" role="dialog" aria-modal="true" aria-label="Editar horma">
      <div class="editor-cab">
        <div><h3>${origen ? 'Editar horma: ' + esc(origen.nombre) : 'Nueva horma'}</h3>
          <p class="bib-nota">La copa y el alto de arco quedan en los valores del diseño; aquí se cambia la forma con puntos sobre la misma plantilla 3D: el contorno y cómo sube y baja.${origen ? ` Al terminar: <b>Guardar como nueva</b> (con otro nombre) o <b>Sobrescribir</b> ${esc(origen.nombre)}.` : ''}</p></div>
        <div class="editor-botones"><button id="eh-cancelar">Cancelar</button>${origen
          ? `<button id="eh-sobrescribir" title="Reemplaza a ${esc(origen.nombre)}${origen.programa ? ' (se puede volver al original)' : ''}">Sobrescribir ${esc(origen.nombre)}</button><button class="primario" id="eh-nuevo">Guardar como nueva</button>`
          : '<button class="primario" id="eh-nuevo">Guardar en la biblioteca</button>'}</div>
      </div>
      <div class="editor-grid eh-grid">
        <div class="editor-campos">
          <label>Nombre <input type="text" id="eh-nombre" value="${esc(def.nombre)}" placeholder="Nombre de la horma"></label>
          <label>Tipo <select id="eh-tipo">${Object.entries(tipos).map(([id, t]) => `<option value="${id}" ${def.tipo === id ? 'selected' : ''}>${id === 'estandar' ? 'Estándar' : 'Delgada'} · copa ${t.copa} · espesor ${String(t.antepie).replace('.', ',')}</option>`).join('')}</select></label>
          <label>Cima del arco (% desde el talón) <input type="number" id="eh-arcopos" min="28" max="52" step="1" value="${Math.round((def.valores.arcoPos ?? 0.35) * 100)}"></label>
          <label>Radio al mover el contorno (mm) <input type="number" id="eh-radio" min="10" max="120" step="5" value="45"></label>
          <button id="eh-deshacer" disabled>↶ Deshacer el último cambio</button>
          <p class="bib-nota">Haga clic en la plantilla y elija qué editar; los puntos aparecen sobre la misma plantilla 3D (solo los del lado que se ve):<br>
            <b>✂ Editar el contorno</b>: puntos azules en el borde; arrástrelos para moverlo; se mueve suave alrededor (más radio = tramo más largo).<br>
            <b>✎ Editar alturas</b>: rojos (lado interno, arco) y amarillos (borde externo, copa); arrástrelos hacia arriba o abajo para subir o bajar la plantilla en ese tramo.<br>
            <b>Varios puntos a la vez</b>: Ctrl + clic en cada punto, o Ctrl + arrastrar para encerrarlos en un recuadro (también con el botón <b>Elegir varios</b>). Después arrastre cualquiera de los elegidos y se mueven todos.</p>
          <p class="bib-nota" id="eh-medidas"></p>
        </div>
        <div class="editor-3d"><canvas id="eh-3d"></canvas><canvas class="ed-3d-capa" id="eh-capa"></canvas><canvas class="ed-cubo" id="eh-cubo" width="120" height="120"></canvas>
          <div class="eh-barra" id="eh-barra" hidden></div>
          <div class="ed-ayuda-3d" id="eh-ayuda">Plantilla izquierda de 260 mm · Clic en la plantilla: editar con puntos · Arrastrar: mover · Clic derecho + arrastrar: girar · Rueda: acercar</div></div>
      </div>
    </div>`;
    const $c = s => caja.querySelector(s), capa = $c('#eh-capa'), barra = $c('#eh-barra');
    const v3 = E.vista3D($c('#eh-3d'), $c('#eh-cubo')), V = v3.visor;
    vista3dCerrar = () => v3.cerrar(); editando = null;
    let g = null, tPend = null;
    const reconstruir = () => {
      try { const h = E.construir(def); g = E.generar(h, def); v3.poner(g); }
      catch (e) { $c('#eh-medidas').textContent = 'No se pudo armar la horma: ' + e.message; return; }
      const v = E.valores(def);
      $c('#eh-medidas').textContent = `Con ${def.tipo === 'estandar' ? 'estándar' : 'delgada'}: copa ${String(v.copa).replace('.', ',')} mm, espesor ${String(v.antepie).replace('.', ',')} mm y arco ${v.arco} mm (neutro).`;
      armarPuntos(); V.pedir();
      $c('#eh-deshacer').disabled = !hist.length;
    };
    const pronto = () => { clearTimeout(tPend); tPend = setTimeout(reconstruir, 60); };

    // ---- Edición con puntos sobre la misma plantilla 3D (Ernesto, 2026-11-17: "editar en la misma plantilla 3d, no
    // en las vistas 2d"). Clic en la plantilla → "Editar con puntos". Azules en el borde: se arrastran sobre el plano
    // del borde y el contorno se mueve suave alrededor (radio en mm). Rojos (lado interno, lo más alto de cada tramo) y
    // amarillos (borde externo): se arrastran hacia arriba o abajo y la plantilla sube o baja en ese tramo.
    const NP = 24;
    const NODOS = { interno: [0.1, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6], externo: [0.1, 0.2, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55] };
    const FIN = { interno: 0.72, externo: 0.62 };
    const COLOR = { contorno: '#1d5fbf', interno: '#d9301c', externo: '#d4a600' };
    let seleccionada = false, conPuntos = false, puntos3 = [], arr = null, cajaP = null, cajaG = null;
    // puntos elegidos (Ernesto, 2026-12-23: mover varios a la vez), por su clave para que sigan elegidos al rehacer la horma
    const elegidosP = new Set(); let varios = false, recuadro = null;
    const claveP = hd => hd.tipo === 'contorno' ? 'c' + hd.m : hd.tipo + hd.t;
    const largoAcum = P => { const a = [0]; for (let i = 1; i <= P.length; i++) a.push(a[i - 1] + Math.hypot(P[i % P.length][0] - P[i - 1][0], P[i % P.length][1] - P[i - 1][1])); return a; };
    // del contorno de la horma (mm propios) a la plantilla de muestra de 260 mm y de vuelta, por la caja de cada uno
    function cajas() {
      cajaP = [Infinity, -Infinity, Infinity, -Infinity]; cajaG = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [x, y] of def.puntos) { cajaP[0] = Math.min(cajaP[0], x); cajaP[1] = Math.max(cajaP[1], x); cajaP[2] = Math.min(cajaP[2], y); cajaP[3] = Math.max(cajaP[3], y); }
      for (let i = 0; i < g.ns; i++) { const q = i * g.nr; cajaG[0] = Math.min(cajaG[0], g.x[q]); cajaG[1] = Math.max(cajaG[1], g.x[q]); cajaG[2] = Math.min(cajaG[2], g.y[q]); cajaG[3] = Math.max(cajaG[3], g.y[q]); }
    }
    const aG = ([x, y]) => [cajaG[0] + (x - cajaP[0]) * (cajaG[1] - cajaG[0]) / (cajaP[1] - cajaP[0]), cajaG[2] + (y - cajaP[2]) * (cajaG[3] - cajaG[2]) / (cajaP[3] - cajaP[2])];
    const zBorde = (x, y) => { let mejor = 0, dm = Infinity; for (let i = 0; i < g.ns; i++) { const q = i * g.nr, d = (g.x[q] - x) ** 2 + (g.y[q] - y) ** 2; if (d < dm) { dm = d; mejor = g.z[q]; } } return mejor; };
    // dos modos, como LutraCAD (Ernesto, 2026-11-17): 'corte' = solo los puntos azules del contorno (línea de corte);
    // 'alturas' = solo los rojos (interno) y amarillos (borde externo). Cada punto lleva hacia dónde mira (n), para
    // no mostrar los del lado de atrás.
    function armarPuntos() {
      puntos3 = []; if (!g) return;
      if (def.puntos?.length) cajas();
      if (conPuntos === 'corte' && def.puntos?.length) {
        const P = def.puntos, ac = largoAcum(P), tot = ac[P.length], xm = (cajaG[0] + cajaG[1]) / 2, ym = (cajaG[2] + cajaG[3]) / 2;
        for (let m = 0; m < NP; m++) {
          const s = (m / NP) * tot; let i = 0; while (i < P.length - 1 && ac[i + 1] < s) i++;
          const [X, Y] = aG(P[i]), nx = X - xm, ny = (Y - ym) * 0.25, l = Math.hypot(nx, ny) || 1;
          puntos3.push({ tipo: 'contorno', m, i, p: [X, Y, zBorde(X, Y) + 0.3], n: [nx / l, ny / l, 0] });
        }
      }
      if (conPuntos !== 'alturas') return;
      const L = Math.max(...g.y), per = E.perfil(g);
      for (const lado of ['interno', 'externo']) for (const t of NODOS[lado]) {
        const yy = t * L; let q0 = -1;
        if (lado === 'interno') { for (let q = 0; q < g.x.length; q++) if (Math.abs(g.y[q] - yy) < 1.6 && g.x[q] > 0 && (q0 < 0 || g.z[q] > g.z[q0])) q0 = q; }
        else { let dm = Infinity; for (let i = 0; i < g.ns; i++) { const q = i * g.nr; if (g.x[q] < 0 && Math.abs(g.y[q] - yy) < dm) { dm = Math.abs(g.y[q] - yy); q0 = q; } } }
        if (q0 >= 0) puntos3.push({ tipo: lado, t, p: [g.x[q0], g.y[q0], g.z[q0] + 0.3], z0: per[lado === 'interno' ? 'int' : 'ext'][Math.round(t * per.N)], n: [lado === 'interno' ? 1 : -1, 0, 0] });
      }
    }
    // se ve si mira hacia la cámara (desde arriba se ven todos)
    const seVe = hd => { const d = V.ejes().dir; return d[2] > 0.8 || hd.n[0] * d[0] + hd.n[1] * d[1] + hd.n[2] * d[2] > -0.15; };
    // capa 2D sobre el 3D: los puntos (y el contorno nuevo mientras se arrastra)
    V.alDibujar(() => {
      if (!capa.isConnected) return;
      const dpr = window.devicePixelRatio || 1, w = capa.clientWidth, h = capa.clientHeight;
      if (capa.width !== Math.round(w * dpr) || capa.height !== Math.round(h * dpr)) { capa.width = Math.round(w * dpr); capa.height = Math.round(h * dpr); }
      const c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      if (!conPuntos || !g) return;
      if (arr?.tipo === 'contorno') {
        c.strokeStyle = '#e0661b'; c.lineWidth = 2; c.beginPath();
        def.puntos.forEach((pp, k) => { const [X, Y] = aG(pp), s = V.proyectar([X, Y, zBorde(X, Y)]); if (s) k ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); }); c.closePath(); c.stroke();
      }
      for (const hd of puntos3) {
        const va = arr?.grupo.includes(hd), el = va || elegidosP.has(claveP(hd));
        if (!va && !seVe(hd)) continue;
        const s = V.proyectar(va && arr.donde ? arr.donde(hd) : hd.p); if (!s?.visible) continue;
        // elegido: más grande, con un aro naranja; por dentro sigue el color de su lado
        c.fillStyle = arr?.h === hd ? '#e0661b' : COLOR[hd.tipo]; c.strokeStyle = '#fff'; c.lineWidth = 2;
        if (el) { c.save(); c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, 11, 0, 7); c.fill(); c.strokeStyle = '#e0661b'; c.lineWidth = 3; c.beginPath(); c.arc(s.x, s.y, 9.5, 0, 7); c.stroke(); c.restore(); }
        c.beginPath(); c.arc(s.x, s.y, 6, 0, 7); c.fill(); if (!el) c.stroke();
      }
      if (recuadro) {
        const { x0, y0, x1, y1 } = recuadro; c.save(); c.fillStyle = 'rgba(224,102,27,.1)'; c.strokeStyle = '#e0661b'; c.lineWidth = 1.5; c.setLineDash([5, 4]);
        c.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); c.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); c.restore();
      }
      if (arr?.etiqueta) {
        const s = V.proyectar(arr.pAhora); c.font = '600 13px system-ui'; const tw = c.measureText(arr.etiqueta).width;
        c.fillStyle = 'rgba(13,26,54,.88)'; c.fillRect(s.x + 10, s.y - 26, tw + 12, 20); c.fillStyle = '#fff'; c.fillText(arr.etiqueta, s.x + 16, s.y - 11);
      }
    });
    // clic en la plantilla: queda elegida y aparece "Editar con puntos" (clic afuera la suelta)
    const dentro = (px, py) => {
      if (!g) return false; let adentro = false;
      for (let i = 0, j = g.ns - 1; i < g.ns; j = i++) {
        const a = V.proyectar([g.x[i * g.nr], g.y[i * g.nr], g.z[i * g.nr]]), b = V.proyectar([g.x[j * g.nr], g.y[j * g.nr], g.z[j * g.nr]]);
        if (a && b && (a.y > py) !== (b.y > py) && px < (b.x - a.x) * (py - a.y) / (b.y - a.y) + a.x) adentro = !adentro;
      }
      return adentro;
    };
    const botonesVarios = () => `<button id="eh-varios" aria-pressed="${varios}" title="Prendido: clic en un punto lo agrega o lo quita, y arrastrar un recuadro elige los que quedan adentro (también con Ctrl)">Elegir varios</button>${elegidosP.size ? `<button id="eh-soltar" title="Ningún punto elegido (Esc)">Soltar ${elegidosP.size}</button>` : ''}`;
    const editar = modo => { conPuntos = modo; elegidosP.clear(); varios = false; if (!modo) seleccionada = false; armarPuntos(); pintarBarra(); V.pedir(); };
    const elegirP = () => { pintarBarra(); V.pedir(); };
    function pintarBarra() {
      barra.hidden = !(seleccionada || conPuntos);
      barra.innerHTML = conPuntos === 'corte'
        ? '<span>Editando el contorno: arrastre los puntos azules</span>' + botonesVarios() + '<button class="primario" id="eh-fin">Terminar</button>'
        : conPuntos === 'alturas'
        ? '<span>Editando alturas: rojos = lado interno (arco) · amarillos = borde externo (copa)</span>' + botonesVarios() + '<button class="primario" id="eh-fin">Terminar</button>'
        : '<span>Plantilla seleccionada</span><button class="primario" id="eh-corte">✂ Editar el contorno</button><button class="primario" id="eh-puntos">✎ Editar alturas</button>';
      const b1 = $c('#eh-puntos'), b2 = $c('#eh-fin'), b3 = $c('#eh-corte');
      if (b1) b1.onclick = () => editar('alturas');
      if (b3) b3.onclick = () => editar('corte');
      if (b2) b2.onclick = () => editar(false);
      const b4 = $c('#eh-varios'), b5 = $c('#eh-soltar');
      if (b4) { b4.classList.toggle('activo', varios); b4.onclick = () => { varios = !varios; elegirP(); }; }
      if (b5) b5.onclick = () => { elegidosP.clear(); elegirP(); };
      $c('#eh-ayuda').textContent = conPuntos ? (varios ? 'Clic en un punto: elegirlo o soltarlo · Arrastrar en otro lado: recuadro para elegir varios · Arrastrar un elegido: mover todos ·' : 'Arrastrar un punto: editar · Ctrl + clic o Ctrl + recuadro: elegir varios · Arrastrar en otro lado: mover la vista ·') + ' Clic derecho + arrastrar: girar · Rueda: acercar'
        : 'Plantilla izquierda de 260 mm · Clic en la plantilla: editar con puntos · Arrastrar: mover · Clic derecho + arrastrar: girar · Rueda: acercar';
    }
    const puntoEn = (px, py) => {
      let mejor = null, dmin = 12;
      for (const hd of puntos3) { if (!seVe(hd)) continue; const s = V.proyectar(hd.p); if (!s?.visible) continue; const d = Math.hypot(s.x - px, s.y - py); if (d < dmin) { dmin = d; mejor = hd; } }
      return mejor;
    };
    // un clic sin arrastrar: con Ctrl, Mayús o "Elegir varios" agrega o quita el punto; sin nada, afuera suelta los elegidos
    const clicPunto = (px, py, ev) => {
      const hd = puntoEn(px, py), suma = varios || ev?.ctrlKey || ev?.metaKey || ev?.shiftKey;
      if (hd) { const k = claveP(hd); if (suma) elegidosP.has(k) ? elegidosP.delete(k) : elegidosP.add(k); else { elegidosP.clear(); elegidosP.add(k); } }
      else if (!suma) elegidosP.clear(); else return;
      elegirP();
    };
    V.alClic((px, py, ev) => { if (conPuntos) { clicPunto(px, py, ev); return; } const s = dentro(px, py); if (s !== seleccionada) { seleccionada = s; pintarBarra(); } });
    // agarrar un punto (solo editando): lo demás sigue moviendo la vista
    V.alAgarrar((px, py, ev) => {
      if (!conPuntos || !g) return null;
      const mejor = puntoEn(px, py), suma = varios || ev?.ctrlKey || ev?.metaKey;
      if (!mejor) {
        if (!suma) return null;
        recuadro = { x0: px, y0: py, x1: px, y1: py };
        return {
          mover(x, y) { recuadro.x1 = x; recuadro.y1 = y; V.pedir(); },
          soltar(movio) {
            const { x0, y0, x1, y1 } = recuadro; recuadro = null;
            if (movio) for (const hd of puntos3) { if (!seVe(hd)) continue; const q = V.proyectar(hd.p); if (q?.visible && q.x >= Math.min(x0, x1) && q.x <= Math.max(x0, x1) && q.y >= Math.min(y0, y1) && q.y <= Math.max(y0, y1)) elegidosP.add(claveP(hd)); }
            elegirP();
          },
        };
      }
      // arrastrar uno elegido lleva a todos los elegidos; arrastrar otro lo mueve solo (o lo suma, eligiendo varios)
      const estaba = elegidosP.has(claveP(mejor)), grupo = estaba || suma ? puntos3.filter(hd => hd === mejor || elegidosP.has(claveP(hd))) : [mejor];
      const alMover = () => { if (estaba) return; if (!suma) elegidosP.clear(); elegidosP.add(claveP(mejor)); };
      if (mejor.tipo === 'contorno') {
        const zc = mejor.p[2], suelo = (x, y) => { const r = V.rayo(x, y); if (Math.abs(r.d[2]) < 1e-4) return null; const t = (zc - r.o[2]) / r.d[2]; return [r.o[0] + t * r.d[0], r.o[1] + t * r.d[1]]; };
        const a0 = suelo(px, py); if (!a0) return null;
        guardarPaso();
        const P0 = def.puntos.map(p => [...p]), ac = largoAcum(P0), tot = ac[P0.length], R = Math.max(parseFloat($c('#eh-radio').value) || 45, 5);
        const kx = (cajaP[1] - cajaP[0]) / (cajaG[1] - cajaG[0]), ky = (cajaP[3] - cajaP[2]) / (cajaG[3] - cajaG[2]);
        // tramos: puntos elegidos seguidos forman uno que se mueve entero; alrededor de cada tramo baja suave con el radio
        const ms = new Set(grupo.map(hd => hd.m)), tramos = [];
        if (ms.size === NP) tramos.push([0, tot]);
        else for (const m of ms) if (!ms.has((m + NP - 1) % NP)) { let f = m; while (ms.has((f + 1) % NP)) f = (f + 1) % NP; tramos.push([ac[puntos3[m].i], ac[puntos3[f].i]]); }
        const peso = P0.map((_, j) => {
          let queda = 1;
          for (const [a, b] of tramos) {
            const s = ac[j], adentro = a <= b ? s >= a && s <= b : s >= a || s <= b, dist = q => { const d = Math.abs(s - q); return Math.min(d, tot - d); }, d = adentro ? 0 : Math.min(dist(a), dist(b));
            queda *= 1 - (d < R ? 0.5 * (1 + Math.cos(Math.PI * d / R)) : 0);
          }
          return 1 - queda;
        });
        arr = { tipo: 'contorno', h: mejor, zc, grupo };
        return {
          mover(x, y) {
            const b = suelo(x, y); if (!b) return;
            const dx = (b[0] - a0[0]) * kx, dy = (b[1] - a0[1]) * ky;
            def.puntos = P0.map((p, j) => [p[0] + peso[j] * dx, p[1] + peso[j] * dy]);
            arr.pAhora = [mejor.p[0] + (b[0] - a0[0]), mejor.p[1] + (b[1] - a0[1]), zc];
            arr.donde = hd => [hd.p[0] + (b[0] - a0[0]), hd.p[1] + (b[1] - a0[1]), hd.p[2]];
            arr.etiqueta = `${Math.hypot(b[0] - a0[0], b[1] - a0[1]).toFixed(1)} mm`; V.pedir();
          },
          soltar(movio) { arr = null; if (!movio) { hist.pop(); def.puntos = P0; V.pedir(); return; } alMover(); pintarBarra(); pronto(); },
        };
      }
      // alturas: el ratón hacia arriba sube y hacia abajo baja, con la misma escala que el largo de la plantilla en la
      // pantalla (igual desde cualquier vista; antes, mirando casi de arriba, unos píxeles eran muchos milímetros).
      // Hasta ±10 mm por arrastre y nunca por debajo del espesor.
      const p = mejor.p, s0 = V.proyectar(p), sx = V.proyectar([p[0] + 10, p[1], p[2]]), sy = V.proyectar([p[0], p[1] + 10, p[2]]);
      const pxmm = Math.max((Math.hypot(sx.x - s0.x, sx.y - s0.y) + Math.hypot(sy.x - s0.x, sy.y - s0.y)) / 20, 0.2), y0 = py;
      const piso = E.valores(def).antepie;
      arr = { tipo: mejor.tipo, h: mejor, z: mejor.z0, dz: 0, grupo };
      return {
        mover(x, y) { const dz = Math.max(-10, Math.min(10, (y0 - y) / pxmm)), z = Math.max(piso, mejor.z0 + dz); arr.z = z; arr.dz = dz; arr.donde = hd => [hd.p[0], hd.p[1], hd.p[2] + Math.max(piso, hd.z0 + dz) - hd.z0]; arr.pAhora = [p[0], p[1], p[2] + (z - mejor.z0)]; arr.etiqueta = `${z.toFixed(1)} mm`; V.pedir(); },
        soltar(movio) {
          const dz = arr?.dz ?? 0; arr = null;
          if (!movio || Math.abs(dz) < 0.15) { V.pedir(); return; }
          alMover(); pintarBarra();
          // la cima del arco siempre queda en el alto de arco del diseño: moverla no cambiaría nada
          const arco = E.valores(def).arco, esCima = hd => hd.tipo === 'interno' && hd.z0 >= arco - 0.3, mueven = grupo.filter(hd => !esCima(hd));
          const aviso = mueven.length === grupo.length ? '' : mueven.length ? 'Los demás puntos se movieron. La cima del arco queda siempre en el alto de arco del diseño (Neutro, Plano, Cavo o a mano).'
            : 'La cima del arco queda siempre en el alto de arco del diseño (Neutro, Plano, Cavo o a mano). Aquí se cambia cómo sube y baja: mueva los puntos rojos de los costados de la cima.';
          if (mueven.length) {
            guardarPaso();
            for (const lado of ['interno', 'externo']) {
              const l = mueven.filter(hd => hd.tipo === lado).map(hd => ({ t: hd.t, z: Math.min(Math.max(piso, hd.z0 + dz), lado === 'interno' ? arco : Infinity) }));
              if (l.length) llevarAlturas(lado, l);
            }
            reconstruir();
          }
          if (aviso) $c('#eh-medidas').textContent = aviso;
          V.pedir();
        },
      };
    });

    // sube o baja hasta que en cada t la altura (en la plantilla de muestra) quede en su z: se multiplica el factor de
    // relieve de ese lado por una campana suave de ±10 % del largo alrededor de cada punto, con puntos cada 2 % para que
    // la curva la siga sin quiebres (nunca en la punta del talón). Entre dos puntos vecinos elegidos se pasa de uno al otro.
    // Lado interno (2026-12-23): va en relieve.borde, que el motor aplica después de la loma del arco y solo de ese lado:
    // el borde externo no cambia. La campana termina en la cima del arco, que queda en su alto.
    const RADIO = 0.1;
    function llevarAlturas(lado, metas) {
      const esp = E.valores(def).antepie, orden = NODOS[lado], l = metas.sort((a, b) => a.t - b.t), tramos = [];
      for (const m of l) { const u = tramos.at(-1); if (u && orden.indexOf(m.t) === orden.indexOf(u.at(-1).t) + 1) u.push(m); else tramos.push([m]); }
      const clave = lado === 'interno' ? 'borde' : lado;
      if (!def.relieve[clave]?.length) def.relieve[clave] = [[0, 1], [FIN[lado], 1]];
      const ini = l[0].t - RADIO, fin = l.at(-1).t + RADIO;
      for (let it = 0; it < (l.length > 1 || lado === 'interno' ? 6 : 3); it++) {
        const gg = E.generar(E.construir(def), def, lado !== 'interno'), pp = E.perfil(gg); let peor = 0;
        for (const m of l) { const act = (lado === 'interno' ? pp.int : pp.ext)[Math.round(m.t * pp.N)]; peor = Math.max(peor, Math.abs(act - m.z)); m.k = Math.min(Math.max((m.z - esp + 0.05) / (act - esp + 0.05), 0.5), 2); }
        if (peor < 0.15) break;
        const cima = lado === 'interno' ? gg.cimaArco : null, F = gg.filaHorma;
        // fila de la horma de una fracción de la plantilla (solo el lado interno se guarda así)
        const fila = tt => { if (lado !== 'interno') return tt; const q = Math.min(Math.max(tt, 0), 1) * 100, i = Math.min(Math.floor(q), 99); return F[i] + (q - i) * (F[i + 1] - F[i]); };
        // por tramo de puntos vecinos: una sola curva que sale de 1, pasa por el factor de cada punto y vuelve a 1 (sin
        // frenar en cada punto, que dejaba ondas). Hacia la cima del arco termina en ella.
        const lados = tramos.map(u => {
          const a = u[0].t, b = u.at(-1).t, c = cima ?? -1;
          const i0 = c > a - RADIO && c < a ? c : a - RADIO, i1 = c > b && c < b + RADIO ? c : b + RADIO;
          const n = [[i0 - 0.001, 1], [i0, 1], ...u.map(m => [m.t, m.k]), [i1, 1], [i1 + 0.001, 1]];
          if (c > a && c < b && !u.some(m => Math.abs(m.t - c) < 0.004)) { n.push([c, 1]); n.sort((x, y) => x[0] - y[0]); }
          return curvaPuntos(n);
        });
        const por = tt => lados.reduce((r, fn) => r * fn(tt), 1);
        const viejo = def.relieve[clave], f = curvaPuntos(viejo), xi = fila(ini), xf = fila(fin), fuera = viejo.filter(([a]) => a <= xi || a >= xf || a <= 0.05), dentro = [];
        const anotar = tt => { const x = fila(tt); if (x > xi + 0.004 && x < xf - 0.004) dentro.push([+x.toFixed(3), +(f(x) * por(tt)).toFixed(4)]); };
        // las dos puntas de la campana quedan fijas: sin ellas el cambio seguía en rampa hasta la cima o el talón
        for (const tt of [ini, fin]) { const x = fila(tt); if (x > 0.05 && x < 1 && !fuera.some(([a]) => Math.abs(a - x) < 0.004)) fuera.push([+x.toFixed(3), +f(x).toFixed(4)]); }
        for (let tt = ini + 0.02; tt < fin - 0.001; tt += 0.02) if (tt > 0.05 && !(cima != null && Math.abs(tt - cima) < 0.008)) anotar(tt);
        if (cima > ini && cima < fin) anotar(cima);
        def.relieve[clave] = [...fuera, ...dentro].sort((a, b) => a[0] - b[0]);
      }
    }

    // --- campos y botones ---
    $c('#eh-tipo').onchange = () => { guardarPaso(); def.tipo = $c('#eh-tipo').value; pronto(); };
    $c('#eh-arcopos').oninput = () => { const v = parseFloat($c('#eh-arcopos').value); if (v >= 28 && v <= 52) { def.valores.arcoPos = v / 100; pronto(); } };
    $c('#eh-deshacer').onclick = () => { const s = hist.pop(); if (!s) return; Object.assign(def, JSON.parse(s)); $c('#eh-tipo').value = def.tipo; $c('#eh-arcopos').value = Math.round((def.valores.arcoPos ?? 0.35) * 100); reconstruir(); };
    $c('#eh-cancelar').onclick = cerrarVentana;
    const guardarH = id => {
      const nombre = $c('#eh-nombre').value.trim() || origen?.nombre || 'Horma sin nombre';
      const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
      const limpia = { ...def, nombre, puntos: def.puntos?.map(([x, y]) => [r1(x), r1(y)]),
        relieve: Object.fromEntries(Object.entries(def.relieve).filter(([, a]) => a?.length).map(([k, a]) => [k, a.map(([t, f]) => [r3(t), r3(f)])])) };
      limpia.id = id ?? 'horma_' + nombre.normalize('NFD').replace(/[^\w]+/g, '_').toLowerCase().slice(0, 30) + '_' + Date.now().toString(36);
      delete limpia.oculta;
      const d = ctx.datosHormas();
      ctx.guardarHormas({ ...d, hormas: [...(d.hormas ?? []).filter(h => h.id !== limpia.id), limpia] });
      cerrarVentana(); pintar();
    };
    $c('#eh-nuevo').onclick = () => {
      const nombre = $c('#eh-nombre').value.trim();
      if (origen && (!nombre || nombre === origen.nombre)) { alert(`Para guardarla como horma nueva póngale otro nombre (distinto de "${origen.nombre}").`); $c('#eh-nombre').select(); return; }
      if (!nombre) { $c('#eh-nombre').focus(); return; }
      guardarH(null);
    };
    $c('#eh-sobrescribir')?.addEventListener('click', () => {
      if (!confirm(`¿Sobrescribir la horma "${origen.nombre}"?\n\nLos diseños que la usan toman la forma nueva al abrirse.${origen.programa ? ' Se puede volver al original desde la Biblioteca.' : ''}`)) return;
      guardarH(origen.id);
    });
    // Esc suelta los puntos elegidos (con ninguno elegido, Esc hace lo de siempre)
    const edH = caja.querySelector('.editor-elem'), escP = e => {
      if (!edH.isConnected) { document.removeEventListener('keydown', escP, true); return; }
      if (e.key === 'Escape' && elegidosP.size) { e.stopImmediatePropagation(); e.preventDefault(); elegidosP.clear(); elegirP(); }
    };
    document.addEventListener('keydown', escP, true);
    reconstruir();
    $c('#eh-nombre').focus();
  }

  // Nueva horma (Ernesto, 2026-12-21): se elige la horma que más se parece y se abre el editor con esa forma, sin
  // nombre; la elegida no cambia. Al guardar queda en la biblioteca como propia.
  function elegirBaseHorma() {
    const caja = cuerpo.querySelector('#editorElemento'), hs = ctx.hormas().filter(h => h.editable);
    caja.innerHTML = `<div class="editor-elem" role="dialog" aria-modal="true" aria-label="Nueva horma"><h3>Nueva horma: elija de cuál partir</h3>
      <p class="bib-nota">Elija la que más se parece. Después se cambian el contorno, las alturas, el tipo y el nombre; la horma elegida queda como está.</p>
      <div class="bases">${hs.map(h => `<button data-base-horma="${esc(h.id)}"><canvas width="90" height="126" data-mini-base-horma="${esc(h.id)}"></canvas><span>${esc(h.nombre)}</span></button>`).join('')}</div>
      <h3 class="nh-o">O desde una muestra</h3>
      <p class="bib-nota">El contorno de la horma sale del trazo de la muestra: el PDF del escáner, o un PNG con su escala.</p>
      <p class="bib-nota nh-estado" id="nhEstado" role="status" hidden></p>
      <div class="nh-pie"><button class="primario" id="nhMuestra">Abrir muestra (PDF o PNG)…</button><button id="cerrarBase">Cancelar</button></div>
      <input type="file" id="nhArchivo" accept=".pdf,.png" hidden></div>`;
    caja.querySelector('#nhMuestra').onclick = () => caja.querySelector('#nhArchivo').click();
    caja.querySelector('#nhArchivo').onchange = async e => {
      const f = e.target.files[0], est = caja.querySelector('#nhEstado'), b = caja.querySelector('#nhMuestra'); e.target.value = ''; if (!f) return;
      est.hidden = false; est.classList.remove('mal'); est.textContent = 'Leyendo la muestra…'; b.disabled = true;
      await new Promise(r => setTimeout(r, 30));   // que se alcance a ver el aviso
      try { const m = await ctx.editorHorma.leerMuestra(f); if (est.isConnected) hormaDeMuestra(m); }
      catch (err) { est.textContent = `No se pudo leer "${f.name}": ${err.message}`; est.classList.add('mal'); b.disabled = false; }
    };
    caja.querySelectorAll('[data-mini-base-horma]').forEach(cv => hs.find(h => h.id === cv.dataset.miniBaseHorma)?.dibujar(cv));
    caja.querySelectorAll('[data-base-horma]').forEach(b => b.onclick = () => {
      const def = ctx.editorHorma.def(b.dataset.baseHorma); delete def.id; delete def.nota; def.nombre = ''; abrirEditorHorma(def, null);
    });
    caja.querySelector('#cerrarBase').onclick = cerrarVentana;
    caja.querySelector('[data-base-horma]')?.focus();
  }

  // Nueva horma desde una muestra (Ernesto, 2026-12-21): a la izquierda la hoja con el contorno que se leyó en rojo; a la
  // derecha cómo queda la horma. La muestra es un dibujo plano: da el contorno; la copa, el arco y el relieve salen de la
  // horma que se elija. El nombre se escribe en el editor (el del archivo suele ser el del paciente).
  function hormaDeMuestra(m) {
    const E = ctx.editorHorma, caja = cuerpo.querySelector('#editorElemento'), hs = ctx.hormas().filter(h => h.editable);
    const n1 = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
    const avisos = [m.dudosa ? 'Trazo muy cortado o a lápiz: revise que la línea roja siga la muestra.' : '', m.a.ladoDudoso ? 'No está claro de qué pie es: revise "Pie de la muestra".' : ''].filter(Boolean).join(' ');
    caja.innerHTML = `<div class="editor-elem" role="dialog" aria-modal="true" aria-label="Nueva horma desde una muestra"><h3>Nueva horma desde una muestra</h3>
      <p class="bib-nota">Revise que la línea roja siga el borde de la muestra. En el paso siguiente se le pone el nombre y se puede retocar con puntos.</p>
      <div class="nh-grid"><canvas id="nhHoja" class="nh-hoja" aria-label="Muestra con el contorno leído en rojo"></canvas>
        <div class="nh-queda"><canvas id="nhQueda" width="184" height="260" aria-label="Cómo queda la horma"></canvas><span class="bib-nota">Así queda (pie izquierdo)</span></div>
        <div class="editor-campos">
          <p class="bib-nota"><b>${esc(m.nombre)}</b><br>Largo ${n1(m.a.largo)} mm · antepié ${n1(m.a.ancho)} mm · talón ${n1(m.a.anchoTalon)} mm</p>
          ${avisos ? `<p class="bib-nota nh-estado mal">${esc(avisos)}</p>` : ''}
          <label>Pie de la muestra <select id="nhLado"><option value="izq">Izquierdo</option><option value="der">Derecho</option></select></label>
          <label>Borde <select id="nhBorde" title="Limpio quita los defectos del trazo sin cambiar la forma"><option value="fiel">Tal cual</option><option value="prolijo" selected>Limpio</option><option value="muy">Muy limpio</option></select></label>
          <label>Copa, arco y tipo de <select id="nhRelieve" title="La muestra solo da el contorno: el relieve sale de esta horma">${hs.map(h => `<option value="${esc(h.id)}">${esc(h.nombre)}</option>`).join('')}</select></label>
          <p class="bib-nota nh-estado mal" id="nhError" hidden></p></div></div>
      <div class="nh-pie"><button class="primario" id="nhSeguir">Seguir</button><button id="nhOtra">Volver</button><button id="cerrarBase">Cancelar</button></div></div>`;
    const $c = s => caja.querySelector(s), cv = $c('#nhHoja'), { cv: hoja, k } = m.hoja;
    cv.width = hoja.width; cv.height = hoja.height;
    const c = cv.getContext('2d'); c.drawImage(hoja, 0, 0);
    c.beginPath(); m.contornoPx.forEach(([x, y], i) => (i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k))); c.closePath();
    c.strokeStyle = '#e0301e'; c.lineWidth = Math.max(2, hoja.height / 260); c.stroke();
    $c('#nhLado').value = m.a.lado;
    let def = null;
    const rehacer = () => {
      const q = $c('#nhQueda'); $c('#nhError').hidden = true; $c('#nhSeguir').disabled = false;
      try {
        def = E.def($c('#nhRelieve').value); delete def.id; delete def.nota; def.nombre = '';
        def.puntos = E.puntosMuestra(m, $c('#nhLado').value, $c('#nhBorde').value); E.dibujar(def, q);
      } catch (e) { def = null; q.getContext('2d').clearRect(0, 0, q.width, q.height); $c('#nhError').textContent = 'No se pudo armar la horma: ' + e.message; $c('#nhError').hidden = false; $c('#nhSeguir').disabled = true; }
    };
    for (const id of ['#nhLado', '#nhBorde', '#nhRelieve']) $c(id).onchange = rehacer;
    $c('#nhSeguir').onclick = () => { if (def) abrirEditorHorma(def, null); };
    $c('#nhOtra').onclick = elegirBaseHorma; $c('#cerrarBase').onclick = cerrarVentana;
    rehacer(); $c('#nhSeguir').focus();
  }

  function elegirBase(descarga = false) {
    const caja = cuerpo.querySelector('#editorElemento'), bases = descarga ? BASES_DESCARGA : BASES, nombres = descarga ? NOMBRE_BASE_DESCARGA : NOMBRE_BASE;
    caja.innerHTML = `<div class="editor-elem"><h3>${descarga ? 'Nueva descarga' : 'Nuevo elemento'}: elija la forma base</h3>
      <div class="bases">${Object.keys(bases).map(k => `<button data-base="${k}"><canvas width="90" height="126" data-mini-base="${k}"></canvas><span>${nombres[k]}</span></button>`).join('')}</div>
      <button id="cerrarBase">Cancelar</button></div>`;
    caja.querySelectorAll('[data-mini-base]').forEach(cv => ctx.miniatura(bases[cv.dataset.miniBase], cv));
    caja.querySelectorAll('[data-base]').forEach(b => b.onclick = () => abrirEditor(copia(bases[b.dataset.base]), null));
    caja.querySelector('#cerrarBase').onclick = cerrarVentana;
  }
  // el editor va en una ventana aparte, sobre la biblioteca (Ernesto, 2026-11-14): Esc o Cancelar la cierran
  let vista3dCerrar = () => {};
  function cerrarVentana() { editando = null; vista3dCerrar(); vista3dCerrar = () => {}; const c = cuerpo.querySelector('#editorElemento'); if (c) c.innerHTML = ''; }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cuerpo.querySelector('#editorElemento')?.childElementCount) cerrarVentana(); });

  // origen = { id, nombre, programa } cuando se edita uno que existe (se puede sobrescribir), o null si es nuevo
  function abrirEditor(def, origen) { editando = { def, origen }; pintarEditor(); }
  function pintarEditor() {
    const caja = cuerpo.querySelector('#editorElemento'), { def, origen } = editando, campos = camposDe(def);
    // pantalla completa (Ernesto, 2026-11-14): campos a la izquierda, la plantilla en 3D al centro (se gira como en
    // el diseño) y la caja 2D a la derecha; los botones de guardar arriba
    caja.innerHTML = `<div class="editor-elem completo" role="dialog" aria-modal="true" aria-label="Editar elemento">
      <div class="editor-cab">
        <div><h3>${origen ? 'Editar: ' + esc(origen.nombre) : def.descarga ? 'Nueva descarga' : 'Nuevo elemento'}</h3>
          ${origen ? `<p class="bib-nota">Al terminar elija: <b>Guardar como nuevo</b> (con otro nombre; ${esc(origen.nombre)} queda igual) o <b>Sobrescribir</b> ${esc(origen.nombre)}.</p>` : ''}</div>
        <div class="editor-botones"><button id="ed-cancelar">Cancelar</button>${origen
          ? `<button id="ed-sobrescribir" title="Reemplaza a ${esc(origen.nombre)}${origen.programa ? ' (se puede volver al original desde su tarjeta)' : ''}">Sobrescribir ${esc(origen.nombre)}</button><button class="primario" id="ed-nuevo">Guardar como nuevo</button>`
          : '<button class="primario" id="ed-nuevo">Guardar en la biblioteca</button>'}</div>
      </div>
      <div class="editor-grid">
        <div class="editor-campos">
          <label>Nombre <input type="text" id="ed-nombre" value="${esc(def.nombre)}"></label>
          ${def.descarga ? '<input type="hidden" id="ed-cat" value="Descargas">'
            : `<label>Categoría <select id="ed-cat">${CATEGORIAS.map(c => `<option ${c === (def.categoria || 'Otros') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`}
          ${campos.map((c, i) => c.opciones
            ? `<label>${c.etq} <select data-campo="${i}">${c.opciones.map(([v, t]) => `<option value="${v}" ${leerRuta(def, c.ruta) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
            : `<label>${c.etq} <input type="number" data-campo="${i}" min="${c.min}" max="${c.max}" step="${c.paso}" value="${c.pct ? Math.round((leerRuta(def, c.ruta) ?? 0) * 100) : (leerRuta(def, c.ruta) ?? c.min)}"></label>`).join('')}
        </div>
        <div class="editor-3d">
          <canvas id="ed-3d" aria-label="Plantilla con el elemento en 3D"></canvas>
          <canvas id="ed-3d-capa" class="ed-3d-capa" aria-hidden="true"></canvas>
          <canvas id="ed-cubo" class="ed-cubo" title="Clic en una cara o esquina para mirar desde ahí; arrastrar para girar" aria-label="Cubo de vistas"></canvas>
          <span class="ed-ayuda-3d" id="ed-ayuda-3d">Arrastrar: mover · Clic derecho + arrastrar: girar · Rueda: acercar</span>
        </div>
        <div class="editor-vista"><canvas id="ed-mini" width="300" height="420" aria-label="Vista de arriba para la caja"></canvas>
          <span id="ed-ayuda-vista">Vista de arriba (pie izquierdo, 240 mm)</span>
          <div class="ed-caja-herr" id="ed-caja-herr" role="group" aria-label="Herramienta para deformar" hidden>
            <button data-herr="mover" class="activo">Mover</button><button data-herr="girar">Girar</button><button data-herr="escala1">Escala 1D</button><button data-herr="escala2">Escala 2D</button></div>
          <div class="ed-caja-botones"><button id="ed-caja" aria-pressed="false">Deformar</button><button id="ed-caja-reset" ${def.caja ? '' : 'hidden'}>Restablecer forma</button></div></div>
      </div>
    </div>`;
    // 3D: se rehace junto con la vista de arriba (cada cambio de un campo o de la caja)
    let v3 = null;
    try { v3 = ctx.vista3D?.(caja.querySelector('#ed-3d'), caja.querySelector('#ed-cubo')); } catch { caja.querySelector('.ed-ayuda-3d').textContent = 'Este navegador no puede mostrar 3D.'; }
    vista3dCerrar = () => v3?.cerrar();
    // ---- Caja (como "Editar 2D" de la biblioteca de LutraCAD): cuadro de 5 × 5 puntos sobre el elemento. Clic en un
    // punto lo elige (Shift + clic suma o quita), arrastrar en vacío elige los de adentro del rectángulo, y arrastrar
    // un punto elegido mueve todos los elegidos. La forma se deforma suave con la grilla (lo hace el motor).
    const cv = caja.querySelector('#ed-mini'), NF = 5, NC = 5;
    let conCaja = false, sel = new Set(), rect = null, tVista = null, herr = 'mover';
    const puntoInicial = i => { const c = def.caja, j = Math.floor(i / NC), k = i % NC; return [c.u0 + (j / (NF - 1)) * (c.u1 - c.u0), c.v0 + (k / (NC - 1)) * (c.v1 - c.v0)]; };
    // m = { aPx(u, v) → [x, y], dePx(x, y) → [u, v] }: el dibujo de la derecha (cv._mapa) o la vista Arriba del 3D
    const puntoEn = (m, i) => { const [u, v] = puntoInicial(i), d = def.caja.d[i]; return m.aPx(u + d[0], v + d[1]); };
    const puntoPx = i => puntoEn(cv._mapa, i);
    const pintarGrilla = (c, m, rectAqui) => {
      const P = def.caja.d.map((_, i) => puntoEn(m, i));
      c.save(); c.setLineDash([2, 3]); c.strokeStyle = 'rgba(20,30,50,.7)'; c.lineWidth = 1;
      for (let j = 0; j < NF; j++) { c.beginPath(); for (let k = 0; k < NC; k++) { const [x, y] = P[j * NC + k]; k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      for (let k = 0; k < NC; k++) { c.beginPath(); for (let j = 0; j < NF; j++) { const [x, y] = P[j * NC + k]; j ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      c.restore();
      P.forEach(([x, y], i) => { c.beginPath(); c.arc(x, y, sel.has(i) ? 5 : 4, 0, 7); c.fillStyle = sel.has(i) ? '#12b33c' : '#fff'; c.fill(); c.strokeStyle = '#1e2a3c'; c.lineWidth = 1.4; c.stroke(); });
      if (rectAqui) { c.save(); c.setLineDash([4, 3]); c.strokeStyle = '#e0661b'; c.strokeRect(Math.min(rectAqui[0], rectAqui[2]), Math.min(rectAqui[1], rectAqui[3]), Math.abs(rectAqui[2] - rectAqui[0]), Math.abs(rectAqui[3] - rectAqui[1])); c.restore(); }
    };
    const dibujarCaja = () => {
      if (!conCaja || !cv._mapa || !def.caja) return;
      pintarGrilla(cv.getContext('2d'), cv._mapa, rect?.en === '2d' ? rect : null);
      v3?.visor.pedir();
    };
    // Arrastre de los puntos de arriba (en el dibujo o en el 3D): Mover, Girar, Escala 1D/2D en píxeles (mm a
    // escala, igual en las dos direcciones), alrededor del centro de los elegidos (o de toda la caja si es uno solo).
    // Devuelve null si no se tocó un punto.
    const tocarPunto = (m, px, py) => { let hit = -1, dmin = 9; def.caja.d.forEach((_, i) => { const [x, y] = puntoEn(m, i), d = Math.hypot(x - px, y - py); if (d < dmin) { dmin = d; hit = i; } }); return hit; };
    const arrastrarPuntos = (m, px, py) => {
      const P0 = def.caja.d.map((_, i) => puntoEn(m, i)), idx = [...sel];
      const grupo = idx.length > 1 ? idx : P0.map((_, i) => i);
      const C = [grupo.reduce((a, i) => a + P0[i][0], 0) / grupo.length, grupo.reduce((a, i) => a + P0[i][1], 0) / grupo.length];
      const r0 = [px - C[0], py - C[1]], eje = Math.abs(r0[0]) > Math.abs(r0[1]) ? 0 : 1;
      return (mx, my) => {
        const r = [mx - C[0], my - C[1]];
        for (const i of idx) {
          const a = P0[i]; let n;
          if (herr === 'mover') n = [a[0] + mx - px, a[1] + my - py];
          else if (herr === 'girar') {
            const g = Math.atan2(r[1], r[0]) - Math.atan2(r0[1], r0[0]), cg = Math.cos(g), sg = Math.sin(g), dx = a[0] - C[0], dy = a[1] - C[1];
            n = [C[0] + dx * cg - dy * sg, C[1] + dx * sg + dy * cg];
          } else if (herr === 'escala2') {
            const k = Math.hypot(...r) / Math.max(Math.hypot(...r0), 1); n = [C[0] + (a[0] - C[0]) * k, C[1] + (a[1] - C[1]) * k];
          } else {
            const k = Math.abs(r0[eje]) > 2 ? r[eje] / r0[eje] : 1; n = [...a]; n[eje] = C[eje] + (a[eje] - C[eje]) * k;
          }
          const uv = m.dePx(n[0], n[1]); if (!uv || !Number.isFinite(uv[0]) || !Number.isFinite(uv[1])) continue;
          const u0 = puntoInicial(i); def.caja.d[i] = [uv[0] - u0[0], uv[1] - u0[1]];
        }
        vistaPronto();
      };
    };
    const elegirEnRect = (m, R) => def.caja.d.forEach((_, i) => { const [x, y] = puntoEn(m, i); if (x >= Math.min(R[0], R[2]) && x <= Math.max(R[0], R[2]) && y >= Math.min(R[1], R[3]) && y <= Math.max(R[1], R[3])) sel.add(i); });
    let imagen = null;   // el dibujo sin la caja, para repintar solo la caja encima
    // con la caja se acerca al elemento: el tramo de la plantilla donde está, con margen (se fija al abrir la caja
    // para que la vista no salte mientras se arrastra)
    let zona = null;
    const fijarZona = () => {
      const c = def.caja, us = c.d.map((d, i) => puntoInicial(i)[0] + d[0]);
      const a = Math.min(...us), b = Math.max(...us), m = Math.max(0.12, (b - a) * 0.6);
      zona = { u0: Math.max(a - m, 0), u1: Math.min(b + m, 1) };
    };
    const vista = () => { v3?.poner(def); ctx.miniatura(def, cv, conCaja ? { sinInicial: true, zona } : { sinInicial: true }); imagen = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); dibujarCaja(); };
    // durante el arrastre la forma se rehace como mucho cada 90 ms
    const vistaPronto = () => { if (!tVista) tVista = setTimeout(() => { tVista = null; vista(); }, 90); };
    const pintarBotonesCaja = () => {
      const b = caja.querySelector('#ed-caja'); if (!b) return;   // la ventana ya se cerró
      b.setAttribute('aria-pressed', conCaja); b.classList.toggle('activo', conCaja);
      b.textContent = conCaja ? 'Terminar la caja' : 'Editar forma con la caja';
      caja.querySelector('#ed-caja-reset').hidden = !def.caja && !def.perfil;
      caja.querySelector('#ed-caja-herr').hidden = !conCaja;
      caja.querySelectorAll('[data-herr]').forEach(x => x.classList.toggle('activo', x.dataset.herr === herr));
      caja.querySelector('#ed-ayuda-vista').textContent = conCaja ? 'Clic en un punto lo elige (Shift suma) · arrastre en vacío para elegir varios · arrastre los elegidos para dar forma' : 'Vista previa (pie izquierdo, 240 mm)';
    };
    caja.querySelector('#ed-caja').onclick = () => {
      conCaja = !conCaja; sel.clear();
      if (conCaja && !def.caja) { const r = ctx.recuadro(def); def.caja = { ...r, nf: NF, nc: NC, d: Array.from({ length: NF * NC }, () => [0, 0]) }; }
      // caja de costado (alto a lo largo): en el mismo tramo que la caja de arriba
      if (conCaja && !def.perfil) def.perfil = { u0: def.caja.u0, u1: def.caja.u1, f: Array(NP).fill(1) };
      if (!conCaja && def.caja?.d.every(d => !d[0] && !d[1])) delete def.caja;
      if (!conCaja && def.perfil?.f.every(f => Math.abs(f - 1) < 1e-3)) delete def.perfil;
      if (conCaja) { fijarZona(); v3?.acercar(zona.u0, zona.u1); v3?.vista('arriba'); }
      selP.clear(); pintarBotonesCaja(); vista();
    };
    caja.querySelectorAll('[data-herr]').forEach(x => x.onclick = () => { herr = x.dataset.herr; pintarBotonesCaja(); });
    caja.querySelector('#ed-caja-reset').onclick = () => { delete def.caja; delete def.perfil; sel.clear(); selP.clear(); conCaja = false; pintarBotonesCaja(); vista(); };
    const enCanvas = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)]; };
    cv.onpointerdown = e => {
      if (!conCaja || !cv._mapa) return;
      const [px, py] = enCanvas(e), hit = tocarPunto(cv._mapa, px, py);
      cv.setPointerCapture(e.pointerId);
      if (hit < 0) { rect = [px, py, px, py]; rect.en = '2d'; if (!e.shiftKey) sel.clear(); dibujarCaja(); return; }
      if (e.shiftKey) { sel.has(hit) ? sel.delete(hit) : sel.add(hit); vista(); return; }
      if (!sel.has(hit)) { sel.clear(); sel.add(hit); }
      const mover = arrastrarPuntos(cv._mapa, px, py);
      cv.onpointermove = ev => mover(...enCanvas(ev));
    };
    cv.addEventListener('pointermove', e => { if (rect?.en === '2d') { const [px, py] = enCanvas(e); rect[2] = px; rect[3] = py; if (imagen) cv.getContext('2d').putImageData(imagen, 0, 0); dibujarCaja(); } });
    cv.onpointerup = () => {
      cv.onpointermove = null;
      if (rect?.en === '2d') { elegirEnRect(cv._mapa, rect); rect = null; }
      terminarArrastre();
    };
    const terminarArrastre = () => {
      // si se tiró un punto fuera del dibujo de la derecha, se vuelve a encuadrar
      const fuera = def.caja?.d.some((_, i) => { const [x, y] = puntoPx(i); return x < 4 || y < 4 || x > cv.width - 4 || y > cv.height - 4; });
      if (fuera) fijarZona();
      clearTimeout(tVista); tVista = null; vista(); pintarBotonesCaja();
    };

    // ---- La caja también en el 3D (Ernesto, 2026-11-14, como LutraCAD) ----
    // · Vista Arriba: los mismos puntos que en el dibujo de la derecha, con las mismas herramientas.
    // · Vistas de costado (Interno / Externo): la caja de costado, 5 puntos arriba a lo largo del elemento. Subir o
    //   bajar uno sube o baja el elemento en ese tramo (perfil de alto, `def.perfil`); con varios elegidos, todos.
    const NP = 5, capa = caja.querySelector('#ed-3d-capa'), cv3 = caja.querySelector('#ed-3d');
    let selP = new Set();
    const modo3D = () => {
      const c = v3?.visor.camara(); if (!c) return null;
      if (c.elev > 60) return 'arriba';
      return Math.abs(c.elev) < 35 && Math.abs(Math.sin((c.giro * Math.PI) / 180)) > 0.8 ? 'costado' : null;
    };
    // la vista Arriba del 3D como "dibujo": de (u, v) a píxeles del lienzo y de vuelta (por el piso, z = 0)
    const mapa3D = () => {
      const m = v3?.mapa(); if (!m) return null;
      const V = v3.visor;
      return {
        aPx: (u, v) => { const [x, y] = m.aMundo(u, v), s = V.proyectar([x, y, 0]); return [s.x, s.y]; },
        dePx: (px, py) => { const { o, d } = V.rayo(px, py); if (Math.abs(d[2]) < 1e-9) return null; const t = -o[2] / d[2]; return m.deMundo(o[0] + t * d[0], o[1] + t * d[1]); },
      };
    };
    const uPerfil = j => def.perfil.u0 + (j / (NP - 1)) * (def.perfil.u1 - def.perfil.u0);
    const puntosPerfil = () => {
      const V = v3.visor, out = [];
      for (let j = 0; j < NP; j++) {
        const c = v3.cresta(uPerfil(j)); if (!c) { out.push(null); continue; }
        const a = V.proyectar([c.x, c.y, c.z]), b = V.proyectar([c.x, c.y, c.base]);
        out.push({ ...c, arriba: [a.x, a.y], abajo: [b.x, b.y] });
      }
      return out;
    };
    const dibujar3D = () => {
      // la ventana del editor ya se cerró pero el visor alcanzó a pedir un último cuadro (auditoría 2026-11-16)
      if (!capa || !capa.isConnected || !caja.querySelector('#ed-ayuda-3d')) return;
      const dpr = window.devicePixelRatio || 1, w = capa.clientWidth, h = capa.clientHeight;
      if (capa.width !== Math.round(w * dpr) || capa.height !== Math.round(h * dpr)) { capa.width = Math.round(w * dpr); capa.height = Math.round(h * dpr); }
      const c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      const modo = conCaja ? modo3D() : null;
      caja.querySelector('#ed-ayuda-3d').textContent = !conCaja ? 'Arrastrar: mover · Clic derecho + arrastrar: girar · Rueda: acercar'
        : modo === 'arriba' ? 'Deformar: arrastre los puntos para dar forma (Shift suma, arrastrar en vacío elige varios) · Clic derecho: girar la vista'
        : modo === 'costado' ? 'Deformar de costado: suba o baje los puntos de arriba para cambiar el alto (Shift suma) · Clic derecho: girar la vista'
        : 'Para deformar en el 3D, mire desde Arriba o de costado (Interno / Externo)';
      if (modo === 'arriba' && def.caja) { const m = mapa3D(); if (m) pintarGrilla(c, m, rect?.en === '3d' ? rect : null); }
      if (modo === 'costado' && def.perfil) {
        const P = puntosPerfil(), ok = P.filter(Boolean);
        c.save(); c.setLineDash([2, 3]); c.strokeStyle = 'rgba(20,30,50,.75)'; c.lineWidth = 1;
        for (const k of ['arriba', 'abajo']) { c.beginPath(); ok.forEach((p, i) => (i ? c.lineTo(...p[k]) : c.moveTo(...p[k]))); c.stroke(); }
        for (const p of ok) { c.beginPath(); c.moveTo(...p.arriba); c.lineTo(...p.abajo); c.stroke(); }
        c.restore();
        P.forEach((p, j) => {
          if (!p) return;
          c.beginPath(); c.arc(...p.abajo, 3, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#1e2a3c'; c.lineWidth = 1.2; c.stroke();
          c.beginPath(); c.arc(...p.arriba, selP.has(j) ? 6 : 5, 0, 7); c.fillStyle = selP.has(j) ? '#12b33c' : '#fff'; c.fill(); c.lineWidth = 1.5; c.stroke();
          if (selP.has(j)) { c.fillStyle = '#0d1a36'; c.font = '600 12px system-ui, sans-serif'; c.fillText(`${p.alto.toFixed(1).replace('.', ',')} mm`, p.arriba[0] + 8, p.arriba[1] - 8); }
        });
      }
    };
    v3?.visor.alDibujar(dibujar3D);
    v3?.visor.alAgarrar((px, py, e) => {
      if (!conCaja) return null;
      const modo = modo3D();
      if (modo === 'arriba' && def.caja) {
        const m = mapa3D(); if (!m) return null;
        const hit = tocarPunto(m, px, py);
        if (hit < 0) {
          // arrastrar en vacío elige los puntos de adentro (como en el dibujo); para mover la vista, clic derecho
          rect = [px, py, px, py]; rect.en = '3d'; if (!e.shiftKey) sel.clear(); v3.visor.pedir();
          return { mover(x, y) { rect[2] = x; rect[3] = y; v3.visor.pedir(); }, soltar() { elegirEnRect(m, rect); rect = null; vista(); } };
        }
        if (e.shiftKey) { sel.has(hit) ? sel.delete(hit) : sel.add(hit); vista(); return { mover() {}, soltar() {} }; }
        if (!sel.has(hit)) { sel.clear(); sel.add(hit); }
        const mover = arrastrarPuntos(m, px, py);
        return { mover, soltar: terminarArrastre };
      }
      if (modo === 'costado' && def.perfil) {
        const P = puntosPerfil(); let hit = -1, dmin = 10;
        P.forEach((p, j) => { if (p) { const d = Math.hypot(p.arriba[0] - px, p.arriba[1] - py); if (d < dmin) { dmin = d; hit = j; } } });
        if (hit < 0) return null;
        if (e.shiftKey) { selP.has(hit) ? selP.delete(hit) : selP.add(hit); v3.visor.pedir(); return { mover() {}, soltar() {} }; }
        if (!selP.has(hit)) { selP.clear(); selP.add(hit); }
        // mm por píxel en la vertical de la pantalla, y el alto de cada punto elegido al empezar
        const p = P[hit], V = v3.visor, s1 = V.proyectar([p.x, p.y, p.z + 10]), pxMm = Math.max(Math.hypot(s1.x - p.arriba[0], s1.y - p.arriba[1]) / 10, 1e-3);
        const f0 = [...def.perfil.f], alto0 = P.map(q => q?.alto ?? 0);
        return {
          mover(x, y) {
            const dz = (py - y) / pxMm;
            for (const j of selP) if (alto0[j] > 0.15) def.perfil.f[j] = Math.max(f0[j] * (alto0[j] + dz) / alto0[j], 0);
            vistaPronto();
          },
          soltar: () => { clearTimeout(tVista); tVista = null; vista(); },
        };
      }
      return null;
    });
    let t = null;
    caja.querySelectorAll('[data-campo]').forEach(inp => inp.oninput = inp.onchange = () => {
      const c = campos[+inp.dataset.campo];
      if (c.opciones) ponerRuta(def, c.ruta, inp.value);
      else { const v = parseFloat(inp.value); if (!Number.isFinite(v)) return; ponerRuta(def, c.ruta, c.pct ? Math.min(Math.max(v, c.min), c.max) / 100 : Math.min(Math.max(v, c.min), c.max)); }
      clearTimeout(t); t = setTimeout(vista, 120);
    });
    caja.querySelector('#ed-cancelar').onclick = cerrarVentana;
    // Guardar como nuevo (id nuevo, el de origen queda igual) o Sobrescribir (mismo id: los diseños que lo usan
    // cambian al abrirse). Sobrescribir uno del programa lo guarda en la biblioteca compartida con su mismo id.
    caja.querySelector('#ed-nuevo').onclick = () => {
      const nombre = caja.querySelector('#ed-nombre').value.trim();
      if (origen && (!nombre || nombre === origen.nombre)) {
        alert(`Para guardarlo como elemento nuevo póngale otro nombre (distinto de "${origen.nombre}").`);
        caja.querySelector('#ed-nombre').focus(); caja.querySelector('#ed-nombre').select(); return;
      }
      guardarDef(null);
    };
    caja.querySelector('#ed-sobrescribir')?.addEventListener('click', () => {
      if (!confirm(`¿Sobrescribir "${origen.nombre}" con esta forma?\n\nLos diseños que ya lo usan toman la forma nueva al abrirse.${origen.programa ? ' Se puede volver al original desde su tarjeta.' : ''}`)) return;
      guardarDef(origen.id);
    });
    const guardarDef = id => {
      def.nombre = caja.querySelector('#ed-nombre').value.trim() || origen?.nombre || 'Elemento sin nombre';
      def.categoria = caja.querySelector('#ed-cat').value;
      // caja sin cambios: no se guarda; con cambios, redondeada (no hace falta más precisión)
      if (def.caja) {
        if (def.caja.d.every(d => !d[0] && !d[1])) delete def.caja;
        else { const r = v => Math.round(v * 1e5) / 1e5; def.caja = { ...def.caja, u0: r(def.caja.u0), u1: r(def.caja.u1), v0: r(def.caja.v0), v1: r(def.caja.v1), d: def.caja.d.map(d => d.map(r)) }; }
      }
      if (def.perfil) {
        if (def.perfil.f.every(f => Math.abs(f - 1) < 1e-3)) delete def.perfil;
        else def.perfil = { u0: Math.round(def.perfil.u0 * 1e5) / 1e5, u1: Math.round(def.perfil.u1 * 1e5) / 1e5, f: def.perfil.f.map(f => Math.round(f * 1000) / 1000) };
      }
      def.id = id ?? 'propio_' + def.nombre.normalize('NFD').replace(/[^\w]+/g, '_').toLowerCase().slice(0, 30) + '_' + Date.now().toString(36);
      const d = ctx.datos(), otros = (d.elementos ?? []).filter(e => e.id !== def.id);
      ctx.guardar({ ...d, elementos: [...otros, def] });
      cerrarVentana(); pintar();
    };
    vista();
    caja.querySelector('#ed-nombre').focus();
  }

  pintar();
  return {
    // llegó la cuenta de uso: se vuelve a ordenar, salvo con un editor abierto (al cerrarlo se pinta solo)
    refrescar() {
      if (cuerpo.querySelector('#editorElemento')?.childElementCount) return;
      const b = document.activeElement?.id === 'buscarElemento' ? document.activeElement.selectionStart : null;
      pintar();
      if (b != null) { const x = cuerpo.querySelector('#buscarElemento'); x?.focus(); x?.setSelectionRange(b, b); }
    },
  };
}
