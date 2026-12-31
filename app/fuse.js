// Impresión → Formlabs Fuse 1 / 1+ (SLS). Ernesto, 2026-12-16: "como lo que hicimos con la impresora de cinta" y armar el
// lote en el programa en vez de en PreForm.
//   - Preparar (beta, 2026-12-21): las plantillas de la cola de impresión (o cualquier STL) se acomodan en la cámara. Las
//     herramientas son las de PreForm que sirven para plantillas: compactar, mover, girar, duplicar, etiquetar, cortar por
//     capas y revisar. El motor es PreFormServer (servidor/fuse.js); sin él se puede armar igual con un acomodo simple.
//   - El lote se guarda en <carpeta de trabajo>/Fuse/Lotes/<nombre>: lote.form (se abre en PreForm y se envía), un STL por
//     pieza ya en su lugar y lote.json. Las etiquetas van solo en el .form (PreForm no las exporta a STL).
//   - Fuera a propósito: Tamaño (cambiaría la medida del paciente), Ahuecar, Orificio, Textura y Jaula.
//   - Enviar (2026-12-23): sube el lote a la cola de la Fuse 1+ por su IP (está en otra sede); lo arranca alguien en su pantalla.
//   - En la máquina: la Fuse dibujada con lo que informa y su lote en 3D (app/fuseMaquina.js, app/fuseCamara.js) y sus avisos (app/fuseAvisos.js); lotes y fallas (app/fuseLotes.js) y el
//     mantenimiento usa los tiempos oficiales de Formlabs (servidor/fuseMant.js).
//   - Ver cómo se imprime (28/12, Ernesto eligió "Desempolvado"): animación del lote capa por capa (app/vistaFuse.js).
//   - Las Motion van en horizontal (28/12, Ernesto), en pila y con la base hacia abajo; las demás, de pie. Compactar no las
//     pone de pie: PreForm solo mueve las otras.
// Las cuentas (choques, corte, pila, lugar de la etiqueta) están en app/fuseLote.js.
import { pintarMaquina } from './fuseMaquina.js';
import { pintarLotes, pintarFallas } from './fuseLotes.js';
import { svgDeCola } from '../motor/dibujoBase.js';
import { huecosDeCola } from '../motor/texturas.js';
import { crearVisor, crearCubo } from './visor.js';
import { crearVistaFuse } from './vistaFuse.js';
import { generar, prepararAcabado, prepararHorma, solido, volumen, aSTL } from '../motor/plantilla.js';
import { leerSTL } from '../motor/escaneo.js';
import { IDENTIDAD, caja3, celdas, choquesDe, crearPila, dentro, enHorizontal, enSuLugar, girarPieza, lugarEtiqueta, pintarCorte, tramosEn, yaGirada } from './fuseLote.js';
import { puede, servidorUsuarios, tokenSesion } from './sesion.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = v => v == null || !Number.isFinite(v) ? '–' : String(Math.round(v * 10) / 10).replace('.', ',');
const n2 = v => String(Math.round(v * 100) / 100).replace('.', ',');
const n0 = v => v == null || !Number.isFinite(v) ? '–' : String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ' ');   // miles con espacio: la coma acá es decimal
const dur = h => { if (h == null || !Number.isFinite(h)) return '–'; const m = Math.round(h * 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };
const fecha = s => s ? new Date(s).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '–';
const hora = ms => { const d = new Date(ms), hoy = new Date(), hh = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toDateString() === hoy.toDateString() ? `hoy ${hh}` : d.toDateString() === new Date(hoy.getTime() + 864e5).toDateString() ? `mañana ${hh}` : d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }) + ' ' + hh; };

// ---- la máquina (ficha de Formlabs: cámara de 165 × 165 × 300 mm, capa de 110 µm) ----
// mmHora (cuánto sube por hora) y la densidad del polvo suelto son de EJEMPLO: el tiempo real lo da PreForm.
export const MODELOS = {
  fuse1: { nombre: 'Fuse 1', codigo: 'PILK-1-0', x: 165, y: 165, z: 300, mmHora: 8, materiales: ['pa12', 'pa11', 'pa12gf', 'tpu90'] },
  fuse1mas: { nombre: 'Fuse 1+', codigo: 'FS30-1-0', x: 165, y: 165, z: 300, mmHora: 24, materiales: ['pa12', 'pa12t', 'pa12w', 'pa12gf', 'pa11', 'pa11pro', 'pa11cf', 'pp', 'tpu90'] },
};
// densidad de la pieza (g/cm³) solo para el estimado; código = el de PreForm; techo = mm de arriba de la cámara que PreForm
// no deja usar con ese material (medido el 2026-12-21, el peor de sus ajustes)
export const MATERIALES = {
  pa12: { nombre: 'Nylon 12', codigo: 'FLP12G01', techo: 6, densidad: 0.96 }, pa12t: { nombre: 'Nylon 12 Tough', codigo: 'FLP12T01', techo: 7.5, densidad: 0.96 },
  pa12w: { nombre: 'Nylon 12 White', codigo: 'FLP12W01', techo: 6.3, densidad: 0.96 }, pa12gf: { nombre: 'Nylon 12 GF', codigo: 'FLP12B01', techo: 4.6, densidad: 1.3 },
  pa11: { nombre: 'Nylon 11', codigo: 'FLP11B01', sep: 6, techo: 5.8, densidad: 1.03 }, pa11pro: { nombre: 'Nylon 11 Pro', codigo: 'FLP11P01', techo: 7.6, densidad: 1.03 },
  pa11cf: { nombre: 'Nylon 11 CF', codigo: 'FLP11C01', techo: 8.4, densidad: 1.1 }, pp: { nombre: 'Polipropileno', codigo: 'FLPLPG01', techo: 4.1, densidad: 0.85 },
  tpu90: { nombre: 'TPU 90A', codigo: 'FLTP9G01', techo: 5.1, densidad: 1.1 },
};
const CAPA = 0.11, POLVO_SUELTO = 0.5, MARGEN = 5;   // mm, g/cm³, mm a las paredes
const PARED = 6.1;   // a los costados: un poco más, porque las esquinas de la cámara son redondas
const COLORES = [[0.16, 0.42, 0.85], [0.93, 0.52, 0.16], [0.2, 0.66, 0.42], [0.78, 0.25, 0.4], [0.5, 0.36, 0.8], [0.1, 0.6, 0.7], [0.75, 0.6, 0.1], [0.45, 0.45, 0.5]];

// estado (se mantiene al ir y volver de la pantalla)
const E = { pest: 'lote', prueba: false, modelo: 'fuse1mas', material: 'pa12', ajuste: null, sep: 4, sepPedida: 4, sepMat: null, fuera: new Set(), stl: [], preform: null, alPreform: null,
  // lugar de cada pieza (id → { m, p }); tocado = ya no se acomoda solo; sobran = no entraron; atras = para deshacer
  lugar: new Map(), envio: null, tocado: false, sobran: new Set(), fijas: new Set(), postura: new Map(), copias: [], etiquetas: new Map(), etq: { modo: 'relieve', alto: 6 }, grados: 90, atras: [] };
const cacheCanto = new WeakMap();
let soltarActual = null;
export function soltarFuse() { soltarActual?.(); soltarActual = null; }

// forma guardada en la cola (Float32 en base64) → sólido (triángulos)
const deB64 = s => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return new Float32Array(b.buffer); };
const cacheTri = new Map();
function triDeCola(it, lado) {
  const k = it.id + ':' + lado + ':' + it.enviado;
  if (!cacheTri.has(k)) { const f = it[lado]; cacheTri.set(k, solido({ ns: f.ns, nr: f.nr, x: deB64(f.x), y: deB64(f.y), z: deB64(f.z), zb: deB64(f.zb), svg: svgDeCola(f.svg), huecos: huecosDeCola(f.huecos) })); }
  return cacheTri.get(k);
}
// Prueba con plantillas 3/4 (Ernesto, 2026-12-28): pares de ejemplo hechos con el motor de verdad, como las 3/4 de PA11
// (hueca por debajo 2 mm, corte redondeado, nervaduras). No son de ningún paciente y no tocan la cola.
const TALLAS_PRUEBA = [240, 250, 260];
const TRES_CUARTOS = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9, forma: 'cascaron', espesor: 2, corte: 'redondeado', nervaduras: true, talonPlano: true };
let piezas34 = null;
function pruebas34() {
  return piezas34 ??= (async () => {
    const leer = async r => { const x = await fetch(new URL('../biblioteca/' + r, import.meta.url)); if (!x.ok) throw new Error(`falta biblioteca/${r}`); return x.json(); };
    const bib = await leer('biblioteca.json'), h = bib.hormas[0], [dh, da] = await Promise.all([leer(h.archivo), leer(bib.acabados[0].archivo)]);
    const horma = prepararHorma(dh, h.ref), acabado = prepararAcabado(da), out = [];
    for (const largo of TALLAS_PRUEBA) for (const lado of ['der', 'izq']) {
      const tri = solido(generar(horma, { largo, antepie: 2, copa: 14, arco: 18, acabado, canto: 1.2, lado, tresCuartos: TRES_CUARTOS })), pac = `Prueba 3/4 · ${largo} mm`;
      out.push({ id: `p34-${largo}:${lado}`, paciente: pac, nombre: `${pac} · ${lado === 'izq' ? 'izquierdo' : 'derecho'}`, extra: 'Motion 3/4', lado, de: { stl: { tri }, prueba: true } });
    }
    return out;
  })().catch(e => { piezas34 = null; throw e; });
}
// De pie: el lado más largo va hacia arriba (Z, la cámara tiene 300 mm), el siguiente a lo ancho (X). Es un giro, no
// un espejo: si la permutación de ejes es impar se da vuelta un eje.
function deCanto(tri) {
  const [a, b] = caja3(tri), d = [0, 1, 2].map(k => b[k] - a[k]);
  const orden = [0, 1, 2].sort((i, j) => d[i] - d[j]);   // del más corto al más largo
  const [ey, ex, ez] = orden, par = ((ey - ex + 3) % 3 === 1) ? 1 : -1;   // signo para que sea un giro (det = +1)
  const out = new Float32Array(tri.length);
  for (let i = 0; i < tri.length; i += 3) { out[i] = tri[i + ex] - a[ex]; out[i + 1] = par * (tri[i + ey] - a[ey]); out[i + 2] = tri[i + ez] - a[ez]; }
  if (par < 0) for (let i = 1; i < out.length; i += 3) out[i] += d[ey];
  // abajo: hacia qué lado de Y quedó la cara de abajo (0 = no se sabe: la pieza no venía acostada)
  return { tri: out, w: d[ex], p: d[ey], h: d[ez], abajo: ey === 2 ? -par : 0 };
}

