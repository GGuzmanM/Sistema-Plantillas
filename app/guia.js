// Guía "Primeros pasos" para diseñadores nuevos (Ernesto, 2026-12-15). Una pregunta a la vez, como la propuesta
// "Una pregunta a la vez" de pruebas/maqueta_interfaz.js, con el motor y el visor de verdad. Tiene 4 casos de práctica
// (biblioteca/guia/casos.json): el diseñador lee lo que pidió el doctor, arma la plantilla paso a paso y al final la
// guía la compara con lo pedido y le dice qué corregir. No guarda diseños ni exporta archivos.
//
// Los pasos son datos (lista PASOS): título, texto, controles, vista del 3D, "¿Por qué?" y línea del resumen.
// Agregar o cambiar un paso es tocar esa lista.
import { prepararHorma, hormaConContorno, prepararAcabado, prepararElemento, generar, medidas } from '../motor/plantilla.js';
import { leerSTL, orientar, medirEscaneo, mallaEscaneo } from '../motor/escaneo.js';
import { crearVisor, crearCubo } from './visor.js';
import { malla as mallaPortada } from './portada.js';

const $ = s => document.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const leer = async r => { const x = await fetch('../' + r); if (!x.ok) throw new Error(`No se pudo leer ${r} (${x.status}).`); return x; };
const leerJSON = async r => (await leer(r)).json();
const n1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
const lim = (v, a, b) => Math.min(Math.max(v, a), b);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const copia = o => JSON.parse(JSON.stringify(o));

// ---------- Biblioteca (lo mismo que usa el programa) ----------
const bib = await leerJSON('biblioteca/biblioteca.json'), tallasUSA = await leerJSON('biblioteca/' + bib.cuadroTallas);
const HORMAS = Object.fromEntries(await Promise.all(['guia_tallas', 'chimpunes', 'crocs'].map(async id => {
  const mh = bib.hormas.find(h => h.id === id), b = mh.base ? bib.hormas.find(h => h.id === mh.base) : mh;
  let h = prepararHorma(await leerJSON('biblioteca/' + b.archivo), b.ref, { ...b.op, relieve: mh.relieve, copaLado: mh.copaLado });
  if (mh.contorno) h = { ...hormaConContorno(h, (await leerJSON('biblioteca/' + mh.contorno)).puntos), deMuestra: false };
  return [id, { h, nombre: mh.nombre }];
})));
const catalogo = (await leerJSON('biblioteca/elementos.json')).elementos, formas = Object.fromEntries(catalogo.map(e => [e.id, prepararElemento(e)]));
const ELEM = Object.fromEntries(catalogo.map(e => [e.id, e]));
// Dibujo de cada elemento como en la Biblioteca (Ernesto, 2026-12-16): las siluetas planas de biblioteca/imagenes y,
// para los que no tienen (las descargas), la forma real del elemento vista desde arriba, igual que hace la Biblioteca.
// Se usan como máscara: así el dibujo toma el color del botón (blanco sobre azul; azul cuando está elegido).
const CON_IMAGEN = ['cuna_ext_antepie', 'cuna_int_antepie', 'cuna_ext_retropie', 'cuna_int_retropie', 'cuna_antisupinacion', 'arco_lateral', 'oliva', 'barra_metatarsal'];
const SILUETA = {};
function siluetaDe(id) {
  if (SILUETA[id]) return SILUETA[id];
  if (CON_IMAGEN.includes(id)) return (SILUETA[id] = `../biblioteca/imagenes/${id}.png`);
  try {
    const def = ELEM[id], BORDE = .12, W = 160, H = 160, mg = 26;
    const g = generar(HORMAS.guia_tallas.h, { largo: 240, antepie: 1.5, copa: 10, canto: 1.2, lado: 'izq', lados: 220, arcos: 50, anillos: 40,
      elementos: [{ forma: formas[id], altura: Math.max(def.altura ?? 3, 1), giro: 0, escala: [1, 1] }] });
    const { ns, nr, x, y } = g, ap = g.aportes[0];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let q = 0; q < x.length; q++) if (ap[q] > BORDE + .05) { x0 = Math.min(x0, x[q]); x1 = Math.max(x1, x[q]); y0 = Math.min(y0, y[q]); y1 = Math.max(y1, y[q]); }
    if (!(x1 > x0)) return null;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'), k = Math.min((W - mg) / (x1 - x0), (H - mg) / (y1 - y0)), ox = (W - k * (x1 - x0)) / 2, oy = (H - k * (y1 - y0)) / 2;
    const P = q => [ox + (x[q] - x0) * k, H - oy - (y[q] - y0) * k];
    c.fillStyle = c.strokeStyle = '#000'; c.lineWidth = .5;
    for (let i = 0; i < ns; i++) {
      const j = (i + 1) % ns;
      for (let kk = 0; kk < nr - 1; kk++) {
        const vs = [i * nr + kk, j * nr + kk, j * nr + kk + 1, i * nr + kk + 1], pts = [];
        for (let n = 0; n < 4; n++) {   // recorta cada celda donde empieza el elemento, así el borde sale liso
          const p = vs[n], q = vs[(n + 1) % 4], hp = ap[p] - BORDE, hq = ap[q] - BORDE;
          if (hp > 0) pts.push(P(p));
          if ((hp > 0) !== (hq > 0)) { const t = hp / (hp - hq), [px, py] = P(p), [qx, qy] = P(q); pts.push([px + t * (qx - px), py + t * (qy - py)]); }
        }
        if (pts.length < 3) continue;
        c.beginPath(); pts.forEach(([px, py], n) => n ? c.lineTo(px, py) : c.moveTo(px, py)); c.closePath(); c.fill(); c.stroke();
      }
    }
    return (SILUETA[id] = cv.toDataURL());
  } catch (e) { console.warn('Sin dibujo para', id, e); return null; }
}
// base curva de la plantilla impresa (la misma que el programa usa para resina)
const ACABADO = await (async () => { const a = bib.acabados?.find(x => x.id === (bib.productos.find(p => p.acabado)?.acabado ?? 'base_curva')); try { return a ? prepararAcabado(await leerJSON('biblioteca/' + a.archivo)) : null; } catch { return null; } })();
const TALLAS = tallasUSA.hombre.map(t => ({ us: String(t.us), eu: t.eu, largo: t.largo }));
const CASOS = await leerJSON('biblioteca/guia/casos.json');
const TOL = CASOS.tolerancia;

