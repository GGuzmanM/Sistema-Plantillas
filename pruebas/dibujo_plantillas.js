// Dibujo de las dos plantillas vistas desde arriba, con volumen (28/12/2026, para la ficha del doctor).
// No son figuras a mano: la forma sale del motor (la horma y los elementos de la biblioteca) y se le pone luz.
// Cada elemento se calcula una sola vez y después solo se suma, así responde al instante a cada clic.
import { prepararHorma, prepararElemento, generar, bordeExterno } from '../motor/plantilla.js';
const leer = r => fetch(r).then(x => x.json());
const [bib, cat] = await Promise.all([leer('../biblioteca/biblioteca.json'), leer('../biblioteca/elementos.json')]);
// Una base por horma: la común, y la propia de Crocs y Chimpunes (Ernesto 28/12: que al elegir Crocs cambie la forma)
export async function crearBase(idHorma = 'base_easycad') {
const meta = bib.hormas.find(h => h.id === idHorma), raiz = meta.base ? bib.hormas.find(h => h.id === meta.base) : meta;
const horma = prepararHorma(await leer('../biblioteca/' + raiz.archivo), raiz.ref, { ...raiz.op, ...(meta.relieve && { relieve: meta.relieve }), ...(meta.copaLado && { copaLado: meta.copaLado }) });
const delgada = meta.tipo === 'delgado';
const LARGO = 270, S = 3.2, MG = 4, base = { largo: LARGO, antepie: delgada ? 1.5 : 2, copa: delgada ? 10 : 13, arco: delgada ? 20 : 24, canto: 1.2, arcoPos: meta.valores?.arcoPos ?? 0.35, lado: 'izq', lados: 220, arcos: 56, anillos: 60 };
const g0 = generar(horma, base);
let x0 = Infinity, x1 = -Infinity, y1 = -Infinity, y0 = Infinity;
for (let q = 0; q < g0.x.length; q++) { x0 = Math.min(x0, g0.x[q]); x1 = Math.max(x1, g0.x[q]); y0 = Math.min(y0, g0.y[q]); y1 = Math.max(y1, g0.y[q]); }
const W = Math.ceil((x1 - x0 + 2 * MG) * S), H = Math.ceil((y1 - y0 + 2 * MG) * S), N = W * H;
const PX = x => (x - x0 + MG) * S, PY = y => (y1 - y + MG) * S;

// El talón de la horma es casi plano a los lados del fondo y en el dibujo se veía en punta (Ernesto 28/12): acá se redondea.
// Solo para esta ilustración: se corre la malla entera, así el sombreado acompaña. La horma no se toca.
if (idHorma === 'base_easycad') {
  const { x, y, nr, ns } = g0, borde = Array.from({ length: ns }, (_, i) => [PX(x[i * nr]), PY(y[i * nr])]), fondoY = Math.max(...borde.map(p => p[1])), yc = fondoY - 0.135 * LARGO * S;
  const en = []; for (let i = 0; i < ns; i++) { const a = borde[i], b = borde[(i + 1) % ns]; if ((a[1] - yc) * (b[1] - yc) <= 0 && a[1] !== b[1]) en.push(a[0] + (b[0] - a[0]) * (yc - a[1]) / (b[1] - a[1])); }
  const xi = Math.min(...en), xd = Math.max(...en), alto = fondoY - yc, xf = (xi + xd) / 2 + 0.02 * (xd - xi), LL = 0.59;
  const bez = (a, b, c, d) => Array.from({ length: 81 }, (_, i) => { const t = i / 80, u = 1 - t; return [0, 1].map(k => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]); });
  const nuevo = [...bez([xi, yc], [xi + 0.22 * LL * alto, yc + LL * alto], [xf - LL * (xf - xi), fondoY], [xf, fondoY]), ...bez([xf, fondoY], [xf + LL * (xd - xf), fondoY], [xd - 0.06 * LL * alto, yc + LL * alto], [xd, yc])];
  const viejo = [[xi, yc], ...borde.filter(p => p[1] > yc).sort((a, b) => Math.atan2(b[1] - yc, b[0] - xf) - Math.atan2(a[1] - yc, a[0] - xf)), [xd, yc]];
  const radio = (l, w) => { const c = Math.cos(w), s = Math.sin(w); for (let i = 0; i < l.length - 1; i++) { const ax = l[i][0] - xf, ay = l[i][1] - yc, bx = l[i + 1][0] - xf, by = l[i + 1][1] - yc, p = ax * s - ay * c, q = bx * s - by * c; if (p * q <= 0 && p !== q) { const t = p / (p - q); return Math.hypot(ax + (bx - ax) * t, ay + (by - ay) * t); } } return 1; };
  for (let q = 0; q < x.length; q++) { const px = PX(x[q]) - xf, py = PY(y[q]) - yc; if (py <= 0) continue; const w = Math.atan2(py, px), k = radio(nuevo, w) / radio(viejo, w); x[q] = (px * k + xf) / S + x0 - MG; y[q] = y1 + MG - (py * k + yc) / S; }
}

