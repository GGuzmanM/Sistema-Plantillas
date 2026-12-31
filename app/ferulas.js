// Pantalla de Lima Blue Férulas (2026-12-26): del escaneo al STL, editable en 3D. El mismo flujo para todas las zonas.
// El cálculo está en motor/ferula.js (rostro y lo común) y motor/miembro.js (pierna, pie, antebrazo y mano). Nada sale de esta PC: el escaneo se lee en el navegador y el diseño se guarda
// en el archivo que elige el usuario (lleva el escaneo adentro, así que es un archivo de paciente).
import { crearVisor, crearCubo } from './visor.js';
import { leerSTL } from '../motor/escaneo.js';
import { GUIAS, GUIAS_EXTRA, FORMAS, AGUJEROS, limpiarEscaneo, enderezar, normales, tocarMalla, crearSuperficie, formaPartida, construir, cobertura, enLesion, formaBase, guardarForma, voltear, lineas, curva, contorno, revisar, aSTL, lugarAgujero } from '../motor/ferula.js';
import { ZONAS, caraDe, enderezarMiembro, crearMiembro } from '../motor/miembro.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = v => v.toFixed(1).replace('.', ','), PASOS = ['Zona y escaneo', 'Puntos guía', 'Lesión', 'Forma', 'Espesor', 'Cinta', 'Revisar y exportar'];
const PIEL = [.87, .74, .66], FERULA = [.42, .47, .52], ZONA = [.93, .45, .2], copia = o => JSON.parse(JSON.stringify(o));
const aB64 = a => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;

// qué buscar en cada punto guía (acompaña a la imagen de referencia)
const DONDE = { nariz: 'Lo más saliente de la nariz.', entrecejo: 'La parte más hundida, entre los dos ojos.', ojoDer: 'Al medio del párpado. De frente, queda a su izquierda.', ojoIzq: 'Al medio del párpado. De frente, queda a su derecha.', menton: 'El centro del mentón, en su parte más saliente.',
  sien: 'Al costado de la frente, a la altura de la ceja.', pomulo: 'Lo más saliente de la mejilla, debajo del ojo.', oreja: 'Sobre la mejilla, justo antes de que empiece la oreja.' };
// lo que cambia de una zona a otra; el resto de la pantalla es igual
const TODAS = {
  rostro: { nombre: 'Rostro', nota: 'Nariz, pómulo y frente', ver: 'Rostro', del: 'del rostro', el: 'el rostro', trae: 'con la frente, los pómulos y el mentón', guias: GUIAS, extra: GUIAS_EXTRA, formas: FORMAS, inicial: 'abierta', cintas: [15, 20, 25], cinta: 15, pared: 2, esp: [1.5, 4], abraza: ['Largo de los lados, desde la nariz', 60, 100, 'mm'] },
  ...Object.fromEntries(Object.entries({ pierna: ['de la pierna', 'la pierna', 'desde la rodilla hasta el tobillo'], pie: ['del pie', 'el pie', 'con la pierna, el talón y, si se puede, la planta'], antebrazo: ['del antebrazo', 'el antebrazo', 'desde el codo hasta la muñeca'], mano: ['de la mano', 'la mano', 'con parte del antebrazo y la palma abierta'] }).map(([k, [del, el, trae]]) => {
    const Z = ZONAS[k], pierna = k === 'pierna' || k === 'pie';
    return [k, { nombre: Z.nombre, nota: Z.nota, ver: 'Piel', del, el, trae, guias: Z.guias.map(([g, n]) => [g, n]), extra: [], formas: Z.formas, inicial: Object.keys(Z.formas)[0], cintas: pierna ? [20, 25, 40] : [15, 20, 25], cinta: 25, pared: 3, esp: [2, 6], abraza: ['Cuánto abraza', 100, 260, '°'] }];
  })) };
for (const [k, Z] of Object.entries(ZONAS)) for (const [g, , q] of Z.guias) DONDE[k + '-' + g] = q;
// imagen de referencia: el rostro real que está solo en esta PC (escaneos/ no va a GitHub) o, si no está, el inventado
const GUIA = {};
const buscarGuia = async (real, zona) => { const c = zona === 'rostro' ? '' : zona + '/'; for (const r of [...(real ? ['../escaneos/ferulas/guia/' + c] : []), './imagenes/guia-ferula/' + c]) { const u = new URL(r, import.meta.url).href; try { const x = await fetch(u + 'guia.json'); if (x.ok) return { u, p: await x.json() }; } catch { /* se prueba la otra */ } } return null; };