// ---------- Reglas del área (las que se enseñan en el "¿Por qué?") ----------
const MATERIALES = { 'Fresado EVA': ['Relax S20', 'Protection S40', 'Dynamic S50'], 'Impresión 3D': ['Class TPU', 'Glam TPU', 'Resina 3D'], 'Plantilla 3/4': ['Motion', 'Polipropileno'] };
// delgados = Crocs, resinas, botines, mocasines, vestir, sandalias, chimpunes; estándar = urbanas, deportivas, botas (Ernesto, 2026-11-16)
const CALZADOS = { Zapatos: 'Delgado', Urbanas: 'Estándar', Deportivas: 'Estándar', Running: 'Estándar', Botas: 'Estándar', Chimpunes: 'Delgado', Botines: 'Delgado', Sandalias: 'Delgado', Mocasines: 'Delgado', Crocs: 'Delgado' };
const TIPOS = { Delgado: [10, 1.5], 'Estándar': [14, 2] };
const ARCOS = { Plano: 21, Neutro: 20, Cavo: 23 };
const MARGEN_EVA = bib.productos.find(p => p.margenPulido)?.margenPulido ?? 5;
const GRUPOS = [...new Set(catalogo.map(e => e.categoria))];
const corto = { cuna_int_retropie: 'Cuña interna de retropié', cuna_ext_retropie: 'Cuña externa de retropié', cuna_int_antepie: 'Cuña interna de antepié', cuna_ext_antepie: 'Cuña externa de antepié',
  cuna_antisupinacion: 'Antisupinación', barra_metatarsal: 'Barra metatarsal', arco_lateral: 'Arco lateral', oliva: 'Oliva', descarga_1mtt: 'Descarga 1.er meta', descarga_5mtt: 'Descarga 5.º meta', descarga_talon: 'Descarga de talón' };
const nomEl = id => corto[id] ?? ELEM[id]?.nombre ?? id;

// ---------- Estado del diseño de práctica ----------
// I / D = pie izquierdo / derecho. Los deslizadores "de los dos pies" escriben en los dos.
const PAR = {
  arco: { min: 12, max: 32, paso: .5 }, apice: { min: -25, max: 25, paso: 1 }, arcoMed: { min: -8, max: 8, paso: .5 },
  largo: { min: 220, max: 320, paso: 1, uno: true }, ancho: { min: 60, max: 140, paso: .5, uno: true }, margen: { min: 0, max: 10, paso: .5, uno: true },
  largoArco: { min: 60, max: 160, paso: 5, uno: true, u: '%' }, bloque: { min: 20, max: 40, paso: 1, uno: true }, el: { min: 0, max: 10, paso: .5 },
};
const NUEVO = () => ({ metodo: null, material: null, medida: null, horma: 'guia_tallas', talla: null, largo: 268, ancho: 0, margen: 0, calzado: null, tipo: 'Estándar',
  tipoArco: null, arcoI: 20, arcoD: 20, apiceI: 0, apiceD: 0, arcoMedI: 0, arcoMedD: 0, largoArco: 100, maquina: null, bloque: 30, el: {}, partidos: [] });
let S = NUEVO(), caso = null, escaneo = null;   // escaneo = { izq, der } con { t, m, malla } del caso abierto

const conGuia = () => S.medida !== 'escaneo';
function get(k) {
  if (k.startsWith('el:')) { const [, id, p] = k.split(':'); return S.el[id]?.[p ?? 'I'] ?? 0; }
  if (k === 'ancho' && !S.ancho) return M ? Math.round(M.I.anchoAntepie * 2) / 2 : 0;
  return k in S ? S[k] : S[k + 'I'];
}
function poner(k, v) {
  if (k.startsWith('el:')) { const [, id, p] = k.split(':'); S.el[id] ??= { I: 0, D: 0 }; if (p) S.el[id][p] = v; else S.el[id].I = S.el[id].D = v; return; }
  const d = PAR[k];
  if (d && !d.uno) S[k + 'I'] = S[k + 'D'] = v; else S[k] = v;
  if (k === 'metodo') { S.material = null; S.maquina = v === 'Fresado EVA' ? 'VX1R' : null; ponerMargen(); }
  if (k === 'medida') { if (v === 'escaneo') usarEscaneo(); else if (S.talla) poner('talla', S.talla); ponerMargen(); }
  if (k === 'talla') { S.largo = TALLAS.find(t => t.us === v)?.largo ?? S.largo; S.ancho = 0; S.medida = 'guia'; ponerMargen(); }
  if (k === 'calzado') S.tipo = CALZADOS[v];
  if (k === 'tipoArco') S.arcoI = S.arcoD = ARCOS[v];
  if (k === 'arco') S.tipoArco = Object.keys(ARCOS).find(a => ARCOS[a] === v) ?? 'A mano';
}
// en EVA, con guía de tallas, se suman 5 mm al largo para pulir (Ernesto, 2026-11-13); con escaneo o en impresión, no
function ponerMargen() { S.margen = S.metodo === 'Fresado EVA' && conGuia() ? MARGEN_EVA : 0; }
function usarEscaneo() {
  if (!escaneo) return;
  const m = ['izq', 'der'].map(l => escaneo[l]?.m).filter(Boolean);
  S.largo = Math.round(Math.max(...m.map(x => x.largo)) * 2) / 2; S.ancho = Math.round(Math.max(...m.map(x => x.anchoAntepie)) * 2) / 2; S.talla = null;
}
function cambiar(k, v) {
  const d = k.startsWith('el:') ? PAR.el : PAR[k];
  if (d) v = Math.round(lim(Math.round((+v || 0) / d.paso) * d.paso, d.min, d.max) * 100) / 100;
  poner(k, v); refrescar();
}

