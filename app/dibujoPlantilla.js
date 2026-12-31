// La plantilla de fondo del dibujo de la ficha del doctor (28/12/2026): vista desde arriba, con volumen.
// No es una figura a mano: la forma sale del motor (la horma) y se le pone luz. Los elementos van aparte, en dibujoElementos.js.
import { prepararHorma, generar } from '../motor/plantilla.js';
const leer = r => fetch(r).then(x => x.json());
const bib = await leer('../biblioteca/biblioteca.json');
// Una base por horma: la común, y la propia de Crocs y Chimpunes (Ernesto 28/12: que al elegir Crocs cambie la forma)
// tresCuartos: la misma plantilla con el corte 3/4 del diseño (Ernesto 29/12), en el mismo cuadro y a la misma escala que la completa
export async function crearBase(idHorma = 'base_easycad', tresCuartos = false) {
const meta = bib.hormas.find(h => h.id === idHorma), raiz = meta.base ? bib.hormas.find(h => h.id === meta.base) : meta;
const horma = prepararHorma(await leer('../biblioteca/' + raiz.archivo), raiz.ref, { ...raiz.op, ...(meta.relieve && { relieve: meta.relieve }), ...(meta.copaLado && { copaLado: meta.copaLado }) });
const delgada = meta.tipo === 'delgado';
const LARGO = 270, S = 3.2, MG = 4, base = { largo: LARGO, antepie: delgada ? 1.5 : 2, copa: delgada ? 10 : 13, arco: delgada ? 20 : 24, canto: 1.2, arcoPos: meta.valores?.arcoPos ?? 0.35, lado: 'izq', lados: 220, arcos: 56, anillos: 60 };
const completa = generar(horma, base), g0 = tresCuartos ? generar(horma, { ...base, tresCuartos: { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9 } }) : completa;
let x0 = Infinity, x1 = -Infinity, y1 = -Infinity, y0 = Infinity;
for (let q = 0; q < completa.x.length; q++) { x0 = Math.min(x0, completa.x[q]); x1 = Math.max(x1, completa.x[q]); y0 = Math.min(y0, completa.y[q]); y1 = Math.max(y1, completa.y[q]); }
const W = Math.ceil((x1 - x0 + 2 * MG) * S), H = Math.ceil((y1 - y0 + 2 * MG) * S), N = W * H;
const PX = x => (x - x0 + MG) * S, PY = y => (y1 - y + MG) * S;

// El talón de la horma es casi plano a los lados del fondo y en el dibujo se veía en punta (Ernesto 28/12): acá se redondea.
// Solo para esta ilustración: se corre la malla entera, así el sombreado acompaña. La horma no se toca.
if (idHorma === 'base_easycad') for (const g of new Set([completa, g0])) {
  const { x, y, nr, ns } = g, borde = Array.from({ length: ns }, (_, i) => [PX(x[i * nr]), PY(y[i * nr])]), fondoY = Math.max(...borde.map(p => p[1])), yc = fondoY - 0.135 * LARGO * S;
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
const cruda = trama(g0, g0.z), BASE = borroso(borroso(estirar(cruda), 2), 2);
const silueta = new Path2D(); for (let i = 0; i < g0.ns; i++) { const q = i * g0.nr; silueta[i ? 'lineTo' : 'moveTo'](PX(g0.x[q]), PY(g0.y[q])); } silueta.closePath();

// ---- pintar ----
const GOMA = [226, 230, 236], LUZ = [-0.42, 0.42, 0.8];
function pintarBase(cv) {
  cv.width = W; cv.height = H;
  const z = BASE, lejos = borroso(borroso(z, 16), 16), im = new ImageData(W, H), px = im.data;
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const q = j * W + i, nx = -(z[q + 1] - z[q - 1]) * S / 2 * 0.8, ny = (z[q + W] - z[q - W]) * S / 2 * 0.8, n = Math.hypot(nx, ny, 1);
    const luz = (nx * LUZ[0] + ny * LUZ[1] + LUZ[2]) / n / LUZ[2], hueco = Math.min(Math.max((lejos[q] - z[q]) * 0.022, -0.04), 0.12);
    const f = Math.min(0.42 + 0.58 * Math.max(luz, 0) - hueco, 1.1), brillo = Math.max(0, (nx * -0.27 + ny * 0.28 + 0.92) / n) ** 60 * 0.05;
    for (let k = 0; k < 3; k++) px[4 * q + k] = GOMA[k] * f + 255 * brillo; px[4 * q + 3] = 255;
  }
  const t = document.createElement('canvas'); t.width = W; t.height = H; t.getContext('2d').putImageData(im, 0, 0);
  const c = cv.getContext('2d'); c.save(); c.clip(silueta); c.drawImage(t, 0, 0); c.restore(); c.lineWidth = 2; c.strokeStyle = 'rgba(70,82,100,.55)'; c.stroke(silueta);
}
const PROPORCION = W / H, MEDIDA = [W, H], contorno = g => Array.from({ length: g.ns }, (_, i) => [PX(g.x[i * g.nr]), PY(g.y[i * g.nr])]);
// BORDE: el de la completa, con el que se ubican los elementos; CONTORNO: el de la plantilla que se dibuja
return { pintarBase, PROPORCION, MEDIDA, BORDE: contorno(completa), CONTORNO: contorno(g0) };
}