// pasa a píxeles un valor de la malla; afuera de la plantilla queda NaN
function trama(g, v) {
  const out = new Float32Array(N).fill(NaN), { ns, nr, x, y } = g;
  const tri = (a, b, c) => {
    const ax = PX(x[a]), ay = PY(y[a]), bx = PX(x[b]), by = PY(y[b]), cx = PX(x[c]), cy = PY(y[c]), d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-9) return;
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy))); j <= Math.min(H - 1, Math.max(ay, by, cy)); j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(W - 1, Math.max(ax, bx, cx)); i++) {
      const u = ((by - cy) * (i - cx) + (cx - bx) * (j - cy)) / d, w = ((cy - ay) * (i - cx) + (ax - cx) * (j - cy)) / d, t = 1 - u - w;
      if (u >= -1e-4 && w >= -1e-4 && t >= -1e-4) out[j * W + i] = u * v[a] + w * v[b] + t * v[c];
    }
  };
  for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, b = j * nr + k; tri(a, b, b + 1); tri(a, b + 1, a + 1); } }
  return out;
}
// el valor del borde se estira unos píxeles hacia afuera, para que la luz no tenga un salto en el canto
function estirar(v, n = 8) {
  for (let r = 0; r < n; r++) { const c = v.slice(); for (let q = W; q < N - W; q++) if (Number.isNaN(c[q])) { let s = 0, m = 0; for (const o of [q - 1, q + 1, q - W, q + W]) if (!Number.isNaN(c[o])) { s += c[o]; m++; } if (m) v[q] = s / m; } }
  for (let q = 0; q < N; q++) if (Number.isNaN(v[q])) v[q] = 0;
  return v;
}
function borroso(v, r) {
  const t = new Float32Array(N), o = new Float32Array(N), k = 2 * r + 1;
  for (let j = 0; j < H; j++) { let s = 0; for (let i = -r; i <= r; i++) s += v[j * W + Math.min(Math.max(i, 0), W - 1)]; for (let i = 0; i < W; i++) { t[j * W + i] = s / k; s += v[j * W + Math.min(i + r + 1, W - 1)] - v[j * W + Math.max(i - r, 0)]; } }
  for (let i = 0; i < W; i++) { let s = 0; for (let j = -r; j <= r; j++) s += t[Math.min(Math.max(j, 0), H - 1) * W + i]; for (let j = 0; j < H; j++) { o[j * W + i] = s / k; s += t[Math.min(j + r + 1, H - 1) * W + i] - t[Math.max(j - r, 0) * W + i]; } }
  return o;
}
const cruda = trama(g0, g0.z), dentro = Uint8Array.from(cruda, v => (Number.isNaN(v) ? 0 : 1)), BASE = borroso(borroso(estirar(cruda), 2), 2);
const silueta = new Path2D(); for (let i = 0; i < g0.ns; i++) { const q = i * g0.nr; silueta[i ? 'lineTo' : 'moveTo'](PX(g0.x[q]), PY(g0.y[q])); } silueta.closePath();