// ---- acomodo simple de prueba: capas de piezas de pie; en cada capa, rectángulos libres (MaxRects, el lado corto
// que mejor calza). PreForm acomoda más apretado (inclina y encaja piezas); esto es para ver la idea.
function acomodar(piezas, M, sep, techo, piso = MARGEN) {
  const W = M.x - 2 * PARED + sep, D = M.y - 2 * PARED + sep, ZT = M.z - techo;
  let resto = [...piezas].sort((a, b) => b.h - a.h || b.w * b.p - a.w * a.p), z0 = piso;
  const puestas = [];
  while (resto.length) {
    let libres = [{ x: 0, y: 0, w: W, d: D }], capa = [], alto = 0;
    for (const p of resto) {
      if (z0 + p.h > ZT) continue;
      let mejor = null;
      for (const giro of [0, 1]) {
        const w = (giro ? p.p : p.w) + sep, d = (giro ? p.w : p.p) + sep;
        for (const r of libres) if (w <= r.w + 1e-6 && d <= r.d + 1e-6) {
          const corto = Math.min(r.w - w, r.d - d), largo = Math.max(r.w - w, r.d - d);
          if (!mejor || corto < mejor.corto || (corto === mejor.corto && largo < mejor.largo)) mejor = { corto, largo, x: r.x, y: r.y, w, d, giro };
        }
      }
      if (!mejor) continue;
      capa.push({ ...p, x: PARED + mejor.x, y: PARED + mejor.y, z: z0, giro: mejor.giro }); alto = Math.max(alto, p.h);
      const u = { x: mejor.x, y: mejor.y, w: mejor.w, d: mejor.d }, nuevas = [];
      for (const r of libres) {
        if (u.x >= r.x + r.w || u.x + u.w <= r.x || u.y >= r.y + r.d || u.y + u.d <= r.y) { nuevas.push(r); continue; }
        if (u.x > r.x) nuevas.push({ x: r.x, y: r.y, w: u.x - r.x, d: r.d });
        if (u.x + u.w < r.x + r.w) nuevas.push({ x: u.x + u.w, y: r.y, w: r.x + r.w - u.x - u.w, d: r.d });
        if (u.y > r.y) nuevas.push({ x: r.x, y: r.y, w: r.w, d: u.y - r.y });
        if (u.y + u.d < r.y + r.d) nuevas.push({ x: r.x, y: u.y + u.d, w: r.w, d: r.y + r.d - u.y - u.d });
      }
      libres = nuevas.filter((r, i) => !nuevas.some((s, j) => j !== i && s.x <= r.x && s.y <= r.y && s.x + s.w >= r.x + r.w && s.y + s.d >= r.y + r.d && (j < i || s.w * s.d > r.w * r.d)));
    }
    if (!capa.length) break;
    puestas.push(...capa); const ids = new Set(capa.map(p => p.id)); resto = resto.filter(p => !ids.has(p.id));
    z0 += alto + sep;
  }
  return { puestas, fuera: resto };
}
// ---- mallas para el visor ----
function mallaTri(tri, col) {
  const n = tri.length / 3, pos = new Float32Array(tri), nor = new Float32Array(tri.length), c = new Float32Array(tri.length), idx = new Uint32Array(n);
  for (let i = 0; i < tri.length; i += 9) {
    const ux = tri[i + 3] - tri[i], uy = tri[i + 4] - tri[i + 1], uz = tri[i + 5] - tri[i + 2], vx = tri[i + 6] - tri[i], vy = tri[i + 7] - tri[i + 1], vz = tri[i + 8] - tri[i + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (let k = 0; k < 9; k += 3) { nor[i + k] = nx; nor[i + k + 1] = ny; nor[i + k + 2] = nz; c[i + k] = col[0]; c[i + k + 1] = col[1]; c[i + k + 2] = col[2]; }
  }
  for (let i = 0; i < n; i++) idx[i] = i;
  return { pos, nor, col: c, idx };
}
function cajaTri(x0, y0, z0, x1, y1, z1) {
  const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0], t = [];
  for (const F of [[[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]]) {
    const [a, b, c, d] = F.map(v => P(...v)); t.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  return t;
}
function mallaCamara(M, altoLote) {
  const r = 0.8, aristas = [];
  for (const [x, y] of [[0, 0], [M.x, 0], [0, M.y], [M.x, M.y]]) aristas.push(...cajaTri(x - r, y - r, 0, x + r, y + r, M.z));
  for (const z of [0, M.z]) { aristas.push(...cajaTri(-r, -r, z - r, M.x + r, r, z + r), ...cajaTri(-r, M.y - r, z - r, M.x + r, M.y + r, z + r), ...cajaTri(-r, -r, z - r, r, M.y + r, z + r), ...cajaTri(M.x - r, -r, z - r, M.x + r, M.y + r, z + r)); }
  const lista = [mallaTri(new Float32Array(aristas), [0.0, 0.27, 0.67]), mallaTri(new Float32Array(cajaTri(0, 0, -3, M.x, M.y, 0)), [0.82, 0.83, 0.86])];
  if (altoLote > 0) lista.push({ ...mallaTri(new Float32Array(cajaTri(0.5, 0.5, 0, M.x - 0.5, M.y - 0.5, altoLote)), [0.86, 0.8, 0.68]), alfa: 0.16 });
  return lista;
}
function juntar(lista) {
  const grupos = new Map();
  for (const m of lista) { if (!m || !m.idx.length) continue; const a = m.alfa ?? 1; if (!grupos.has(a)) grupos.set(a, []); grupos.get(a).push(m); }
  return [...grupos].map(([alfa, ms]) => {
    let nv = 0, ni = 0; for (const m of ms) { nv += m.pos.length; ni += m.idx.length; }
    const pos = new Float32Array(nv), nor = new Float32Array(nv), col = new Float32Array(nv), idx = new Uint32Array(ni);
    let o = 0, oi = 0;
    for (const m of ms) { pos.set(m.pos, o); nor.set(m.nor, o); col.set(m.col, o); const b = o / 3; for (let k = 0; k < m.idx.length; k++) idx[oi + k] = m.idx[k] + b; o += m.pos.length; oi += m.idx.length; }
    return { pos, nor, col, idx, alfa };
  });
}

// ---- cálculo rápido del lote (estimado; los números de verdad los da PreForm al revisar) ----
function medirLote(puestas, fuera, modelo, material) {
  const M = MODELOS[modelo], mat = MATERIALES[material];
  const alto = puestas.reduce((m, p) => Math.max(m, p.caja[1][2]), 0);
  const volPiezas = puestas.reduce((s, p) => s + p.vol, 0);                        // cm³
  const volCamara = M.x * M.y * Math.max(alto + MARGEN, 0) / 1000;                   // cm³ hasta la altura del lote
  const horas = alto ? (alto + MARGEN) / M.mmHora + 1.6 : 0;   // + precalentar y enfriar; la 1+ calza con PreForm (285 mm = 13,5 h, 2026-12-21)
  return { M, mat, puestas, fuera, alto, capas: Math.ceil((alto + MARGEN) / CAPA), densidad: volCamara ? volPiezas / volCamara * 100 : 0,
    gramos: volPiezas * mat.densidad, horas, polvoCamara: volCamara * POLVO_SUELTO / 1000 };
}

// ---- pedidos al motor de PreForm (servidor/fuse.js) ----
async function pedirFuse(parte, cuerpo, binario) {
  const crudo = cuerpo instanceof Blob;
  let r;
  try { r = await fetch(servidorUsuarios() + '/api/fuse/' + parte, { method: cuerpo ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tokenSesion(), ...(cuerpo && !crudo ? { 'Content-Type': 'application/json' } : {}) }, body: crudo ? cuerpo : cuerpo ? JSON.stringify(cuerpo) : undefined }); }
  catch { throw new Error('No se pudo hablar con el servidor del programa.'); }
  if (r.ok && binario) return r.blob();
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `El servidor respondió ${r.status}.`);
  return d;
}
const giradas = new WeakMap();   // giro → pieza ya girada para PreForm
const refDe = new WeakMap();   // forma → huella en el servidor (no se sube dos veces)
async function subirFormas(ps) {
  const formas = [...new Set(ps.map(p => p.tri))], ya = formas.filter(t => refDe.has(t));
  const faltan = ya.length ? new Set((await pedirFuse('falta', { refs: ya.map(t => refDe.get(t)) })).refs) : new Set();
  for (const t of formas) if (!refDe.has(t) || faltan.has(refDe.get(t))) refDe.set(t, (await pedirFuse('pieza', new Blob([aSTL(t, 'pieza')]))).ref);
}
const catalogoDe = () => E.preform?.catalogo?.[MODELOS[E.modelo].codigo]?.find(m => m.codigo === MATERIALES[E.material].codigo);
const ajusteDe = () => { const a = catalogoDe()?.ajustes ?? []; return a.find(x => x.codigo === E.ajuste) ?? a.find(x => x.nombre === 'Balanced') ?? a.find(x => x.nombre === 'Default') ?? a[0]; };
const letra = e => 0.6 * e.alto * [...e.texto].length;   // largo del texto en mm (la letra de PreForm es de ancho fijo)
// dibujo del texto sobre la pieza (solo para verlo: en el .form lo pone PreForm)
function trazosTexto(e) {
  const R = 6, W = Math.max(1, Math.round(letra(e) * R)), H = Math.round(e.alto * 1.3 * R), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.font = `${e.alto * R}px Consolas, monospace`; x.textBaseline = 'middle';
  const an = x.measureText(e.texto).width || 1; x.scale(W / an, 1); x.fillText(e.texto, 0, H / 2);
  const d = x.getImageData(0, 0, W, H).data, u = e.lado, n = e.normal, v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], sube = 0.35 + (e.desvio ?? 0), t = [];
  const P = (px, py) => [0, 1, 2].map(k => e.punto[k] + n[k] * sube + u[k] * (px - W / 2) / R + v[k] * (H / 2 - py) / R);
  const lleno = (f, i) => d[4 * (f * W + i) + 3] >= 110;
  for (let f = 0; f < H; f++) for (let i = 0; i < W; i++) {
    if (!lleno(f, i)) continue;
    const i0 = i; while (i < W && lleno(f, i)) i++;
    const a = P(i0, f), b = P(i, f), g = P(i, f + 1), h = P(i0, f + 1); t.push(...a, ...h, ...g, ...a, ...g, ...b);
  }
  return new Float32Array(t);
}

// ---- pantalla ----
// Dos partes como la cinta (Ernesto, 2026-12-16): "preparar" (armar el lote) y "maquina" (estado, historial, mantenimiento)
const PEST = [['impresion', 'Impresión'], ['lotes', 'Lotes'], ['fallas', 'Fallas'], ['mantenimiento', 'Mantenimiento']];

export async function pintarFuse(caja, ctx, parte = 'preparar') {
  soltarFuse();
  const P = a => puede('impresion', a), preparar = parte === 'preparar';
  if (!preparar && !PEST.some(([k]) => k === E.pest)) E.pest = 'impresion';
  caja.innerHTML = `<div class="inicio-titulo"><h2>Fuse 1 · ${preparar ? 'Preparar lote' : 'En la máquina'} <span class="etq-beta">beta</span></h2>
      <span class="nota-fresado" id="fuPreform">Buscando PreFormServer…</span></div>
    ${preparar ? '' : `<div class="lb fu-pest" role="tablist" aria-label="Fuse">${PEST.map(([k, n]) => `<button class="pil mini ${E.pest === k ? 'negra' : 'gris'}" role="tab" aria-selected="${E.pest === k}" data-fu="${k}">${n}</button>`).join('')}</div>`}
    <div id="fuCuerpo"></div>`;
  caja.querySelectorAll('[data-fu]').forEach(b => b.onclick = () => { E.pest = b.dataset.fu; pintarFuse(caja, ctx, parte); });
  revisarPreform(caja.querySelector('#fuPreform'));
  const cuerpo = caja.querySelector('#fuCuerpo');
  if (preparar) return pintarLote(cuerpo, ctx, P);
  if (E.pest === 'impresion') { soltarActual = pintarMaquina(cuerpo, ctx, { fuse: laFuse, estado: () => E.preform, material: m => m.material && (Object.values(MATERIALES).find(x => x.codigo === m.material)?.nombre ?? m.material), hora, pedir: pedirFuse, ponerIP,
    revisar: () => revisarPreform(caja.querySelector('#fuPreform')), irA: k => { E.pest = k; pintarFuse(caja, ctx, parte); }, preparar: () => document.querySelector('[data-pest-de="preparar"]')?.click(), puedeIP: () => P('modificar') && P('agregar') }); return; }
  const mat = k => MATERIALES[k]?.nombre ?? k ?? '–';
  if (E.pest === 'lotes') return pintarLotes(cuerpo, ctx, P, mat);
  if (E.pest === 'fallas') return pintarFallas(cuerpo, ctx, P, mat);
  return pintarMantenimiento(cuerpo, ctx, P);
}