// ---------- Plantilla de verdad ----------
// separación de los dos pies: se calcula con cada plantilla (ver separar); al empezar, la de una talla mediana
const OX = { izq: -62, der: 62 };
let MEDIO_ANCHO = 56;   // lo más ancho de la pareja desde el centro, para encuadrar
// el hueco entre los dos pies crece con el largo (13 %), así se ve igual en una talla chica que en una grande
// (Ernesto, 2026-12-16: con tallas grandes los pies casi se tocaban)
function separar(r) {
  let w = 0; for (const l of ['izq', 'der']) for (const v of r[l].x) w = Math.max(w, Math.abs(v));
  const sep = w + .13 * r.izq.p.largo / 2;
  OX.izq = -sep; OX.der = sep; MEDIO_ANCHO = sep + w;
}
let AVISOS_ARCO = [];
function pies() {
  AVISOS_ARCO = [];
  const [copa, antepie] = TIPOS[S.tipo];
  const pie = (lado, L) => {
    let arco = S['arco' + L];
    // el arco queda siempre al menos 6 mm sobre la copa (Ernesto, 2026-11-17)
    if (arco < copa + 6) { AVISOS_ARCO.push(`Pie ${lado === 'izq' ? 'izquierdo' : 'derecho'}: el arco subió a ${n1(copa + 6)} mm para quedar 6 mm sobre la copa.`); arco = copa + 6; }
    return generar(HORMAS[S.horma].h, { lado, largo: S.largo, copa, arco, antepie, canto: 1.2, ...(S.ancho ? { ancho: S.ancho } : {}),
      largoArco: S.largoArco !== 100 ? S.largoArco / 100 : null, arcoMedial: S['arcoMed' + L], moverApice: S['apice' + L], margenPunta: S.margen, margenLados: S.margen * .6,
      ...(S.metodo === 'Impresión 3D' && ACABADO ? { acabado: ACABADO } : {}),
      ...(S.metodo === 'Plantilla 3/4' ? { tresCuartos: { externo: .63, interno: .7, mezcla: 30, grosor: .9, forma: S.material === 'Polipropileno' ? 'cascaron' : 'llena', espesor: 2, corte: 'diagonal' } } : {}),
      elementos: Object.entries(S.el).filter(([, e]) => e[L] > 0).map(([id, e], ref) => ({ forma: formas[id], altura: e[L], ref, giro: 0, escala: [1, 1] })) });
  };
  return { izq: pie('izq', 'I'), der: pie('der', 'D') };
}
const COLOR_EL = [.22, .62, 1];
function malla(g, ox) {
  const { ns, nr, x, y, z } = g, n = ns * nr, N = 2 * n + 2 * ns, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), col2 = new Float32Array(N * 3), marca = new Float32Array(N);
  // Fresado EVA: el sólido de verdad, con la base plana del bloque; Impresión 3D: el sólido con la base curva de la
  // resina y su canto fino (como en EVA/Imprimir del programa; Ernesto, 2026-12-16). Plantilla 3/4, y mientras no se
  // elige el proceso: lámina de 1,1 mm, como en Base y Diseño.
  const real = (S.metodo === 'Fresado EVA' || S.metodo === 'Impresión 3D') && g.zb, zb = real ? q => g.zb[q] : q => z[q] - 1.1;
  for (let q = 0; q < n; q++) { pos.set([x[q] + ox, y[q], z[q]], 3 * q); pos.set([x[q] + ox, y[q], zb(q)], 3 * (n + q)); }
  for (let i = 0; i < ns; i++) { const q = i * nr; pos.set([x[q] + ox, y[q], z[q]], 3 * (2 * n + i)); pos.set([x[q] + ox, y[q], zb(q)], 3 * (2 * n + ns + i)); }
  const idx = [], b = 2 * n;
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, c = j * nr + k; idx.push(a, c, c + 1, a, c + 1, a + 1, n + a, n + c, n + c + 1, n + a, n + c + 1, n + a + 1); }
    idx.push(b + i, b + ns + i, b + ns + j, b + i, b + ns + j, b + j);
  }
  for (let k = 0; k < idx.length; k += 3) {
    const [a, c, d] = [3 * idx[k], 3 * idx[k + 1], 3 * idx[k + 2]], u = [0, 1, 2].map(i => pos[c + i] - pos[a + i]), v = [0, 1, 2].map(i => pos[d + i] - pos[a + i]);
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const p of [a, c, d]) for (let i = 0; i < 3; i++) nor[p + i] += m[i];
  }
  for (let v = 0; v < nor.length; v += 3) { const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]) || 1; nor[v] /= l; nor[v + 1] /= l; nor[v + 2] /= l; }
  for (let v = 0; v < N; v++) col.set(v < n ? [.99, .99, .985] : [.55, .55, .54], 3 * v);
  g.p.elementos?.forEach((el, k) => {
    const ap = g.aportes[k], c = el.forma.descarga ? [0, .48, 1] : COLOR_EL;
    for (let q = 0; q < n; q++) { const m = Math.min(ap[q] / .5, 1); if (m > marca[q]) marca[q] = m; if (ap[q] > .02) col2.set(c, 3 * q); }
  });
  for (let q = 0; q < n; q++) if (!col2[3 * q + 2]) col2.set(COLOR_EL, 3 * q);
  return { pos, nor, idx: new Uint32Array(idx), col, col2, marca };
}
// el escaneo va en azul transparente encima, con el talón en el talón y centrado a lo ancho (lo justo para comparar)
function mallaPie(lado) {
  const e = escaneo?.[lado]; if (!e) return null;
  const c = e.m.centro(.45), pos = new Float32Array(e.malla.pos);
  for (let i = 0; i < pos.length; i += 3) { pos[i] += OX[lado] - c; pos[i + 2] += 2; }
  const col = new Float32Array(pos.length); for (let i = 0; i < col.length; i += 3) col.set([.25, .55, .95], i);
  return { pos, nor: e.malla.nor, idx: e.malla.idx, col, alfa: .35 };
}
const lienzo = $('#lienzo'), visor = crearVisor(lienzo);
// cubo de vistas (como en el programa), solo mientras se diseña: clic en una cara o esquina para mirar desde ahí
try { crearCubo($('#cubo'), visor); } catch (e) { console.warn('Sin cubo de vistas:', e); }
let R = null, M = null, verPie = false, pend = 0, enPortada = true, largoEncuadre = 0;
// misma vista que la plantilla de la Inicio (app/portada.js): talón arriba a la derecha, dedos abajo a la izquierda
const VISTA_PORTADA = { giro: 210, elev: 35 };
// En toda la guía la plantilla solo se gira, no se mueve ni se acerca (Ernesto, 2026-12-16; igual que la Inicio en
// app/portada.js): se atrapa antes que el visor, en captura sobre document, para que su "mover" y su zoom no actúen.
// Doble clic: vuelve a la vista de esa pantalla.
{
  let giro = null;
  const ELEV = [-20, 60];
  document.addEventListener('wheel', ev => { if (ev.target === lienzo) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, { capture: true, passive: false });
  document.addEventListener('pointerdown', ev => {
    if (ev.target !== lienzo) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    giro = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
    try { lienzo.setPointerCapture(ev.pointerId); } catch {}
    lienzo.style.cursor = 'grabbing';
  }, { capture: true });
  document.addEventListener('pointermove', ev => {
    if (ev.target !== lienzo) return;
    ev.stopImmediatePropagation();
    if (!giro || ev.pointerId !== giro.id) return;
    const e = visor.camara().elev, dy = Math.max((ELEV[0] - e) / .4, Math.min((ELEV[1] - e) / .4, ev.clientY - giro.y));
    visor.orbitar(ev.clientX - giro.x, dy); giro.x = ev.clientX; giro.y = ev.clientY;
  }, { capture: true });
  const soltar = ev => {
    if (ev.target === lienzo) ev.stopImmediatePropagation();
    if (giro && ev.pointerId === giro.id) { giro = null; lienzo.style.cursor = 'grab'; }
  };
  document.addEventListener('pointerup', soltar, { capture: true });
  document.addEventListener('pointercancel', soltar, { capture: true });
  document.addEventListener('contextmenu', ev => { if (ev.target === lienzo) ev.preventDefault(); }, { capture: true });
  lienzo.addEventListener('dblclick', ev => { ev.stopImmediatePropagation(); if (R) visor.encuadrar(cajaDe(R)); ponerVista(); }, { capture: true });
  lienzo.style.cursor = 'grab';
}
const cajaDe = (r, f = 1.15) => {
  const asp = (lienzo.clientWidth || 1) / (lienzo.clientHeight || 1), L = r.izq.p.largo, k = Math.max(L / 2 * 1.02, MEDIO_ANCHO * 1.07 / asp) * f / .9525 / Math.sqrt(3);
  return [-k, L / 2 - k, 8 - k, k, L / 2 + k, 8 + k];
};
function generarYa(reencuadra) {
  R = pies(); M = { I: medidas(R.izq), D: medidas(R.der) }; separar(R);
  // en la portada, las plantillas de la Inicio (azul con perforaciones y costados en franjas), los dos pies
  let lista;
  if (enPortada) { let z0 = Infinity; for (const p of ['izq', 'der']) for (const v of R[p].z) z0 = Math.min(z0, v); lista = ['izq', 'der'].map(p => mallaPortada(R[p], OX[p], z0 - 2.5)); }
  else lista = ['izq', 'der'].map(p => malla(R[p], OX[p]));
  if (verPie) lista.push(...['izq', 'der'].map(mallaPie).filter(Boolean));
  visor.poner(lista);
  // con otro largo (talla, escaneo o el deslizador) se vuelve a encuadrar, así una talla grande sigue entrando entera
  // y centrada (Ernesto, 2026-12-16); el ángulo no cambia
  const L = R.izq.p.largo + MEDIO_ANCHO;   // cambia con el largo y con el ancho
  if (reencuadra || Math.abs(L - largoEncuadre) > .5) { visor.encuadrar(cajaDe(R)); largoEncuadre = L; }
  pintarValores();
}
function refrescar() { pintarValores(); clearTimeout(pend); pend = setTimeout(() => generarYa(), 25); }
function pintarValores() {
  const e = $('#panel');
  $$('[data-k]', e).forEach(i => { i.value = get(i.dataset.k); i.style.setProperty('--p', (i.value - i.min) / (i.max - i.min)); });
  $$('[data-v]', e).forEach(i => { const v = get(i.dataset.v); i.textContent = typeof v === 'number' ? n1(v) : v ?? '—'; });
  if (M) $$('[data-m]', e).forEach(i => { i.textContent = n1(M.I[i.dataset.m]); });
  $$('[data-pon]', e).forEach(b => { const [k, v] = b.dataset.pon.split('='); const si = String(get(k)) === v; b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); });
  $$('[data-elem]', e).forEach(b => { const si = b.dataset.elem in S.el; b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); });
  const sig = $('.nav .sig'); if (sig && pantalla.tipo === 'paso') sig.disabled = !PASOS[pantalla.i].listo();
}
let tAviso; function aviso(t) { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => { a.hidden = true; }, 3600); }