// ---- elementos ----
const defs = Object.fromEntries(cat.elementos.map(e => [e.id, e]));
const MOTOR = { barra: 'barra_metatarsal', oliva: 'oliva', cia: 'cuna_int_antepie', cea: 'cuna_ext_antepie', d1: 'descarga_1mtt', d5: 'descarga_5mtt', al: 'arco_lateral', cir: 'cuna_int_retropie', cer: 'cuna_ext_retropie', cas: 'cuna_antisupinacion', dt: 'descarga_talon' };
const ovalo = (cx, cy, l, a) => Array.from({ length: 48 }, (_, k) => { const t = k / 48 * 2 * Math.PI; return [cx + Math.cos(t) * a / 2, cy + Math.sin(t) * l / 2]; });
const hechos = {};
function calcular(id) {
  if (hechos[id]) return hechos[id];
  let g, forma = null, mm = 3;
  if (id === 'apo') {
    const y = 0.375 * LARGO, f = bordeExterno(g0.x, g0.y, g0.z, g0.nr, -1)(y);
    g = generar(horma, { ...base, zonas: [{ tipo: 'descarga', apofisis: true, altura: Math.max(1, f.alto - f.adentro - 1), borde: 20, hueco: 1.5, ovalo: { largo: 40, ancho: 44, giro: 0 }, puntos: ovalo(f.x, y, 40, 44) }] });
    forma = g.distZonas[0];
  } else if (id === 'fas') {
    // el óvalo del talón y la tira de la combinación "Fascitis" (hecha en 286 mm)
    const k = LARGO / 286, z = p => ({ tipo: 'descarga', altura: 3, borde: 6, puntos: p.map(([a, b]) => [a * k, b * k]) });
    g = generar(horma, { ...base, zonas: [z(ovalo(7, 37.9, 60, 45)), z([[14.2, 49.1], [12.5, 147.4], [21.5, 148.5], [22.7, 44.9]])] });
    forma = g.distZonas[0].map((d, q) => Math.max(d, g.distZonas[1][q]));
  } else {
    const def = id === 'dm' ? { ...defs.descarga_1mtt, id: 'dm', altura: 2, pieza: { ...defs.descarga_1mtt.pieza, frente: 0.765, largo: 0.12, ancho: 0.34, centro: 0.46 } } : defs[MOTOR[id]];
    mm = def.altura; g = generar(horma, { ...base, elementos: [{ forma: prepararElemento(def), altura: mm }] });
  }
  const dz = estirar(trama(g, g.z)), b = estirar(trama(g, forma ?? g.aportes[0]));
  const cambio = borroso(borroso(dz, 2), 2); for (let q = 0; q < N; q++) cambio[q] -= BASE[q];
  // marca: cuánto se pinta (0 a 1). En las zonas, hasta su contorno; en lo demás, según lo que sube o baja
  const marca = new Float32Array(N), tope = forma ? 1.2 : Math.max(mm, 1); let alto = 0; for (let q = 0; q < N; q++) if (dentro[q]) alto = Math.max(alto, b[q]);
  for (let q = 0; q < N; q++) marca[q] = forma ? Math.min(Math.max(b[q] / tope, 0), 1) : Math.min(Math.max((b[q] / (alto || 1) - 0.07) / 0.3, 0), 1);
  // las cuñas y el arco lateral no tienen contorno propio: se pintan en degradé, más oscuro donde son más altas
  const pieza = !!forma || id === 'dm' || !!defs[MOTOR[id]].pieza, tono = new Float32Array(N);
  for (let q = 0; q < N; q++) tono[q] = pieza ? marca[q] : Math.min(Math.max(b[q] / (alto || 1), 0), 1) ** 1.25;
  return (hechos[id] = { cambio, marca: borroso(marca, 1), tono: borroso(borroso(tono, 2), 2), pieza, mm });
}