const laFuse = () => { const e = E.preform; return e?.impresoras?.find(x => x.conectada && (!e.ip || x.ip === e.ip)); };
// material cargado en la Fuse: { clave de MATERIALES, nombre } (null si no lo informa)
const matDeFuse = () => { const c = laFuse()?.material; if (!c) return null; const k = Object.keys(MATERIALES).find(x => MATERIALES[x].codigo === c); return { k, nombre: k ? MATERIALES[k].nombre : c }; };
// pide la IP que sale en la pantalla de la Fuse y la prueba (el servidor la guarda para todos)
async function ponerIP() {
  const v = prompt('IP de la Fuse (sale en su pantalla, en los ajustes de red):', E.preform?.ip || ''); if (!v?.trim()) return false;
  try { const r = await pedirFuse('ip', { ip: v.trim() }); E.preform = { ...E.preform, ip: v.trim(), impresoras: [r.impresora] }; alert(`Conectada: ${r.impresora.nombre} (${r.impresora.id}).`); return true; }
  catch (e) { alert(e.message); return false; }
}

async function revisarPreform(el) {
  const decir = () => { if (!el.isConnected) return; const e = E.preform;
    el.innerHTML = e?.preform ? `Motor de PreForm conectado. ${laFuse() ? `<b>${esc(laFuse().nombre)}</b> conectada (${esc(laFuse().ip || laFuse().id)}).` : e.ip ? `La Fuse no contesta en ${esc(e.ip)}: ¿está encendida?` : 'Falta poner la IP de la Fuse.'}`
      : `<b>Sin PreForm.</b> ${esc(e?.motivo ?? 'No se pudo preguntar al servidor del programa.')} Se puede armar el lote con un acomodo simple.`; E.alPreform?.(); };
  if (E.preform?.preform) decir();   // y se vuelve a preguntar, por si se cerró
  try {
    const r = await fetch(servidorUsuarios() + '/api/fuse/estado', { headers: { Authorization: 'Bearer ' + tokenSesion() } });
    E.preform = r.ok ? await r.json() : { preform: false, motivo: r.status === 404 ? 'El servidor del programa todavía no tiene la parte de la Fuse (hay que reiniciarlo).' : `El servidor respondió ${r.status}.` };
  } catch { E.preform = { preform: false, motivo: 'No se pudo hablar con el servidor del programa.' }; }
  decir();
}