// ---------- Piezas de los pasos ----------
const op = (k, v, sub = '', txt = v) => `<button class="op" data-pon="${k}=${esc(v)}"><b>${esc(txt)}</b><span>${esc(sub)}</span></button>`;
const barra = (k, t, u = 'mm') => { const d = k.startsWith('el:') ? PAR.el : PAR[k]; return `<label class="fino"><span>${t}</span><input type="range" data-k="${k}" min="${d.min}" max="${d.max}" step="${d.paso}" aria-label="${esc(t)}"><b><i data-v="${k}"></i> ${u}</b></label>`; };
const porque = t => `<details class="porque"${aprendiz() ? ' open' : ''}><summary>¿Por qué?</summary><p>${t}</p></details>`;
const nomHorma = id => HORMAS[id]?.nombre ?? id;
function avisosFabrica() {
  const a = [...AVISOS_ARCO.map(t => ['', t])];
  if (S.metodo === 'Fresado EVA' && R) {
    let zmax = 0; for (const p of ['izq', 'der']) for (const z of R[p].z) zmax = Math.max(zmax, z);
    if (zmax + 2 > S.bloque) a.push(['mal', `La plantilla mide ${n1(zmax)} mm de alto y el bloque ${n1(S.bloque)} mm: no cabe. Usa un bloque más alto.`]);
    if (!S.margen) a.push(['', 'Sin margen para pulir: el borde sale justo a la medida.']);
  }
  if (conGuia()) a.push(['', 'Sin escaneo: el largo y los anchos salen de la guía de tallas.']);
  return a.length ? `<ul class="avs">${a.map(([c, t]) => `<li class="${c}">${esc(t)}</li>`).join('')}</ul>` : '<ul class="avs"><li>Sin avisos.</li></ul>';
}