// ---- pintar ----
const AZUL = [0, 68, 171], CIELO = [77, 166, 255], NARANJA = [255, 140, 20], GOMA = [226, 230, 236];
const LUZ = [-0.42, 0.42, 0.8];   // la luz se espeja en el derecho: los dos pies se ven iguales
// lista: [{ id, desc, mm }] del pie; prev = el que se está mirando en la lista (todavía sin marcar); act = el abierto
function pintarPie(cv, lado, lista, act, prev) {
  if (cv.width !== W) { cv.width = W; cv.height = H; }
  const z = BASE.slice(), subir = new Float32Array(N), azul = new Float32Array(N), cuna = new Float32Array(N), cielo = new Float32Array(N), foco = act && lista.some(e => e.id === act) ? calcular(act).marca : null, vista = prev ? calcular(prev).marca : null;
  for (const e of lista) {
    const c = calcular(e.id), k = 1.5 * (e.mm ? Math.min(e.mm / c.mm, 2.5) : 1), m = e.desc ? cielo : c.pieza ? azul : cuna;
    for (let q = 0; q < N; q++) { const d = c.cambio[q] * k; if (d > 0) subir[q] = Math.max(subir[q], d); else if (d) z[q] += c.cambio[q]; if (c.tono[q] > m[q]) m[q] = c.tono[q]; }
  }
  for (let q = 0; q < N; q++) z[q] += subir[q];
  const lejos = borroso(borroso(z, 16), 16), im = new ImageData(W, H), px = im.data, der = lado === 'der', plano = LUZ[2];
  const linea = (m, q, an = 1.5) => { const v = m[q]; if (v <= 0.02 || v >= 0.98) return 0; const gx = m[q + 1] - m[q - 1], gy = m[q + W] - m[q - W], g = Math.hypot(gx, gy) / 2; return g < 0.004 ? 0 : Math.max(0, 1 - Math.abs(v - 0.3) / (g * an)); };
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const q = j * W + i, nx = -(z[q + 1] - z[q - 1]) * S / 2 * 0.8, ny = (z[q + W] - z[q - W]) * S / 2 * 0.8, n = Math.hypot(nx, ny, 1);
    const luz = (nx * LUZ[0] + ny * LUZ[1] + LUZ[2]) / n / plano, hueco = Math.min(Math.max((lejos[q] - z[q]) * 0.022, -0.04), 0.12);
    let f = 0.42 + 0.58 * Math.max(luz, 0) - hueco; const brillo = Math.max(0, (nx * -0.27 + ny * 0.28 + 0.92) / n) ** 60 * 0.05;
    let r = GOMA[0], gg = GOMA[1], b = GOMA[2];
    const mez = (c, a) => { r += (c[0] - r) * a; gg += (c[1] - gg) * a; b += (c[2] - b) * a; };
    if (cuna[q]) mez(AZUL, cuna[q] * 0.62); if (azul[q]) mez(AZUL, azul[q] * 0.86); if (cielo[q]) mez(CIELO, cielo[q] * 0.8);
    if (vista) mez(AZUL, vista[q] * 0.2);
    { const l = linea(azul, q); if (l) mez([0, 40, 110], l * 0.55); } { const l = linea(cielo, q); if (l) mez([20, 100, 200], l * 0.6); }
    f = Math.min(f, 1.1); r = r * f + 255 * brillo; gg = gg * f + 255 * brillo; b = b * f + 255 * brillo;
    if (foco) { const l = linea(foco, q, 4.5); if (l) mez(NARANJA, Math.min(l * 2, 1)); } if (vista) { const l = linea(vista, q); if (l) mez(AZUL, l * 0.8); }
    const o = 4 * (der ? j * W + W - 1 - i : q); px[o] = r; px[o + 1] = gg; px[o + 2] = b; px[o + 3] = 255;
  }
  const t = new OffscreenCanvas(W, H); t.getContext('2d').putImageData(im, 0, 0);
  const c = cv.getContext('2d'); c.clearRect(0, 0, W, H); c.save(); if (der) { c.translate(W, 0); c.scale(-1, 1); } c.clip(silueta); if (der) { c.scale(-1, 1); c.translate(-W, 0); } c.drawImage(t, 0, 0); c.restore();
  c.save(); if (der) { c.translate(W, 0); c.scale(-1, 1); } c.lineWidth = 2; c.strokeStyle = 'rgba(70,82,100,.55)'; c.stroke(silueta); c.restore();
}
// qué elemento hay en ese punto (fx, fy de 0 a 1 en el dibujo)
function cual(lado, lista, fx, fy) {
  const i = Math.floor((lado === 'der' ? 1 - fx : fx) * W), q = Math.min(Math.max(Math.floor(fy * H), 0), H - 1) * W + Math.min(Math.max(i, 0), W - 1);
  return dentro[q] ? [...lista].reverse().find(e => calcular(e.id).marca[q] > 0.3)?.id ?? null : null;
}
const PROPORCION = W / H, MEDIDA = [W, H], BORDE = Array.from({ length: g0.ns }, (_, i) => [PX(g0.x[i * g0.nr]), PY(g0.y[i * g0.nr])]);
// deja listos los demás elementos de a uno, sin trabar la pantalla
function adelantar(ids) { const l = ids.filter(i => !hechos[i]), s = () => { const i = l.shift(); if (!i) return; calcular(i); setTimeout(s, 30); }; setTimeout(s, 200); }
return { pintarPie, adelantar, PROPORCION, MEDIDA, BORDE };
}