// ---------- Lote ----------
// Herramientas como las de PreForm (Ernesto, 2026-12-21): elegir una pieza con clic, arrastrarla, girarla, duplicarla,
// ponerle etiqueta, compactar, cortar por capas y revisar. Lugares, copias y etiquetas quedan en E al ir y volver.
const ICO = (d, n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${n}</span>`;
const HERR = [
  ['compactar', ICO('M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z', 'Compactar'), 'Acomoda todas las piezas lo más juntas posible (las fijas no se mueven)'],
  ['girar', ICO('M12 5a7 7 0 1 1-6.6 4.7M5 4v6h6', 'Girar'), 'Gira la pieza elegida 90° sin acostarla (tecla R)'],
  ['duplicar', ICO('M8 8h12v12H8zM4 16V4h12', 'Duplicar'), 'Otra copia de la pieza elegida'],
  ['etiqueta', ICO('M4 18L9 6l5 12M6 14h6M16 18v-6m0 3a2 2 0 1 0 4 0 2 2 0 1 0-4 0', 'Etiquetar'), 'Pone el nombre por debajo de la plantilla'],
  ['quitar', ICO('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 'Quitar'), 'Saca la pieza elegida del lote (tecla Supr)'],
  ['deshacer', ICO('M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4', 'Deshacer'), 'Deshace el último cambio (Ctrl+Z)'],
];

async function pintarLote(cuerpo, ctx, P) {
  let cola = [], de34 = [];
  if (E.prueba) { try { de34 = await pruebas34(); } catch (e) { E.prueba = false; alert('No se pudieron armar las plantillas de prueba 3/4: ' + e.message); } }
  if (!E.prueba) try { cola = (await ctx.leerCola()).filter(x => x.estado !== 'impresa'); } catch (e) { cuerpo.innerHTML = `<div class="inicio-aviso"><p>No se pudo leer la cola de impresión: ${esc(e.message)}</p></div>`; return; }
  // piezas disponibles: cada pie de cada diseño de la cola, los STL agregados a mano y las copias
  const pacientes = [...new Set([...cola.map(x => x.paciente), ...(E.prueba ? de34 : E.stl).map(s => s.paciente)])];
  const colorDe = pac => COLORES[pacientes.indexOf(pac) % COLORES.length];
  const base = [];
  for (const it of cola) for (const lado of it.pies === 'izq' ? ['izq'] : it.pies === 'der' ? ['der'] : ['der', 'izq'])
    base.push({ id: it.id + ':' + lado, paciente: it.paciente, nombre: `${it.paciente} · ${lado === 'izq' ? 'izquierdo' : 'derecho'}`, extra: [it.talla, it.material?.nombre].filter(Boolean).join(' · '), lado, de: { it, lado } });
  if (E.prueba) base.push(...de34);
  else for (const s of E.stl) base.push({ id: s.id, paciente: s.paciente, nombre: s.nombre, extra: 'STL agregado', de: { stl: s } });
  E.copias = E.copias.filter(c => base.some(b => b.id === c.de));
  const todas = () => [...base, ...E.copias.map((c, i, l) => { const b = base.find(x => x.id === c.de), n = l.slice(0, i + 1).filter(x => x.de === c.de).length + 1; return { ...b, id: c.id, nombre: `${b.nombre} (${n})`, copia: true }; })];
  const prep = new Map();
  // en horizontal: las Motion (por su material, o porque el nombre del STL lo dice), salvo que se cambie a mano
  const esHorizontal = x => E.postura.get(x.id) ?? (x.de.prueba || x.de.it?.material?.id === 'motion' || /\bmotion\b/i.test(x.de.it?.material?.nombre ?? (x.de.stl ? x.nombre : '')));
  const pieza = x => {
    const k = E.copias.find(c => c.id === x.id)?.de ?? x.id;
    if (!prep.has(k)) {
      const tri = x.de.stl ? x.de.stl.tri : triDeCola(x.de.it, x.de.lado);
      if (!cacheCanto.has(tri)) cacheCanto.set(tri, deCanto(tri));
      const c = cacheCanto.get(tri); prep.set(k, { ...c, vol: Math.abs(volumen(c.tri)) });
    }
    const c = prep.get(k), hor = esHorizontal(x);
    if (hor && c.plana === undefined) c.plana = enHorizontal(c.tri, c.abajo, MODELOS[E.modelo]);
    return { ...x, ...c, hor, color: colorDe(x.paciente) };
  };

  const opcMod = Object.entries(MODELOS).map(([k, m]) => `<option value="${k}" ${E.modelo === k ? 'selected' : ''}>${m.nombre}</option>`).join('');
  cuerpo.innerHTML = `<div class="fresado fuse">
      <div class="fr-cola">
        <div class="fr-tit">Piezas para el lote</div>
        <div class="fu-origen" role="group" aria-label="De dónde salen las piezas"><button data-origen="" aria-pressed="${!E.prueba}">De la cola</button><button data-origen="1" aria-pressed="${E.prueba}" title="Pares 3/4 de ejemplo, para probar la Fuse sin usar plantillas de pacientes">Prueba 3/4</button></div>
        <div id="fuLista"></div>
        ${P('agregar') && !E.prueba ? `<button id="fuSTL">Agregar STL…</button><input type="file" id="fuArchivo" accept=".stl" multiple hidden>` : ''}
        <div class="fila-b fu-todas"><button class="pil gris mini" id="fuTodas">Todas</button><button class="pil gris mini" id="fuNinguna">Ninguna</button></div>
        <p class="al-nota">${E.prueba ? 'Plantillas 3/4 de ejemplo: huecas por debajo (2 mm), corte redondeado y nervaduras. No son de pacientes y la cola no cambia.' : 'Salen de la cola de impresión (4. Exportar → "Enviar a cola de impresión").'}</p>
      </div>
      <div class="fr-centro">
        <div class="fr-visor"><canvas id="fuLienzo" tabindex="0" aria-label="Cámara de la Fuse con las piezas"></canvas><canvas id="fuCubo" class="fr-cubo" title="Clic en una cara o esquina para mirar desde ahí; arrastrar para girar"></canvas>
          <div class="fu-herr" role="toolbar" aria-label="Herramientas del lote">${HERR.map(([k, h, t]) => `<button data-herr="${k}" title="${t}">${h}</button>`).join('')}</div>
          <div class="fu-pieza" id="fuPieza" hidden></div>
          <div class="fu-capas"><input type="range" id="fuCorte" min="0" max="1000" value="1000" aria-label="Corte por capas"><span id="fuCorteTxt">Capas</span></div>
          <canvas id="fuAnim" hidden aria-label="Animación de la impresión del lote"></canvas><div id="fuRotulos" class="fu-rotulos" hidden></div>
          <div class="fu-ver" id="fuVer" hidden><button id="fuVolver">← Volver a acomodar</button><button data-nylon="" aria-pressed="true">Por paciente</button><button data-nylon="1" aria-pressed="false">Color del nylon</button></div>
          <button class="fu-play" id="fuAnimar" title="Animación: el lote capa por capa y el desempolvado">▶ Ver cómo se imprime</button>
          <div class="fu-barra" id="fuBarra" hidden><button id="fuPlay" aria-label="Pausar">❚❚</button><div class="imp-linea"><div style="left:0;right:0"><i></i></div><input type="range" id="fuPaso" min="0" step="0.01" aria-label="Capa de la animación"></div>
            <span id="fuPasoTxt"></span><button id="fuLaser" aria-pressed="false" title="Acerca la vista y recorre despacio lo que dibuja el láser">Seguir el láser</button><button id="fuTodo">Ver todo</button></div>
          <div class="fu-seccion" id="fuSeccion" hidden><canvas width="330" height="330"></canvas><span></span></div>
          <div class="fu-espera" id="fuEspera" role="status" hidden></div>
          <div class="fr-ayuda">Clic en una pieza: elegirla y arrastrarla · fondo: mover la vista · derecho: girar · rueda: acercar</div></div>
      </div>
      <div class="fr-opciones">
        <div class="fr-tit">Impresora</div><select id="fuModelo">${opcMod}</select>
        <div class="fr-tit">Material</div><select id="fuMaterial"></select>
        <div class="fr-tit">Ajuste de impresión</div><select id="fuAjuste"></select>
        <div class="fr-tit">Separación entre piezas</div>
        <div class="fr-med"><label>mm<input type="number" id="fuSep" min="2" max="15" step="0.5" value="${E.sep}"></label></div>
        <div class="fr-tit">Resumen <small id="fuDe"></small></div>
        <div id="fuResumen"></div>
        <div class="fr-tit">Validación</div>
        <div id="fuValida"></div>
        <button id="fuRevisar">Revisar con PreForm</button>
        <button class="primario" id="fuGuardar">Guardar lote</button>
        <button id="fuEnviar">Enviar a la Fuse</button>
        <div class="al-nota" id="fuGuardado"></div>
      </div>
    </div>`;
  const $ = id => cuerpo.querySelector('#' + id);
  const lienzo = $('fuLienzo');
  let visor;
  try { visor = crearVisor(lienzo); } catch (e) { cuerpo.querySelector('.fr-visor').innerHTML = `<p class="fr-mal">${esc(e.message)}</p>`; return; }
  crearCubo($('fuCubo'), visor);
  let vivo = true, reloj = null;
  // animación (28/12): on = a la vista; t = capa con decimales (nc = terminado)
  const A = { on: false, vista: null, t: 0, nc: 1, corre: false, laser: false, nylon: false, cuadro: 0, antes: 0, corte: 0 };
  soltarActual = () => { vivo = false; clearTimeout(reloj); cancelAnimationFrame(A.cuadro); A.vista?.soltar(); try { lienzo.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ya suelto */ } };
  let lote = null, primera = true, sel = null, ocupado = false, rev = null, paso = 5, nMallas = new Map();
  const rehacer = () => { soltarFuse(); pintarLote(cuerpo, ctx, P); };
  const motor = () => !!E.preform?.preform && P('agregar');

  // ---- lugares ----
  const foto = () => ({ lugar: new Map(E.lugar), copias: [...E.copias], fuera: new Set(E.fuera), etiquetas: new Map(E.etiquetas), fijas: new Set(E.fijas), postura: new Map(E.postura), sobran: new Set(E.sobran), tocado: E.tocado });
  const recordar = () => { E.atras.push(foto()); if (E.atras.length > 40) E.atras.shift(); };
  const deshacer = () => { const f = E.atras.pop(); if (!f) return; Object.assign(E, f); calcular(); };
  const lugarSimple = p => p.giro ? { m: [0, -1, 0, 1, 0, 0, 0, 0, 1], p: [p.x + p.p, p.y, p.z] } : { m: IDENTIDAD, p: [p.x, p.y, p.z] };
  const enCamara = new Map();   // id → { lugar, mundo, caja, celdas }
  function colocar(p, lugar) {
    let c = enCamara.get(p.id);
    if (!c || c.lugar !== lugar) { const mundo = enSuLugar(p.tri, lugar); c = { lugar, mundo, caja: caja3(mundo), celdas: celdas(mundo) }; enCamara.set(p.id, c); }
    return { ...p, ...c, desp: [0, 0, 0] };
  }
  // las horizontales, en pila: sobre lo que ya esté puesto. Primero las planas y al final las inclinadas; mismo pie junto, que encaja mejor
  function apilar(ps, puestas = []) {
    const M = MODELOS[E.modelo], pila = crearPila(M, E.sep, MARGEN), lugares = new Map(); let hasta = 0;
    for (const q of puestas) pila.ocupar(q.tri, q.lugar);
    for (const p of [...ps].sort((a, b) => (a.plana?.inclina ?? 99) - (b.plana?.inclina ?? 99) || String(a.lado).localeCompare(String(b.lado)) || b.h - a.h)) {
      const r = p.plana && pila.poner(p.tri, p.plana.m, M.z - MATERIALES[E.material].techo); if (r) { lugares.set(p.id, r.lugar); hasta = Math.max(hasta, r.hasta); }
    }
    return { lugares, hasta };
  }
  // primer hueco libre (por cajas) para una pieza que se suma a un lote ya acomodado
  function hueco(p, puestas) {
    const M = MODELOS[E.modelo], s = E.sep;
    if (p.hor) return apilar([p], puestas).lugares.get(p.id) ?? null;
    const alturas = [MARGEN, ...puestas.map(q => q.caja[1][2] + s)].sort((a, b) => a - b);
    for (const z of alturas) {
      if (z + p.h > M.z - MATERIALES[E.material].techo) continue;
      for (const giro of [0, 1]) {
        const w = giro ? p.p : p.w, d = giro ? p.w : p.p;
        for (let y = PARED; y + d <= M.y - PARED; y += 2) for (let x = PARED; x + w <= M.x - PARED; x += 2)
          if (puestas.every(q => x >= q.caja[1][0] + s || x + w <= q.caja[0][0] - s || y >= q.caja[1][1] + s || y + d <= q.caja[0][1] - s || z >= q.caja[1][2] + s || z + p.h <= q.caja[0][2] - s)) return lugarSimple({ x, y, z, giro, p: p.p });
      }
    }
    return null;
  }
  const quieto = () => { rev = null; clearTimeout(reloj); };   // cualquier cambio deja vieja la revisión

  // PreForm pide cierta separación según el material (medido 2026-12-23: Nylon 11, 5,6 mm; los demás, hasta 3,3)
  const sepMinima = () => MATERIALES[E.material].sep ?? 4;
  function calcular() {
    quieto(); if (E.sepMat !== E.material) { E.sepMat = E.material; E.sep = Math.max(E.sepPedida, sepMinima()); if ($('fuSep')) $('fuSep').value = E.sep; }
    const ps = todas().filter(x => !E.fuera.has(x.id)).map(pieza);
    if (!E.tocado) {
      E.lugar = new Map(); E.sobran = new Set();
      const h = apilar(ps.filter(p => p.hor));
      for (const p of ps) if (p.hor) h.lugares.has(p.id) ? E.lugar.set(p.id, h.lugares.get(p.id)) : E.sobran.add(p.id);
      const r = acomodar(ps.filter(p => !p.hor), MODELOS[E.modelo], E.sep, MATERIALES[E.material].techo, h.hasta ? h.hasta + E.sep : MARGEN);
      for (const p of r.puestas) E.lugar.set(p.id, lugarSimple(p));
      for (const p of r.fuera) E.sobran.add(p.id);
    }
    const puestas = [], fuera = [], nuevas = [];
    for (const p of ps) E.lugar.has(p.id) ? puestas.push(colocar(p, E.lugar.get(p.id))) : E.sobran.has(p.id) ? fuera.push(p) : nuevas.push(p);
    for (const p of nuevas) { const l = hueco(p, puestas); if (l) { E.lugar.set(p.id, l); puestas.push(colocar(p, l)); } else { E.sobran.add(p.id); fuera.push(p); } }
    lote = medirLote(puestas, fuera, E.modelo, E.material);
    lote.choques = choquesDe(puestas); lote.afuera = puestas.filter(p => !dentro(p.mundo, lote.M, lote.mat.techo)).map(p => p.id);
    lote.inclinadas = new Map(puestas.filter(p => p.hor && p.plana?.inclina && p.lugar.m === p.plana.m).map(p => [p.id, p.plana.inclina]));
    lote.mal = new Set([...lote.choques.flat(), ...lote.afuera]);
    if (sel && !puestas.some(p => p.id === sel)) sel = null;
    pintarResumen(); pintarLista(); pintarPieza(); dibujar();
  }

  // ---- columna derecha ----
  const pintarMateriales = () => {
    const M = MODELOS[E.modelo]; if (!M.materiales.includes(E.material)) E.material = 'pa12';
    $('fuMaterial').innerHTML = M.materiales.map(k => `<option value="${k}" ${E.material === k ? 'selected' : ''}>${MATERIALES[k].nombre}</option>`).join('');
    const c = catalogoDe(), a = ajusteDe();
    $('fuAjuste').innerHTML = c ? c.ajustes.map(x => `<option value="${esc(x.codigo)}" ${x === a ? 'selected' : ''}>${esc(x.nombre)} · 0,110 mm</option>`).join('') : '<option>Sin PreForm · 0,110 mm</option>';
    $('fuAjuste').disabled = !c;
  };
  function pintarResumen() {
    const L = lote, u = rev?.uso, t = rev?.tiempo, h = s => dur(s / 3600);
    $('fuDe').textContent = u ? '· de PreForm' : '· estimado';
    $('fuResumen').innerHTML = `<dl class="al-ficha">
        <dt>Piezas</dt><dd><b>${L.puestas.length}</b> en el lote${L.fuera.length ? ` · <b class="fu-mal">${L.fuera.length} no entran</b>` : ''}</dd>
        <dt>${E.prueba ? 'Pares' : 'Pacientes'}</dt><dd>${new Set(L.puestas.map(p => p.paciente)).size}</dd>
        <dt>Altura</dt><dd>${n0(L.alto)} de ${L.M.z} mm · ${n0(u?.capas ?? L.capas)} capas</dd>
        <dt>Tiempo total</dt><dd>${t?.total ? `<b>${h(t.total)}</b>` : t?.error ? 'no se pudo calcular' : u ? `calculando… ${Math.round((rev.avance?.tiempo ?? 0) * 100)} %` : `≈ ${dur(L.horas)}`}</dd>
        ${t?.total ? `<dt>· antes</dt><dd>${h(t.antes)}</dd><dt>· imprimiendo</dt><dd>${h(t.imprimir)}</dd>${t.enfriar != null ? `<dt>· enfriar</dt><dd>${h(t.enfriar)} para sacarla${t.ambiente ? `, y ${h(t.ambiente)} más hasta quedar fría` : ''}</dd>` : ''}` : ''}
        <dt>Polvo total</dt><dd>${u ? `${n2(u.polvo)} kg` : `≈ ${n1(L.polvoCamara)} kg`}</dd>
        <dt>· en piezas</dt><dd>${u ? `${n0(u.sinterizado * 1000)} g` : `≈ ${n0(L.gramos)} g`}</dd>
        ${u ? `<dt>· sin sinterizar</dt><dd>${n2(u.polvo - u.sinterizado)} kg</dd>` : ''}
        <dt>Densidad</dt><dd>${u ? `${n1(u.volumen * 100)} % en volumen · ${n1(u.masa * 100)} % en masa` : `≈ ${n1(L.densidad)} %`}</dd>
      </dl>`;
    const fila = (est, txt) => `<li class="${est}">${txt}</li>`, nom = id => esc(L.puestas.find(p => p.id === id)?.nombre ?? '');
    const lista = ids => { const q = [...new Set(ids)]; return q.slice(0, 3).map(nom).join(', ') + (q.length > 3 ? '…' : ''); };
    const ch = rev?.choques ?? L.choques, af = rev?.afuera ?? L.afuera, f = rev?.finas;
    const finas = !rev ? fila('', 'Paredes finas: con "Revisar con PreForm"') : !f ? fila('', `Paredes finas: revisando… ${Math.round((rev.avance?.finas ?? 0) * 100)} %`) : f.error ? fila('ojo', 'Paredes finas: PreForm no pudo revisarlas')
      : f.piezas.length ? fila('ojo', `Zonas de menos de 0,6 mm en ${lista(f.piezas.map(x => x.id))} (${n0(f.piezas.reduce((s, x) => s + x.mm3, 0))} mm³)`) : f.sinAnalizar ? fila('ojo', `${f.sinAnalizar} pieza(s) sin revisar`) : fila('bien', 'Sin paredes de menos de 0,6 mm');
    $('fuValida').innerHTML = `<ul class="fu-valida">${fila(ch.length ? 'mal' : 'bien', ch.length ? `Se tocan o están muy juntas: ${lista(ch.flat())}` : 'Ninguna pieza se toca')}
      ${fila(af.length ? 'mal' : 'bien', af.length ? `Se salen de la cámara: ${lista(af)}` : 'Todas dentro de la cámara')}${finas}${(rev?.avisos ?? []).map(a => fila('ojo', esc(a))).join('')}</ul>`;
    $('fuGuardar').disabled = !P('agregar') || !L.puestas.length || ocupado;
    $('fuGuardar').textContent = motor() ? 'Guardar lote (.form + STL)' : 'Guardar lote (STL acomodados)';
    const mf = matDeFuse(), otroMat = !!mf && mf.k !== E.material;
    if (otroMat) $('fuValida').firstElementChild.insertAdjacentHTML('beforeend', fila('ojo', `La Fuse tiene cargado ${esc(mf.nombre)}: con ${MATERIALES[E.material].nombre} no se puede enviar`));
    const maq = laFuse(), ponerla = motor() && !maq && P('modificar');
    $('fuEnviar').textContent = E.envio ? 'Enviando a la Fuse…' : ponerla ? 'Conectar la Fuse…' : 'Enviar a la Fuse';
    $('fuEnviar').disabled = ocupado || !!E.envio || !(ponerla || (motor() && maq && L.puestas.length && !L.mal.size && !otroMat));
    $('fuEnviar').title = !motor() ? 'PreFormServer no está abierto' : !maq ? 'La Fuse no contesta' : otroMat ? `La Fuse tiene cargado ${mf.nombre}` : L.mal.size ? 'Hay piezas que se tocan o se salen de la cámara' : 'Queda en la cola de la Fuse: se arranca en su pantalla';
    $('fuRevisar').disabled = !motor() || !L.puestas.length || ocupado || !!(rev && !rev.listo);
    $('fuRevisar').textContent = rev && !rev.listo ? 'Revisando…' : 'Revisar con PreForm';
    $('fuRevisar').title = motor() ? '' : P('agregar') ? 'PreFormServer no está abierto' : 'Su rol no puede agregar en Impresión';
    cuerpo.querySelectorAll('[data-herr]').forEach(b => { const k = b.dataset.herr; b.disabled = ocupado || (k === 'compactar' ? !L.puestas.length && !L.fuera.length : k === 'deshacer' ? !E.atras.length : !sel); });
  }
  function pintarLista() {
    const sobran = new Set(lote.fuera.map(p => p.id)), l = todas();
    $('fuLista').innerHTML = l.length ? pacientes.map(pac => {
      const suyas = l.filter(x => x.paciente === pac); if (!suyas.length) return '';
      const c = colorDe(pac).map(v => Math.round(v * 255));
      return `<div class="al-zona"><span class="fr-punto" style="background:rgb(${c})"></span> ${esc(pac)}</div>${suyas.map(x => `<label class="al-pos ${E.fuera.has(x.id) ? '' : 'si'} ${x.id === sel ? 'fu-elegida' : ''}">
        <input type="checkbox" data-pz="${esc(x.id)}" ${E.fuera.has(x.id) ? '' : 'checked'}><span>${esc(x.nombre.replace(pac + ' · ', ''))} <small>${esc(x.extra)}</small></span>
        ${sobran.has(x.id) ? '<b class="maq-etq mal" title="No entró: va al próximo lote">no entra</b>' : lote.inclinadas.get(x.id) ? `<b class="maq-etq" title="Plana no entra en la cámara: va lo más horizontal posible">inclinada ${lote.inclinadas.get(x.id)}°</b>` : lote.mal.has(x.id) ? '<b class="maq-etq mal">revisar</b>' : ''}
        ${(x.de.stl && !x.de.prueba) || x.copia ? `<button class="pil gris mini" data-quitar="${esc(x.id)}" title="${x.copia ? 'Quitar esta copia' : 'Quitar este STL'}">×</button>` : ''}</label>`).join('')}`;
    }).join('') : '<p class="nota">La cola de impresión está vacía. Mande diseños desde 4. Exportar o agregue un STL.</p>';
    $('fuLista').querySelectorAll('[data-pz]').forEach(c => c.onchange = () => {
      const id = c.dataset.pz; recordar();
      if (c.checked) { E.fuera.delete(id); E.lugar.delete(id); E.sobran.delete(id); } else E.fuera.add(id);
      calcular();
    });
    $('fuLista').querySelectorAll('[data-quitar]').forEach(b => b.onclick = ev => {
      ev.preventDefault(); const id = b.dataset.quitar;
      if (E.copias.some(c => c.id === id)) { recordar(); E.copias = E.copias.filter(c => c.id !== id); calcular(); } else { E.stl = E.stl.filter(s => s.id !== id); E.atras = []; rehacer(); }
    });
  }

  // ---- pieza elegida ----
  const laPieza = () => lote?.puestas.find(p => p.id === sel);
  const textoDe = p => p.de.prueba ? `3/4 ${p.paciente.match(/\d+(?= mm)/)[0]} ${p.lado === 'izq' ? 'I' : 'D'}` : p.de.stl ? p.nombre.slice(0, 24) : `${p.paciente.slice(0, 22).trim()} ${p.lado === 'izq' ? 'I' : 'D'}`;
  function cambiar(p, lugar) { recordar(); E.tocado = true; E.lugar.set(p.id, lugar); calcular(); }
  const mover = (p, k, mm) => cambiar(p, { m: p.lugar.m, p: p.lugar.p.map((v, i) => i === k ? v + mm : v) });
  const girar = (p, eje, g) => cambiar(p, girarPieza(p.lugar, p.tri, eje, g));
  function armarEtiqueta(p, texto) {
    const e = { texto: texto.trim(), alto: E.etq.alto, prof: 0.5, modo: E.etq.modo }; if (!e.texto) return null;
    const l = lugarEtiqueta(p.tri, p.abajo, letra(e), e.alto); return l && l.desvio < 1.5 ? { ...e, ...l } : null;
  }
  function pintarPieza() {
    const p = laPieza(), c = $('fuPieza'); c.hidden = !p; if (!p) { c.innerHTML = ''; return; }
    const e = E.etiquetas.get(p.id), eje = (n, k) => `<div class="fu-eje"><b>${n}</b><button data-mv="${k}:-1" aria-label="${n} menos">−</button><span>${n1(p.caja[0][k])} mm</span><button data-mv="${k}:1" aria-label="${n} más">+</button></div>`;
    const opc = (v, n) => `<option value="${v}" ${E.etq.modo === v ? 'selected' : ''}>${n}</option>`;
    c.innerHTML = `<div class="fu-ptit"><b>${esc(p.nombre)}</b><button id="fpCerrar" aria-label="Soltar la pieza">×</button></div>
      <div class="fu-fila">Mover de a <span class="fu-pasos">${[1, 5, 20].map(v => `<button data-paso="${v}" aria-pressed="${paso === v}">${v}</button>`).join('')}</span> mm</div>
      ${eje('X', 0)}${eje('Y', 1)}${eje('Z', 2)}
      <div class="fu-fila">Girar <input type="number" id="fpGrados" value="${E.grados}" min="1" max="180" aria-label="Grados">°
        <span class="fu-pasos">${['x', 'y', 'z'].map(k => `<button data-gira="${k}" title="Girar sobre el eje ${k.toUpperCase()}">${k.toUpperCase()}</button>`).join('')}</span></div>
      <label class="fu-fila"><input type="checkbox" id="fpFija" ${E.fijas.has(p.id) ? 'checked' : ''}> Dejarla fija al compactar</label>
      <label class="fu-fila" title="Las Motion van en horizontal; las demás, de pie"><input type="checkbox" id="fpHor" ${p.hor ? 'checked' : ''}> En horizontal</label>
      <div class="fu-etq">${p.abajo ? `<label>Etiqueta por debajo<input type="text" id="fpTexto" maxlength="32" value="${esc(e?.texto ?? textoDe(p))}"></label>
        <div class="fu-fila"><select id="fpModo" aria-label="Relieve o grabado">${opc('relieve', 'Relieve')}${opc('grabado', 'Grabado')}</select>
          <input type="number" id="fpAlto" min="3" max="12" step="0.5" value="${E.etq.alto}" aria-label="Alto de letra en mm"> mm</div>
        <div class="fu-fila"><button id="fpPoner">${e ? 'Cambiar' : 'Poner'}</button><button id="fpPonerTodas" title="Cada pieza con el nombre de su paciente y D o I">En todas</button>${e ? '<button id="fpSacar">Sacar</button>' : ''}</div>`
        : '<p>A este STL no se le puede poner etiqueta: no se reconoce cuál es la cara de abajo.</p>'}</div>`;
    const q = id => c.querySelector('#' + id);
    q('fpCerrar').onclick = () => elegir(null);
    c.querySelectorAll('[data-paso]').forEach(b => b.onclick = () => { paso = +b.dataset.paso; pintarPieza(); });
    c.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const [k, s] = b.dataset.mv.split(':').map(Number); mover(laPieza(), k, s * paso); });
    q('fpGrados').onchange = ev => { E.grados = Math.min(180, Math.max(1, +ev.target.value || 90)); ev.target.value = E.grados; };
    c.querySelectorAll('[data-gira]').forEach(b => b.onclick = () => girar(laPieza(), b.dataset.gira, E.grados));
    q('fpFija').onchange = ev => { ev.target.checked ? E.fijas.add(p.id) : E.fijas.delete(p.id); };
    q('fpHor').onchange = ev => { recordar(); E.postura.set(p.id, ev.target.checked); E.lugar.delete(p.id); calcular(); if (!laPieza()) alert('Así no entra en este lote: use Deshacer o saque otras piezas.'); };
    if (!p.abajo) return;
    const leer = () => { E.etq.modo = q('fpModo').value; E.etq.alto = Math.min(12, Math.max(3, +q('fpAlto').value || 6)); };
    q('fpTexto').onkeydown = ev => { if (ev.key === 'Enter') q('fpPoner').click(); };
    q('fpPoner').onclick = () => {
      leer(); const x = armarEtiqueta(p, q('fpTexto').value);
      if (!x) return alert('Ese texto no entra por debajo de la plantilla: use uno más corto o letra más chica.');
      recordar(); E.etiquetas.set(p.id, x); calcular();
    };
    q('fpPonerTodas').onclick = () => {
      leer(); recordar(); const no = [];
      for (const r of lote.puestas) { const x = r.abajo && armarEtiqueta(r, r.id === p.id ? q('fpTexto').value : textoDe(r)); x ? E.etiquetas.set(r.id, x) : no.push(r.nombre); }
      calcular(); if (no.length) alert('Quedaron sin etiqueta (no entra o no se reconoce la cara de abajo):\n' + no.join('\n'));
    };
    if (q('fpSacar')) q('fpSacar').onclick = () => { recordar(); E.etiquetas.delete(p.id); calcular(); };
  }
  function elegir(id) { if (sel === id) return; sel = id; pintarPieza(); pintarLista(); pintarResumen(); dibujar(); }

  const accion = {
    girar: () => girar(laPieza(), 'z', 90),
    duplicar: () => {
      const p = laPieza(), de = E.copias.find(c => c.id === p.id)?.de ?? p.id, id = 'copia-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      recordar(); E.tocado = true; E.copias = [...E.copias, { id, de }]; if (E.etiquetas.has(p.id)) E.etiquetas.set(id, E.etiquetas.get(p.id));
      sel = id; calcular(); if (!laPieza()) alert('La copia no encontró lugar: pruebe Compactar.');
    },
    quitar: () => { const p = laPieza(); recordar(); E.tocado = true; if (p.copia) E.copias = E.copias.filter(c => c.id !== p.id); else E.fuera.add(p.id); E.lugar.delete(p.id); sel = null; calcular(); },
    etiqueta: () => { const t = $('fuPieza').querySelector('#fpTexto'); t?.focus(); t?.select(); },
    deshacer, compactar,
  };
  cuerpo.querySelectorAll('[data-herr]').forEach(b => b.onclick = () => accion[b.dataset.herr]());
  lienzo.addEventListener('keydown', ev => {
    if (ocupado) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); return deshacer(); }
    const p = laPieza(); if (!p) return;
    const T = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowDown: [1, -1], ArrowUp: [1, 1], PageDown: [2, -1], PageUp: [2, 1] }[ev.key];
    if (T) mover(p, T[0], T[1] * paso); else if (ev.key === 'Delete') accion.quitar(); else if (ev.key === 'Escape') elegir(null); else if (ev.key.toLowerCase() === 'r' && !ev.ctrlKey) accion.girar(); else return;
    ev.preventDefault(); ev.stopPropagation();
  });

  // ---- elegir y arrastrar en el 3D ----
  function bajoElRaton(px, py) {
    const { o, d } = visor.rayo(px, py), tope = alturaCorte(); let mejor = null;
    for (const p of lote.puestas) {
      let t0 = -1e9, t1 = 1e9;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (o[k] < p.caja[0][k] || o[k] > p.caja[1][k]) t1 = -1e9; continue; }
        const a = (p.caja[0][k] - o[k]) / d[k], b = (p.caja[1][k] - o[k]) / d[k]; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      if (t0 > t1) continue;
      const m = p.mundo;
      for (let i = 0; i < m.length; i += 9) {
        const ax = m[i + 3] - m[i], ay = m[i + 4] - m[i + 1], az = m[i + 5] - m[i + 2], bx = m[i + 6] - m[i], by = m[i + 7] - m[i + 1], bz = m[i + 8] - m[i + 2];
        const hx = d[1] * bz - d[2] * by, hy = d[2] * bx - d[0] * bz, hz = d[0] * by - d[1] * bx, det = ax * hx + ay * hy + az * hz; if (Math.abs(det) < 1e-9) continue;
        const sx = o[0] - m[i], sy = o[1] - m[i + 1], sz = o[2] - m[i + 2], u = (sx * hx + sy * hy + sz * hz) / det; if (u < 0 || u > 1) continue;
        const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) / det;
        if (t > 0 && (!mejor || t < mejor.t) && o[2] + t * d[2] <= tope) mejor = { t, p, punto: o.map((c, k) => c + t * d[k]) };
      }
    }
    return mejor;
  }
  visor.alAgarrar((px, py) => {
    lienzo.focus({ preventScroll: true }); if (ocupado) return null;
    const h = bajoElRaton(px, py); if (!h) return null;
    elegir(h.p.id); const p = laPieza();
    // mirando desde arriba se arrastra sobre el piso; mirando de costado, hacia los lados y en altura
    const { dir } = visor.ejes(), piso = Math.abs(dir[2]) > 0.45, n = piso ? [0, 0, 1] : [dir[0], dir[1], 0];
    return {
      mover: (x, y) => {
        const { o, d } = visor.rayo(x, y), dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (Math.abs(dn) < 1e-6) return;
        const t = ((h.punto[0] - o[0]) * n[0] + (h.punto[1] - o[1]) * n[1] + (h.punto[2] - o[2]) * n[2]) / dn;
        for (let k = 0; k < 3; k++) p.desp[k] = piso && k === 2 ? 0 : o[k] + t * d[k] - h.punto[k];
        visor.pedir();
      },
      soltar: movio => { if (movio && Math.hypot(...p.desp) > 0.05) cambiar(p, { m: p.lugar.m, p: p.lugar.p.map((v, k) => v + p.desp[k]) }); },
    };
  });
  visor.alClic((px, py) => { if (!ocupado && !bajoElRaton(px, py)) elegir(null); });

  // ---- 3D y corte ----
  const mezcla = (a, b, k) => a.map((v, i) => v * (1 - k) + b[i] * k);
  function dibujar() {
    const M = lote.M, lista = juntar(mallaCamara(M, lote.alto)).map(m => ({ ...m, entera: true })), otras = new Map();
    for (const p of lote.puestas) {
      const color = lote.mal.has(p.id) ? [0.86, 0.15, 0.12] : p.color, c = p.id === sel ? mezcla(color, [1, 1, 1], lote.mal.has(p.id) ? 0.2 : 0.45) : color, k = c.join();
      let g = nMallas.get(p.id); if (!g || g.mundo !== p.mundo || g.k !== k) g = { mundo: p.mundo, k, malla: mallaTri(p.mundo, c) };
      otras.set(p.id, g); lista.push({ ...g.malla, desp: p.desp });
      const e = E.etiquetas.get(p.id); if (e) lista.push({ ...mallaTri(enSuLugar(trazosTexto(e), p.lugar), [0.08, 0.09, 0.12]), desp: p.desp });
    }
    nMallas = otras; visor.poner(lista); cortar(); $('fuAnimar').disabled = !lote.puestas.length;
    if (A.on) { if (lote.puestas.length) { const f = A.t / A.nc; ponerAnim(); irA(f * A.nc); } else salirAnim(); }   // cambió el lote mientras se miraba
    if (primera) { visor.girarA(-35, 28); visor.encuadrar([-20, -20, -10, M.x + 20, M.y + 20, M.z + 10]); primera = false; }
  }
  function alturaCorte() { const v = +$('fuCorte').value; return v >= 1000 ? 1e9 : v / 1000 * (lote.alto + CAPA); }
  function cortar() {
    if (A.on) return; const z = alturaCorte(), S = $('fuSeccion'), si = z < 1e8;
    visor.cortar(z); S.hidden = !si; $('fuCorteTxt').textContent = si ? `${n1(z)} mm` : 'Capas'; if (si) seccion(z, p => tramosEn(p.mundo, z));
  }
  // la capa vista desde arriba, en el recuadro
  function seccion(z, tramosDe) {
    const S = $('fuSeccion'), c = S.querySelector('canvas'), x = c.getContext('2d'), M = lote.M, k = c.width / M.x; let area = 0;
    x.clearRect(0, 0, c.width, c.height); x.strokeStyle = '#b9c6da'; x.lineWidth = 2; x.beginPath(); x.roundRect(1, 1, c.width - 2, c.height - 2, 16 * k); x.stroke();
    for (const p of lote.puestas) if (z >= p.caja[0][2] && z <= p.caja[1][2]) area += pintarCorte(x, tramosDe(p), `rgb(${(A.on && A.nylon ? [0.48, 0.5, 0.54] : p.color).map(v => Math.round(v * 255))})`, k, c.height);
    S.querySelector('span').textContent = `Capa ${n0(Math.ceil(z / CAPA))} · ${n1(area / 100)} cm² de pieza`;
  }
  // ---- animación: ver cómo se imprime ----
  const visorDiv = lienzo.parentElement, ro = $('fuRotulos');
  function ponerAnim() {
    A.piezas = lote.puestas.map(p => p); const mal = [0.86, 0.15, 0.12];
    A.nc = A.vista.poner([...lote.puestas.map(p => ({ mundo: p.mundo, caja: p.caja, color: lote.mal.has(p.id) ? mal : p.color })),
      ...lote.puestas.filter(p => E.etiquetas.has(p.id)).map(p => ({ mundo: enSuLugar(trazosTexto(E.etiquetas.get(p.id)), p.lugar), color: [0.08, 0.09, 0.12], texto: true }))]);
    $('fuPaso').max = A.nc; A.corte = 0;
    A.grupos = [...new Set(lote.puestas.map(p => p.paciente))].map(pac => lote.puestas.filter(p => p.paciente === pac).sort((a, b) => b.caja[1][2] - a.caja[1][2])[0]);
    ro.innerHTML = A.grupos.map(p => `<div class="fu-rot"><i style="background:rgb(${p.color.map(v => Math.round(v * 255))})"></i>${esc(p.paciente)}</div>`).join('');
  }
  function entrarAnim() {
    if (A.on || !lote?.puestas.length) return;
    try { A.vista ??= crearVistaFuse($('fuAnim'), lote.M.x, lote.M.y); } catch (e) { alert(e.message); return; }
    elegir(null); A.on = true; visorDiv.classList.add('fu-anim'); for (const i of ['fuAnim', 'fuRotulos', 'fuVer', 'fuBarra']) $(i).hidden = false; $('fuSeccion').hidden = true;
    A.vista.alMover(pedirA); ponerAnim(); seguir(false, true); A.t = 0; andar(true);
  }
  function salirAnim() {
    if (!A.on) return; A.on = A.corre = false; cancelAnimationFrame(A.cuadro); A.cuadro = 0; visorDiv.classList.remove('fu-anim'); for (const i of ['fuAnim', 'fuRotulos', 'fuVer', 'fuBarra']) $(i).hidden = true; cortar(); visor.pedir();
  }
  function pedirA() { if (!A.cuadro && A.on && vivo) A.cuadro = requestAnimationFrame(cuadroA); }
  function andar(v) { if (v && A.t >= A.nc) { A.t = 0; A.vista.camara(A.laser ? 'cerca' : 'auto'); } A.corre = v; A.antes = performance.now(); $('fuPlay').textContent = v ? '❚❚' : '▶'; $('fuPlay').setAttribute('aria-label', v ? 'Pausar' : 'Reproducir'); pedirA(); }
  function irA(t) { A.t = Math.max(0, Math.min(A.nc, t)); A.corte = 0; pedirA(); }
  function seguir(v, ya) { A.laser = v; A.vista.seguirLaser(v); A.vista.camara(v ? 'cerca' : 'auto', ya); $('fuLaser').setAttribute('aria-pressed', v); pedirA(); }
  function cuadroA(ahora) {
    A.cuadro = 0; if (!A.on || !vivo) return; const dt = Math.max(0, Math.min(0.06, (ahora - A.antes) / 1000)); A.antes = ahora;
    // un lote tarda unos 30 s; siguiendo al láser, unos 6 s por capa
    if (A.corre) { A.t = Math.min(A.nc, A.t + dt * (A.laser ? 0.16 : Math.max(20, A.nc / 30))); if (A.t >= A.nc) { if (A.laser) seguir(false); andar(false); } }
    const fin = A.t >= A.nc, c = Math.min(A.nc - 1, Math.floor(A.t)), z = Math.min(A.t * CAPA, lote.alto + MARGEN), falta = A.vista.dibujar(A.t, dt), horas = rev?.tiempo?.total ? rev.tiempo.total / 3600 : lote.horas;
    $('fuPaso').value = A.t; $('fuBarra').querySelector('i').style.width = A.t / A.nc * 100 + '%';
    $('fuPasoTxt').innerHTML = fin ? `<b>Terminado</b> · ≈ ${dur(horas)}` : `<b>Capa ${n0(c + 1)}</b> de ${n0(A.nc)} · faltan ≈ ${dur(horas * (1 - A.t / A.nc))}`;
    $('fuSeccion').hidden = fin; if (!fin && ahora - A.corte > 90) { A.corte = ahora; seccion(z, p => A.vista.tramos(A.piezas.indexOf(p), z)); }
    const puestos = []; A.grupos.forEach((p, i) => {   // nombres, al terminar; si se pisan, se apilan
      const el = ro.children[i], q = fin ? A.vista.proyectar([(p.caja[0][0] + p.caja[1][0]) / 2, (p.caja[0][1] + p.caja[1][1]) / 2, p.caja[1][2] + 6]) : null; let ve = !!q; const w = el.offsetWidth / 2 + 4;
      if (ve) { q.x = Math.max(w, Math.min(ro.clientWidth - w, q.x)); while (puestos.some(o => Math.abs(o.x - q.x) < o.w + w && Math.abs(o.y - q.y) < 30)) q.y -= 5; ve = q.y > 84; }
      el.classList.toggle('ve', ve); if (!ve) return; puestos.push({ ...q, w }); el.style.transform = `translate(${Math.round(q.x)}px, ${Math.round(q.y)}px) translate(-50%, -100%)`;
    });
    if (A.corre || falta) pedirA();
  }
  $('fuAnimar').onclick = entrarAnim; $('fuVolver').onclick = salirAnim; $('fuPlay').onclick = () => andar(!A.corre);
  $('fuPaso').oninput = e => { const v = +e.target.value; andar(false); irA(v); };
  $('fuLaser').onclick = () => { if (A.laser) return seguir(false); if (A.t < A.nc * 0.06 || A.t >= A.nc) irA(Math.round(A.nc * 0.32)); seguir(true); andar(true); };
  $('fuTodo').onclick = () => seguir(false);
  $('fuVer').querySelectorAll('[data-nylon]').forEach(b => b.onclick = () => { A.nylon = !!b.dataset.nylon; A.vista.nylon(A.nylon); $('fuVer').querySelectorAll('[data-nylon]').forEach(x => x.setAttribute('aria-pressed', x === b)); A.corte = 0; pedirA(); });
  visorDiv.addEventListener('keydown', ev => { if (A.on && ev.key === 'Escape') { ev.stopPropagation(); salirAnim(); } });

  let pend = false; $('fuCorte').oninput = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; if (vivo) cortar(); }); };

  // ---- PreForm ----
  // las acostadas van ya giradas (PreForm no las deja girar en diagonal); el giro se guarda para no subirla otra vez
  const paraPreform = ps => ps.map(p => {
    if (!p.lugar || Math.abs(p.lugar.m[8]) > 0.9) return p;
    let g = giradas.get(p.lugar.m); if (!g || g.de !== p.tri) giradas.set(p.lugar.m, g = { de: p.tri, ...yaGirada(p.tri, { m: p.lugar.m, p: [0, 0, 0] }) });
    const y = E.etiquetas.has(p.id) && yaGirada(new Float32Array(p.tri.subarray(0, 9)), { m: p.lugar.m, p: [0, 0, 0] }, E.etiquetas.get(p.id)), a = g.lugar.p;
    const et = y && { ...y.etiqueta, punto: y.etiqueta.punto.map((v, k) => v + y.lugar.p[k] - a[k]) };
    return { ...p, tri: g.tri, lugar: { m: IDENTIDAD, p: p.lugar.p.map((v, k) => v + a[k]) }, etiqueta: et || undefined };
  });
  const pedido = ps => ({ maquina: MODELOS[E.modelo].codigo, material: MATERIALES[E.material].codigo, ajuste: ajusteDe()?.codigo, sep: E.sep, pared: MARGEN,
    piezas: ps.map(p => ({ id: p.id, ref: refDe.get(p.tri), nombre: p.nombre, ...(p.lugar ? { m: p.lugar.m, p: p.lugar.p } : {}), fija: (p.quieta || E.fijas.has(p.id)) && !!p.lugar, etiqueta: p.etiqueta ?? E.etiquetas.get(p.id) })) });
  async function conEspera(txt, f) {
    ocupado = true; $('fuEspera').hidden = false; $('fuEspera').textContent = txt; pintarResumen();
    try { return await f(); } catch (e) { if (vivo) alert(e.message); return null; } finally { ocupado = false; if (vivo) { $('fuEspera').hidden = true; pintarResumen(); } }
  }
  async function compactar() {
    const ps = [...lote.puestas, ...lote.fuera], hor = ps.filter(p => p.hor), otras = ps.filter(p => !p.hor);
    if (!motor() || !otras.length) {
      if (motor() && hor.some(p => p.lugar && E.fijas.has(p.id))) {   // solo horizontales y alguna fija: las demás se apilan sobre las fijas
        const fijas = hor.filter(p => p.lugar && E.fijas.has(p.id)), h = apilar(hor.filter(p => !fijas.includes(p)), fijas);
        recordar(); E.tocado = true; E.sobran = new Set();
        for (const p of hor) if (!fijas.includes(p)) h.lugares.has(p.id) ? E.lugar.set(p.id, h.lugares.get(p.id)) : (E.lugar.delete(p.id), E.sobran.add(p.id));
        return calcular();
      }
      recordar(); E.tocado = false; return calcular();
    }
    if (hor.length) {   // PreForm las pondría de pie: se apilan acá y para él quedan fijas
      const fijas = ps.filter(p => p.lugar && E.fijas.has(p.id)), h = apilar(hor.filter(p => !fijas.includes(p)), fijas);
      return compactarCon([...otras, ...hor.filter(p => fijas.includes(p) || h.lugares.has(p.id)).map(p => ({ ...p, lugar: h.lugares.get(p.id) ?? p.lugar, quieta: true }))], hor.filter(p => !fijas.includes(p) && !h.lugares.has(p.id)));
    }
    return compactarCon(ps, []);
  }
  async function compactarCon(ps, sinLugar) {
    const r = await conEspera('PreForm está acomodando las piezas…', async () => { const v = ps.map(p => p.quieta || (p.lugar && E.fijas.has(p.id)) ? paraPreform([p])[0] : p); await subirFormas(v); return pedirFuse('compactar', pedido(v)); });
    if (!r || !vivo) return;
    recordar(); E.tocado = true; E.sobran = new Set(sinLugar.map(p => p.id)); for (const p of sinLugar) E.lugar.delete(p.id);
    const quietas = new Map(ps.filter(p => p.quieta || (p.lugar && E.fijas.has(p.id))).map(p => [p.id, p.lugar]));
    for (const x of r.piezas) { if (quietas.has(x.id)) { E.lugar.set(x.id, quietas.get(x.id)); continue; } if (x.entra) E.lugar.set(x.id, { m: x.m, p: x.p }); else { E.lugar.delete(x.id); E.sobran.add(x.id); } }
    calcular();
  }
  $('fuRevisar').onclick = async () => {
    const r = await conEspera('Mandando el lote a PreForm…', async () => { const v = paraPreform(lote.puestas); await subirFormas(v); return pedirFuse('revisar', pedido(v)); });
    if (!r || !vivo) return; rev = r; pintarResumen();
    const seguir = async () => {
      const mia = rev; if (!mia || !vivo) return;
      try { const a = await pedirFuse('avance?id=' + encodeURIComponent(mia.revision)); if (rev !== mia || !vivo) return; Object.assign(mia, a); }
      catch (e) { if (rev !== mia || !vivo) return; mia.listo = true; mia.tiempo ??= { error: e.message }; mia.finas ??= { error: e.message }; }
      pintarResumen(); if (!mia.listo) reloj = setTimeout(seguir, 2000);
    };
    reloj = setTimeout(seguir, 1500);
  };

  pintarMateriales();
  $('fuModelo').onchange = e => { E.modelo = e.target.value; E.ajuste = null; pintarMateriales(); calcular(); };
  $('fuMaterial').onchange = e => { E.material = e.target.value; E.matElegido = true; E.ajuste = null; pintarMateriales(); calcular(); };
  $('fuAjuste').onchange = e => { E.ajuste = e.target.value; calcular(); };
  $('fuSep').onchange = e => { E.sep = E.sepPedida = Math.min(15, Math.max(sepMinima(), +e.target.value || 0)); e.target.value = E.sep; calcular(); };
  // cambiar entre la cola y la prueba 3/4: cada una recuerda su acomodo
  cuerpo.querySelectorAll('[data-origen]').forEach(b => b.onclick = () => {
    const v = !!b.dataset.origen; if (v === E.prueba || ocupado) return;
    const otra = E.otra; E.otra = { ...foto(), atras: E.atras };
    Object.assign(E, otra ?? { lugar: new Map(), copias: [], fuera: new Set(), etiquetas: new Map(), fijas: new Set(), postura: new Map(), sobran: new Set(), tocado: false, atras: [] }, { prueba: v });
    if (v && !piezas34) b.textContent = 'Armando…';
    cuerpo.querySelectorAll('[data-origen]').forEach(x => { x.disabled = true; }); setTimeout(rehacer, 30);
  });
  $('fuTodas').onclick = () => { recordar(); E.fuera.clear(); E.sobran.clear(); calcular(); };
  $('fuNinguna').onclick = () => { recordar(); todas().forEach(x => E.fuera.add(x.id)); calcular(); };
  $('fuSTL')?.addEventListener('click', () => $('fuArchivo').click());
  $('fuArchivo')?.addEventListener('change', async ev => {
    for (const f of ev.target.files) {
      try { const tri = leerSTL(await f.arrayBuffer()); E.stl.push({ id: 'stl-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre: f.name.replace(/\.stl$/i, ''), paciente: 'STL agregados', tri }); }
      catch (e) { alert(`No se pudo leer ${f.name}: ${e.message}`); }
    }
    rehacer();
  });
  // guarda el lote en la carpeta de trabajo; devuelve { donde, nombre } o null
  async function guardar() {
    const L = lote; if (!L?.puestas.length) return null;
    const pacs = [...new Set(L.puestas.map(p => p.paciente))];
    const hoy = new Date().toISOString().slice(0, 10), nombre = `${hoy} Fuse - ${pacs.join(' + ')}`.replace(/[\\/:*?"<>|]/g, '-').slice(0, 120);
    if (L.mal.size && !confirm('Hay piezas que se tocan o se salen de la cámara (en rojo). ¿Guardar el lote igual?')) return null;
    if (L.fuera.length && !confirm(`${L.fuera.length} pieza(s) no entran en este lote y quedan para el próximo. ¿Guardar el lote con las ${L.puestas.length} que entran?`)) return null;
    const conForm = motor(), u = rev?.uso, t = rev?.tiempo;
    const r = await conEspera('Guardando el lote…', async () => {
      const archivos = L.puestas.map((p, i) => ({ nombre: `${String(i + 1).padStart(2, '0')} ${p.nombre}.stl`.replace(/[\\/:*?"<>|]/g, '-'), cuerpo: new Blob([aSTL(p.mundo, p.nombre)]) }));
      const datos = { nombre, creado: new Date().toISOString(), estado: 'guardado', modelo: E.modelo, material: E.material, ajuste: ajusteDe()?.nombre ?? '', separacion: E.sep, form: conForm,
        piezas: L.puestas.map((p, i) => ({ archivo: archivos[i].nombre, paciente: p.paciente, nombre: p.nombre, etiqueta: E.etiquetas.get(p.id)?.texto ?? '', lugar: Object.fromEntries(['x', 'y', 'z'].map((k, e) => [k, Math.round((p.caja[0][e] + p.caja[1][e]) / 2)])), diseno: p.de.it ? { id: p.de.it.id, disenador: p.de.it.disenador, carpeta: p.de.it.carpeta } : null })),
        alto: L.alto, densidad: u ? u.volumen * 100 : L.densidad, gramos: u ? u.sinterizado * 1000 : L.gramos, horas: t?.total ? t.total / 3600 : L.horas };
      if (conForm) { const v = paraPreform(L.puestas); await subirFormas(v); archivos.unshift({ nombre: 'lote.form', cuerpo: await pedirFuse('form', { ...pedido(v), nombre }, true) }); }
      return ctx.guardarLote(nombre, archivos, datos);
    });
    if (r && vivo) $('fuGuardado').innerHTML = conForm ? `Guardado en <b>${esc(r)}</b>. Para imprimir: abra <b>lote.form</b> en PreForm y envíelo a la Fuse. Ya va acomodado, con su material y sus etiquetas.`
      : `Guardado en <b>${esc(r)}</b>. Para imprimir: en PreForm, Archivo → Importar los STL de esa carpeta.${L.puestas.some(p => E.etiquetas.has(p.id)) ? ' Los STL no llevan las etiquetas: para tenerlas, abra PreFormServer y guarde otra vez.' : ''}`;
    return r ? { donde: r, nombre, carpeta: String(r).split('\\').pop() } : null;
  }
  $('fuGuardar').onclick = guardar;

  // ---- enviar a la Fuse: se guarda el lote y se sube a la cola de la impresora (no arranca solo) ----
  $('fuEnviar').onclick = async () => {
    if (!laFuse()) { if (await ponerIP() && vivo) { revisarPreform(cuerpo.parentElement.querySelector('#fuPreform')); pintarResumen(); } return; }
    const L = lote, m = laFuse();
    if (!confirm(`¿Enviar este lote a la ${m.nombre} (${m.ip || m.id})?\n\n${L.puestas.length} piezas de ${new Set(L.puestas.map(p => p.paciente)).size} paciente(s)\n${MATERIALES[E.material].nombre} · ${ajusteDe()?.nombre ?? ''}\n${n0(L.alto)} mm de alto\n\nQueda en la cola de la Fuse: NO arranca solo, se inicia en su pantalla.`)) return;
    const g = await guardar(); if (!g) return;
    const r = await conEspera('Armando el lote para la Fuse…', () => pedirFuse('enviar', { ...pedido(paraPreform(L.puestas)), nombre: g.carpeta })); if (!r) return;
    E.envio = r.envio; if (vivo) pintarResumen();
    // sigue aunque se cambie de pantalla
    const decir = t => { const el = document.querySelector('#impFuse #fuGuardado'); if (el) el.innerHTML = t; };
    let fallas = 0, e = null;
    while (!e?.listo) {
      decir(`Enviando a la ${esc(m.nombre)}… ${Math.round((e?.avance ?? 0) * 100)} %. Tarda unos minutos; puede seguir trabajando.`);
      await new Promise(s => setTimeout(s, 2500));
      try { e = await pedirFuse('envio?id=' + encodeURIComponent(r.envio)); fallas = 0; } catch (x) { if (++fallas >= 5) e = { listo: true, error: `${x.message} Mire en la pantalla de la Fuse si el trabajo llegó.` }; }
    }
    E.envio = null;
    if (e.error) decir(`<b>No se confirmó el envío.</b> ${esc(e.error)}`);
    else {
      decir(`<b>Enviado.</b> "${esc(g.nombre)}" está en la cola de la ${esc(m.nombre)}. Se inicia en su pantalla táctil.`);
      try { await ctx.marcarLote(g.carpeta, { estado: 'enviado', enviado: new Date().toISOString(), trabajo: e.trabajo }); } catch { /* sin permiso para marcarlo: el lote igual llegó */ }
    }
    E.alPreform?.();
  };
  calcular();
  // cuando PreForm contesta (o deja de contestar) cambian los ajustes y los botones
  const tomarMaterial = () => { const k = matDeFuse()?.k; if (!k || E.matElegido || k === E.material || ocupado || !MODELOS[E.modelo].materiales.includes(k)) return false; E.material = k; E.ajuste = null; return true; };   // el que la Fuse tiene puesto, salvo que ya se haya elegido otro
  E.alPreform = () => { if (vivo) { const c = tomarMaterial(); pintarMateriales(); c ? calcular() : pintarResumen(); } };
  if (E.preform) E.alPreform();   // la Fuse contestó mientras se leía la cola: si no, quedaba Nylon 12 aunque tuviera otro (2026-12-23)
}

// ---------- Mantenimiento ----------
// Tareas y tiempos oficiales de Formlabs; se guardan en el servidor (servidor/fuseMant.js, 2026-12-23).
async function pintarMantenimiento(cuerpo, ctx, P) {
  cuerpo.innerHTML = '<div class="maq-tarjeta"><p class="nota">Leyendo…</p></div>';
  let d; try { d = await pedirFuse('mantenimiento'); } catch (e) { cuerpo.innerHTML = `<div class="maq-tarjeta"><p class="nota">No se pudo leer el mantenimiento: ${esc(e.message)}</p></div>`; return; }
  const puedo = P('modificar'), ETQ = { toca: ['mal', 'Toca ya'], pronto: ['ojo', 'Pronto'], bien: ['bien', 'Al día'], nose: ['', 'Sin dato'] };
  const pintar = () => {
    if (!cuerpo.isConnected) return;
    const fila = t => {
      const [cl, txt] = ETQ[t.estado], pct = t.van == null ? 0 : Math.min(100, t.van / (t.cada ?? 1) * 100);
      const cuanto = t.van == null ? '' : t.cada == null ? `${n0(t.van)} ${t.van === 1 ? 'impresión' : 'impresiones'} · ` : t.van >= t.cada ? (t.van - t.cada >= 1 ? `pasada por ${n0(t.van - t.cada)} h · ` : '') : `faltan ${n0(t.cada - t.van)} h · `;
      return `<tr><td><b>${esc(t.tarea)}</b>${t.detalle ? `<div class="nota">${esc(t.detalle)}</div>` : ''}</td><td>${t.cada == null ? (t.equipo === 'sift' ? 'cada lote' : 'cada impresión') : `${n0(t.cada)} h`}</td>
        <td><div class="maq-mt"><div class="maq-barra chica ${cl}"><i style="width:${pct}%"></i></div><span>${cuanto}<b class="maq-etq ${cl}">${txt}</b></span></div></td>
        <td>${t.fecha ? `${fecha(t.fecha)}${t.usuario ? ' · ' + esc(t.usuario) : ''}` : '<span class="nota">sin anotar</span>'}</td>
        <td>${puedo ? `<div class="fu-mt-bot">${t.cada != null ? `<button class="pil gris mini" data-mt-faltan="${t.clave}" title="Escribir cuántas horas faltan">Ajustar</button>` : ''}<button class="pil negra mini" data-mt="${t.clave}">Hecho</button></div>` : ''}</td></tr>`;
    };
    const tabla = l => `<div class="tabla-ancha"><table class="maq-tabla"><thead><tr><th>Tarea</th><th>Cada</th><th>Cómo va</th><th>Última vez</th><th></th></tr></thead><tbody>${l.map(fila).join('')}</tbody></table></div>`;
    const de = (eq, imp) => d.tareas.filter(t => t.equipo === eq && (imp == null || (t.cada == null) === imp)), toca = d.tareas.filter(t => t.estado === 'toca').length, nose = d.tareas.filter(t => t.estado === 'nose').length;
    cuerpo.innerHTML = `<div class="maq-tarjeta"><div class="maq-numeros">
          <div><strong>${toca}</strong><span>tocan ya</span></div><div><strong>${d.tareas.filter(t => t.estado === 'pronto').length}</strong><span>pronto</span></div>
          <div><strong>${n1(d.horas)} h</strong><span>de impresión contadas</span></div><div><strong>${n0(d.impresiones)}</strong><span>impresiones contadas</span></div></div>
        ${nose ? `<p class="nota"><b>Para empezar:</b> en la pantalla de la Fuse toque el ícono de la llave, mire cuántas horas faltan para cada tarea y póngalas aquí con "Ajustar". Las que acaba de hacer, márquelas con "Hecho".</p>` : ''}
        <p class="nota">Las horas se cuentan solas mientras el servidor y PreFormServer están abiertos. La Fuse no entrega su propia cuenta por la red: si no coinciden, vale la de su pantalla y se corrige con "Ajustar".</p></div>
      <div class="maq-tarjeta"><h3>Después de cada impresión ${puedo ? '<button class="pil negra mini" id="mtTodas">Marcar todas hechas</button>' : ''}</h3>${tabla(de('fuse', true))}</div>
      <div class="maq-tarjeta"><h3>Por horas de impresión</h3>${tabla(de('fuse', false))}</div>
      <div class="maq-tarjeta"><h3>Fuse Sift <span class="nota">lleva ${n1(d.siftHoras)} h de uso anotadas</span> ${puedo ? '<button class="pil gris mini" id="mtUso">Anotar horas de uso</button>' : ''}</h3>${tabla(de('sift'))}
        <p class="nota">La Sift no está en la red: sus horas de uso se anotan a mano.</p></div>
      <p class="nota">Tiempos oficiales de Formlabs. No use aire comprimido para limpiar: levanta el polvo y se puede respirar.</p>`;
    const mandar = async (b, c) => { b.disabled = true; try { d = await pedirFuse('mantenimiento', c); pintar(); } catch (e) { alert(e.message); b.disabled = false; } };
    const horas = (txt, max) => { const v = prompt(txt); if (v == null || !v.trim()) return null; const n = +v.trim().replace(',', '.'); if (!Number.isFinite(n) || n < 0 || n > max) { alert(`Ponga un número entre 0 y ${max}.`); return null; } return n; };
    cuerpo.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { const t = d.tareas.find(x => x.clave === b.dataset.mt); if (confirm(`¿Marcar "${t.tarea}" como hecho ahora?`)) mandar(b, { hechas: [t.clave] }); });
    cuerpo.querySelectorAll('[data-mt-faltan]').forEach(b => b.onclick = () => { const t = d.tareas.find(x => x.clave === b.dataset.mtFaltan), n = horas(`${t.tarea}\n\n¿Cuántas horas faltan${t.equipo === 'fuse' ? ', según la pantalla de la Fuse' : ''}? (0 si ya toca)`, t.cada); if (n != null) mandar(b, { clave: t.clave, faltan: n }); });
    const todas = cuerpo.querySelector('#mtTodas'); if (todas) todas.onclick = () => { if (confirm('¿Marcar como hechas ahora todas las tareas de después de cada impresión?')) mandar(todas, { hechas: de('fuse', true).map(t => t.clave) }); };
    const uso = cuerpo.querySelector('#mtUso'); if (uso) uso.onclick = () => { const n = horas('¿Cuántas horas se usó la Fuse Sift desde la última vez que lo anotó?', 100); if (n) mandar(uso, { uso: n }); };
  };
  pintar();
}