// ---------- Los pasos ----------
// listo() = qué hace falta para pasar al siguiente; resumen() = la línea del resumen final
const PASOS = [
  { titulo: '¿Cómo se va a hacer?', sub: 'Decide los materiales que se pueden elegir y el archivo que sale al final.', vista: '3d',
    html: () => `<div class="ops">${Object.keys(MATERIALES).map(m => op('metodo', m, MATERIALES[m].join(', '))).join('')}</div>
      ${S.metodo ? `<h3>Material</h3><div class="ops chicas">${MATERIALES[S.metodo].map(m => op('material', m)).join('')}</div>` : ''}
      ${porque('El proceso decide qué sale al final: en <b>Fresado EVA</b> la plantilla se talla de un bloque en la fresadora (VX1R); en <b>Impresión 3D</b> sale un STL para la impresora; la <b>Plantilla 3/4</b> llega solo hasta antes de los dedos. El material lo dice la orden del doctor: si no lo dice, pregunta antes de seguir.')}`,
    listo: () => S.metodo && S.material, resumen: () => `${S.metodo}, ${S.material}` },
  { titulo: '¿De dónde sale la medida?', sub: 'Con escaneo el largo sale del pie del paciente; si no hay, de la guía de tallas.', vista: '3d',
    html: () => `<div class="ops">
        <button class="op" data-pon="medida=escaneo" ${escaneo ? '' : 'disabled'}><b>Escaneo del pie</b><span>${escaneo ? 'El STL del escáner · cargado' : 'Este caso no tiene escaneo'}</span></button>
        <button class="op" disabled><b>Muestra 2D</b><span>La huella en papel · pronto</span></button>
        <button class="op" data-pon="medida=guia"><b>Guía de tallas</b><span>Largo y anchos del cuadro</span></button></div>
      <h3>Horma</h3><div class="ops chicas">${Object.keys(HORMAS).map(id => op('horma', id, '', nomHorma(id))).join('')}</div>
      ${porque(`Si hay escaneo, la plantilla toma el largo y el ancho del pie (el más grande de los dos pies). Si no, el largo sale del cuadro de tallas y en EVA se suman ${MARGEN_EVA} mm para pulir. La <b>horma</b> es la forma de partida: Guía de tallas para casi todo; Chimpunes y Crocs solo para esos calzados.`)}`,
    listo: () => !!S.medida, resumen: () => `${S.medida === 'escaneo' ? 'Escaneo del pie' : 'Guía de tallas'}, horma ${nomHorma(S.horma)}` },
  { titulo: () => conGuia() ? '¿Qué talla usa?' : 'Medidas del escaneo', sub: () => conGuia() ? 'El largo y los anchos salen del cuadro de tallas.' : 'El largo y el ancho salen del pie. Mira el pie en azul sobre la plantilla.', vista: 'arriba', pie: true,
    html: () => `${conGuia() ? `<div class="tallas">${TALLAS.map(t => `<button data-pon="talla=${t.us}" aria-label="Talla US ${t.us}, EU ${t.eu}"><b>${t.us}</b><span>EU ${t.eu}</span></button>`).join('')}</div>` : ''}
      <p class="dato">Plantilla de <b><i data-v="largo"></i> mm</b>${S.margen ? ` + <b>${n1(S.margen)} mm</b> para pulir` : ''}, antepié de <b><i data-m="anchoAntepie"></i> mm</b></p>
      <h3>Si el doctor pidió otra medida</h3>${barra('largo', 'Largo')}${barra('ancho', 'Ancho antepié')}${barra('margen', 'Margen para pulir')}
      ${porque(conGuia() ? 'El cuadro es la guía de tallas USA (hombre) con su número EU. Solo mueve los deslizadores si la orden trae un largo o un ancho en milímetros.' : 'Con escaneo la plantilla mide lo mismo que el pie más grande, redondeado a 0,5 mm. Revisa que el azul y la plantilla coincidan en el talón y en la punta: si no, el escaneo puede estar mal tomado.')}`,
    listo: () => !conGuia() || !!S.talla, resumen: () => conGuia() ? `US ${S.talla}, ${n1(S.largo)} mm` : `${n1(S.largo)} mm, del escaneo` },
  { titulo: '¿Dónde la va a usar?', sub: 'El zapato define cuánto puede abultar la plantilla.', vista: 'atras',
    html: () => `<div class="ops chicas">${Object.keys(CALZADOS).map(c => op('calzado', c)).join('')}</div>
      <h3>Volumen</h3><div class="ops">${op('tipo', 'Delgado', 'Copa 10 mm, antepié 1,5 mm')}${op('tipo', 'Estándar', 'Copa 14 mm, antepié 2 mm')}</div>
      ${porque('Al elegir el calzado el volumen se pone solo: <b>delgado</b> para zapatos de vestir, botines, mocasines, sandalias, chimpunes y Crocs; <b>estándar</b> para urbanas, deportivas, running y botas. Cámbialo solo si el doctor lo pide.')}`,
    listo: () => !!S.calzado, resumen: () => `${S.calzado}, volumen ${S.tipo.toLowerCase()}` },
  { titulo: '¿Cómo es el arco?', sub: 'Empieza por el tipo de pie y afina si hace falta.', vista: 'lado',
    html: () => `<div class="ops">${Object.keys(ARCOS).map(a => op('tipoArco', a, ARCOS[a] + ' mm de alto')).join('')}</div>
      <h3>Afinar</h3>${barra('arco', 'Alto')}${barra('apice', 'Mover sali (hacia los dedos)')}${barra('arcoMed', 'Subir o bajar el arco')}${barra('largoArco', 'Largo del arco', '%')}
      ${porque('El arco es una loma pareja: sube y baja suave. Su parte más alta solo se corre con <b>Mover sali</b>, que corre la loma entera; <b>Largo del arco</b> la estira o la acorta. El arco queda siempre al menos 6 mm sobre la copa: si lo bajas más, sube solo y te avisa.')}`,
    listo: () => !!S.tipoArco, resumen: () => `${S.tipoArco}, ${n1(S.arcoI)}${S.arcoD !== S.arcoI ? ' / ' + n1(S.arcoD) : ''} mm` },
  { titulo: '¿Qué hay que corregir?', sub: 'Marca todo lo que pidió el doctor. Después ajusta la altura de cada uno.', vista: '3d',
    html: () => `${GRUPOS.map(g => `<div class="grupo"><span>${esc(g)}</span><div class="ops elems">${catalogo.filter(x => x.categoria === g).map(x => `<button class="op elemOp" data-elem="${x.id}" title="${esc(nomEl(x.id))}">${siluetaDe(x.id) ? `<i class="sil" style="--im:url('${siluetaDe(x.id)}')"></i>` : ''}<b>${esc(nomEl(x.id))}</b></button>`).join('')}</div></div>`).join('')}
      ${Object.keys(S.el).length ? '<h3>Alturas</h3>' : ''}${Object.keys(S.el).map(id => `<div class="elem">${S.partidos.includes(id)
        ? barra(`el:${id}:I`, nomEl(id) + ', izquierdo') + barra(`el:${id}:D`, nomEl(id) + ', derecho') + `<button class="partir" data-juntar="${id}">Igual en los dos pies</button>`
        : barra(`el:${id}`, nomEl(id)) + `<button class="partir" data-partir="${id}">Distinto en cada pie</button>`}</div>`).join('')}
      ${porque('Pon la altura que dice la orden para cada pie. Si un pie no lo lleva, usa <b>Distinto en cada pie</b> y déjalo en 0. Las descargas hunden la plantilla en vez de subirla.')}`,
    listo: () => true, resumen: () => Object.entries(S.el).filter(([, e]) => e.I || e.D).map(([id, e]) => `${nomEl(id)} ${e.I === e.D ? n1(e.I) : n1(e.I) + ' / ' + n1(e.D)} mm`).join(', ') || 'ninguno' },
  { titulo: '¿Dónde se fabrica?', sub: 'Lo que necesita la máquina para que el archivo salga bien.', vista: 'lado',
    html: () => `${S.metodo === 'Fresado EVA'
        ? `${barra('bloque', 'Alto del bloque de EVA')}<div class="ops"><button class="op si"><b>Sensor Medica VX1R</b><span>Bloque de 350 × 260 mm</span></button></div>`
        : `<div class="ops">${op('maquina', 'Bambu Lab H2D', 'TPU')}${op('maquina', 'PodoTec3D', 'Cinta · beta')}</div>`}
      <h3>Revisión</h3>${avisosFabrica()}
      ${porque('Los bloques de EVA van de 26 a 30 mm: la plantilla más alta tiene que entrar con un poco de sobra. Lee los avisos de la revisión: no impiden seguir, pero cada uno es algo que alguien tiene que haber decidido a propósito.')}`,
    listo: () => S.metodo === 'Fresado EVA' || !!S.maquina, resumen: () => S.metodo === 'Fresado EVA' ? `Fresadora, bloque de ${n1(S.bloque)} mm` : S.maquina },
];
const valor = (v, s) => typeof v === 'function' ? v(s) : v;