export function iniciarFerulas(raiz, { guiaReal = true, zona = 'rostro' } = {}) {
  raiz.innerHTML = `<div class="f-cab">
      <details class="cambia-modulo"><summary class="marca" title="Cambiar entre Plantillas y Férulas">limablue férulas</summary><div>
        <a href="${new URL('./index.html', import.meta.url).href}"><b>Lima Blue Plantillas</b>Fresadas en EVA o impresas</a><span aria-current="page"><b>Lima Blue Férulas</b>Está aquí</span></div></details>
      <input type="text" id="fNombre" maxlength="80" placeholder="Nombre del diseño" aria-label="Nombre del diseño">
      <span class="hueco"></span>
      <button class="f-b" id="fDes" title="Deshacer (Ctrl+Z)" disabled>Deshacer</button><button class="f-b" id="fReh" title="Rehacer (Ctrl+Y)" disabled>Rehacer</button>
      <button class="f-b" id="fAbrir">Abrir diseño</button><button class="f-b" id="fGuardar" disabled>Guardar diseño</button></div>
    <nav class="f-pasos" aria-label="Pasos"></nav>
    <div class="f-visor"><canvas class="principal" aria-label="Escaneo y férula en 3D"></canvas><svg aria-hidden="true"></svg><canvas class="cubo"></canvas>
      <div class="f-barra"><div>${[['delante', 'Frente'], ['atras', 'Atrás'], ['lado', 'Lado derecho'], ['izquierda', 'Lado izquierdo'], ['arriba', 'Arriba']].map(([v, n]) => `<button data-vista="${v}">${n}</button>`).join('')}</div>
        <div><button data-ver="rostro" aria-pressed="true">Rostro</button><button data-ver="ferula" aria-pressed="true">Férula</button></div><div id="fVarios" hidden><button data-op="espejo" aria-pressed="false" title="Lo que mueve de un lado se mueve igual del otro, sin igualar la forma">Mover en espejo</button><button data-op="varios" aria-pressed="false" title="También con Ctrl + clic, o Ctrl y arrastrar un recuadro">Elegir varios</button></div></div>
      <div class="f-ayuda" role="status"></div>
      <div class="f-vacio"><h1>Nueva férula</h1><p>Elija la zona a la derecha y abra el escaneo en STL, o arrástrelo aquí. Se queda en esta computadora.</p><button class="f-b prin" data-op="abrirEscaneo">Abrir escaneo</button></div>
      <div class="f-calc" hidden>Calculando…</div></div>
    <aside class="f-panel" style="background:none;border:0"></aside><input type="file" id="fArchivo" hidden>`;
  const $ = s => raiz.querySelector(s), svg = $('svg'), panel = $('.f-panel'), lienzo = $('canvas.principal');
  const vis = crearVisor(lienzo); crearCubo($('.cubo'), vis);
  // E = lo que se guarda y se deshace; lo demás se vuelve a calcular
  const nuevo = zona => ({ zona, guias: {}, auto: true, holgura: 1, lesion: null, d: null });
  let E = nuevo(Object.hasOwn(TODAS, zona) ? zona : 'rostro'), crudo = null, rostro = null, S = null, M = null, inf = null, paso = 0, guia = TODAS[E.zona].guias[0][0], sel = null, varios = false, enEspejo = false, recuadro = null, hist = [], fut = [], sucio = false, arrastra = false;
  const ver = { rostro: true, ferula: true }, Z = () => TODAS[E.zona], completas = () => Z().guias.every(([k]) => E.guias[k]);

  // ---- 3D ----
  const color = (n, c) => { const a = new Float32Array(3 * n); for (let i = 0; i < a.length; i += 3) a.set(c, i); return a; };
  let mRostro = null, mFer = null;
  function pintar3D() {
    const l = [];
    if (paso < 2 && crudo) l.push(crudo.malla); else if (mRostro && ver.rostro) l.push(mRostro);
    if (mFer && ver.ferula && paso >= 2) l.push(paso === 2 ? { ...mFer, alfa: .5 } : mFer);   // en Lesión se ve la zona a través de la férula
    vis.poner(l);
  }
  // zona lesionada sobre la piel: naranja hasta el radio y cada vez más suave donde la férula vuelve a acercarse
  function pintarZona() {
    if (!rostro) return; const V = rostro.V, n = V.length / 3, L = E.lesion, col = color(n, PIEL), col2 = color(n, ZONA), marca = new Float32Array(n);
    if (L) for (let i = 0; i < n; i++) { const x = V[3 * i], y = V[3 * i + 1], z = V[3 * i + 2], w = enLesion(L, x, y, z); if (!w) continue; marca[i] = Math.max(0, Math.min(1, .5 + (L.radio - Math.hypot(x - L.p[0], y - L.p[1], z - L.p[2])) / 12)); for (let k = 0; k < 3; k++) col[3 * i + k] += (ZONA[k] - PIEL[k]) * .5 * w; }
    mRostro = { pos: V, nor: rostro.N, idx: rostro.F, col, col2, marca };
  }
  // la férula se tiñe donde de verdad quedó más separada por la lesión
  function tenir(M, m) {
    const L = E.lesion; if (!L || !S) return m;
    for (let i = 0; i < M.V.length; i += 3) {
      const x = M.V[i], y = M.V[i + 1], z = M.V[i + 2], w = enLesion(L, x, y, z); if (!w) continue; const [t, s] = S.polar([x, y, z]), g = S.separacion(t, s);
      const f = g === g ? w * Math.max(0, Math.min(1, (g - E.holgura) / L.extra)) : 0; for (let k = 0; k < 3; k++) m.col[i + k] += (ZONA[k] - FERULA[k]) * f;
    }
    return m;
  }
  // opciones que se conservan al volver a armar la forma de partida
  const opc = () => ({ cinta: E.d.cinta, esp: E.d.esp, simetrica: E.d.simetrica, ...(E.d.brazoMano ? { brazo: E.d.brazo } : {}), ...(E.d.ladoMano ? { lado: E.d.lado } : {}), ...(E.d.agujero ? { agujero: E.d.agujero } : {}) });
  const partida = (forma, o) => { const d = formaPartida(S, forma, o); if (o.brazo) d.brazoMano = true; if (o.lado) { d.lado = o.lado; d.ladoMano = true; } return d; };
  // ---- biblioteca de formas ----
  // Las propias quedan en este navegador; el archivo .formas sirve de copia y para llevarlas a otra PC. No llevan nada del escaneo.
  const CLAVE = 'ferulas.formas', num = (...v) => v.every(x => typeof x === 'number' && Number.isFinite(x)), ptos = (l, n) => Array.isArray(l) && l.length >= n && l.length < 200 && l.every(p => Array.isArray(p) && p.length === 2 && num(...p));
  const agujeroVale = a => a && typeof a === 'object' && (a.tipo === undefined || Object.hasOwn(AGUJEROS, a.tipo)) && (a.diam === undefined || (num(a.diam) && a.diam >= 3 && a.diam <= 12));
  const vale = F => F && typeof F === 'object' && typeof F.id === 'string' && typeof F.nombre === 'string' && TODAS[F.zona ?? 'rostro']?.cintas.includes(F.cinta) && F.de && num(F.brazo, F.arriba, F.abajo, F.de.uf) && (F.zona ? F.zona !== 'rostro' && (F.cara === 1 || F.cara === -1) && F.de.uf > 5 && Array.isArray(F.de.marcas) && F.de.marcas.length === (ZONAS[F.zona].curva ? 3 : 2) && num(...F.de.marcas) && F.de.marcas.every((m, i, l) => !i || m > l[i - 1] + 5) : num(F.de.o, F.de.e, F.de.k) && F.de.o > 5 && F.de.e > 5 && F.de.k > .3 && F.de.uf > F.de.o + 5) && ptos(F.der, 5) && ptos(F.izq, 5) && (F.ojos === null || (ptos(F.ojos?.der, 5) && ptos(F.ojos?.izq, 5))) && Array.isArray(F.ranuras) && F.ranuras.length < 30 && F.ranuras.every(r => r && num(r.u, r.z) && agujeroVale(r)) && (F.agujero === undefined || agujeroVale(F.agujero));
  let mias = (() => { try { const l = JSON.parse(localStorage.getItem(CLAVE) ?? '[]'); return Array.isArray(l) ? l.filter(vale) : []; } catch { return []; } })(), nombrando = false; const deAqui = () => mias.filter(m => (m.zona ?? 'rostro') === E.zona);
  const guardarMias = l => { try { localStorage.setItem(CLAVE, JSON.stringify(l)); mias = l; error = ''; return true; } catch { error = 'El navegador no dejó guardar la forma. Use Guardar diseño para no perderla.'; return false; } };
  // dibujo de cada forma con las medidas de este rostro (sin ensanchar: es el modelo)
  let dibS = null, dib = new Map();
  function dibujo(clave, forma) {
    if (dibS !== S) { dibS = S; dib = new Map(); } if (dib.has(clave)) return dib.get(clave);
    let h = ''; try { const s = S.deCara?.(caraDe(E.zona, forma)) ?? S, d = formaBase(s, forma, { cinta: forma.cinta ?? Z().cinta }), a = S.zona ? S.z1 - S.z0 : 0; h = `<svg viewBox="${S.zona ? `${-a * .7} ${-S.z1} ${a * 1.4} ${a}` : '-108 -92 216 132'}" aria-hidden="true"><path fill-rule="evenodd" d="${lineas(s, d).map(l => 'M' + l.c.filter((_, i) => i % 6 === 0).map(([u, z]) => `${u.toFixed(1)} ${(-z).toFixed(1)}`).join('L') + 'Z').join('')}"/></svg>`; } catch (e) { console.error(e); }
    dib.set(clave, h); return h;
  }
  const esForma = clave => typeof E.d.forma === 'object' ? E.d.forma.id === clave : E.d.forma === clave;
  function biblioteca() {
    const carta = (clave, forma, n, q) => `<button class="f-op f-carta" data-forma="${esc(clave)}" aria-pressed="${esForma(clave)}">${dibujo(clave, forma)}<b>${esc(n)}</b>${esc(q)}</button>`;
    const suelta = typeof E.d.forma === 'object' && !mias.some(m => m.id === E.d.forma.id) ? E.d.forma : null;   // vino dentro de un diseño de otra PC
    const mias = deAqui(); return `<div class="f-cartas">${Object.entries(Z().formas).map(([k, [n, q]]) => carta(k, k, n, q)).join('')}</div>
      <h3>Mis formas</h3>${mias.length || suelta ? `<div class="f-cartas">${mias.map(m => carta(m.id, m, m.nombre, `Cinta de ${m.cinta} mm`)).join('')}${suelta ? carta(suelta.id, suelta, suelta.nombre, 'Solo en este diseño') : ''}</div>` : '<p>Cambie el borde a su gusto y guárdelo aquí para empezar con esa forma en otros pacientes.</p>'}
      ${nombrando ? `<div class="f-nombre"><label for="fForma">Nombre de la forma (sin datos del paciente)</label><input type="text" id="fForma" maxlength="40" placeholder="Ej.: Abierta baja"><div><button class="f-b" data-op="noForma">Cancelar</button><button class="f-b prin" data-op="siForma">Guardar</button></div></div>` : '<button class="f-b" data-op="nuevaForma">Guardar esta forma</button>'}
      <div class="f-fila">${mias.some(m => esForma(m.id)) ? '<button data-op="borrarForma">Eliminar la elegida</button>' : ''}${mias.length ? '<button data-op="sacarFormas">Guardar copia</button>' : ''}<button data-op="traerFormas">Traer copia</button></div>`;
  }
  function siForma() {
    const n = panel.querySelector('#fForma').value.trim(); if (!n) return panel.querySelector('#fForma').focus();
    if (mias.some(m => m.nombre.toLowerCase() === n.toLowerCase())) { error = `Ya hay una forma llamada ${n}. Use otro nombre.`; pintarPanel(); panel.querySelector('#fForma').value = n; return; }
    const F = guardarForma(S, E.d, n, 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)); if (!guardarMias([...mias, F])) return pintarPanel();
    nombrando = false; cambiar(() => { E.d.forma = F; delete E.d.tocada; E.d.ampliada = false; if (!F.simetrica) { E.d.lado = 'der'; delete E.d.ladoMano; } }); pintarPanel();
  }
  async function traerFormas(f) {
    try { const j = JSON.parse(await f.text()), l = Array.isArray(j?.formas) ? j.formas.filter(vale) : []; if (!l.length) throw 0; const n = l.filter(x => !mias.some(m => m.id === x.id)); if (n.length) guardarMias([...mias, ...n]); const otras = n.filter(x => (x.zona ?? 'rostro') !== E.zona).length; ayuda(n.length ? `Se agregaron ${n.length} formas${otras ? ` (${otras} de otras zonas)` : ''}.` : 'Esas formas ya estaban.'); const t = $('.f-ayuda').textContent; pintarPanel(); return ayuda(t); }
    catch { error = 'Ese archivo no es una copia de formas de Lima Blue Férulas.'; }
    pintarPanel();
  }
  // ---- agujeros ---- sin nada elegido se cambian todos y queda como el de este diseño; con algunos elegidos, solo esos (y su par)
  const tocados = () => { const n = new Set(); if (sel) for (const a of asas()) if (a.g === 'ranura' && elegida(a)) { n.add(a.i); if (E.d.simetrica) n.add(espejo(a).i); } return n.size ? n : null; };
  const igual = f => { const n = tocados(), v = new Set(E.d.ranuras.filter((_, i) => !n || n.has(i)).map(f)); return v.size === 1 ? [...v][0] : null; };
  function ponerAgujero(tipo, diam) {
    const d = E.d, n = tocados(), g = tipo === 'circulo' ? { tipo, diam } : { tipo }; d.ranuras = d.ranuras.map((r, i) => !n || n.has(i) ? { u: r.u, z: r.z, ...g } : r);
    if (n && n.size < d.ranuras.length) { d.tocada = true; } else d.agujero = g;
  }
  // con la lesión marcada del otro lado del miembro, se empieza con un modelo que vaya por ese lado
  const inicial = () => !S?.zona || S.cara === caraDe(E.zona, Z().inicial) ? Z().inicial : Object.keys(Z().formas).find(k => Z().formas[k][2] === S.cara);
  let previa = null;   // [superficie, forma]: ensanchar toma tiempo y la superficie cambia con cada lesión
  const dAct = () => E.d ?? (!S ? null : (previa?.[0] === S ? previa : previa = [S, partida(inicial(), { cinta: Z().cinta, esp: Z().pared })])[1]);   // antes del paso Forma se muestra la de partida
  const conMalla = m => ({ pos: m.V, nor: normales(m.V, m.F), idx: m.F, col: color(m.V.length / 3, FERULA) });
  function rehacer3D(fina = false) { if (!S) return; M = construir(S, dAct(), fina); mFer = tenir(M, conMalla(M)); pintar3D(); }
  const cajaDe = V => { const c = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < V.length; i++) { c[i % 3] = Math.min(c[i % 3], V[i]); c[3 + i % 3] = Math.max(c[3 + i % 3], V[i]); } return c; };
  const cajaMiembro = () => { const l = []; for (let t = -100; t <= 100; t += 20) for (let i = 0; i <= 12; i++) l.push(...S.sup(t * Math.PI / 180, S.z0 + (S.z1 - S.z0) * i / 12).p); const c = cajaDe(l), h = c[5] - c[2]; c[5] += h * .2; c[2] -= h * .06; return c; };   // aire arriba: los botones no tapan los puntos
  const encuadre = () => paso >= 2 && S?.zona ? vis.encuadrar(cajaMiembro()) : paso < 2 || !rostro ? crudo && vis.encuadrar(E.guias.nariz ? E.guias.nariz.flatMap(v => v - 62).concat(E.guias.nariz.map(v => v + 62)) : cajaDe(crudo.V)) : vis.encuadrar([-85, -105, -45, 85, 5, 85]);

  // asas = puntos que se arrastran en este paso
  const asas = () => {
    const d = E.d, l = []; if (!S || !d) return l;
    if (paso === 3) {
      l.push({ g: 'arriba', u: 0, z: d.arriba }, { g: 'abajo', u: 0, z: d.abajo });
      for (const g of ['der', 'izq']) { d[g].forEach(([u, z], i) => l.push({ g, i, u, z })); d.ojos?.[g].forEach(([u, z], i) => l.push({ g: 'ojo-' + g, i, u, z })); }
    }
    if (paso === 5) d.ranuras.forEach(({ u, z }, i) => l.push({ g: 'ranura', i, u, z }));
    const { dir } = vis.ejes();
    return l.map(a => { const q = S.enUZ(a.u, a.z), p = q.p.map((v, e) => v + q.n[e] * d.esp); return { ...a, ...vis.proyectar(p), frente: q.n[0] * dir[0] + q.n[1] * dir[1] + q.n[2] * dir[2] > .08 }; });
  };
  // sel = lista de puntos elegidos, o null
  const mismo = (a, b) => a && b && a.g === b.g && a.i === b.i, elegida = a => !!sel?.some(b => mismo(a, b));
  function pintarAsas() {
    let h = '';
    const cx = E.guias.nariz && paso === 1 ? vis.proyectar(E.guias.nariz)?.x ?? 0 : 0;
    const pt = (p, n, act) => { const q = vis.proyectar(p), izq = q && q.x < cx - 8; return q ? `<circle cx="${q.x}" cy="${q.y}" r="${act ? 8 : 6}" fill="${act ? '#d64a1f' : '#0a6b62'}" stroke="#fff" stroke-width="2"/><text text-anchor="${izq ? 'end' : 'start'}" x="${q.x + (izq ? -11 : 11)}" y="${q.y + 4}" font-size="12.5" font-weight="600" fill="#202327" stroke="#fff" stroke-width="3" paint-order="stroke">${n}</text>` : ''; };
    if (paso === 1) for (const [k, n] of [...Z().guias, ...Z().extra]) if (E.guias[k]) h += pt(E.guias[k], n.split(' (')[0].replace(' del paciente', '').replace('Centro del ojo', 'Ojo'), k === guia);
    if (paso === 2 && E.lesion) h += pt(E.lesion.p, 'Lesión', true);
    const todas = ver.ferula ? asas() : [], gem = gemelos(todas);
    for (const a of todas) if (a.frente) { const si = elegida(a), ge = !si && gem.some(b => mismo(a, b)); h += `<circle cx="${a.x}" cy="${a.y}" r="${si ? 8 : ge ? 7 : 6}" fill="${si ? '#d64a1f' : '#fff'}" stroke="${si ? '#fff' : ge ? '#d64a1f' : '#0a6b62'}" stroke-width="2.5"/>`; }
    if (recuadro) { const [a, b, c, d] = recuadro; h += `<rect x="${Math.min(a, c)}" y="${Math.min(b, d)}" width="${Math.abs(c - a)}" height="${Math.abs(d - b)}" fill="#0a6b62" fill-opacity=".12" stroke="#0a6b62" stroke-width="1.5" stroke-dasharray="5 4"/>`; }
    svg.innerHTML = h;
  }
  vis.alDibujar(pintarAsas);

  // ---- cambios ----
  const foto = () => JSON.stringify(E);
  function anotar(antes) { if (antes === foto()) return; hist.push(antes); if (hist.length > 80) hist.shift(); fut = []; sucio = true; inf = null; botones(); }
  function cambiar(f) { const a = foto(); f(); anotar(a); }
  function volver(de, a) { if (!de.length || ocupado) return; error = ''; a.push(foto()); E = JSON.parse(de.pop()); sel = null; inf = null; sucio = true; recalcular(); }
  const botones = () => { $('#fDes').disabled = !hist.length; $('#fReh').disabled = !fut.length; $('#fGuardar').disabled = !crudo; };
  // calcula después de que el navegador muestre "Calculando…"
  let ocupado = false;
  function calcular(f) { if (ocupado) return; ocupado = true; $('.f-calc').hidden = false; setTimeout(() => { try { f(); } catch (e) { console.error(e); avisar(e.message); if (!S) paso = Math.min(paso, 1); } ocupado = false; $('.f-calc').hidden = true; pintar(); }, 40); }
  let error = ''; const avisar = m => { error = m; };
  let claveS = '', claveG = '';
  function armarSuperficie() {
    E.auto ??= true; const miembro = E.zona !== 'rostro', clave = () => JSON.stringify([E.guias, E.auto, E.holgura, E.lesion, miembro && E.d ? caraDe(E.zona, E.d.forma) : 0]), c = clave(), cg = JSON.stringify([E.guias, E.auto, E.lesion]); if (S && c === claveS) return;
    S = null; mFer = null; claveS = '';   // si algo falla no queda la superficie anterior con datos nuevos
    rostro = miembro ? enderezarMiembro(crudo, E.zona, E.guias) : enderezar(crudo, E.guias, E.auto);
    if (rostro.cruzados) [E.guias.ojoDer, E.guias.ojoIzq] = [E.guias.ojoIzq, E.guias.ojoDer];   // se marcaron al revés: se corrige el nombre
    pintarZona();
    // copia: S.lesion guarda con qué se calculó
    if (miembro) {
      let cara = caraDe(E.zona, E.d?.forma ?? Z().inicial); const o = { holgura: E.holgura, lesion: copia(E.lesion) }, s = crearMiembro(rostro, { ...o, cara });
      const otra = !E.d && E.lesion && Math.abs(s.polar(E.lesion.p)[0]) > Math.PI / 2 && Object.values(Z().formas).some(f => f[2] === -cara); S = otra ? crearMiembro(rostro, { ...o, cara: -cara }) : s;
    } else S = crearSuperficie(rostro, copia(E));
    claveS = clave();
    // si cambiaron los puntos o la lesión y nadie movió el borde a mano, la forma de partida se vuelve a acomodar
    if (E.d && !E.d.tocada && claveG && claveG !== cg) E.d = partida(E.d.forma, opc()); else if (E.d) aLimite(E.d);
    claveG = JSON.stringify([E.guias, E.auto, E.lesion]);
  }
  // al mover los puntos guía la superficie puede quedar más corta: el diseño no se sale de ella
  function aLimite(d) {
    const z = v => Math.max(S.z0 + 3, Math.min(S.z1 - 3, v)), u = v => Math.max(4 - S.uMax, Math.min(S.uMax - 4, v)), l = P => P.map(([a, b]) => [u(a), z(b)]);
    d.arriba = z(d.arriba); d.abajo = z(d.abajo); d.der = l(d.der); d.izq = l(d.izq); if (d.ojos) d.ojos = { der: l(d.ojos.der), izq: l(d.ojos.izq) }; d.ranuras = d.ranuras.map(r => ({ ...r, u: u(r.u), z: z(r.z) }));
  }
  // rehace todo lo que depende de E (deshacer, abrir, mover un regulador)
  function recalcular() {
    if (!crudo || !completas()) { S = null; rostro = null; mFer = null; paso = Math.min(paso, 1); return pintar(); }
    calcular(() => { armarSuperficie(); pintarZona(); rehacer3D(paso === 6); if (paso === 6) inf = revisar(S, M); });
  }
  function ir(n) {
    error = '';
    if (n >= 2 && !crudo) return;
    if (n >= 2 && !completas()) return;
    const antes = paso; sel = null; varios = false;
    calcular(() => {
      if (n >= 2) armarSuperficie();
      if (n >= 3 && !E.d) { E.d = partida(inicial(), { cinta: Z().cinta, esp: Z().pared }); sucio = true; }
      paso = n; if (n >= 2) rehacer3D(n === 6);
      if (n === 6) inf = revisar(S, M);
      if ((antes < 2) !== (n < 2)) { encuadre(); mirar(); }
    });
  }
  const mirar = () => vis.vista(paso >= 2 && S?.zona && S.cara < 0 ? 'atras' : 'delante');
  function ponerZona(z) {
    if (z === E.zona || !TODAS[z] || ocupado) return; const hay = Object.keys(E.guias).length || E.d; if (hay && !confirm('Al cambiar de zona se borran los puntos y la forma de este diseño. El escaneo se queda. ¿Seguir?')) return;
    E = nuevo(z); limpio(); sucio = !!(crudo && hay); traerGuia(); encuadre(); pintar();
  }
  // todo lo que depende del escaneo o de la zona empieza de cero
  function limpio() { rostro = S = M = mFer = mRostro = inf = sel = null; claveS = claveG = error = ''; hist = []; fut = []; varios = enEspejo = nombrando = false; guia = Z().guias[0][0]; }

  // ---- archivos ----
  const input = $('#fArchivo'); let alElegir = null;
  function elegir(tipos, f) { input.accept = tipos; input.value = ''; alElegir = f; input.click(); }
  input.onchange = () => input.files[0] && alElegir?.(input.files[0]);
  const perder = () => !sucio || confirm('Hay cambios sin guardar en este diseño. ¿Seguir sin guardarlos?');
  const ponerCrudo = m => { const V = m.V; crudo = { ...m, malla: { pos: V, nor: normales(V, m.F), idx: m.F, col: color(V.length / 3, PIEL) } }; };
  function abrirEscaneo(a) {
    if (ocupado || !perder()) return;
    calcular0(async () => {
      const m = limpiarEscaneo(leerSTL(await a.arrayBuffer()));
      ponerCrudo(m); E = nuevo(E.zona); limpio(); $('#fNombre').value = ''; sucio = false; paso = 1; encuadre(); mirar();
    }, 'No se pudo leer el escaneo: ');
  }
  async function calcular0(f, pre) { ocupado = true; $('.f-calc').hidden = false; error = ''; try { await f(); } catch (e) { console.error(e); error = pre + e.message; } ocupado = false; $('.f-calc').hidden = true; pintar(); }
  // un archivo dañado no debe reemplazar lo que está en pantalla
  function disenoVale(x) {
    const Zx = Object.hasOwn(TODAS, x.zona) && TODAS[x.zona], p3 = p => Array.isArray(p) && p.length === 3 && num(...p), d = x.d; if (!Zx || !x.guias || typeof x.guias !== 'object' || !num(x.holgura) || x.holgura < .3 || x.holgura > 5) return false;
    if (!Object.values(x.guias).every(p3) || !(x.lesion === null || x.lesion === undefined || (p3(x.lesion.p) && num(x.lesion.radio, x.lesion.extra)))) return false; x.lesion ??= null; x.d ??= null; if (!d) return true;
    return (typeof d.forma === 'string' ? Object.hasOwn(Zx.formas, d.forma) : vale(d.forma) && (d.forma.zona ?? 'rostro') === x.zona) && num(d.esp, d.cinta, d.brazo, d.arriba, d.abajo) && d.esp >= 1 && d.esp <= 8 && Zx.cintas.includes(d.cinta) && ptos(d.der, 5) && ptos(d.izq, 5) && (!d.ojos || (ptos(d.ojos.der, 5) && ptos(d.ojos.izq, 5))) && Array.isArray(d.ranuras) && d.ranuras.length < 60 && d.ranuras.every(r => r && num(r.u, r.z) && agujeroVale(r)) && (d.agujero === undefined || agujeroVale(d.agujero));
  }
  function abrirDiseno(a) {
    if (ocupado || !perder()) return;
    calcular0(async () => {
      const o = JSON.parse(await a.text()); if (o.programa !== 'lima-blue-ferulas' || !o.escaneo) throw new Error('el archivo no es un diseño de férula.');
      const x = { zona: 'rostro', auto: true, ...o.diseno }; if (!disenoVale(x)) throw new Error('el diseño está dañado o es de una versión más nueva.');
      const V = new Float32Array(deB64(o.escaneo.V)), F = new Uint32Array(deB64(o.escaneo.F)); if (F.length < 300 || F.length % 3 || V.length % 3 || !V.every(Number.isFinite) || F.some(i => i >= V.length / 3)) throw new Error('el escaneo que trae está dañado.');
      ponerCrudo({ V, F, quitados: +o.escaneo.quitados || 0 });
      E = x; limpio(); $('#fNombre').value = typeof o.nombre === 'string' ? o.nombre : ''; sucio = false; traerGuia();
      const listo = completas(); paso = listo ? (E.d ? 3 : 2) : 1;
      if (listo) try { armarSuperficie(); rehacer3D(); } catch (e) { S = null; paso = 1; throw e; } finally { encuadre(); mirar(); } else { encuadre(); mirar(); }
    }, 'No se pudo abrir: ');
  }
  const nombre = () => ($('#fNombre').value.trim() || (E.zona === 'rostro' ? 'ferula facial' : 'ferula ' + Z().nombre.toLowerCase())).replace(/[\\/:*?"<>|]/g, '-');
  async function guardarComo(datos, archivo, ext, tipo) {
    if (window.showSaveFilePicker) {
      let h; try { h = await showSaveFilePicker({ suggestedName: archivo + ext, types: [{ description: tipo, accept: { 'application/octet-stream': [ext] } }] }); } catch (e) { if (e.name === 'AbortError') return false; h = null; }
      if (h) { const w = await h.createWritable(); await w.write(datos); await w.close(); return true; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([datos])); a.download = archivo + ext; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true;
  }
  async function guardarDiseno() {
    if (!crudo) return;
    try { if (await guardarComo(JSON.stringify({ programa: 'lima-blue-ferulas', version: 1, nombre: $('#fNombre').value.trim(), diseno: E, escaneo: { V: aB64(crudo.V), F: aB64(crudo.F), quitados: crudo.quitados } }), nombre(), '.ferula', 'Diseño de férula')) { sucio = false; ayuda('Diseño guardado.'); } }
    catch (e) { ayuda('No se pudo guardar: ' + e.message); }
  }
  async function exportar() {
    if (!inf || inf.graves.length) return;
    try { if (await guardarComo(aSTL(M), nombre(), '.stl', 'Modelo 3D')) ayuda('STL exportado.'); } catch (e) { ayuda('No se pudo exportar: ' + e.message); }
  }

  // ---- ratón en el 3D ----
  vis.alClic((x, y) => {
    if (ocupado) return;
    if (paso === 1 && crudo) {
      const p = tocarMalla(crudo.V, crudo.F, vis.rayo(x, y)); if (!p) return;
      const primera = E.zona === 'rostro' && !E.guias.nariz; cambiar(() => { E.guias[guia] = p; });
      guia = [...Z().guias, ...(Z().extra.some(([k]) => k === guia) ? Z().extra : [])].find(([k]) => !E.guias[k])?.[0] ?? guia; pintar(); if (primera) encuadre();   // con la nariz marcada, acerca el rostro
    } else if (paso === 2 && rostro) {
      const p = tocarMalla(rostro.V, rostro.F, vis.rayo(x, y)); if (!p) return;
      cambiar(() => { E.lesion = { radio: 12, extra: 3, ...E.lesion, p }; }); recalcular();
    }
  });
  const cercana = (x, y) => asas().filter(a => a.frente && Math.hypot(a.x - x, a.y - y) < 13).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  function mover(a, u, z, par) {
    const d = E.d, si = d.simetrica; z = Math.max(S.z0 + 3, Math.min(S.z1 - 3, z)); u = Math.max(-S.uMax + 4, Math.min(S.uMax - 4, u));
    if (a.g === 'arriba' || a.g === 'abajo') { d[a.g] = z; return; }
    if (a.g === 'ranura') { d.ranuras[a.i] = { ...d.ranuras[a.i], u, z }; if (si && par >= 0) d.ranuras[par] = { ...d.ranuras[a.i], u: -u }; return; }
    const ojo = a.g.startsWith('ojo-'), g = a.g.replace('ojo-', ''), o = g === 'der' ? 'izq' : 'der', L = ojo ? d.ojos : d;
    if (!ojo) u = g === 'der' ? Math.max(2, u) : Math.min(-2, u);   // cada lado se queda en su lado
    L[g][a.i] = [u, z]; if (si) L[o][a.i] = [-u, z];
  }
  let cuadro = 0; const enVivo = () => { if (!cuadro) cuadro = requestAnimationFrame(() => { cuadro = 0; try { rehacer3D(); } catch (e) { console.error(e); } }); };
  // el mismo punto (o ranura) del otro lado; si no tiene, él mismo
  const LADO = { der: 'izq', izq: 'der', 'ojo-der': 'ojo-izq', 'ojo-izq': 'ojo-der' };
  function espejo(a) {
    if (LADO[a.g]) return { g: LADO[a.g], i: a.i, u: -a.u, z: a.z }; if (a.g !== 'ranura') return a;
    const i = E.d.ranuras.findIndex((r, i) => i !== a.i && Math.hypot(r.u + a.u, r.z - a.z) < 1); return i < 0 ? a : { g: 'ranura', i, ...E.d.ranuras[i] };
  }
  // Con "Mover en espejo" y lados distintos: el punto gemelo es el más parecido del otro lado, si ninguno de los dos tiene otro más cerca
  function gemelo(a, l) {
    const cerca = b => { const g = LADO[b.g] ?? b.g; let m = null, d = 20; for (const c of l) if (c.g === g && c.u * b.u < 0) { const k = Math.hypot(c.u + b.u, c.z - b.z); if (k < d) { d = k; m = c; } } return m; };
    if (a.g === 'arriba' || a.g === 'abajo') return null; const c = cerca(a); return c && mismo(cerca(c), a) ? c : null;
  }
  const gemelos = l => !sel || !(E.d?.simetrica || enEspejo) ? [] : l.filter(elegida).map(a => E.d.simetrica ? l.find(b => mismo(b, espejo(a))) : gemelo(a, l)).filter(b => b && !elegida(b));
  // Mueve juntos los puntos elegidos, sin deformar el grupo: si uno llega al límite, se detienen todos. Con "Igual en los dos
  // lados", los del lado contrario al agarrado los mueve su espejo.
  function grupo(a) {
    const si = E.d.simetrica, centro = b => b.g === 'arriba' || b.g === 'abajo', s0 = centro(a) ? 1 : Math.sign(a.u) || 1, l = [];
    const todas = asas();
    for (const b of todas.filter(elegida)) { const c = si && !centro(b) && Math.sign(b.u) !== s0 ? espejo(b) : b; if (!l.some(x => mismo(x, c))) l.push({ ...c, par: c.g === 'ranura' ? E.d.ranuras.findIndex((r, i) => i !== c.i && Math.hypot(r.u + c.u, r.z - c.z) < 1) : -1 }); }
    if (!si && enEspejo) l.push(...gemelos(todas).map(b => ({ ...b, par: -1 })));
    for (const b of l) b.s = !si && enEspejo && !centro(b) && Math.sign(b.u) !== s0 ? -1 : 1;   // del otro lado, a lo ancho va al revés
    let u0 = -Infinity, u1 = Infinity, z0 = -Infinity, z1 = Infinity; const U = S.uMax - 4;
    for (const b of l) { z0 = Math.max(z0, S.z0 + 3 - b.z); z1 = Math.min(z1, S.z1 - 3 - b.z); if (centro(b)) continue; const x = (b.g === 'der' ? 2 : -U) - b.u, y = (b.g === 'izq' ? -2 : U) - b.u; u0 = Math.max(u0, b.s > 0 ? x : -y); u1 = Math.min(u1, b.s > 0 ? y : -x); }
    const en = (v, a, b) => Math.max(Math.min(a, 0), Math.min(Math.max(b, 0), v));
    return (u, z) => { const du = centro(a) ? 0 : en(u, u0, u1), dz = en(z, z0, z1); for (const b of l) mover(b, b.u + b.s * du, b.z + dz, b.par); };
  }
  vis.alAgarrar((x, y, e) => {
    if (ocupado || !ver.ferula || (paso !== 3 && paso !== 5)) return null;
    const a = cercana(x, y), suma = varios || e?.ctrlKey || e?.metaKey;
    if (!a) {
      if (!suma) { if (sel) { sel = null; pintarPanel(); vis.pedir(); } return null; }
      return { mover(px, py) { recuadro = [x, y, px, py]; vis.pedir(); },
        soltar(movio) { const c = recuadro; recuadro = null; if (movio && c) { const d = asas().filter(b => b.frente && !elegida(b) && b.x > Math.min(c[0], c[2]) && b.x < Math.max(c[0], c[2]) && b.y > Math.min(c[1], c[3]) && b.y < Math.max(c[1], c[3])).map(({ g, i }) => ({ g, i })); if (d.length) sel = [...(sel ?? []), ...d]; } else if (varios) sel = null; pintarPanel(); vis.pedir(); } };
    }
    const ya = elegida(a), yo = { g: a.g, i: a.i }; if (!ya) sel = suma ? [...(sel ?? []), yo] : [yo];
    const antes = foto(), llevar = grupo(a), q0 = S.tocar(vis.rayo(x, y)) ?? [a.u, a.z]; pintarPanel(); vis.pedir();
    return { mover(px, py) { const q = S.tocar(vis.rayo(px, py)); if (!q) return; arrastra = true; llevar(q[0] - q0[0], q[1] - q0[1]); E.d.tocada = true; enVivo(); },
      soltar(movio) { arrastra = false; if (movio) anotar(antes); else if (ya) sel = suma ? (sel.length > 1 ? sel.filter(b => !mismo(b, yo)) : null) : [yo]; pintarPanel(); vis.pedir(); } };
  });
  lienzo.addEventListener('dblclick', e => {   // doble clic sobre el contorno: punto nuevo ahí
    if (paso !== 3 || !S || !ver.ferula) return; const r = lienzo.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (cercana(x, y)) return;
    const d = E.d, { dir } = vis.ejes(); let m = { d: 14 };
    for (const [que, P] of [['borde', contorno(d)], ...(d.ojos ? [['ojo-der', d.ojos.der], ['ojo-izq', d.ojos.izq]] : [])]) {
      const c = curva(P, 900); c.pts.forEach(([u, z], i) => { const q = S.enUZ(u, z); if (q.n[0] * dir[0] + q.n[1] * dir[1] + q.n[2] * dir[2] < 0) return; const s = vis.proyectar(q.p.map((v, k) => v + q.n[k] * d.esp)), l = Math.hypot(s.x - x, s.y - y); if (l < m.d) m = { d: l, que, t: c.tramo[i], p: [u, z] }; });
    }
    if (!m.que) return;
    cambiar(() => {
      const mete = (L, g, i) => { const o = g === 'der' ? 'izq' : 'der'; L[g].splice(i, 0, m.p); if (d.simetrica) L[o].splice(i, 0, [-m.p[0], m.p[1]]); return i; };
      if (m.que === 'borde') { const n = d.der.length, g = m.t <= n ? 'der' : 'izq', i = mete(d, g, g === 'der' ? m.t : d.izq.length - (m.t - n - 1)); sel = [{ g, i }]; }
      else sel = [{ g: m.que, i: mete(d.ojos, m.que.slice(4), m.t + 1) }];
      d.tocada = true;
    });
    rehacer3D(); pintarPanel();
  });
  // qué se quita con lo elegido, por grupo; null si no hay nada que quitar o un borde quedaría con menos de 5 puntos
  function aQuitar() {
    const q = {}, l = asas().filter(a => elegida(a) && a.i !== undefined); for (const a of l) for (const b of E.d.simetrica ? [a, espejo(a)] : [a]) (q[b.g] ??= new Set()).add(b.i);
    const lista = g => g === 'ranura' ? null : g.startsWith('ojo-') ? E.d.ojos[g.slice(4)] : E.d[g];
    return l.length && Object.entries(q).every(([g, x]) => !lista(g) || lista(g).length - x.size >= 5) ? q : null;
  }
  function quitarPunto() {
    const q = aQuitar(); if (!q) return; const d = E.d;
    cambiar(() => {
      for (const [g, x] of Object.entries(q)) { const f = (_, i) => !x.has(i); if (g === 'ranura') d.ranuras = d.ranuras.filter(f); else if (g.startsWith('ojo-')) d.ojos[g.slice(4)] = d.ojos[g.slice(4)].filter(f); else d[g] = d[g].filter(f); }
      d.tocada = true;
    }); sel = null; rehacer3D(); pintarPanel();
  }

  // Corte a lo ancho por el centro de la lesión: piel, férula y la distancia entre las dos. Mientras se mueve un
  // regulador se estima con el cambio pedido; al soltarlo se vuelve a calcular la férula y queda la medida real.
  function corte() {
    const L = E.lesion, B = S?.lesion; if (!L || !S) return '';
    const [tc, z, rc] = S.polar(L.p), ancho = L.radio + 24, dt = ancho / rc, o0 = S.punto(0, z, 0), e1 = S.punto(0, z, 1).map((v, i) => v - o0[i]), e2 = S.punto(Math.PI / 2, z, 1).map((v, i) => v - o0[i]);
    const en2 = p => [p.reduce((s, v, i) => s + (v - o0[i]) * e2[i], 0), p.reduce((s, v, i) => s + (v - o0[i]) * e1[i], 0)]; if (!(z > S.z0 && z < S.z1) || Math.abs(tc) > S.aT(S.uMax)) return '<p>La lesión queda fuera de la zona de la férula. Revise los puntos guía.</p>';
    const P = []; for (let i = -60; i <= 60; i++) {
      const t = tc + dt * i / 60, r = S.rPiel(t, z); if (r !== r) continue; const s = S.sup(t, z), p = S.punto(t, z, r), w = enLesion(L, ...p), cambio = L.extra * w - (B ? B.extra * enLesion(B, ...p) : 0), q = s.p.map((v, k) => v + s.n[k] * cambio);
      P.push({ i, p: en2(p), a: en2(q), b: en2(q.map((v, k) => v + s.n[k] * dAct().esp)), g: S.separacion(t, z) + cambio, w });
    }
    const c = P.find(q => q.i === 0); if (!c || P.length < 30) return '<p>La lesión está en el borde del escaneo y no se puede mostrar el corte.</p>';
    // se gira para que la férula quede arriba y la piel abajo
    const f = S.sup(tc, z), a2 = en2(f.p), b2 = en2(f.p.map((v, i) => v + f.n[i])), n = [b2[0] - a2[0], b2[1] - a2[1]], h = Math.hypot(n[0], n[1]), u = [n[0] / h, n[1] / h], W = 280, k = W / (2 * ancho + 6), g = q => [W / 2 + ((q[0] - c.p[0]) * -u[1] + (q[1] - c.p[1]) * u[0]) * -k, -((q[0] - c.p[0]) * u[0] + (q[1] - c.p[1]) * u[1]) * k];
    const T = P.map(q => ({ ...q, p: g(q.p), a: g(q.a), b: g(q.b) })).filter(q => q.p[0] > -8 && q.p[0] < W + 8), ys = T.flatMap(q => [q.p[1], q.b[1]]), y0 = Math.min(...ys) - 24, y1 = Math.min(Math.max(...ys) + 12, y0 + 190), ln = (l, f) => l.map(q => f(q).map(v => v.toFixed(1)).join()).join(' ');
    const zona = T.filter(q => q.w > .98), m = T.find(q => q.i === 0), poli = (l, a, b, e) => `<polygon points="${ln(l, a)} ${ln(l.slice().reverse(), b)}" ${e}/>`;
    return `<figure class="f-ref f-corte"><svg viewBox="0 ${y0.toFixed(1)} ${W} ${(y1 - y0).toFixed(1)}" role="img" aria-label="Corte por la lesión: la férula queda a ${f1(c.g)} mm de la piel">
        ${poli(T, q => q.p, q => [q.p[0], y1 + 5], 'fill="#dfbda8"')}${zona.length > 1 ? poli(zona, q => q.a, q => q.p, 'fill="#ee7333" opacity=".32"') + `<polyline points="${ln(zona, q => q.p)}" fill="none" stroke="#d64a1f" stroke-width="3.5"/>` : ''}
        ${poli(T, q => q.b, q => q.a, 'fill="#59636d"')}<line x1="${m.p[0]}" y1="${m.p[1]}" x2="${m.a[0]}" y2="${m.a[1]}" stroke="#202327" stroke-width="2"/>
        <text x="${m.b[0]}" y="${m.b[1] - 8}" text-anchor="middle" font-size="14" font-weight="700" fill="#202327">${f1(c.g)} mm</text></svg>
      <figcaption><b>Corte por la lesión</b><span><em><i style="background:#59636d"></i>Férula</em><em><i style="background:#ee7333"></i>Lesión</em><em><i style="background:#dfbda8"></i>Piel</em></span>Pedido: ${f1(E.holgura)} mm de siempre + ${f1(L.extra)} mm. En el centro queda a ${f1(c.g)} mm.</figcaption></figure>`;
  }
  const cubre = () => { const c = S && E.lesion ? cobertura(S, dAct(), E.lesion) : null; return c === null ? '' : c === 0 && E.zona !== 'rostro' ? '<p class="f-av">La férula no pasa por la zona lesionada. Elija en Forma un modelo que vaya por ese lado.</p>' : c >= .98 ? `<p class="f-av ok">La férula cubre toda la zona${dAct().ampliada ? '. Se ensanchó para taparla' : ''}.</p>` : `<p class="f-av">La férula cubre el ${Math.round(c * 100)} % de la zona. ${E.d?.tocada ? 'No se ensanchó sola porque usted ya movió el borde. Muévalo, o use Volver a la forma de partida.' : E.zona === 'rostro' ? 'No se puede ensanchar más sin tapar el ojo o juntar los brazos. Pruebe otra forma o mueva el borde.' : 'Pruebe otra forma o mueva el borde.'}</p>`; };
  const enCurso = () => { pintarZona(); pintar3D(); const c = panel.querySelector('#fCorte'); if (c) c.innerHTML = corte() + cubre(); };

  // ---- panel ----
  function traerGuia() { const z = E.zona; if (z in GUIA) return; GUIA[z] = null; buscarGuia(guiaReal, z).then(g => { GUIA[z] = g; if (paso === 1 && E.zona === z) pintarPanel(); }); }
  traerGuia();
  function referencia() {
    const G = GUIA[E.zona];
    if (E.zona !== 'rostro') { const n = Z().guias.find(([k]) => k === guia)[1], P = G?.p[guia]; return `<figure class="f-ref">${P ? `<div><img src="${G.u}${P.vista}.png" alt="${esc(Z().nombre)} de referencia con el punto ${esc(n)} señalado"><i class="act" style="left:${P.x}%;top:${P.y}%"></i></div>` : ''}<figcaption><b>${esc(n)}</b>${DONDE[E.zona + '-' + guia]}</figcaption></figure>`; }
    if (!G) return ''; const zona = guia.replace(/Der$|Izq$/, ''), lado = zona === 'oreja', esp = lado && guia.endsWith('Der');   // la oreja se ve de costado
    const P = G.p[lado ? 'lado' : 'frente'], act = lado ? 'oreja' : guia, n = [...GUIAS, ...GUIAS_EXTRA].find(([k]) => k === guia)[1].split(' (')[0].replace(' del paciente', '');
    const ptos = Object.entries(P).filter(([k]) => k === act || (!lado && GUIAS.some(([g]) => g === k)));
    return `<figure class="f-ref"><div><img src="${G.u}${lado ? 'lado' : 'frente'}.png" alt="Rostro de referencia ${lado ? 'de costado' : 'de frente'} con el punto ${esc(n)} señalado" ${esp ? 'style="transform:scaleX(-1)"' : ''}>${ptos.map(([k, [x, y]]) => `<i class="${k === act ? 'act' : ''}" style="left:${esp ? 100 - x : x}%;top:${y}%"></i>`).join('')}</div>
      <figcaption><b>${esc(n)}</b>${DONDE[guia] ?? DONDE[zona]}</figcaption></figure>`;
  }
  const regla = (k, n, v, a, b, p, u = 'mm') => `<label class="f-reg"><span>${n}</span><output>${String(v).replace('.', ',')} ${u}</output><input type="range" data-reg="${k}" min="${a}" max="${b}" step="${p}" value="${v}"></label>`;
  const pie = (txt = 'Seguir', si = true) => `<div class="pie"><button class="f-b" data-op="antes">Atrás</button><button class="f-b prin" data-op="sigue" ${si ? '' : 'disabled'}>${txt}</button></div>`;
  const ayuda = t => { $('.f-ayuda').textContent = t; $('.f-ayuda').hidden = !t; };
  function pintarPanel() {
    const d = E.d, err = error ? `<p class="f-av mal" role="alert">${esc(error)}</p>` : '', listo = completas(); let h = '';
    if (paso === 0) h = `<h2>Zona y escaneo</h2><div class="f-cartas">${Object.entries(TODAS).map(([k, t]) => `<button class="f-op" data-zona="${k}" aria-pressed="${k === E.zona}"><b>${t.nombre}</b>${t.nota}</button>`).join('')}</div><p>Archivo STL ${Z().del}, en milímetros, ${Z().trae}.</p>${err}${crudo ? `<p class="f-av ok">Escaneo abierto: ${(crudo.F.length / 3).toLocaleString('es')} triángulos.${crudo.quitados ? ` Se quitaron ${crudo.quitados.toLocaleString('es')} sueltos o de relleno.` : ''}</p><p>El escaneo no se suaviza: la férula se revisa contra él tal como vino.</p>` : ''}<button class="f-b ${crudo ? '' : 'prin'}" data-op="abrirEscaneo">${crudo ? 'Abrir otro escaneo' : 'Abrir escaneo'}</button>${crudo ? `<div class="pie"><button class="f-b prin" data-op="sigue">Seguir</button></div>` : ''}`;
    if (paso === 1) h = `<h2>Puntos guía</h2><p>Haga clic en ${E.zona === 'rostro' ? 'el rostro' : 'la piel'} para marcar cada punto. Con ellos se endereza el escaneo y se ubica la férula.</p>${err}${referencia()}<div class="f-lista">${Z().guias.map(([k, n]) => `<button class="f-op" data-guia="${k}" ${k === guia ? 'aria-current="true"' : ''}><b>${n}</b>${E.guias[k] ? 'Marcado' : k === guia ? 'Haga clic en ' + Z().el : 'Falta'}</button>`).join('')}</div>
      ${E.zona !== 'rostro' ? '' : `<label class="f-si"><input type="checkbox" data-op="auto" ${E.auto ?? true ? 'checked' : ''}> Corregir las marcas con la simetría del rostro</label>${E.auto === false ? '' : '<p>Desactívelo si hay mucha hinchazón o deformidad de un lado.</p>'}`}
      ${listo && Z().extra.length ? `<h3>Puntos opcionales</h3><p>Acomodan los brazos a este rostro. Con marcar un lado alcanza.</p><div class="f-lista">${GUIAS_EXTRA.map(([k, n, q]) => `<button class="f-op" data-guia="${k}" ${k === guia ? 'aria-current="true"' : ''}><b>${n}</b>${E.guias[k] ? 'Marcado' : k === guia ? 'Haga clic en el rostro' : q}</button>`).join('')}</div>${GUIAS_EXTRA.some(([k]) => k === guia && E.guias[k]) ? '<button class="f-b" data-op="sinPunto">Quitar el punto elegido</button>' : ''}` : ''}${pie('Seguir', listo)}`;
    if (paso === 2) h = `<h2>Lesión</h2><p>Haga clic en la zona lesionada. La zona pintada de naranja es donde la férula se separa más de la piel.</p>${err}${E.lesion ? regla('radio', 'Tamaño de la zona (radio)', E.lesion.radio, 5, 30, 1) + regla('extra', 'Separación adicional', E.lesion.extra, .5, 8, .5) + `<div id="fCorte" class="f-lista">${corte()}${cubre()}</div>` + '<button class="f-b" data-op="sinLesion">Quitar la marca</button>' : '<p class="f-av">Sin marcar. Puede seguir, pero la separación será igual en toda la férula.</p>'}<p>La medida la define el profesional tratante.</p>${pie()}`;
    if (paso === 3) h = `<h2>Forma</h2>${err}<p>Elija una para empezar y ajústela a su gusto.</p>${biblioteca()}<h3>Ajustar</h3>
      ${regla('brazo', Z().abraza[0], d.brazo, Z().abraza[1], Z().abraza[2], E.zona === 'rostro' ? 1 : 5, Z().abraza[3])}<label class="f-si"><input type="checkbox" data-op="simetrica" ${d.simetrica ? 'checked' : ''}> Igual en los dos lados</label>${d.simetrica ? '' : '<button class="f-b" data-op="voltear">Pasar al otro lado</button>'}
      <p><b>Arrastre</b> un punto para cambiar el borde. <b>Doble clic</b> en el borde agrega uno.</p><p>Para mover varios juntos, use <b>Elegir varios</b> o <b>Ctrl</b>: clic suma un punto y arrastrar hace un recuadro. Después arrastre uno de los elegidos.</p>${E.lesion ? cubre() : ''}${sel ? `<button class="f-b" data-op="quitar" ${aQuitar() ? '' : 'disabled'}>${sel.length > 1 ? `Quitar los ${sel.length} puntos elegidos` : 'Quitar el punto elegido'}</button>` : ''}<button class="f-b" data-op="base" ${d.tocada ? '' : 'disabled'}>Volver a la forma de partida</button>${pie()}`;
    if (paso === 4) h = `<h2>Espesor</h2>${err}${regla('esp', 'Grosor de la pared', d.esp, ...Z().esp, .1)}${regla('holgura', 'Separación con la piel', E.holgura, .5, 3, .1)}<p>${E.zona === 'rostro' ? 'La de referencia tiene 2 mm de pared.' : 'Los 3 mm son un punto de partida: todavía no se calcula qué carga soporta.'} La fibra de carbono se suma por fuera y todavía no se calcula aquí.</p>${pie()}`;
    if (paso === 5) h = `<h2>Cinta</h2>${err}<p>Forma del agujero${tocados() ? ' (solo los elegidos)' : ''}</p><div class="f-agus">${Object.entries(AGUJEROS).map(([k, [n, q]]) => `<button class="f-op" data-agujero="${k}" aria-pressed="${igual(r => r.tipo ?? 'ranura') === k}"><svg viewBox="0 0 40 40" aria-hidden="true">${{ ranura: '<rect x="17" y="6" width="6" height="28" rx="3"/>', circulo: '<circle cx="20" cy="20" r="8"/>', doble: '<rect x="10" y="6" width="6" height="28" rx="3"/><rect x="24" y="6" width="6" height="28" rx="3"/>' }[k]}</svg><span><b>${n}</b>${q}</span></button>`).join('')}</div>
      ${d.ranuras.some((r, i) => r.tipo === 'circulo' && (tocados()?.has(i) ?? true)) ? regla('diam', 'Diámetro del círculo', igual(r => r.tipo === 'circulo' ? r.diam : null) ?? d.ranuras.find(r => r.tipo === 'circulo').diam, 3, 12, .5) : ''}
      ${d.ranuras.every(r => r.tipo === 'circulo') && d.ranuras.length ? '' : `<p>Ancho de la cinta</p><div class="f-seg">${Z().cintas.map(c => `<button data-cinta="${c}" aria-pressed="${d.cinta === c}">${c} mm</button>`).join('')}</div><p>Cada ranura mide 2 mm más que la cinta y 2,5 mm de ancho.</p>`}<p>Arrastre el punto blanco para mover un agujero.${d.ranuras.length > 1 ? ' Para cambiar solo algunos, elíjalos primero.' : ''}</p>
      <p>${d.ranuras.length} ${d.ranuras.length === 1 ? 'agujero' : 'agujeros'}</p><button class="f-b" data-op="masRanura">Agregar agujero${d.simetrica ? 's a los dos lados' : ''}</button>${sel ? '<button class="f-b" data-op="quitar">' + (sel.length > 1 ? `Quitar los ${sel.length} agujeros elegidos` : 'Quitar el agujero elegido') + '</button>' : ''}${pie()}`;
    if (paso === 6) h = `<h2>Revisar y exportar</h2>${err}${inf ? `${inf.graves.map(a => `<p class="f-av mal">${esc(a)}</p>`).join('')}${inf.avisos.map(a => `<p class="f-av">${esc(a)}</p>`).join('')}${inf.graves.length ? '' : `<p class="f-av ok">La pieza está cerrada y no toca la piel${inf.supuesto > .08 ? ' en lo que trae el escaneo' : ''}.</p>`}
      <table class="f-tabla"><tbody>${[['Ancho, fondo, alto', inf.tam.map(v => Math.round(v)).join(' × ') + ' mm'], ['Material', f1(inf.volumen) + ' cm³'], ['Pared', f1(d.esp) + ' mm'], ['Separación habitual', f1(inf.separacion) + ' mm'], ['Separación mínima', f1(inf.minima) + ' mm'], ...(inf.lesion !== null ? [['Separación en la lesión', f1(inf.lesion) + ' mm']] : []), ['Parte más angosta', f1(inf.angosto) + ' mm'], ...(d.ranuras.length ? [['Agujero al borde', f1(inf.margen) + ' mm']] : [])].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>` : ''}
      <p>Antes de usarla con un paciente debe probarla y aprobarla el profesional tratante.</p><div class="pie"><button class="f-b" data-op="antes">Atrás</button><button class="f-b prin" data-op="exportar" ${inf && !inf.graves.length ? '' : 'disabled'}>Exportar STL</button></div>`;
    panel.innerHTML = h;
    ayuda(['', 'Clic marca el punto. Botón derecho gira, izquierdo mueve, rueda acerca.', 'Clic marca la lesión. Botón derecho gira.', 'Arrastre los puntos blancos. Botón derecho gira.', 'Botón derecho gira, izquierdo mueve, rueda acerca.', 'Arrastre el punto de cada agujero. Botón derecho gira.', 'Botón derecho gira, izquierdo mueve, rueda acerca.'][paso]);
    $('[data-ver=rostro]').textContent = Z().ver; $('#fVarios').hidden = paso !== 3 && paso !== 5; $('[data-op=varios]').setAttribute('aria-pressed', varios); $('[data-op=espejo]').setAttribute('aria-pressed', !!(d?.simetrica || enEspejo));
    if (sel?.length > 1) ayuda(`${sel.length} ${paso === 5 ? 'agujeros elegidos' : 'puntos elegidos'}. Arrastre uno y se mueven todos. Supr los quita, Esc los suelta.`);
    else if (varios && (paso === 3 || paso === 5)) ayuda('Clic suma o quita un punto. Arrastre en un lugar vacío para elegir con un recuadro.');
  }
  function pintar() {
    const listo = crudo && completas();
    $('.f-pasos').innerHTML = PASOS.map((n, i) => `<button data-paso="${i}" class="${i < paso ? 'hecho' : ''}" ${i === paso ? 'aria-current="step"' : ''} ${i === 0 || (i === 1 && crudo) || listo ? '' : 'disabled'}><i>${i + 1}</i><span>${n}</span></button>`).join('');
    $('.f-vacio').hidden = !!crudo; $('.f-barra').hidden = $('.cubo').hidden = !crudo; botones(); pintarPanel(); pintar3D();
  }

  // ---- botones ----
  raiz.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const k = b.dataset;
    if (k.paso) ir(+k.paso); else if (k.vista) vis.vista(k.vista);
    else if (k.ver) { ver[k.ver] = !ver[k.ver]; b.setAttribute('aria-pressed', ver[k.ver]); pintar3D(); }
    else if (k.zona) ponerZona(k.zona);
    else if (k.guia) { guia = k.guia; pintarPanel(); vis.pedir(); }
    else if (k.forma) {
      if ((esForma(k.forma) && !E.d.tocada) || (E.d.tocada && !confirm('Se cambia la forma y se pierden los puntos que movió (puede deshacerlo). ¿Seguir?'))) return;
      if (ocupado) return; const F = Z().formas[k.forma] ? k.forma : mias.find(m => m.id === k.forma) ?? E.d.forma, { esp, brazo } = opc(), antes = foto(), otra = S.zona && caraDe(E.zona, F) !== S.cara; nombrando = false; error = ''; sel = null;
      // cuánto abraza es de cada modelo del miembro; en el rostro el largo de los lados es del paciente
      const poner = () => { E.d = partida(F, { esp, ...(S.zona ? {} : { brazo }), cinta: F.cinta ?? E.d.cinta }); };
      if (otra) calcular(() => { const v = E.d; try { E.d = { ...v, forma: F, tocada: true }; armarSuperficie(); poner(); } catch (e) { E = JSON.parse(antes); throw e; } anotar(antes); rehacer3D(); mirar(); });   // va por la otra cara
      else { poner(); anotar(antes); rehacer3D(); pintarPanel(); }
    } else if (k.agujero) { cambiar(() => ponerAgujero(k.agujero, igual(r => r.diam) ?? 6)); rehacer3D(); pintarPanel(); vis.pedir();
    } else if (k.cinta) {
      cambiar(() => { const c = +k.cinta; if (E.d.tocada) E.d.cinta = c; else E.d = partida(E.d.forma, { ...opc(), cinta: c }); }); sel = null; rehacer3D(); pintarPanel();
    } else ({
      abrirEscaneo: () => elegir('.stl', abrirEscaneo), antes: () => ir(paso - 1), sigue: () => ir(paso + 1), exportar, quitar: quitarPunto,
      sinPunto: () => { cambiar(() => { delete E.guias[guia]; }); pintar(); },
      sinLesion: () => { cambiar(() => { E.lesion = null; }); recalcular(); },
      // en una forma igual de los dos lados ya se mueven juntos: apagarlo permite cambiar un lado solo
      espejo: () => { if (E.d.simetrica) { enEspejo = false; cambiar(() => { E.d.simetrica = false; E.d.tocada = true; }); } else enEspejo = !enEspejo; pintarPanel(); vis.pedir(); },
      varios: () => { varios = !varios; pintarPanel(); },
      base: () => { cambiar(() => { E.d = partida(E.d.forma, opc()); }); sel = null; rehacer3D(); pintarPanel(); },
      masRanura: () => {
        const d = E.d, g = d.agujero ?? {}, m = lugarAgujero(S, d, g); if (!m) return ayuda('No queda lugar para otro agujero. Quite uno o ensanche la forma.');
        cambiar(() => { d.ranuras.push({ ...m, ...g }); if (d.simetrica) d.ranuras.push({ ...m, ...g, u: -m.u }); d.tocada = true; }); rehacer3D(); pintarPanel(); vis.pedir();
      },
      voltear: () => { cambiar(() => { E.d = { ...voltear(E.d), ladoMano: true }; if (E.lesion && !E.d.tocada) E.d = partida(E.d.forma, opc()); }); sel = null; rehacer3D(); pintarPanel(); },
      nuevaForma: () => { nombrando = true; pintarPanel(); panel.querySelector('#fForma').focus(); }, noForma: () => { nombrando = false; error = ''; pintarPanel(); }, siForma,
      borrarForma: () => { const m = mias.find(m => esForma(m.id)); if (m && confirm(`Se elimina la forma ${m.nombre} de esta biblioteca. Los diseños ya hechos con ella no cambian. ¿Seguir?`)) { guardarMias(mias.filter(x => x !== m)); pintarPanel(); } },
      sacarFormas: () => guardarComo(JSON.stringify({ formas: mias }), 'Mis formas de férulas', '.formas', 'Formas de férulas').then(ok => ok && ayuda('Copia guardada.')).catch(e => ayuda('No se pudo guardar: ' + e.message)), traerFormas: () => elegir('.formas', traerFormas),
    })[k.op]?.();
  });
  panel.addEventListener('keydown', e => { if (e.target.id !== 'fForma') return; if (e.key === 'Enter') siForma(); else if (e.key === 'Escape') { nombrando = false; error = ''; pintarPanel(); } });
  let antesReg = null;
  panel.addEventListener('input', e => {
    const k = e.target.dataset.reg; if (!k) return; const v = +e.target.value; antesReg ??= foto();
    e.target.closest('label').querySelector('output').textContent = String(v).replace('.', ',') + (k === 'brazo' ? ' ' + Z().abraza[3] : ' mm');
    if (k === 'esp') { E.d.esp = v; enVivo(); }
    else if (k === 'diam') { const n = tocados(), d = E.d; d.ranuras = d.ranuras.map((r, i) => r.tipo === 'circulo' && (!n || n.has(i)) ? { ...r, diam: v } : r); if (d.agujero?.tipo === 'circulo' && !n) d.agujero = { tipo: 'circulo', diam: v }; else d.tocada = true; enVivo(); }
    else if (k === 'brazo') {   // corre las puntas y sus ranuras; lo del centro no se mueve
      const d = E.d, a = S.uBrazo(-d.brazo), n = S.uBrazo(-v), c = u => { if (S.zona) return u * n / a; const x = Math.abs(u), w = Math.max(0, Math.min(1, (x - (a - 45)) / 28)); return Math.sign(u) * (x + (n - a) * w); };
      for (const g of ['der', 'izq']) d[g] = d[g].map(([u, z]) => [c(u), z]); d.ranuras = d.ranuras.map(r => ({ ...r, u: c(r.u) })); d.brazo = v; d.brazoMano = true; enVivo();
    } else if (k === 'holgura') E.holgura = v; else { E.lesion[k] = v; enCurso(); }
  });
  panel.addEventListener('change', e => {
    if (e.target.dataset.reg) { const a = antesReg; antesReg = null; if (a) anotar(a); if (['holgura', 'radio', 'extra'].includes(e.target.dataset.reg)) recalcular(); return; }
    if (e.target.dataset.op === 'auto') { const v = e.target.checked; cambiar(() => { E.auto = v; }); pintarPanel(); return; }
    if (e.target.dataset.op === 'simetrica') {
      const si = e.target.checked; if (!si) enEspejo = false; cambiar(() => { const d = E.d, esp = l => l.map(([u, z]) => [-u, z]); d.simetrica = si; if (!d.tocada) E.d = partida(d.forma, opc()); else if (si) { d.izq = esp(d.der); if (d.ojos) d.ojos.izq = esp(d.ojos.der); const r = d.ranuras.filter(q => q.u > 0); d.ranuras = [...r, ...r.map(q => ({ ...q, u: -q.u }))]; } }); rehacer3D(); pintarPanel();
    }
  });
  $('#fDes').onclick = () => volver(hist, fut); $('#fReh').onclick = () => volver(fut, hist); $('#fGuardar').onclick = guardarDiseno; $('#fAbrir').onclick = () => elegir('.ferula', abrirDiseno);
  $('#fNombre').oninput = () => { if (crudo) sucio = true; };
  addEventListener('keydown', e => {
    if (ocupado) return; if (e.target.matches?.('input[type=text], input[type=password]') || arrastra) return; const c = (e.ctrlKey || e.metaKey) && e.key.toLowerCase();
    if (c === 'z') { e.preventDefault(); volver(hist, fut); } else if (c === 'y') { e.preventDefault(); volver(fut, hist); } else if (c === 's') { e.preventDefault(); guardarDiseno(); }
    else if (e.key === 'Delete' && sel) quitarPunto(); else if (e.key === 'Escape' && sel) { sel = null; pintarPanel(); vis.pedir(); }
  });
  addEventListener('beforeunload', e => { if (sucio) { e.preventDefault(); e.returnValue = ''; } });
  const caja = $('.f-visor');
  caja.addEventListener('dragover', e => { e.preventDefault(); caja.classList.add('soltar'); }); caja.addEventListener('dragleave', () => caja.classList.remove('soltar'));
  caja.addEventListener('drop', e => { e.preventDefault(); caja.classList.remove('soltar'); const a = e.dataTransfer.files[0]; if (!a) return; if (/\.stl$/i.test(a.name)) abrirEscaneo(a); else if (/\.ferula$/i.test(a.name)) abrirDiseno(a); else { error = 'Ese archivo no sirve aquí: use un escaneo STL o un diseño de férula.'; pintarPanel(); } });
  pintar();
  return { abrirEscaneo, abrirDiseno, ir, estado: () => ({ E: copia(E), paso, inf, S, M, asas: asas(), hist: hist.length }), visor: vis };
}
