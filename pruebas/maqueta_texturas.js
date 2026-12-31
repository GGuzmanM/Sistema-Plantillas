// Maqueta de texturas para la 3/4 Motion (Ernesto, 2026-12-30). Usa la plantilla y el visor reales; no cambia el programa.
// Todas ocupan la misma zona que las nervaduras de hoy (g.nervW). 'hueco' = cortado de lado a lado en la malla de verdad
// (sólido cerrado, con sus paredes); 'relieve' = solo por debajo, como las nervaduras.
import { solido } from '../motor/plantilla.js';

// ---- distancia hacia adentro de la zona de nervaduras (mm), en una grilla de 1 mm ----
export function zonaDe(g) {
  const R = g.nervW; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let q = 0; q < R.length; q++) if (R[q] > 0.5) { x0 = Math.min(x0, g.x[q]); x1 = Math.max(x1, g.x[q]); y0 = Math.min(y0, g.y[q]); y1 = Math.max(y1, g.y[q]); }
  x0 = Math.floor(x0) - 3; y0 = Math.floor(y0) - 3; const W = Math.ceil(x1) + 4 - x0, H = Math.ceil(y1) + 4 - y0, m = new Uint8Array(W * H), D = new Float32Array(W * H);
  for (let q = 0; q < R.length; q++) if (R[q] > 0.5) m[Math.round(g.y[q] - y0) * W + Math.round(g.x[q] - x0)] = 1;
  for (let k = 0; k < 2; k++) { const a = m.slice(); for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const p = j * W + i; if (!a[p] && a[p - 1] + a[p + 1] + a[p - W] + a[p + W] >= 3) m[p] = 1; } }
  const F = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const p = j * W + i; if (!m[p] && [p - 1, p + 1, p - W, p + W].some(v => m[v])) F.push([i, j]); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (!m[j * W + i]) continue; let d = 1e9; for (const [a, b] of F) d = Math.min(d, (a - i) ** 2 + (b - j) ** 2); D[j * W + i] = Math.sqrt(d); }
  const dentro = (x, y) => { const a = x - x0, b = y - y0; if (a < 0 || b < 0 || a >= W - 1 || b >= H - 1) return 0; const i = a | 0, j = b | 0, s = a - i, t = b - j, p = j * W + i; return (D[p] * (1 - s) + D[p + 1] * s) * (1 - t) + (D[p + W] * (1 - s) + D[p + W + 1] * s) * t; };
  return { x0, y0, x1, y1, dentro };
}
// ---- patrones: lista de huecos; cada hueco = tramos [ax, ay, bx, by, radio] unidos ----
const crece = d => 0.65 + 0.35 * Math.min(Math.max((d - 3) / 12, 0), 1);   // hacia los bordes se achican, como en las fotos
function red(Z, dx, dy, corrida, haz) {
  const R = [], cx = (Z.x0 + Z.x1) / 2, cy = (Z.y0 + Z.y1) / 2, n = Math.ceil((Z.x1 - Z.x0) / dx / 2) + 1, m = Math.ceil((Z.y1 - Z.y0) / dy / 2) + 1;
  for (let j = -m; j <= m; j++) for (let i = -n; i <= n; i++) {
    const [x, y] = corrida(cx + i * dx, cy + j * dy, i, j), d = Z.dentro(x, y); if (d < 2) continue;
    const h = haz(x, y, crece(d), i); if (h.every(([ax, ay, bx, by, r]) => Math.min(Z.dentro(ax, ay), Z.dentro(bx, by)) > r + 0.8)) R.push(h);
  }
  return R;
}
export const PATRONES = {
  hoy: { n: 'Nervaduras de hoy', t: 'relieve', d: 'Ya en el programa, con la curva nueva', min: '1,5 mm en la ranura' },
  y: { n: '1 · Huecos en Y', t: 'hueco', d: 'Cortados de lado a lado, más finos hacia los bordes',
    haz: (Z, e) => { const a = 8 * e; return red(Z, a, a * Math.sqrt(3) / 2, (x, y, i, j) => [x + (j & 1 ? a / 2 : 0), y], (x, y, k) => { const l = 4.9 * e * (0.75 + 0.25 * k), r = 0.8 * e * k; return [0, 120, 240].map(g => [x, y, x + l * Math.cos(g * Math.PI / 180), y + l * Math.sin(g * Math.PI / 180), r]); }); } },
  ranuras: { n: '2 · Ranuras ovaladas', t: 'hueco', d: 'Cortadas de lado a lado, alternadas y más chicas hacia los bordes',
    haz: (Z, e) => { const dx = 4.7 * e, dy = 9 * e; return red(Z, dx, dy, (x, y, i) => [x, y + (i & 1 ? dy / 2 : 0)], (x, y, k) => { const r = 1.25 * e * k, l = 2 * e * k; return [[x, y - l, x, y + l, r]]; }); } },
  olas: { n: '3 · Olas', t: 'relieve', d: 'Líneas onduladas de lado a lado, solo por debajo' },
  yy: { n: '4 · Y alternadas', t: 'hueco', d: 'Huecos de lado a lado, una Y derecha y una invertida, con relieve alrededor',
    haz: (Z, e) => red(Z, 9 * e, 10.4 * e, (x, y) => [x, y], (x, y, k, i) => { const l = 4.6 * e * (0.75 + 0.25 * k), R = 0.95 * e * k; return (i & 1 ? [90, 210, 330] : [30, 150, 270]).map(g => [x, y, x + l * Math.cos(g * Math.PI / 180), y + l * Math.sin(g * Math.PI / 180), R]); }) },
};
function campoHuecos(L, lejos = 1.5) {
  const C = 6, M = new Map(), k = (i, j) => i * 100003 + j;
  L.forEach(h => { for (const s of h) { const [ax, ay, bx, by, r] = s, m = r + lejos; for (let i = Math.floor((Math.min(ax, bx) - m) / C); i <= Math.floor((Math.max(ax, bx) + m) / C); i++) for (let j = Math.floor((Math.min(ay, by) - m) / C); j <= Math.floor((Math.max(ay, by) + m) / C); j++) { const c = k(i, j); (M.get(c) ?? M.set(c, []).get(c)).push(s); } } });
  return (x, y) => { let m = -lejos; for (const [ax, ay, bx, by, r] of M.get(k(Math.floor(x / C), Math.floor(y / C))) ?? []) { const ux = bx - ax, uy = by - ay, t = Math.min(Math.max(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1), 0), 1); m = Math.max(m, r - Math.hypot(x - ax - t * ux, y - ay - t * uy)); } return m; };
}
// ---- sólido con los huecos: se parten los triángulos cerca del contorno y se cortan justo por la línea ----
// borde = radio con que se redondea cada hueco, arriba y abajo; fina(q → w) = zona que lleva malla densa; relieve(x, y, zt, zb, w) → zb
export function calar(g, sdf, { borde: RB = 0, w: W0 = null, relieve = null, paso = 0.16, pasoR = 0.3 } = {}) {
  const { ns, nr } = g, x = [], y = [], zt = [], zb = [], s = [], w = [], id = new Int32Array(ns * nr), ya = new Map();
  const nuevo = (X, Y, A, B, S, V) => { x.push(X); y.push(Y); zt.push(A); zb.push(B); s.push(S); w.push(V); return x.length - 1; };
  for (let q = 0; q < ns * nr; q++) { const c = g.x[q] + ',' + g.y[q] + ',' + g.z[q]; let v = ya.get(c); if (v === undefined) { v = nuevo(g.x[q], g.y[q], g.z[q], g.zb[q], sdf(g.x[q], g.y[q]), W0?.[q] ?? 0); ya.set(c, v); } id[q] = v; }
  let T = []; const quedan = [], borde = [];
  for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; borde.push([id[i * nr], id[j * nr]]); for (let k = 0; k < nr - 1; k++) { const a = id[i * nr + k], b = id[j * nr + k], c = id[j * nr + k + 1], d = id[i * nr + k + 1]; if (a !== b && b !== c && a !== c) T.push([a, b, c]); if (a !== c && c !== d && a !== d) T.push([a, c, d]); } }
  // pendientes de la plantilla lisa en cada punto: con ellas el relieve se sombrea con su curva exacta y no con los triángulos
  const pend = relieve && !RB ? x.map(() => [0, 0, 0, 0, 0, 0, 0]) : null;
  if (pend) {
    for (const [a, b, c] of T) {
      const X1 = x[b] - x[a], Y1 = y[b] - y[a], X2 = x[c] - x[a], Y2 = y[c] - y[a], A = X1 * Y2 - X2 * Y1, m = Math.sign(A); if (Math.abs(A) < 1e-9) continue;
      [zt, zb, w].forEach((F, k) => { const d1 = F[b] - F[a], d2 = F[c] - F[a], px = (d1 * Y2 - d2 * Y1) * m, py = (X1 * d2 - X2 * d1) * m; for (const q of [a, b, c]) { pend[q][2 * k] += px; pend[q][2 * k + 1] += py; } });
      for (const q of [a, b, c]) pend[q][6] += Math.abs(A);
    }
    for (const p of pend) { for (let k = 0; k < 6; k++) p[k] /= p[6] || 1; }
  }
  for (let v = 0; v < 7; v++) {
    const medio = new Map(), N = [];
    const m = (a, b) => { const c = a < b ? a * 4194304 + b : b * 4194304 + a; let q = medio.get(c); if (q !== undefined) return q; const l = Math.hypot(x[a] - x[b], y[a] - y[b]); q = -1;
      if (l > paso) { const X = (x[a] + x[b]) / 2, Y = (y[a] + y[b]) / 2, S = sdf(X, Y); if (Math.abs(S) <= l / 2 + 0.05 || (S < 0 && -S < RB + l / 2) || (relieve && l > pasoR && w[a] + w[b] > 0)) q = nuevo(X, Y, (zt[a] + zt[b]) / 2, (zb[a] + zb[b]) / 2, S, (w[a] + w[b]) / 2); if (pend && q >= 0) pend.push(pend[a].map((v, k) => (v + pend[b][k]) / 2)); } medio.set(c, q); return q; };
    for (let [a, b, c] of T) {
      let ab = m(a, b), bc = m(b, c), ca = m(c, a); const k = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!k) { quedan.push([a, b, c]); continue; }
      if (k === 3) { N.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]); continue; }
      for (let i = 0; i < 2 && (k === 1 ? ab < 0 : ab >= 0); i++) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
      if (k === 1) N.push([a, ab, c], [ab, b, c]); else N.push([a, b, bc], [a, bc, ca], [ca, bc, c]);
    }
    T = N; if (!T.length) break;
  }
  quedan.push(...T);
  for (let q = 0; q < s.length; q++) if (Math.abs(s[q]) < 1e-3) s[q] = 1e-3;   // nunca justo en la línea
  const cruce = new Map(), cr = (a, b) => { const c = a < b ? a * 4194304 + b : b * 4194304 + a; let q = cruce.get(c); if (q === undefined) { const t = s[a] / (s[a] - s[b]), l = (A) => A[a] + (A[b] - A[a]) * t; q = nuevo(l(x), l(y), l(zt), l(zb), 0, l(w)); cruce.set(c, q); } return q; };
  const cara = [], pared = [...borde];
  for (let [a, b, c] of quedan) {
    const n = (s[a] > 0) + (s[b] > 0) + (s[c] > 0); if (n === 3) continue; if (!n) { cara.push(a, b, c); continue; }
    const solo = n === 1; while ((s[a] > 0) !== solo) [a, b, c] = [b, c, a];   // a = el que está solo de su lado
    if (n === 2) { while (s[a] > 0) [a, b, c] = [b, c, a]; const p = cr(a, b), r = cr(a, c); cara.push(a, p, r); pared.push([p, r]); }
    else { while (!(s[a] > 0)) [a, b, c] = [b, c, a]; const p = cr(a, b), r = cr(a, c); cara.push(p, b, c, p, c, r); pared.push([r, p]); }
  }
  let nb = null;
  if (pend) {
    nb = new Float32Array(3 * x.length); const h = 0.01;
    for (let q = 0; q < x.length; q++) {
      if (!(w[q] > 0)) continue; const [a, b, c, d, e, f] = pend[q], R = (i, j) => relieve(x[q] + i, y[q] + j, zt[q] + a * i + b * j, zb[q] + c * i + d * j, Math.max(w[q] + e * i + f * j, 0), s[q]);
      nb.set([-(R(h, 0) - R(-h, 0)) / (2 * h), -(R(0, h) - R(0, -h)) / (2 * h), 1], 3 * q);
    }
  }
  if (relieve) for (let q = 0; q < x.length; q++) if (w[q] > 0) zb[q] = relieve(x[q], y[q], zt[q], zb[q], w[q], s[q]);
  // borde de cada hueco en cuarto de círculo, arriba y abajo: no raspa y el chorro entra parejo
  if (RB) for (let q = 0; q < x.length; q++) { const d = Math.max(-s[q], 0), e = zt[q] - zb[q], R = Math.min(RB, 0.3 * e); if (d >= R) continue; const c = R - Math.sqrt(Math.max(R * R - (R - d) ** 2, 0)); zt[q] -= c; zb[q] += c; }
  return { x, y, zt, zb, cara, pared, nb };
}
// orientación de la cara de arriba: + si va en contra de las agujas
const signo = c => { let A = 0; for (let i = 0; i < c.cara.length; i += 3) { const [a, b, d] = [c.cara[i], c.cara[i + 1], c.cara[i + 2]]; A += (c.x[b] - c.x[a]) * (c.y[d] - c.y[a]) - (c.x[d] - c.x[a]) * (c.y[b] - c.y[a]); } return Math.sign(A); };
export function triangulos(c) {   // sopa de triángulos, para medir y revisar que cierre
  const T = [], P = (q, a) => [c.x[q], c.y[q], a ? c.zt[q] : c.zb[q]], pon = (...p) => p.forEach(v => T.push(...v)), pos = signo(c) > 0;
  const t = (a, b, d) => (pos ? pon(a, b, d) : pon(a, d, b));
  for (let i = 0; i < c.cara.length; i += 3) { const [a, b, d] = [c.cara[i], c.cara[i + 1], c.cara[i + 2]]; t(P(a, 1), P(b, 1), P(d, 1)); t(P(a, 0), P(d, 0), P(b, 0)); }
  for (const [a, b] of c.pared) { t(P(b, 1), P(a, 1), P(a, 0)); t(P(b, 1), P(a, 0), P(b, 0)); }
  return Float32Array.from(T);
}
export function mallaDe(c, { espejo = false, ox = 0, oy = 0, color }) {
  const n = c.x.length, np = c.pared.length, pos = new Float32Array(3 * (2 * n + 4 * np)), nor = new Float32Array(pos.length), col = new Float32Array(pos.length), idx = [], e = espejo ? -1 : 1;
  for (let q = 0; q < n; q++) { pos.set([e * c.x[q] + ox, c.y[q] + oy, c.zt[q]], 3 * q); pos.set([e * c.x[q] + ox, c.y[q] + oy, c.zb[q]], 3 * (n + q)); }
  for (let i = 0; i < c.cara.length; i += 3) for (const o of [0, n]) {
    const [a, b, d] = [c.cara[i] + o, c.cara[i + 1] + o, c.cara[i + 2] + o]; idx.push(a, b, d);
    const u = [0, 1, 2].map(k => pos[3 * b + k] - pos[3 * a + k]), v = [0, 1, 2].map(k => pos[3 * d + k] - pos[3 * a + k]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const q of [a, b, d]) for (let k = 0; k < 3; k++) nor[3 * q + k] += N[k];
  }
  if (c.nb) for (let q = 0; q < n; q++) if (c.nb[3 * q + 2]) { const i = 3 * (n + q), g = nor[i + 2] < 0 ? -1 : 1; nor[i] = g * e * c.nb[3 * q]; nor[i + 1] = g * c.nb[3 * q + 1]; nor[i + 2] = g; }
  c.pared.forEach(([a, b], i) => { const o = 2 * n + 4 * i, X = c.x[b] - c.x[a], Y = c.y[b] - c.y[a]; [[a, 1], [b, 1], [b, 0], [a, 0]].forEach(([q, t], k) => { pos.set([e * c.x[q] + ox, c.y[q] + oy, t ? c.zt[q] : c.zb[q]], 3 * (o + k)); nor.set([e * Y || 1e-6, -X, 0], 3 * (o + k)); }); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  for (let i = 0; i < col.length; i += 3) col.set(color, i);
  return { pos, nor, idx: Uint32Array.from(idx), col };
}
// ---- relieves ----
const s3 = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
// espesor entre 3,2 mm (cresta) y 1,5 mm (fondo), como las nervaduras; donde la plantilla es baja se achica en proporción
const espesor = (zt, zb, w, c) => { const fino = 1 - s3((zt - 1.2) / 1.4), Tq = Math.min(3.2, zt), Tr = Math.min(1.5, Math.max(zt * 0.47, 0.9 + 0.6 * (1 - fino))); return Tq <= Tr ? zb : zb + w * (Math.max(zt - (Tr + (Tq - Tr) * c), 0) - zb); };
const RELIEVE = {
  // líneas onduladas; la onda se achica hacia el frente para acompañar el corte
  olas(Z, e) {
    const P = 5 * e, xm = (Z.x0 + Z.x1) / 2;
    return (x, y, zt, zb, w) => { const f = y - 3.6 * Math.cos(2 * Math.PI * (x - xm) / 27); return espesor(zt, zb, w, 0.5 + 0.5 * Math.cos(2 * Math.PI * f / P)); };
  },
  // fondo bajo junto a cada hueco y cresta entre ellos
  yy: (Z, e) => (x, y, zt, zb, w, s) => espesor(zt, zb, w, 0.12 + 0.88 * s3((-s - 0.5 * e) / (1.9 * e))),
};
// fina = malla para imprimir; si no, una más liviana para verlas todas juntas
export function hacer(id, base, zona, Z, e = 1, fina = true) {
  const no = () => -9, m = fina ? {} : { paso: 0.32, pasoR: 0.6 }, p = PATRONES[id], rel = RELIEVE[id] ? { w: zona.nervW, relieve: RELIEVE[id](Z, e) } : {};
  if (id === 'hoy') return calar(zona, no);
  if (p.t === 'relieve') return calar(base, no, { ...m, ...rel });
  return calar(base, campoHuecos(p.haz(Z, e), RELIEVE[id] ? 4 : 1.5), { ...m, ...rel, borde: 0.45 });
}
export { solido };