// ---------- Avance guardado (en esta PC, por usuario) ----------
const quien = () => { try { return localStorage.getItem('plantillas.ultimoUsuario') || 'invitado'; } catch { return 'invitado'; } };
const CLAVE = () => 'plantillas.guia.' + quien();
const avance = () => { try { return JSON.parse(localStorage.getItem(CLAVE())) ?? {}; } catch { return {}; } };
const guardarAvance = (id, r) => { try { localStorage.setItem(CLAVE(), JSON.stringify({ ...avance(), [id]: r })); } catch { /* sin almacenamiento */ } };
// el "¿Por qué?" viene abierto hasta que termina los 4 casos
const aprendiz = () => CASOS.casos.some(c => !avance()[c.id]?.bien);

// ---------- Revisión del caso ----------
function revisar() {
  const e = caso.espera, f = [];
  const fila = (paso, nombre, tuyo, pide, ok, nota = '') => f.push({ paso, nombre, tuyo, pide, ok, nota });
  const nombreMedida = m => m === 'escaneo' ? 'Escaneo del pie' : m === 'guia' ? 'Guía de tallas' : m ?? '—';
  if (e.metodo) fila(0, 'Proceso', S.metodo, e.metodo, S.metodo === e.metodo);
  if (e.material) fila(0, 'Material', S.material, e.material, S.material === e.material);
  if (e.medida) fila(1, 'Medida', nombreMedida(S.medida), nombreMedida(e.medida), S.medida === e.medida, e.medida === 'escaneo' ? 'Si hay escaneo, la medida sale del pie.' : '');
  if (e.horma) fila(1, 'Horma', nomHorma(S.horma), nomHorma(e.horma), S.horma === e.horma);
  if (e.talla) fila(2, 'Talla', S.talla ? 'US ' + S.talla : '—', 'US ' + e.talla, S.talla === e.talla && S.largo === TALLAS.find(t => t.us === e.talla)?.largo, S.talla === e.talla ? 'La talla está bien pero cambiaste el largo a mano.' : '');
  if (e.medida === 'escaneo' && escaneo) {
    const largo = Math.round(Math.max(...['izq', 'der'].map(l => escaneo[l]?.m.largo ?? 0)) * 2) / 2;
    fila(2, 'Largo', n1(S.largo) + ' mm', n1(largo) + ' mm', Math.abs(S.largo - largo) <= TOL.largo);
  }
  if (e.margen != null) fila(2, 'Margen', n1(S.margen) + ' mm', n1(e.margen) + ' mm', Math.abs(S.margen - e.margen) < .01, `En EVA con guía de tallas se suman ${MARGEN_EVA} mm para pulir.`);
  if (e.calzado) fila(3, 'Calzado', S.calzado, e.calzado, S.calzado === e.calzado);
  if (e.tipo) fila(3, 'Volumen', S.tipo, e.tipo, S.tipo === e.tipo);
  if (e.arco != null) for (const [L, n] of [['I', 'izquierdo'], ['D', 'derecho']]) {
    const a = typeof e.arco === 'object' ? e.arco[L] : e.arco;
    fila(4, 'Arco ' + n, n1(S['arco' + L]) + ' mm', n1(a) + ' mm', Math.abs(S['arco' + L] - a) <= TOL.arco);
  }
  if (e.apice != null) fila(4, 'Mover sali', n1(S.apiceI) + ' mm', n1(e.apice) + ' mm', Math.abs(S.apiceI - e.apice) <= TOL.apice && Math.abs(S.apiceD - e.apice) <= TOL.apice);
  const pedidos = e.elementos ?? {};
  for (const [id, h] of Object.entries(pedidos)) for (const [L, n] of [['I', 'izq.'], ['D', 'der.']]) {
    const t = S.el[id]?.[L] ?? 0;
    fila(5, `${nomEl(id)} ${n}`, t ? n1(t) + ' mm' : 'no lleva', h[L] ? n1(h[L]) + ' mm' : 'no lleva', Math.abs(t - h[L]) <= TOL.elemento);
  }
  for (const [id, h] of Object.entries(S.el)) if (!(id in pedidos) && (h.I || h.D)) fila(5, nomEl(id), 'puesta', 'no la pidió', false, 'Pon solo lo que dice la orden.');
  if (e.bloque != null) fila(6, 'Bloque', n1(S.bloque) + ' mm', n1(e.bloque) + ' mm', Math.abs(S.bloque - e.bloque) <= TOL.bloque);
  return f;
}

// ---------- Pantallas ----------
let pantalla = { tipo: 'portada' }, verIndicacion = false, flujoAbierto = null;
// los 8 pasos de la portada: un clic muestra qué se hace en cada uno y por qué importa (Ernesto, 2026-12-16)
const FLUJO = [
  ['Proceso', 'Eliges si la plantilla se fresa en EVA o se imprime en 3D, y el material. De eso depende qué grosores se pueden usar y qué archivo sale al final. Si eliges mal, la plantilla no sale de la máquina que corresponde.'],
  ['Medida', 'Decides de dónde sale el largo de la plantilla: del escaneo del pie, si el doctor lo mandó, o de la guía de tallas, si no hay. Con escaneo la plantilla calza con el pie real del paciente.'],
  ['Talla', 'Con la guía de tallas eliges la talla US y el programa pone el largo y los anchos del cuadro. Con escaneo revisas las medidas que salen del pie. Una talla equivocada deja la plantilla corta o hace que no entre en el zapato.'],
  ['Calzado', 'Eliges dónde la va a usar el paciente: zapatos, zapatillas, botas, chimpunes… El grosor varía dependiendo del tipo de calzado.'],
  ['Arco', 'Pones la altura del arco según el tipo de pie (plano, neutro o cavo): muy alto molesta, muy bajo no sostiene.'],
  ['Correcciones', 'Agregas los elementos que pidió el doctor (cuñas, olivas, barras, descargas) y su altura en cada pie. Son el tratamiento: hay que poner exactamente lo que dice la orden, ni más ni menos.'],
  ['Máquina', 'Revisas lo que necesita la máquina: el bloque de EVA para la fresadora o la impresora 3D. Si el bloque es corto o falta el margen para pulir, la plantilla sale incompleta.']
];
const panel = $('#panel');
const cabecera = () => `<div class="arriba"><span class="marca">limablue plantillas · Primeros pasos</span>
  ${caso && pantalla.tipo !== 'ficha' ? `<button class="caso" data-indicacion aria-expanded="${verIndicacion}" aria-controls="orden">${verIndicacion ? 'Ocultar la orden' : 'Lo que pidió el doctor'}</button>` : ''}
  ${pantalla.tipo === 'portada' ? '<a class="salir" href="./">Volver al programa</a>' : '<button class="salir" data-ir="portada">Salir del caso</button>'}</div>`;
// La orden del doctor queda a la vista mientras se diseña (Ernesto, 2026-12-23): franja encima del 3D, que no tapa la
// plantilla. El botón de arriba la oculta o la vuelve a mostrar, y queda como se dejó al pasar de paso.
function pintarOrden() {
  const c = $('#orden'), ver = !!caso && verIndicacion && !['portada', 'ficha'].includes(pantalla.tipo);
  c.hidden = !ver;
  c.innerHTML = ver ? `<h3>Lo que pidió el doctor</h3><ol>${caso.indicacion.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '';
}

// la vista de la pantalla que se ve (al entrar y con doble clic)
function ponerVista() {
  if (enPortada) return visor.girarA(VISTA_PORTADA.giro, VISTA_PORTADA.elev, true);
  visor.vista(pantalla.tipo === 'paso' ? PASOS[pantalla.i].vista ?? '3d' : '3d');
}
function pintar(mueve = true) {
  const t = pantalla.tipo;
  let html = cabecera();
  if (t === 'portada') {
    const a = avance(), hechos = CASOS.casos.filter(c => a[c.id]?.bien).length;
    html += `<div class="cuerpo"><h2>Bienvenido al área de diseño</h2>
      <p class="sub">Aquí aprendes a armar una plantilla de principio a fin. Vas a hacer 4 diseños de práctica: lees lo que pidió el doctor, respondes una pregunta a la vez y al final la guía revisa tu diseño.</p>
      <ol class="flujo">${FLUJO.map(([n], i) => `<li><button data-flujo="${i}" aria-expanded="${flujoAbierto === i}" aria-controls="flujoTexto">${i + 1}. ${n}</button></li>`).join('')}<li class="sinBoton">${FLUJO.length + 1}. Resumen</li></ol>
      ${flujoAbierto != null ? `<div class="flujoTexto" id="flujoTexto" role="region" aria-label="${esc(FLUJO[flujoAbierto][0])}"><b>${flujoAbierto + 1}. ${FLUJO[flujoAbierto][0]}</b><p>${FLUJO[flujoAbierto][1]}</p></div>` : ''}
      <h3>Tus casos de práctica · ${hechos} de ${CASOS.casos.length} bien</h3>
      <div class="casos">${CASOS.casos.map((c, i) => { const r = a[c.id]; return `<button class="cartaCaso ${r?.bien ? 'hecho' : ''}" data-caso="${i}"><span class="n">${i + 1}</span>
        <span><b>${esc(c.titulo)}${c.borrador ? '<i class="borrador">BORRADOR</i>' : ''}</b><span>${esc(c.paciente.nombre)} · ${c.escaneo ? 'con escaneo' : 'guía de tallas'}</span></span>
        <span class="est">${r ? (r.bien ? 'Bien' : `${r.aciertos} de ${r.total}`) : 'Pendiente'}</span></button>`; }).join('')}</div>
      <button class="libre" data-libre>Practicar libre, sin caso</button></div>`;
  } else if (t === 'ficha') {
    const p = caso.paciente;
    html += `<div class="cuerpo ficha"><h2>${esc(caso.titulo)}</h2><p class="sub">Lee la orden con calma. Queda a la vista mientras diseñas.</p>
      <dl><dt>Paciente</dt><dd>${esc(p.nombre)}</dd><dt>Edad</dt><dd>${esc(p.edad)} años</dd><dt>Ocupación</dt><dd>${esc(p.ocupacion)}</dd><dt>Motivo</dt><dd>${esc(caso.motivo)}</dd>
      <dt>Escaneo</dt><dd>${caso.escaneo ? (escaneo ? 'Sí, los dos pies (en azul a la derecha)' : 'No se pudo leer') : 'No hay'}</dd></dl>
      <h3>Lo que pidió el doctor</h3><ol class="pide">${caso.indicacion.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
      <div class="nav"><button data-ir="portada">Atrás</button><button class="sig" data-paso="0">Empezar el diseño</button></div>`;
  } else if (t === 'paso') {
    const i = pantalla.i, P = PASOS[i];
    html += `<div class="avance" role="group" aria-label="Pasos">${[...PASOS, null].map((p, k) => `<button data-paso="${k}" class="${k < i ? 'hecho' : k === i ? 'si' : ''}" aria-label="Paso ${k + 1}"></button>`).join('')}</div>
      <div class="cuerpo"><h2>${valor(P.titulo)}</h2><p class="sub">${valor(P.sub)}</p>${P.html()}</div>
      <div class="nav"><button data-paso="${i - 1}" ${i ? '' : 'hidden'}>Atrás</button><button class="sig" data-paso="${i + 1}">Seguir</button></div>`;
  } else if (t === 'resumen') {
    html += `<div class="avance" role="group" aria-label="Pasos">${[...PASOS, null].map((p, k) => `<button data-paso="${k}" class="${k < PASOS.length ? 'hecho' : 'si'}" aria-label="Paso ${k + 1}"></button>`).join('')}</div>
      <div class="cuerpo"><h2>Todo listo para fabricar</h2><p class="sub">Revisa el resumen. Toca una línea para volver a ese paso.</p>
      <div class="resumen">${PASOS.map((p, k) => `<button data-paso="${k}"><span>${['Se hace en', 'Medida', 'Talla', 'Para', 'Arco', 'Elementos', 'Máquina'][k]}</span><b>${esc(p.resumen())}</b></button>`).join('')}</div>
      <button class="grande" ${caso ? 'data-revisar' : 'data-ir="portada"'}>${caso ? 'Revisar mi diseño' : 'Terminar la práctica'}</button></div>
      <div class="nav"><button data-paso="${PASOS.length - 1}">Atrás</button><span></span></div>`;
  } else if (t === 'revision') {
    const f = pantalla.filas, ok = f.filter(x => x.ok).length, bien = ok === f.length, sigue = CASOS.casos.indexOf(caso) + 1;
    html += `<div class="cuerpo"><h2>${bien ? '¡Diseño correcto!' : 'Hay cosas por corregir'}</h2>
      <div class="nota"><b>${ok} de ${f.length}</b><span>${bien ? 'Todo coincide con lo que pidió el doctor.' : 'Toca una línea en rojo para volver a ese paso y corregirla.'}</span></div>
      <div class="revision">${f.map(x => `<button data-paso="${x.paso}" class="${x.ok ? '' : 'mal'}"><span class="m" aria-label="${x.ok ? 'Bien' : 'Mal'}">${x.ok ? '✓' : '✗'}</span><span>${esc(x.nombre)}</span>
        <b>${esc(x.tuyo ?? '—')}${x.ok ? '' : ` <span>· pidió: ${esc(x.pide)}</span>`}${!x.ok && x.nota ? `<em>${esc(x.nota)}</em>` : ''}</b></button>`).join('')}</div>
      ${bien && sigue < CASOS.casos.length ? `<button class="grande" data-caso="${sigue}">Siguiente caso</button>` : ''}
      ${bien && sigue >= CASOS.casos.length ? `<button class="grande" data-ir="portada">Volver a los casos</button>` : ''}</div>
      <div class="nav"><button data-ir="portada">Volver a los casos</button>${bien ? '<span></span>' : `<button class="sig" data-paso="${f.find(x => !x.ok).paso}">Corregir</button>`}</div>`;
  }
  panel.innerHTML = html; pintarOrden();
  // vista del 3D y escaneo de cada pantalla
  const P = t === 'paso' ? PASOS[pantalla.i] : null;
  const quiere = t === 'ficha' || (P?.pie && !conGuia());
  if (quiere !== verPie || (t === 'portada') !== enPortada) { verPie = quiere; enPortada = t === 'portada'; generarYa(); }
  $('#etiqueta').textContent = verPie && escaneo ? 'Azul transparente: el escaneo del pie' : caso ? caso.paciente.nombre : 'Plantilla de ejemplo';
  $('#cubo').hidden = t === 'portada' || t === 'ficha';
  if (mueve) ponerVista();
  pintarValores();
  panel.querySelector('.cuerpo')?.scrollTo?.(0, 0);
}

function irPaso(i) {
  if (i < 0) { pantalla = caso ? { tipo: 'ficha' } : { tipo: 'portada' }; return pintar(); }
  // no se salta un paso sin responder (sí se puede volver atrás o ir a uno ya respondido)
  const falta = PASOS.findIndex((p, k) => k < i && !p.listo());
  if (falta >= 0) { aviso(`Primero responde el paso ${falta + 1}: ${valor(PASOS[falta].titulo)}`); i = falta; }
  pantalla = i >= PASOS.length ? { tipo: 'resumen' } : { tipo: 'paso', i }; pintar();
}
async function abrirCaso(i) {
  caso = CASOS.casos[i]; S = NUEVO(); escaneo = null; verIndicacion = true;
  if (caso.escaneo) {
    try {
      escaneo = {};
      for (const lado of ['izq', 'der']) if (caso.escaneo[lado]) { const t = orientar(leerSTL(await (await leer(caso.escaneo[lado])).arrayBuffer())); escaneo[lado] = { t, m: medirEscaneo(t), malla: mallaEscaneo(t) }; }
    } catch (e) { escaneo = null; aviso('No se pudo abrir el escaneo del caso: ' + e.message); }
  }
  pantalla = { tipo: 'ficha' }; verPie = false; generarYa(true); pintar();
}

panel.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if ('flujo' in d) { flujoAbierto = flujoAbierto === +d.flujo ? null : +d.flujo; pintar(false); panel.querySelector(`[data-flujo="${d.flujo}"]`)?.focus(); return; }
  if ('caso' in d) return abrirCaso(+d.caso);
  if ('libre' in d) { caso = null; escaneo = null; S = NUEVO(); generarYa(true); return irPaso(0); }
  if (d.ir === 'portada') { caso = null; escaneo = null; S = NUEVO(); pantalla = { tipo: 'portada' }; verIndicacion = false; generarYa(true); return pintar(); }
  if ('indicacion' in d) { verIndicacion = !verIndicacion; return pintar(false); }
  if ('paso' in d) return irPaso(+d.paso);
  if ('revisar' in d) {
    const filas = revisar(), ok = filas.filter(x => x.ok).length;
    guardarAvance(caso.id, { aciertos: ok, total: filas.length, bien: ok === filas.length, fecha: new Date().toISOString() });
    pantalla = { tipo: 'revision', filas }; return pintar();
  }
  if (d.pon) { const [k, v] = d.pon.split('='); poner(k, v); generarYa(); return pintar(false); }
  if (d.elem) { const id = d.elem; if (id in S.el) { delete S.el[id]; S.partidos = S.partidos.filter(x => x !== id); } else { const h = ELEM[id].altura ?? 3; S.el[id] = { I: h, D: h }; } generarYa(); return pintar(false); }
  if (d.partir) { S.partidos.push(d.partir); return pintar(false); }
  if (d.juntar) { const e = S.el[d.juntar]; e.D = e.I; S.partidos = S.partidos.filter(x => x !== d.juntar); generarYa(); return pintar(false); }
});
panel.addEventListener('input', ev => { const k = ev.target.dataset?.k; if (k) cambiar(k, ev.target.value); });
// al soltar un deslizador se repinta el paso (los avisos de la máquina y el resumen dependen de los valores)
panel.addEventListener('change', ev => { if (ev.target.dataset?.k && pantalla.tipo === 'paso' && pantalla.i === 6) { generarYa(); pintar(false); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && verIndicacion) { verIndicacion = false; pintar(false); } });
// el 3D cambia de tamaño con la ventana y al mostrar u ocultar la orden: se vuelve a encuadrar
new ResizeObserver(() => { if (R) visor.encuadrar(cajaDe(R)); }).observe(lienzo);

generarYa(true); visor.girarA(VISTA_PORTADA.giro, VISTA_PORTADA.elev, true); pintar(false);
$('#cargando').remove();
