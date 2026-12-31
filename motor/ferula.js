// Motor de férulas faciales (2026-12-26). Lleva al programa el método aprobado en escaneos/ferulas/prueba_03:
//   1. limpiarEscaneo: une los vértices, quita el relleno del escáner y deja la pieza más grande
//   2. enderezar: con los puntos guía (nariz, entrecejo, ojos, mentón) pone el rostro derecho
//   3. crearSuperficie: cara interior lisa. No copia los bultos de la piel y nunca baja de la separación mínima
//   4. construir: el contorno son curvas; la malla sigue esas curvas, con canto recto y un redondeo chico
//   5. revisar: contra el escaneo tal como vino (sin suavizar)
// Ejes: X a lo ancho (+X = derecha del paciente), +Y hacia delante, Z arriba; el origen es la punta de la nariz.
// El contorno se dibuja en el plano desenrollado (u, z): u = mm sobre la frente desde el centro, z = altura.

const YC = -95;            // eje del cilindro con que se mira el rostro, detrás de la nariz
const RAD = Math.PI / 180, GMAX = 104;
export const GUIAS = [
  ['nariz', 'Punta de la nariz'], ['entrecejo', 'Entrecejo (donde empieza la nariz)'],
  ['ojoDer', 'Centro del ojo derecho del paciente'], ['ojoIzq', 'Centro del ojo izquierdo del paciente'], ['menton', 'Mentón'],
];
// opcionales (2026-12-26): no enderezan; acomodan la forma de partida a ese rostro. Con marcar un lado alcanza.
export const GUIAS_EXTRA = [
  ['sienDer', 'Sien derecha', 'Altura del brazo de arriba'], ['sienIzq', 'Sien izquierda', 'Altura del brazo de arriba'],
  ['pomuloDer', 'Pómulo derecho', 'Altura del brazo de abajo'], ['pomuloIzq', 'Pómulo izquierdo', 'Altura del brazo de abajo'],
  ['orejaDer', 'Delante de la oreja derecha', 'Hasta dónde llegan los brazos'], ['orejaIzq', 'Delante de la oreja izquierda', 'Hasta dónde llegan los brazos'],
];
const resta = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const largo = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = largo(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const tope = (v, a, b) => Math.max(a, Math.min(b, v)), suave = t => { t = tope(t, 0, 1); return t * t * (3 - 2 * t); };
const mediana = (a, q = .5) => { const s = Float64Array.from(a).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };

// ---------- 1. escaneo ----------
export function normales(V, F) {
  const N = new Float32Array(V.length);
  for (let i = 0; i < F.length; i += 3) {
    const a = 3 * F[i], b = 3 * F[i + 1], c = 3 * F[i + 2];
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const p of [a, b, c]) { N[p] += x; N[p + 1] += y; N[p + 2] += z; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
// grupos de triángulos que comparten un borde; sirve[i] = 0 deja afuera ese triángulo
function grupos(F, sirve) {
  const n = F.length / 3, padre = Int32Array.from({ length: n }, (_, i) => i), raiz = i => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
  const borde = new Map();
  for (let i = 0; i < n; i++) if (sirve[i]) for (let k = 0; k < 3; k++) {
    const a = F[3 * i + k], b = F[3 * i + (k + 1) % 3], c = a < b ? a * 67108864 + b : b * 67108864 + a, o = borde.get(c);
    if (o === undefined) borde.set(c, i); else padre[raiz(i)] = raiz(o);
  }
  return Array.from({ length: n }, (_, i) => sirve[i] ? raiz(i) : -1);
}
// tri = 9 números por triángulo (leerSTL). Devuelve { V, F, quitados }
export function limpiarEscaneo(tri) {
  const ids = new Map(), v = [], f = [];
  for (let i = 0; i < tri.length; i += 9) {
    const t = [0, 3, 6].map(k => {
      const x = tri[i + k], y = tri[i + k + 1], z = tri[i + k + 2], c = `${Math.round(x * 1e3)},${Math.round(y * 1e3)},${Math.round(z * 1e3)}`;
      let id = ids.get(c); if (id === undefined) { id = v.length / 3; ids.set(c, id); v.push(x, y, z); } return id;
    });
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) f.push(...t);
  }
  const n = f.length / 3; if (!n) throw new Error('El escaneo no tiene superficie.');
  const P = i => v.slice(3 * i, 3 * i + 3), si = new Uint8Array(n).fill(1), larga = new Uint8Array(n), area = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [P(f[3 * i]), P(f[3 * i + 1]), P(f[3 * i + 2])];
    larga[i] = Math.max(largo(resta(a, b)), largo(resta(b, c)), largo(resta(c, a))) > 8 ? 1 : 0; area[i] = largo(cruz(resta(b, a), resta(c, a))) / 2;
  }
  const mayor = (g, peso) => { const s = new Map(); g.forEach((r, i) => r >= 0 && s.set(r, (s.get(r) ?? 0) + peso(i))); return [...s].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0]; };
  // relleno: el escáner cierra el modelo por detrás con triángulos muy largos
  const gl = grupos(f, larga), [rl, al] = mayor(gl, i => area[i]), total = area.reduce((s, x) => s + x, 0);
  if (al > 2000 && al < total * .6) gl.forEach((r, i) => { if (r === rl) si[i] = 0; });
  const gp = grupos(f, si), [rp] = mayor(gp, () => 1);
  const V = [], F = [], nuevo = new Map();
  for (let i = 0; i < n; i++) if (gp[i] === rp) for (let k = 0; k < 3; k++) {
    const q = f[3 * i + k]; let id = nuevo.get(q); if (id === undefined) { id = V.length / 3; nuevo.set(q, id); V.push(...P(q)); } F.push(id);
  }
  return { V: new Float32Array(V), F: new Uint32Array(F), quitados: n - F.length / 3 };
}
// Primer triángulo que toca un rayo { o, d }
export function tocarMalla(V, F, { o, d }) {
  let mejor = Infinity;
  for (let i = 0; i < F.length; i += 3) {
    const a = 3 * F[i], b = 3 * F[i + 1], c = 3 * F[i + 2];
    const e1x = V[b] - V[a], e1y = V[b + 1] - V[a + 1], e1z = V[b + 2] - V[a + 2], e2x = V[c] - V[a], e2y = V[c + 1] - V[a + 1], e2z = V[c + 2] - V[a + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) continue;
    const tx = o[0] - V[a], ty = o[1] - V[a + 1], tz = o[2] - V[a + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (w < 0 || u + w > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 0 && t < mejor) mejor = t;
  }
  return mejor < Infinity ? [o[0] + d[0] * mejor, o[1] + d[1] * mejor, o[2] + d[2] * mejor] : null;
}

// ---------- 2. enderezar ----------
// Busca el plano que mejor parte el rostro en dos mitades iguales, cerca de lo que dicen los puntos guía. Devuelve el
// giro y el ladeo (radianes) y el corrimiento a lo ancho. Lo que no coincide (hinchazón, pelo) pesa como mucho 4 mm.
function simetria(W, N) {
  const I = [], cel = 5, cas = new Map(), cl = (x, y, z) => (Math.floor(x / cel) + 100) * 1e6 + (Math.floor(y / cel) + 100) * 1e3 + Math.floor(z / cel) + 100;
  for (let i = 0; i < W.length; i += 3) {
    if (Math.abs(W[i]) > 75 || W[i + 1] < -85 || W[i + 2] < -62 || W[i + 2] > 78 || N[i + 1] < .1) continue; const k = cl(W[i], W[i + 1], W[i + 2]);
    cas.has(k) ? cas.get(k).push(i) : cas.set(k, [i]); if (Math.abs(W[i]) < 60 && W[i + 1] > -72 && W[i + 2] > -52 && W[i + 2] < 68 && N[i + 1] > .25) I.push(i);
  }
  const m = Math.max(1, Math.floor(I.length / 900)), Q = I.filter((_, i) => i % m === 0); if (Q.length < 200) return null;
  const giro = (a, b) => { const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return [[cb * ca, -cb * sa, sb], [sa, ca, 0], [-sb * ca, sb * sa, cb]]; };
  const costo = ([a, b, dx]) => {
    const R = giro(a, b); let t = 0;
    for (const i of Q) {
      const p = [W[i], W[i + 1], W[i + 2]], q = [2 * dx - punto(R[0], p), punto(R[1], p), punto(R[2], p)], x = R[0][0] * q[0] + R[1][0] * q[1] + R[2][0] * q[2], y = R[0][1] * q[0] + R[1][1] * q[1] + R[2][1] * q[2], z = R[0][2] * q[0] + R[1][2] * q[1] + R[2][2] * q[2];
      let d = 36, j = -1; for (let e = -1; e < 2; e++) for (let f = -1; f < 2; f++) for (let g = -1; g < 2; g++) for (const o of cas.get(cl(x + e * cel, y + f * cel, z + g * cel)) ?? []) { const r = (W[o] - x) ** 2 + (W[o + 1] - y) ** 2 + (W[o + 2] - z) ** 2; if (r < d) { d = r; j = o; } }
      t += j < 0 ? 4 : Math.min(4, Math.abs((x - W[j]) * N[j] + (y - W[j + 1]) * N[j + 1] + (z - W[j + 2]) * N[j + 2]));
    }
    return t / Q.length;
  };
  const lim = [.21, .21, 9]; let v = [0, 0, 0], f = costo(v), paso = [.05, .05, 2.5]; const antes = f;
  for (let it = 0; it < 40 && paso[0] > .001; it++) {
    let mejor = false; for (let e = 0; e < 3; e++) for (const s of [1, -1]) { const w = v.slice(); w[e] = tope(w[e] + s * paso[e], -lim[e], lim[e]); const g = costo(w); if (g < f - 1e-6) { f = g; v = w; mejor = true; break; } }
    if (!mejor) paso = paso.map(x => x / 2);
  }
  return { R: giro(v[0], v[1]), dx: v[2], antes, ahora: f };
}
// auto = corregir las marcas con la simetría del rostro y llevar la nariz a su punto más saliente
export function enderezar({ V, F }, g, auto = true) {
  for (const [k, n] of GUIAS) if (!g[k]) throw new Error('Falta marcar: ' + n + '.');
  let der = g.ojoDer, izq = g.ojoIzq;
  const armar = () => {
    const Z = unit(resta(g.entrecejo, g.menton)); let X = resta(der, izq); const p = punto(X, Z); X = unit(X.map((v, i) => v - p * Z[i]));
    return [X, cruz(Z, X), Z];
  };
  let R = armar(); const medio = der.map((v, i) => (v + izq[i]) / 2);
  // si los ojos se marcaron cruzados, la nariz queda hacia atrás: se intercambian solos
  if (punto(resta(g.nariz, medio), R[1]) < 0) { [der, izq] = [izq, der]; R = armar(); }
  let mas = p => p; const llevar = p => { const q = resta(p, g.nariz); return mas(R.map(e => punto(e, q))); };
  const armarPts = () => ({ nariz: llevar(g.nariz), entrecejo: llevar(g.entrecejo), ojoDer: llevar(der), ojoIzq: llevar(izq), menton: llevar(g.menton) });
  let pts = armarPts();
  const ojos = pts.ojoDer[0] - pts.ojoIzq[0], alto = pts.entrecejo[2] - pts.menton[2];
  if (ojos < 40 || ojos > 85) throw new Error(`Los ojos quedaron a ${ojos.toFixed(0)} mm uno del otro. Revise esos dos puntos y que el escaneo esté en milímetros.`);
  if (alto < 60 || alto > 150) throw new Error(`Del entrecejo al mentón hay ${alto.toFixed(0)} mm. Revise esos dos puntos.`);
  if (pts.entrecejo[2] < 12 || pts.ojoDer[1] > -8 || pts.ojoIzq[1] > -8) throw new Error('Los puntos no forman un rostro. Revise la nariz, el entrecejo y los ojos.');
  const W = new Float32Array(V.length);
  for (let i = 0; i < V.length; i += 3) W.set(llevar([V[i], V[i + 1], V[i + 2]]), i);
  let N = normales(W, F), s = 0, G = F;
  for (let i = 0; i < W.length; i += 3) if (W[i + 1] > -60 && Math.abs(W[i]) < 60 && W[i + 2] > -40 && W[i + 2] < 70) s += N[i + 1];
  if (s < 0) { G = F.slice(); for (let i = 0; i < G.length; i += 3) [G[i], G[i + 1]] = [G[i + 1], G[i]]; N = N.map(x => -x); }
  let ajuste = null;
  if (auto) {
    const m = simetria(W, N); let Q = m?.R ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; const gira = p => Q.map(e => punto(e, p)), o = [m?.dx ?? 0, 0, 0];
    for (let i = 0; i < W.length; i += 3) { W.set(gira([W[i], W[i + 1], W[i + 2]]).map((v, e) => v - o[e]), i); N.set(gira([N[i], N[i + 1], N[i + 2]]), i); }
    // la punta de la nariz: lo más saliente cerca de donde se marcó
    let n = -1; for (let i = 0; i < W.length; i += 3) if (Math.hypot(W[i] + o[0], W[i + 2]) < 14 && W[i + 1] > -25 && (n < 0 || W[i + 1] > W[n + 1])) n = i;
    const t = [0, 0, 0]; if (n >= 0) { let c = 0; for (let i = 0; i < W.length; i += 3) if (Math.hypot(W[i] - W[n], W[i + 1] - W[n + 1], W[i + 2] - W[n + 2]) < 4) { t[1] += W[i + 1]; t[2] += W[i + 2]; c++; } t[1] = W[n + 1]; t[2] /= c; }
    for (let i = 0; i < W.length; i += 3) { W[i + 1] -= t[1]; W[i + 2] -= t[2]; }
    mas = p => gira(p).map((v, e) => v - o[e] - t[e]); pts = armarPts();
    ajuste = { grados: Math.acos(tope((Q[0][0] + Q[1][1] + Q[2][2] - 1) / 2, -1, 1)) / RAD, mm: Math.hypot(o[0], t[1], t[2]) };
  }
  // opcionales: el lado sale de dónde cayó el punto, no del nombre
  const extra = {}; for (const k of ['sien', 'pomulo', 'oreja']) { const l = [g[k + 'Der'], g[k + 'Izq']].filter(Boolean).map(llevar); if (l.length) extra[k] = { y: l.reduce((s, p) => s + p[1], 0) / l.length, z: l.reduce((s, p) => s + p[2], 0) / l.length }; }
  return { V: W, F: G, N, pts, extra, ajuste, cruzados: der !== g.ojoDer, k: alto / 106.5 };   // k = tamaño del rostro frente al del escaneo con que se afinó el método
}

// ---------- 3. superficie interior ----------
// Cholesky de una matriz en banda (abajo): A[i * (b + 1) + (i - j)], para j = i - b … i
export function resolverBanda(A, n, b, y) {
  const w = b + 1;
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - b);
    for (let j = i0; j <= i; j++) {
      let s = A[i * w + i - j]; const k0 = Math.max(i0, j - b), bi = i * w + i, bj = j * w + j;
      for (let k = k0; k < j; k++) s -= A[bi - k] * A[bj - k];
      A[i * w + i - j] = j === i ? Math.sqrt(Math.max(s, 1e-14)) : s / A[j * w];
    }
  }
  const x = Float64Array.from(y);
  for (let i = 0; i < n; i++) { let s = x[i]; for (let k = Math.max(0, i - b); k < i; k++) s -= A[i * w + i - k] * x[k]; x[i] = s / A[i * w]; }
  for (let i = n - 1; i >= 0; i--) { x[i] /= A[i * w]; const v = x[i]; for (let k = Math.max(0, i - b); k < i; k++) x[k] -= A[i * w + i - k] * v; }
  return x;
}
// spline cúbica (curvatura continua) sobre una cuadrícula; ev(a, b) → [valor, d/da, d/db]
export function splineGrilla(f, na, nb, a0, b0, ha, hb) {
  const pasada = (lee, pone, n) => {   // (1 4 1)/6 con puntas naturales
    const c = new Float64Array(n), d = new Float64Array(n); d[0] = lee(0);
    for (let i = 1; i < n - 1; i++) { const m = 4 - c[i - 1]; c[i] = 1 / m; d[i] = (6 * lee(i) - d[i - 1]) / m; }
    let x = lee(n - 1); pone(n - 1, x); for (let i = n - 2; i > 0; i--) { x = d[i] - c[i] * x; pone(i, x); } pone(0, d[0]);
  };
  const c = Float64Array.from(f);
  for (let i = 0; i < na; i++) pasada(j => c[i * nb + j], (j, v) => { c[i * nb + j] = v; }, nb);
  for (let j = 0; j < nb; j++) { const col = Float64Array.from({ length: na }, (_, i) => c[i * nb + j]); pasada(i => col[i], (i, v) => { c[i * nb + j] = v; }, na); }
  const fila = (i, j) => j < 0 ? 2 * c[i * nb] - c[i * nb + 1] : j >= nb ? 2 * c[i * nb + nb - 1] - c[i * nb + nb - 2] : c[i * nb + j];
  const C = (i, j) => i < 0 ? 2 * fila(0, j) - fila(1, j) : i >= na ? 2 * fila(na - 1, j) - fila(na - 2, j) : fila(i, j);
  const peso = t => { const s = 1 - t; return [s * s * s / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * s * s * s - 6 * s * s + 4) / 6, t * t * t / 6, -s * s / 2, (3 * t * t - 4 * t) / 2, (-3 * s * s + 4 * s) / 2, t * t / 2]; };
  return (a, b) => {
    const x = tope((a - a0) / ha, 0, na - 1), y = tope((b - b0) / hb, 0, nb - 1), i = Math.min(na - 2, Math.floor(x)), j = Math.min(nb - 2, Math.floor(y));
    const p = peso(x - i), q = peso(y - j); let v = 0, va = 0, vb = 0;
    for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) { const g = C(i + m - 1, j + n - 1); v += p[m] * q[n] * g; va += p[m + 4] * q[n] * g; vb += p[m] * q[n + 4] * g; }
    return [v, va / ha, vb / hb];
  };
}
// Cuánto se agranda la separación en un punto (0 a 1) por la lesión marcada
export const enLesion = (les, x, y, z) => les ? 1 - suave((Math.hypot(x - les.p[0], y - les.p[1], z - les.p[2]) - les.radio) / 14) : 0;

// rostro = lo que da enderezar; holgura = mm entre la piel y la férula; lesion = { p, radio, extra } o null
export function crearSuperficie(rostro, { holgura = 1, lesion = null } = {}) {
  const { V, F, N, pts, k } = rostro, nt = 105, nz = 62, ht = 2 * RAD, z0 = -34 * k, hz = 122 * k / (nz - 1), t0 = -GMAX * RAD, n = nt * nz;
  const nv = V.length / 3, frente = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) { const x = V[3 * i], y = V[3 * i + 1] - YC, r = Math.hypot(x, y) || 1; frente[i] = (N[3 * i] * x + N[3 * i + 1] * y) / r > .12 && V[3 * i + 2] > z0 - 12 && V[3 * i + 2] < z0 + 122 * k + 12 ? 1 : 0; }
  // mapa r(ángulo, altura) de la piel corrida `sep` mm hacia afuera
  const mapa = sep => {
    const T = new Float64Array(nv), Z = new Float64Array(nv), R = new Float64Array(nv), M = new Float64Array(n).fill(NaN);
    for (let i = 0; i < nv; i++) if (frente[i]) { const s = sep(i), x = V[3 * i] + N[3 * i] * s, y = V[3 * i + 1] + N[3 * i + 1] * s - YC; T[i] = (Math.atan2(x, y) - t0) / ht; Z[i] = (V[3 * i + 2] + N[3 * i + 2] * s - z0) / hz; R[i] = Math.hypot(x, y); }
    for (let f = 0; f < F.length; f += 3) {
      const a = F[f], b = F[f + 1], c = F[f + 2]; if (!(frente[a] && frente[b] && frente[c])) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(T[a], T[b], T[c]))), i1 = Math.min(nt - 1, Math.floor(Math.max(T[a], T[b], T[c]))); if (i1 - i0 > 40) continue;
      const j0 = Math.max(0, Math.ceil(Math.min(Z[a], Z[b], Z[c]))), j1 = Math.min(nz - 1, Math.floor(Math.max(Z[a], Z[b], Z[c])));
      const det = (T[b] - T[a]) * (Z[c] - Z[a]) - (T[c] - T[a]) * (Z[b] - Z[a]); if (Math.abs(det) < 1e-12) continue;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const p = ((i - T[a]) * (Z[c] - Z[a]) - (T[c] - T[a]) * (j - Z[a])) / det, q = ((T[b] - T[a]) * (j - Z[a]) - (i - T[a]) * (Z[b] - Z[a])) / det;
        if (p < -1e-6 || q < -1e-6 || p + q > 1 + 1e-6) continue;
        const r = R[a] + p * (R[b] - R[a]) + q * (R[c] - R[a]), o = i * nz + j; if (!(M[o] >= r)) M[o] = r;
      }
    }
    return M;
  };
  const les = new Float64Array(nv), extra = lesion?.extra ?? 0; for (let i = 0; i < nv; i++) les[i] = enLesion(lesion, V[3 * i], V[3 * i + 1], V[3 * i + 2]);
  const minimo = Math.min(.6, holgura * .6), meta = mapa(i => holgura + extra * les[i]), falta = lesion ? holgura + extra - minimo : 0, bajo = mapa(i => minimo + falta * les[i]);   // en la lesión, lo pedido es lo mínimo
  if (meta.reduce((s, v) => s + (v === v), 0) < n * .35) throw new Error('El escaneo no cubre bien la frente y los pómulos. Revise los puntos guía o el escaneo.');
  const ex = (pts.ojoDer[0] - pts.ojoIzq[0]) / 2, ez = (pts.ojoDer[2] + pts.ojoIzq[2]) / 2, ey = (pts.ojoDer[1] + pts.ojoIzq[1]) / 2, to = Math.atan2(ex, ey - YC);
  // peso de cada punto: 0 en las cuencas de los ojos y debajo de la nariz (se cruzan lisas)
  const W = new Float64Array(n), rig = new Float64Array(n);
  for (let i = 0; i < nt; i++) for (let j = 0; j < nz; j++) {
    const o = i * nz + j, t = t0 + i * ht, z = z0 + j * hz;
    W[o] = meta[o] !== meta[o] || Math.hypot((Math.abs(t) - to) * 58 / 23, (z - ez) / 14) / k < 1 || (Math.abs(t) < .35 && z < -5 * k) ? 0 : 1;
    const l = suave(Math.hypot(t * 62 / 34, (z - 8) / 42) / k - .55); rig[o] = (6 + 3 * l) ** 4;   // 6 en la nariz, 9 en los lados
  }
  const b = 2 * nz, w = b + 1, K = new Float64Array(n * w), ha = ht * 75;
  const suma = (idx, co, p) => { for (let x = 0; x < idx.length; x++) for (let y = 0; y < idx.length; y++) if (idx[x] >= idx[y]) K[idx[x] * w + idx[x] - idx[y]] += p * co[x] * co[y]; };
  for (let i = 0; i < nt; i++) for (let j = 0; j < nz; j++) {
    const o = i * nz + j;
    if (i > 0 && i < nt - 1) suma([o - nz, o, o + nz], [1, -2, 1], rig[o] / ha ** 4);
    if (j > 0 && j < nz - 1) suma([o - 1, o, o + 1], [1, -2, 1], rig[o] / hz ** 4);
    if (i < nt - 1 && j < nz - 1) suma([o, o + 1, o + nz, o + nz + 1], [1, -1, -1, 1], 2 * rig[o] / (ha * hz) ** 2);
  }
  // puntos del escaneo para comprobar: vértices, medios de borde y centros
  const Q = [];
  const agrega = (x, y, z, nx, ny, l) => { const r = Math.hypot(x, y - YC), t = Math.atan2(x, y - YC); if (Math.abs(t) > 1.7 || z < z0 + 6 || z > z0 + 116 * k) return; Q.push([t, z, r, Math.max(.3, (nx * x + ny * (y - YC)) / r), l, x, y]); };
  for (let i = 0; i < nv; i++) if (frente[i]) agrega(V[3 * i], V[3 * i + 1], V[3 * i + 2], N[3 * i], N[3 * i + 1], les[i]);
  for (let f = 0; f < F.length; f += 3) {
    const t = [F[f], F[f + 1], F[f + 2]]; if (!t.every(i => frente[i])) continue;
    for (const c of [t, [t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const m = (A, e) => c.reduce((s, i) => s + A[3 * i + e], 0) / c.length; agrega(m(V, 0), m(V, 1), m(V, 2), m(N, 0), m(N, 1), c.reduce((s, i) => s + les[i], 0) / c.length); }
  }
  const lo = bajo.map(v => v === v ? v : -1), act = new Float64Array(n); let r, ev, falla = 0;
  for (let it = 0; it < 48; it++) {
    const A = K.slice(), y = new Float64Array(n);
    for (let o = 0; o < n; o++) { A[o * w] += W[o] + act[o] + 1e-9; y[o] = (W[o] ? meta[o] : 0) * W[o] + act[o] * (lo[o] + .05); }
    r = resolverBanda(A, n, b, y);
    for (let o = 0; o < n; o++) act[o] = r[o] < lo[o] ? Math.max(act[o] * 2.5, 3) : act[o] * .9;
    if (it % 3 !== 2) continue;
    ev = splineGrilla(r, nt, nz, t0, z0, ht, hz); falla = 0; const sube = new Map();
    for (const q of Q) {
      const e = minimo + .1 * (1 - q[4]) + falta * q[4] - (ev(q[0], q[1])[0] - q[2]) * q[3]; if (e <= 0) continue; falla = Math.max(falla, e);
      const i = tope(Math.round((q[0] - t0) / ht), 1, nt - 2), j = tope(Math.round((q[1] - z0) / hz), 1, nz - 2), d = Math.min(e / q[3], 1) * .5;
      for (let x = -1; x < 2; x++) for (let y2 = -1; y2 < 2; y2++) { const o = (i + x) * nz + j + y2; sube.set(o, Math.max(sube.get(o) ?? -1, r[o] + d)); }
    }
    if (falla < .02) break;
    for (const [o, v] of sube) lo[o] = Math.max(lo[o], v);
  }
  ev = splineGrilla(r, nt, nz, t0, z0, ht, hz);
  // u = largo sobre la frente, igual para los dos lados
  const pasos = GMAX * 10, U = new Float64Array(pasos + 1), zf = 44 * k; let ant = null;
  for (let i = 0; i <= pasos; i++) { const t = i * .1 * RAD, rr = (ev(t, zf)[0] + ev(-t, zf)[0]) / 2, p = [rr * Math.sin(t), rr * Math.cos(t)]; if (ant) U[i] = U[i - 1] + Math.hypot(p[0] - ant[0], p[1] - ant[1]); ant = p; }
  const aU = t => { const x = Math.min(Math.abs(t) / RAD * 10, pasos - 1e-9), i = Math.floor(x); return Math.sign(t) * (U[i] + (U[i + 1] - U[i]) * (x - i)); };
  const aT = u => { const x = Math.min(Math.abs(u), U[pasos]); let a = 0, c = pasos; while (c - a > 1) { const m = (a + c) >> 1; U[m] <= x ? a = m : c = m; } return Math.sign(u) * (a + (x - U[a]) / (U[c] - U[a] || 1)) * .1 * RAD; };
  const sup = (t, z) => {
    const [rr, rt, rz] = ev(t, z), s = Math.sin(t), c = Math.cos(t), pt = [rt * s + rr * c, rt * c - rr * s, 0], pz = [rz * s, rz * c, 1];
    let m = unit(cruz(pz, pt)); if (m[0] * s + m[1] * c < 0) m = m.map(x => -x);
    return { p: [rr * s, YC + rr * c, z], n: m, pt, pz };
  };
  const S = { sup, aU, aT, r: (t, z) => ev(t, z)[0], enUZ: (u, z) => sup(aT(u), z), uz: p => [aU(Math.atan2(p[0], p[1] - YC)), p[2]], piel: Q, mapaPiel: null, holgura, lesion, ojo: { u: aU(to), z: ez }, extra: rostro.extra ?? {}, k, z0, z1: z0 + 122 * k, uMax: U[pasos], falla };
  // punto de la superficie donde entra un rayo del ratón
  S.tocar = ({ o, d }) => {
    const f = s => { const p = [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s], x = p[0], y = p[1] - YC; return p[2] < z0 || p[2] > S.z1 ? null : Math.hypot(x, y) - ev(tope(Math.atan2(x, y), t0, -t0), p[2])[0]; };
    const c = -(o[0] * d[0] + (o[1] + 50) * d[1] + (o[2] - 27) * d[2]); let a = null;
    for (let s = c - 220; s < c + 220; s += 2) {
      const v = f(s);
      if (a !== null && v !== null && a > 0 && v <= 0) {
        let x = s - 2, y = s; for (let i = 0; i < 24; i++) { const m = (x + y) / 2; f(m) > 0 ? x = m : y = m; }
        const p = [o[0] + d[0] * x, o[1] + d[1] * x, o[2] + d[2] * x]; if (Math.abs(Math.atan2(p[0], p[1] - YC)) < -t0) return S.uz(p);
      }
      a = v;
    }
    return null;
  };
  // piel tal como vino, vista desde el eje: r(ángulo, altura); NaN donde el escaneo no llega
  const cruda = mapa(() => 0);
  S.rPiel = (t, z) => { const x = (t - t0) / ht, y = (z - z0) / hz, i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i > nt - 2 || j > nz - 2) return NaN; const a = x - i, b = y - j, o = i * nz + j; return (1 - a) * ((1 - b) * cruda[o] + b * cruda[o + 1]) + a * ((1 - b) * cruda[o + nz] + b * cruda[o + nz + 1]); };
  // mm entre la piel y la cara de adentro de la férula, medidos en perpendicular
  S.separacion = (t, z) => { const n = sup(t, z).n; return (ev(t, z)[0] - S.rPiel(t, z)) * (n[0] * Math.sin(t) + n[1] * Math.cos(t)); };
  S.polar = p => { const y = p[1] - YC; return [Math.atan2(p[0], y), p[2], Math.hypot(p[0], y)]; }; S.punto = (t, z, q) => [q * Math.sin(t), YC + q * Math.cos(t), z];
  S.uBrazo = y => { let t = 0; for (; t < GMAX; t += .25) if (sup(t * RAD, zf).p[1] < y) break; return aU(t * RAD); };
  return S;
}

// ---------- 4. contorno y malla ----------
// curva cerrada suave por los puntos de control; devuelve n puntos y en qué tramo cae cada uno
export function curva(P, n = 700) {
  const m = P.length, h = P.map((p, i) => Math.max(1e-3, Math.sqrt(Math.hypot(P[(i + 1) % m][0] - p[0], P[(i + 1) % m][1] - p[1]))));
  const A = P.map((_, i) => { const f = new Float64Array(m + 2), a = (i + m - 1) % m, c = (i + 1) % m; f[a] += h[a]; f[i] += 2 * (h[a] + h[i]); f[c] += h[i]; for (const e of [0, 1]) f[m + e] = 6 * ((P[c][e] - P[i][e]) / h[i] - (P[i][e] - P[a][e]) / h[a]); return f; });
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) if (j !== i) { const q = A[j][i] / A[i][i]; if (q) for (let x = i; x < m + 2; x++) A[j][x] -= q * A[i][x]; }
  const M = A.map((f, i) => [f[m] / f[i], f[m + 1] / f[i]]), tot = h.reduce((s, x) => s + x, 0), pts = [], tramo = [];
  let i = 0, base = 0;
  for (let q = 0; q < n; q++) {
    const s = tot * q / n; while (i < m - 1 && s >= base + h[i]) base += h[i++];
    const t = s - base, r = h[i] - t, c = (i + 1) % m;
    pts.push([0, 1].map(e => (M[i][e] * r ** 3 + M[c][e] * t ** 3) / (6 * h[i]) + (P[i][e] / h[i] - M[i][e] * h[i] / 6) * r + (P[c][e] / h[i] - M[c][e] * h[i] / 6) * t)); tramo.push(i);
  }
  return { pts, tramo };
}
export const dentroDe = (c, x, y) => { let s = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if ((c[i][1] > y) !== (c[j][1] > y) && x < (c[j][0] - c[i][0]) * (y - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) s = !s; return s; };

// Triangulación de Delaunay (Bowyer-Watson, caminando de un triángulo al vecino)
export function delaunay(P) {
  const n = P.length, X = new Float64Array(n + 3), Y = new Float64Array(n + 3); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, sem = 7;
  const azar = () => ((sem = (sem * 16807) % 2147483647) / 2147483647 - .5) * 2e-5;   // corre un poquito: evita puntos en el mismo círculo
  for (let i = 0; i < n; i++) { X[i] = P[i][0] + azar(); Y[i] = P[i][1] + azar(); x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  const D = 50 * Math.max(x1 - x0, y1 - y0, 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  X[n] = cx - 2 * D; Y[n] = cy - D; X[n + 1] = cx + 2 * D; Y[n + 1] = cy - D; X[n + 2] = cx; Y[n + 2] = cy + 2 * D;
  const T = [n, n + 1, n + 2], V = [-1, -1, -1], vivo = [1], libres = [];
  const lado = (a, b, p) => (X[b] - X[a]) * (Y[p] - Y[a]) - (Y[b] - Y[a]) * (X[p] - X[a]);
  const enCirculo = (t, p) => {
    const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2], ax = X[a] - X[p], ay = Y[a] - Y[p], bx = X[b] - X[p], by = Y[b] - Y[p], dx = X[c] - X[p], dy = Y[c] - Y[p];
    return (ax * ax + ay * ay) * (bx * dy - dx * by) - (bx * bx + by * by) * (ax * dy - dx * ay) + (dx * dx + dy * dy) * (ax * by - bx * ay) > 0;
  };
  const paso = Math.max(1, Math.sqrt((x1 - x0) * (y1 - y0) / n) * 3), fila = i => Math.floor((Y[i] - y0) / paso);
  const orden = Array.from({ length: n }, (_, i) => i).sort((a, b) => fila(a) - fila(b) || (fila(a) % 2 ? X[b] - X[a] : X[a] - X[b]));
  let act = 0;
  for (const p of orden) {
    let t = act;
    for (let g = 0; g < 4 * n + 50; g++) { let e = 0; for (; e < 3; e++) if (V[3 * t + e] >= 0 && lado(T[3 * t + e], T[3 * t + (e + 1) % 3], p) < 0) break; if (e === 3) break; t = V[3 * t + e]; }
    const malos = [t], es = new Set(malos), orilla = [];
    for (let i = 0; i < malos.length; i++) for (let e = 0; e < 3; e++) {
      const q = malos[i], v = V[3 * q + e]; if (v >= 0 && es.has(v)) continue;
      if (v >= 0 && enCirculo(v, p)) { es.add(v); malos.push(v); } else orilla.push([T[3 * q + e], T[3 * q + (e + 1) % 3], v]);
    }
    // un vecino puede haberse sumado después de anotar el borde: esos bordes ya no son orilla
    const borde = orilla.filter(o => o[2] < 0 || !es.has(o[2]));
    for (const q of malos) { vivo[q] = 0; libres.push(q); }
    const desde = new Map(), hasta = new Map();
    for (const [a, c, v] of borde) {
      const m = libres.length ? libres.pop() : vivo.length; vivo[m] = 1; T[3 * m] = a; T[3 * m + 1] = c; T[3 * m + 2] = p; V[3 * m] = v;
      if (v >= 0) for (let e = 0; e < 3; e++) if (T[3 * v + e] === c && T[3 * v + (e + 1) % 3] === a) V[3 * v + e] = m;
      desde.set(a, m); hasta.set(c, m); act = m;
    }
    for (const [a, c] of borde) { const m = desde.get(a); V[3 * m + 1] = desde.get(c); V[3 * m + 2] = hasta.get(a); }
  }
  const s = []; for (let t = 0; t < vivo.length; t++) if (vivo[t] && T[3 * t] < n && T[3 * t + 1] < n && T[3 * t + 2] < n) s.push(T[3 * t], T[3 * t + 1], T[3 * t + 2]);
  return s;
}

const ANCHO_RANURA = 2.5;
export const largoRanura = cinta => cinta + 2;
// formas de agujero (Ernesto, 2026-12-26): nombre y para qué sirve cada una
export const AGUJEROS = { ranura: ['Ranura', 'Para cinta plana'], circulo: ['Círculo', 'Cordón, elástico redondo o remache'], doble: ['Doble ranura', 'La cinta entra y vuelve, sin hebilla'] };
const PASO_DOBLE = 7.5;   // de una ranura a la otra: quedan 5 mm de material entre las dos
// curvas de un agujero { u, z, tipo, diam }; la doble deja una ranura en el punto y otra más hacia la nariz
function agujero(S, r, cinta) {
  if (r.tipo === 'circulo') { const d = r.diam ?? 6; return [capsula(S, r, d, d)]; }
  const L = largoRanura(cinta), una = capsula(S, r, L, ANCHO_RANURA); if (r.tipo !== 'doble') return [una];
  const a = S.enUZ(r.u, r.z).p, s = Math.sign(r.u) || 1, fu = largo(resta(S.enUZ(r.u - s * PASO_DOBLE, r.z).p, a)) / PASO_DOBLE || 1; return [una, capsula(S, { u: r.u - s * PASO_DOBLE / fu, z: r.z }, L, ANCHO_RANURA)];
}
function capsula(S, { u, z }, alto, ancho) {   // cápsula parada, con su medida real sobre la superficie; de alto igual al ancho es un círculo
  const r = ancho / 2, m = alto / 2 - r, a = S.enUZ(u, z), b = S.enUZ(u + .5, z).p, fu = largo(resta(b, a.p)) / .5 || 1, fz = largo(a.pz), P = [];
  for (let i = 0; i < 40; i++) { const g = Math.PI * i / 39; P.push([u + r * Math.cos(g) / fu, z + (m + r * Math.sin(g)) / fz]); }
  for (let i = 0; i < 40; i++) { const g = Math.PI * (1 + i / 39); P.push([u + r * Math.cos(g) / fu, z + (-m + r * Math.sin(g)) / fz]); }
  return P;
}
// diseño: { esp, cinta, simetrica, der: [[u, z]…], izq, arriba, abajo, ojos: { der, izq } | null, ranuras: [{ u, z }] }
export const contorno = d => [[0, d.arriba], ...d.der, [0, d.abajo], ...d.izq.slice().reverse()];
export function lineas(S, d) {
  const L = [{ que: 'borde', c: curva(contorno(d)).pts, signo: 1, rb: .4 }];
  if (d.ojos) for (const l of ['der', 'izq']) L.push({ que: 'ojo', c: curva(d.ojos[l], 360).pts, signo: -1, rb: .4 });
  for (const r of d.ranuras) for (const c of agujero(S, r, d.cinta)) L.push({ que: 'ranura', c, signo: -1, rb: .7 });
  return L;
}
// fina = la que se exporta; sin ella, una malla más liviana para mover las curvas en pantalla
export function construir(S, d, fina = true) {
  const esp = d.esp, a = S.zona ? (fina ? 1.6 : 4) : fina ? 1.05 : 2.6,   // un miembro es más grande y más parejo que el rostro
     V = [], F = [], P2 = [], anillos = [], franjas = [], L = lineas(S, d), bordes = [];
  for (const { que, c, signo, rb } of L) {
    const paso = que === 'ranura' ? (fina ? .45 : .8) : fina ? .8 : 1.8, X = c.map(q => S.enUZ(q[0], q[1]).p), s = [0];
    for (let i = 0; i < X.length; i++) s.push(s[i] + largo(resta(X[(i + 1) % X.length], X[i])));
    const n = Math.max(12, Math.round(s.at(-1) / paso)), q = []; let j = 0;
    for (let i = 0; i < n; i++) { const g = s.at(-1) * i / n; while (s[j + 1] < g) j++; const f = (g - s[j]) / (s[j + 1] - s[j] || 1), A = c[j], B = c[(j + 1) % c.length]; q.push([A[0] + f * (B[0] - A[0]), A[1] + f * (B[1] - A[1])]); }
    let ar = 0; for (let i = 0; i < n; i++) { const b = q[(i + 1) % n]; ar += q[i][0] * b[1] - b[0] * q[i][1]; }
    if ((ar > 0) !== (signo > 0)) q.reverse();   // el material queda siempre a la izquierda
    const E = q.map(([u, z]) => S.enUZ(u, z)), an = { de: P2.length, n }, fr = [], perfil = [];
    for (let i = 1; i < 6; i++) { const g = Math.PI / 2 * i / 5; perfil.push([rb * Math.sin(g), rb * (1 - Math.cos(g))]); }
    const todo = [...perfil, [rb, esp / 2], ...perfil.slice().reverse().map(([x, y]) => [x, esp - y])]; todo.forEach(() => fr.push([]));
    for (let i = 0; i < n; i++) {
      const t = resta(E[(i + 1) % n].p, E[(i + n - 1) % n].p), m = E[i].n;
      const b = unit(cruz(t, m));   // hacia el material (u crece hacia +X, visto desde adentro)
      const y = S.uz(E[i].p.map((v, e) => v + rb * b[e])), Q0 = S.enUZ(y[0], y[1]); P2.push(y);
      todo.forEach(([x, h], f) => fr[f].push(Q0.p.map((v, e) => v - x * b[e] + h * Q0.n[e])));
    }
    anillos.push(an); franjas.push(fr); bordes.push({ que, signo, uz: q, p: E.map(e => e.p) });
  }
  const nb = P2.length, anillo = anillos.map(({ de, n }) => P2.slice(de, de + n)), enMat = (x, y) => anillo.every((c, i) => dentroDe(c, x, y) === (i === 0));
  // puntos de adentro en panal, lejos del borde
  const cel = 3, casillas = new Map(), cl = (x, y) => Math.floor(x / cel) * 4096 + Math.floor(y / cel); for (const p of P2) { const c = cl(p[0], p[1]); casillas.has(c) ? casillas.get(c).push(p) : casillas.set(c, [p]); }
  const lejos = (x, y, m) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of casillas.get(cl(x + i * cel, y + j * cel)) ?? []) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < m * m) return false; return true; };
  let ux0 = Infinity, ux1 = -Infinity, uz0 = Infinity, uz1 = -Infinity; for (const p of anillo[0]) { ux0 = Math.min(ux0, p[0]); ux1 = Math.max(ux1, p[0]); uz0 = Math.min(uz0, p[1]); uz1 = Math.max(uz1, p[1]); }
  let f0 = 0; for (let z = uz0; z < uz1; z += a * .866, f0++) for (let u = ux0 + (f0 % 2) * a / 2; u < ux1; u += a) if (lejos(u, z, fina ? .6 : 1.35) && enMat(u, z)) P2.push([u, z]);
  // un triángulo apoyado en el borde se decide por el sentido del borde (el material queda a la izquierda); el resto, por su centro
  const sigue = new Int32Array(nb); anillos.forEach(({ de, n }) => { for (let i = 0; i < n; i++) sigue[de + i] = de + (i + 1) % n; });
  const deBorde = (a, b, c) => { for (const [x, y] of [[a, b], [b, c], [c, a]]) if (x < nb && y < nb) { if (sigue[x] === y) return 1; if (sigue[y] === x) return -1; } return 0; };
  const tri = () => { const t = delaunay(P2), s = []; for (let i = 0; i < t.length; i += 3) { const o = deBorde(t[i], t[i + 1], t[i + 2]); if (o > 0 || (!o && enMat((P2[t[i]][0] + P2[t[i + 1]][0] + P2[t[i + 2]][0]) / 3, (P2[t[i]][1] + P2[t[i + 1]][1] + P2[t[i + 2]][1]) / 3))) s.push(t[i], t[i + 1], t[i + 2]); } return s; };
  let T = tri();
  if (fina) for (let v = 0; v < 4; v++) {   // reparte los puntos de adentro de forma pareja
    const sx = new Float64Array(P2.length), sy = new Float64Array(P2.length), c = new Float64Array(P2.length);
    for (let i = 0; i < T.length; i += 3) for (let e = 0; e < 3; e++) { const p = T[i + e], q = T[i + (e + 1) % 3]; sx[p] += P2[q][0]; sy[p] += P2[q][1]; sx[q] += P2[p][0]; sy[q] += P2[p][1]; c[p]++; c[q]++; }
    for (let i = nb; i < P2.length; i++) if (c[i]) P2[i] = [sx[i] / c[i], sy[i] / c[i]];
    T = tri();
  }
  const nn = P2.length, E = P2.map(([u, z]) => S.enUZ(u, z));
  for (const e of E) V.push(...e.p); for (const e of E) V.push(...e.p.map((v, i) => v + esp * e.n[i]));
  for (let i = 0; i < T.length; i += 3) F.push(T[i], T[i + 1], T[i + 2], T[i + 1] + nn, T[i] + nn, T[i + 2] + nn);
  anillos.forEach(({ de, n }, q) => {
    let ant = i => de + i;
    const une = sig => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push(ant(j), ant(i), sig(i), ant(j), sig(i), sig(j)); } };
    for (const fr of franjas[q].slice(0, -1)) { const base = V.length / 3; for (const p of fr) V.push(...p); const sig = i => base + i; une(sig); ant = sig; }
    une(i => de + nn + i);
  });
  return { V: new Float32Array(V), F: new Uint32Array(F), bordes, dentro: nn, d };
}
export function solidoOk({ V, F }) {
  const m = new Map(); let vol = 0;
  for (let i = 0; i < F.length; i += 3) {
    for (let k = 0; k < 3; k++) { const a = F[i + k], b = F[i + (k + 1) % 3], c = a * 67108864 + b; m.set(c, (m.get(c) ?? 0) + 1); }
    const [a, b, c] = [3 * F[i], 3 * F[i + 1], 3 * F[i + 2]].map(p => [V[p], V[p + 1], V[p + 2]]); vol += punto(a, cruz(b, c)) / 6;
  }
  let mal = 0; for (const [c, v] of m) { const a = Math.floor(c / 67108864), b = c % 67108864; if (v !== 1 || m.get(b * 67108864 + a) !== 1) mal++; }
  const caras = F.length / 3, usados = new Set(F).size;
  return { cerrada: mal === 0, bordesMalos: mal, volumen: vol / 1000, asas: (2 - (usados - caras / 2)) / 2 };
}
export function aSTL({ V, F }) {
  const n = F.length / 3, b = new ArrayBuffer(84 + 50 * n), dv = new DataView(b); dv.setUint32(80, n, true);
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2].map(k => { const q = 3 * F[3 * i + k]; return [V[q], V[q + 1], V[q + 2]]; }), m = unit(cruz(resta(p[1], p[0]), resta(p[2], p[0])));
    [m, ...p].forEach((v, k) => v.forEach((x, e) => dv.setFloat32(84 + 50 * i + 12 * k + 4 * e, x, true)));
  }
  return b;
}

// ---------- formas de partida ----------
// biblioteca de formas de partida (Ernesto, 2026-12-26): nombre y para qué sirve cada una
export const FORMAS = {
  abierta: ['Abierta', 'Cuatro brazos, ojos libres a los lados'], cerrada: ['Media máscara', 'Cubre más y se dobla menos'],
  larga: ['Media máscara larga', 'Baja hasta la mejilla'], nasal: ['Nasal', 'Nariz, con dos brazos'],
  frente: ['Frente', 'Frente y cejas, con dos brazos'], lado: ['Pómulo de un lado', 'Baja más del lado lesionado'],
};
// brazo = hasta dónde llegan los lados, en mm detrás de la punta de la nariz
export function formaBase(S, forma, { cinta, esp = 2, brazo = null, lado = null }) {
  if (typeof forma === 'object') return formaPropia(S, forma, { cinta, esp, brazo, lado });
  if (S.base) return S.base(forma, { cinta, esp, brazo });   // pierna, pie, antebrazo y mano (motor/miembro.js)
  const { sien, pomulo, oreja } = S.extra; brazo ??= oreja ? Math.round(tope(-oreja.y - 6, 60, 100)) : 86;   // 6 mm libres antes de la oreja
  const k = S.k, UF = S.uBrazo(-brazo), { u: o, z: e } = S.ojo, r = largoRanura(cinta), P = Math.max(20 * k, r + 13), esc = l => l.map(([u, z]) => [u, z * k]);
  let der, arriba, abajo, ojos = null, z1, z2, us;
  const conBrazos = !['cerrada', 'larga'].includes(forma); let otro = null;
  if (conBrazos) {
    // brazo de arriba sobre la frente y brazo de abajo sobre el pómulo; las puntas se ensanchan para la ranura
    const a = tope(sien ? sien.z : 52 * k, e + P / 2 + 6, S.z1 - P / 2 - 8), baja = pomulo ? tope(pomulo.z - 3 * k, -14 * k, 5 * k) : 0, b = Math.min(7 * k + baja, e - P / 2 - 6), sube = (a - 52 * k) * .6; arriba = 63 * k; abajo = -6.5 * k; us = UF - 11.5; z1 = a; z2 = b;
    const punta = (c, s) => [[UF - 17, c + s * (P / 2 - .8)], [UF - 4, c + s * (P / 2 - 3.5)], [UF, c], [UF - 4, c - s * (P / 2 - 3.5)], [UF - 17, c - s * (P / 2 - .8)]];
    der = [[18, 64.5 * k], [o + 8, 67 * k + sube], ...punta(a, 1), [o + 13, e + 20 * k], [o - 5, e + 18 * k], [15, e + 12 * k], [11, e + 3 * k], [13, e - 7 * k], [o - 11, e - 17 * k + Math.min(0, baja) * .5], [o + 8, e - 20 * k + baja], ...punta(b, 1), [o + 12, -14 * k + baja], [o - 9, -13.5 * k + baja * .6], [11, -8 * k]];
    const ceja = der.findIndex(([u, z]) => u === 11 && z === e + 3 * k);   // esquina de adentro del ojo
    if (forma === 'nasal') { arriba = 60 * k; der = [[11, 59 * k], [19, 53 * k], [18, 44 * k], [12.5, e + 11 * k], ...der.slice(ceja)]; }
    if (forma === 'frente') { abajo = e - 5 * k; der = [...der.slice(0, ceja), [10.5, e + 4 * k], [7, e - 3 * k]]; }
    // la mejilla entera del lado lesionado; el otro lado queda como en la abierta
    if (forma === 'lado') { otro = der; der = [...der.slice(0, -3), [UF - 32, -19 * k], [o + 14, -27.5 * k], [o, -30 * k], [o - 12, -24.5 * k], [17, -13 * k], [10, -8 * k]]; }
  } else {
    us = UF - 14; z1 = 25.5 * k + r / 2 + 3; z2 = 25.5 * k - r / 2 - 3; arriba = 65.5 * k; abajo = -6.5 * k;
    der = esc([[20, 66.5], [42, 66.5], [UF - 34, 63], [UF - 18, 59.5], [UF - 5, 52], [UF, 40], [UF + .5, 27], [UF, 13], [UF - 5, .5], [UF - 18, -7], [UF - 36, -11], [40, -13], [24, -12], [11, -8]]);
    if (forma === 'larga') der = [...der.slice(0, 9), ...esc([[UF - 17, -11], [UF - 32, -22], [o + 15, -29], [o + 1, -30.5], [o - 10, -25.5], [18, -14], [10, -8]])];
    const oj = [[-18, 1], [-14, 11], [-2, 16], [12, 14.5], [22, 7], [25.5, -1], [20, -9], [8, -14.5], [-6, -14], [-15, -8]].map(([x, z]) => [o + x * k, e + z * k]);
    ojos = { der: oj, izq: oj.map(([x, z]) => [-x, z]) };
  }
  // en la cerrada, dos cintas anchas no caben una sobre otra: va una sola al medio de cada lado
  const una = !conBrazos && 2 * r + 6 > 52 * k, zs = una ? [25.5 * k] : forma === 'nasal' ? [z2] : forma === 'frente' ? [z1] : [z1, z2], ranuras = [us, -us].flatMap(u => zs.map(z => ({ u, z })));
  const d = { forma, esp, cinta, brazo, simetrica: !otro, arriba, abajo, der, izq: (otro ?? der).map(([u, z]) => [-u, z]), ojos, ranuras };
  if (!otro) return d;
  d.lado = 'der'; return (lado ?? (S.lesion?.p[0] < 0 ? 'izq' : 'der')) === 'izq' ? voltear(d) : d;
}
// pasa la forma al otro lado del rostro
export function voltear(d) {
  const e = l => l.map(([u, z]) => [-u, z]);
  return { ...d, der: e(d.izq), izq: e(d.der), ojos: d.ojos && { der: e(d.ojos.izq), izq: e(d.ojos.der) }, ranuras: d.ranuras.map(r => ({ ...r, u: -r.u })), lado: d.lado === 'izq' ? 'der' : 'izq' };
}
// Formas guardadas por el usuario. Se guardan el contorno y las medidas del rostro donde se hizo (centro del ojo, tamaño y
// largo de los lados), nada del escaneo. En otro rostro, cada punto queda en el mismo lugar respecto del ojo y de la punta.
export const medidasDe = (S, brazo) => S.marcas ? { uf: S.uBrazo(-brazo), marcas: S.marcas, rm: S.Rm } : ({ o: S.ojo.u, e: S.ojo.z, k: S.k, uf: S.uBrazo(-brazo) });
// Dónde cabe un agujero más del lado derecho: a 5 mm o más del borde, de los ojos y de los otros agujeros (medido sobre la
// pieza), lo más cerca posible del borde. null si no hay lugar.
export function lugarAgujero(S, d, g = {}) {
  const en3 = ([u, z]) => S.enUZ(u, z).p, L = lineas(S, d);
  // puntos parejos cada tantos mm: los lados rectos de una ranura traen muy pocos
  const cada = (c, mm) => c.flatMap((p, i) => { const q = c[(i + 1) % c.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / mm); return Array.from({ length: n }, (_, k) => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); }), ralo = (c, mm) => { const s = []; for (const p of c) if (!s.length || Math.hypot(p[0] - s.at(-1)[0], p[1] - s.at(-1)[1]) >= mm) s.push(p); return s; }, par = (c, mm) => ralo(cada(c, mm / 3), mm);
  const borde = par(L[0].c, 3).map(en3), otros = L.slice(1).flatMap(l => par(l.c, 3).map(en3)), afuera = L[0].c, ojos = L.filter(l => l.que === 'ojo');
  const u1 = Math.max(...afuera.map(p => p[0])), dist = (p, P) => { let m = Infinity; for (const q of P) m = Math.min(m, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2); return Math.sqrt(m); }; let m = null;
  for (let z = d.abajo; z <= d.arriba; z += 4) for (let u = 8; u < u1; u += 3) {
    if (!dentroDe(afuera, u, z) || ojos.some(o => dentroDe(o.c, u, z))) continue; const c = [[u, z], ...agujero(S, { u, z, ...g }, d.cinta).flatMap(c => par(c, 3))]; if (!c.every(p => (!d.simetrica || p[0] > 5) && dentroDe(afuera, p[0], p[1]))) continue;
    const P = c.map(en3); let a = Infinity, b = Infinity; for (const p of P) { b = Math.min(b, dist(p, borde)); a = Math.min(a, dist(p, otros)); if (a < 6.5 || b < 6.5) break; } if (a < 6.5 || b < 6.5) continue;
    const nota = Math.min(a, 40) - 2 * b; if (!m || nota > m.nota) m = { nota, u, z };
  }
  return m && { u: m.u, z: m.z };
}
export function guardarForma(S, d, nombre, id) {
  const r = v => Math.round(v * 100) / 100, l = a => a.map(([u, z]) => [r(u), r(z)]);
  return { id, nombre, ...(S.zona ? { zona: S.zona, cara: S.cara } : {}), cinta: d.cinta, brazo: d.brazo, simetrica: d.simetrica, de: medidasDe(S, d.brazo), arriba: r(d.arriba), abajo: r(d.abajo), der: l(d.der), izq: l(d.izq), ojos: d.ojos && { der: l(d.ojos.der), izq: l(d.ojos.izq) }, ranuras: d.ranuras.map(q => ({ ...q, u: r(q.u), z: r(q.z) })), ...(d.agujero ? { agujero: d.agujero } : {}) };
}
function formaPropia(S, F, { cinta, esp, brazo, lado }) {
  if (S.marcas) {   // miembro: a lo ancho según lo que abraza, a lo largo entre los mismos puntos guía
    brazo ??= F.brazo; const a = F.de.marcas, b = S.marcas, fu = S.uBrazo(-brazo) / F.de.uf, n = a.length - 1;
    const Zm = z => { if (z >= a[n]) return b[n] + z - a[n]; if (z <= a[0]) return b[0] + z - a[0]; let i = 0; while (z > a[i + 1]) i++; return b[i] + (z - a[i]) * (b[i + 1] - b[i]) / (a[i + 1] - a[i]); }, l = P => P.map(([u, z]) => [tope(u * fu, 4 - S.uMax, S.uMax - 4), tope(Zm(z), S.z0 + 3, S.z1 - 3)]), una = z => tope(Zm(z), S.z0 + 3, S.z1 - 3);
    const d = { forma: F, esp, cinta: cinta ?? F.cinta, brazo, simetrica: F.simetrica, arriba: una(F.arriba), abajo: una(F.abajo), der: l(F.der), izq: l(F.izq), ojos: null, ranuras: F.ranuras.map(r => ({ ...r, u: r.u * fu, z: una(r.z) })), ...(F.agujero ? { agujero: F.agujero } : {}) };
    if (F.simetrica) return d; d.lado = 'der'; return lado === 'izq' ? voltear(d) : d;
  }
  const { oreja } = S.extra; brazo ??= oreja ? Math.round(tope(-oreja.y - 6, 60, 100)) : F.brazo;
  const a = F.de, b = medidasDe(S, brazo), kz = b.k / a.k;
  const U = u => { const x = Math.abs(u), y = x <= a.o ? x * b.o / a.o : x <= a.uf ? b.o + (x - a.o) * (b.uf - b.o) / (a.uf - a.o) : b.uf + x - a.uf; return Math.sign(u) * Math.min(y, S.uMax - 4); };
  const Z = z => tope(z <= 0 ? z * kz : z <= a.e ? z * b.e / a.e : b.e + (z - a.e) * kz, S.z0 + 3, S.z1 - 3);
  // la cinta mide lo mismo en todos los rostros: cerca de cada ranura las distancias en altura no se achican ni se agrandan
  const l = P => P.map(([u, z]) => { const r = F.ranuras.filter(q => q.u * u > 0 && Math.abs(q.z - z) < 26).sort((x, y) => Math.abs(x.z - z) - Math.abs(y.z - z))[0], w = r ? 1 - suave((Math.abs(r.u) - Math.abs(u) - 12) / 24) : 0; return [U(u), tope(Z(z) * (1 - w) + (w ? (Z(r.z) + z - r.z) * w : 0), S.z0 + 3, S.z1 - 3)]; });
  const d = { forma: F, esp, cinta: cinta ?? F.cinta, brazo, simetrica: F.simetrica, arriba: Z(F.arriba), abajo: Z(F.abajo), der: l(F.der), izq: l(F.izq), ojos: F.ojos && { der: l(F.ojos.der), izq: l(F.ojos.izq) }, ranuras: F.ranuras.map(r => ({ ...r, u: U(r.u), z: Z(r.z) })), ...(F.agujero ? { agujero: F.agujero } : {}) };
  if (F.simetrica) return d; d.lado = 'der'; return lado === 'izq' ? voltear(d) : d;
}

// ¿alguna de estas curvas cerradas se cruza con otra o consigo misma?
export function seCruzan(curvas, salto = 3) {
  const seg = []; curvas.forEach((b, q) => { const c = b.filter((_, i) => i % salto === 0); c.forEach((p, i) => seg.push([p, c[(i + 1) % c.length], q, i, c.length])); });
  const giro = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < seg.length; i++) for (let j = i + 1; j < seg.length; j++) {
    const [a, b, q, m, n] = seg[i], [c, e, q2, m2] = seg[j]; if (q === q2 && (Math.abs(m - m2) < 2 || Math.abs(m - m2) > n - 2)) continue;
    if (giro(a, b, c) * giro(a, b, e) < 0 && giro(c, e, a) * giro(c, e, b) < 0) return true;
  }
  return false;
}
// Ensancha la forma hasta tapar la lesión con un margen (Ernesto, 2026-12-26). Donde el borde pasa por encima de la zona,
// ese tramo se cambia por el arco que la rodea. No se acerca a menos de 14 mm del centro del ojo. Si la forma es igual en
// los dos lados, se ensanchan los dos. Si no se puede sin que el borde se cruce, devuelve la forma como estaba.
export function ensanchar(S, d, lesion = S.lesion) {
  if (!lesion || cobertura(S, d, lesion) >= .995) return d;
  const [u0, zc] = S.uz(lesion.p), centros = d.simetrica && Math.abs(u0) > 3 ? [u0, -u0] : [u0], OJO = 14, en3 = q => S.enUZ(q[0], q[1]).p, ojos3 = (S.ojo ? [1, -1] : []).map(s => [s * S.ojo.u, S.ojo.z]);
  const libre = q => { for (const o of ojos3) { const c = en3(o), a = Math.atan2(q[1] - o[1], q[0] - o[0]); for (let i = 0; i < 40 && largo(resta(en3(q), c)) < OJO; i++) q = [q[0] + .6 * Math.cos(a), q[1] + .6 * Math.sin(a)]; } return q; };
  const anillo = (uc, R) => { const c = en3([uc, zc]), l = []; for (let i = 0; i < 90; i++) { const a = 2 * Math.PI * i / 90; let x = 0, y = R * 1.6; for (let k = 0; k < 14; k++) { const m = (x + y) / 2; largo(resta(en3([uc + m * Math.cos(a), zc + m * Math.sin(a)]), c)) < R ? x = m : y = m; } l.push([uc + x * Math.cos(a), tope(zc + x * Math.sin(a), S.z0 + 4, S.z1 - 4)]); } return l; };
  // cambia por el arco los tramos de la curva P que caen dentro del anillo; hueco = la curva es un ojo, que se achica
  const rodear = (P, A, hueco) => {
    const N = 900, { pts, tramo } = curva(P, N), dentro = pts.map(p => dentroDe(A, p[0], p[1])); if (dentro.every(x => x) || !dentro.some(x => x)) return P;
    const s3 = [0], X = pts.map(en3); for (let i = 1; i < N; i++) s3.push(s3[i - 1] + largo(resta(X[i], X[i - 1])));
    const lugar = P.map((_, i) => tramo.indexOf(i)), mm = s3[N - 1] / N; let items = P.map((p, i) => ({ pos: lugar[i], p }));
    for (let i = 0; i < N; i++) if (dentro[i] && !dentro[(i + N - 1) % N]) {
      let n = 1; while (dentro[(i + n) % N]) n++;
      const cerca = p => A.reduce((b, q, k) => Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(A[b][0] - p[0], A[b][1] - p[1]) ? k : b, 0), a = cerca(pts[i]), b = cerca(pts[(i + n - 1) % N]);
      const arco = [1, -1].map(s => { const l = []; for (let k = a; ; k = (k + s + 90) % 90) { l.push(A[k]); if (k === b) break; } return l; }).map(l => [l.filter(c => dentroDe(pts, c[0], c[1]) === hueco).length / l.length, l]).sort((x, y) => y[0] - x[0])[0][1];   // el lado que de verdad agranda la férula
      if (!arco || arco.length < 2) continue;
      // el tramo nuevo se tensa como una liga entre dos puntos del borde, por fuera de la zona y sin achicar la férula
      const v = Math.min(Math.round(26 / mm), (N - n - 8) >> 1); if (v < 4) continue;
      const cerca2 = (l, p) => l.reduce((b, q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(b[0] - p[0], b[1] - p[1]) ? q : b), tira = [];
      for (let k = -v; k < 0; k++) tira.push(pts[(i + k + N) % N]); tira.push(...arco); for (let k = 0; k < v; k++) tira.push(pts[(i + n + k) % N]);
      const parejo = (l, paso) => { const s = [0]; for (let k = 1; k < l.length; k++) s.push(s[k - 1] + Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1])); const T = s[s.length - 1], c = Math.max(4, Math.round(T / paso)), r = []; for (let k = 0, j = 0; k <= c; k++) { const x = T * k / c; while (j < s.length - 2 && s[j + 1] < x) j++; const f = (x - s[j]) / (s[j + 1] - s[j] || 1); r.push([l[j][0] + f * (l[j + 1][0] - l[j][0]), l[j][1] + f * (l[j + 1][1] - l[j][1])]); } return r; };
      let l = parejo(tira, 2.5);
      for (let vez = 0; vez < 160; vez++) {
        const w = l.map((q, k) => k && k < l.length - 1 ? [(l[k - 1][0] + l[k + 1][0]) / 2, (l[k - 1][1] + l[k + 1][1]) / 2] : q);
        l = w.map((q, k) => { if (!k || k === w.length - 1) return q; if (dentroDe(A, q[0], q[1])) q = cerca2(A, q); return dentroDe(pts, q[0], q[1]) === hueco ? q : cerca2(pts, q); });
        if (vez % 8 === 7) l = parejo(l, 2.5).map((q, k, t) => k && k < t.length - 1 ? libre(q) : q);
      }
      const c = parejo(l, 11); items = items.filter(q => { const x = (q.pos - i + v + 2 * N) % N; return x > n + 2 * v + 6 / mm && x < N - 6 / mm; });
      c.forEach((q, k) => items.push({ pos: (i - v + (n + 2 * v) * k / (c.length - 1) + N) % N, p: q }));
    }
    return items.length > 4 ? items.sort((x, y) => x.pos - y.pos).map(q => q.p) : P;
  };
  // el ojo queda libre: ni tapado ni con el borde más cerca de 12 mm (o de lo que ya estaba)
  const aire = x => { const [b, ...h] = lineas(S, x), h2 = h.filter(k => k.que === 'ojo'); return Math.min(...ojos3.map(o => dentroDe(b.c, o[0], o[1]) && !h2.some(k => dentroDe(k.c, o[0], o[1])) ? 0 : Math.min(...[b, ...h2].flatMap(k => k.c.map(q => largo(resta(en3(q), en3(o)))))))); };
  const sirve = x => [false, true].every(fina => { const R = revisar(S, construir(S, x, fina)); return R.cerrada && !R.graves.length && R.angosto >= 12; });   // primero la liviana, que descarta rápido; sin cuellos frágiles
  // zona que se quiere tapar; si alcanza al ojo se achica y se le hace un hueco alrededor
  const zona = (uc, R) => { const c = en3([uc, zc]), A = anillo(uc, Math.min(R, ...ojos3.map(o => largo(resta(en3(o), c)) - 1))); return A.map(libre); };
  const aire0 = Math.min(12, aire(d)), cub = cobertura(S, d, lesion), posibles = [];
  for (const radio of [4, 6, 3, 2, 0].map(x => lesion.radio + x).concat([.85, .7, .55].map(f => lesion.radio * f))) {   // si no cabe entera, se tapa lo que se pueda
    let B = contorno(d), O = d.ojos && { der: d.ojos.der, izq: d.ojos.izq };
    for (const uc of centros) { const A = zona(uc, radio); B = rodear(B, A, false); if (O) O = { der: rodear(O.der, A, true), izq: rodear(O.izq, A, true) }; }
    // de vuelta a los dos lados: el centro se lee donde la curva cruza u = 0
    const c = curva(B, 900).pts, cr = c.flatMap((p, i) => { const q = c[(i + 1) % 900]; return p[0] * q[0] < 0 || p[0] === 0 ? [p[1] + (q[1] - p[1]) * (p[0] / (p[0] - q[0] || 1))] : []; }); if (cr.length < 2) continue;
    const i0 = B.findIndex((p, i) => p[0] > 2 && B[(i + B.length - 1) % B.length][0] <= 2), der = [], izq = []; if (i0 < 0) continue;
    for (let k = 0; k < B.length; k++) { const p = B[(i0 + k) % B.length]; if (p[0] > 2) der.push(p); else if (p[0] < -2) izq.unshift(p); }
    const esp = l => l.map(([u, z]) => [-u, z]), n = { ...d, arriba: Math.max(...cr), abajo: Math.min(...cr), der, izq: d.simetrica ? esp(der) : izq, ojos: O && (d.simetrica ? { der: O.der, izq: esp(O.der) } : O), ampliada: true };
    if (der.length < 5 || n.izq.length < 5 || seCruzan(lineas(S, n).map(l => l.c))) continue;
    const q = cobertura(S, n, lesion); if (q > cub + .005 && aire(n) >= aire0) { posibles.push([q, n]); if (q >= .995 && sirve(n)) return n; }
  }
  // ninguna la tapa entera: la que más cubre y se puede fabricar
  return posibles.filter(x => x[0] < .995).sort((x, y) => y[0] - x[0]).find(x => sirve(x[1]))?.[1] ?? d;
}
// forma con que empieza un diseño: la elegida, ensanchada si hace falta para tapar la lesión
export const formaPartida = (S, forma, o) => { const d = formaBase(S, forma, o), si = o.simetrica ?? d.simetrica;
  if (si && !d.simetrica) { const m = d.lado === 'izq' ? 'izq' : 'der', x = m === 'der' ? 'izq' : 'der', e = l => l.map(([u, z]) => [-u, z]); d[x] = e(d[m]); if (d.ojos) d.ojos[x] = e(d.ojos[m]); const r = d.ranuras.filter(q => (q.u > 0) === (m === 'der')); d.ranuras = [...r, ...r.map(q => ({ ...q, u: -q.u }))]; }
  if (o.agujero) { d.agujero = o.agujero; d.ranuras = d.ranuras.map(({ u, z }) => ({ u, z, ...o.agujero })); }
  d.simetrica = si; return ensanchar(S, d); };

// parte de la zona lesionada (0 a 1) que queda debajo de la férula
export function cobertura(S, d, lesion = S.lesion) {
  if (!lesion) return null; const [borde, ...h] = lineas(S, d), ojos = h.filter(x => x.que === 'ojo'); let n = 0, si = 0;
  for (const [t, z, , , , x, y, w = z] of S.piel) { if (Math.hypot(x - lesion.p[0], y - lesion.p[1], w - lesion.p[2]) > lesion.radio) continue; n++; const u = S.aU(t); if (dentroDe(borde.c, u, z) && !ojos.some(o => dentroDe(o.c, u, z))) si++; }
  return n ? si / n : 0;
}

// ---------- 5. revisión ----------
export function revisar(S, M) {
  const { bordes, d } = M, [borde, ...huecos] = bordes, avisos = [], graves = [], sol = solidoOk(M), dist = (a, b) => largo(resta(a, b));
  const cruza = seCruzan(bordes.map(b => b.uz));
  const afuera = huecos.some(h => h.uz.some(p => !dentroDe(borde.uz, p[0], p[1])));
  // parte más angosta: dos puntos del borde cercanos entre sí, pero lejos siguiendo el borde
  let angosto = { mm: Infinity, p: null }; const B = borde.p, paso = dist(B[0], B[1]), nB = B.length;
  for (let i = 0; i < nB; i += 2) for (let j = i + 2; j < nB; j += 2) {
    const dd = dist(B[i], B[j]); if (dd >= angosto.mm || Math.min(j - i, nB - j + i) * paso < dd * 2.3 + 6) continue;
    if (dentroDe(borde.uz, (borde.uz[i][0] + borde.uz[j][0]) / 2, (borde.uz[i][1] + borde.uz[j][1]) / 2)) angosto = { mm: dd, p: B[i].map((v, e) => (v + B[j][e]) / 2) };
  }
  const cerca = (A, C) => { let m = Infinity; for (const a of A) for (const c of C) m = Math.min(m, dist(a, c)); return m; };
  let margen = Infinity; huecos.forEach((h, i) => { const otros = [borde, ...huecos.filter((_, j) => j !== i)]; for (const o of otros) { const m = cerca(h.p, o.p); if (h.que === 'ranura') margen = Math.min(margen, m); else if (o.que !== 'ranura') angosto = m < angosto.mm ? { mm: m, p: null } : angosto; } });
  // separación con la piel en los puntos del escaneo que quedan debajo
  const ojos = huecos.filter(h => h.que === 'ojo'), sep = [], masc = [];
  for (const q of S.piel) { const u = S.aU(q[0]); if (!dentroDe(borde.uz, u, q[1]) || ojos.some(o => dentroDe(o.uz, u, q[1]))) continue; const g = (S.r(q[0], q[1]) - q[2]) * q[3]; sep.push(g); if (q[4] > .98) masc.push(g); }
  // al ponerla y sacarla hacia delante, ¿el borde de atrás se traba con el rostro?
  const celda = 3, piel = new Map(); for (const q of S.piel) { const c = Math.round(q[5] / celda) * 9973 + Math.round(q[1] / celda); piel.set(c, Math.max(piel.get(c) ?? -1e9, q[6])); }
  let traba = 0; if (!S.zona) for (const p of borde.p) { const y = piel.get(Math.round(p[0] / celda) * 9973 + Math.round(p[2] / celda)); if (y !== undefined && p[1] < y) { // piel por delante de este punto: cuánto tiene que abrirse
    let ab = 0; for (let e = 0; e < 14; e += .5) { const x = p[0] + Math.sign(p[0]) * e, yy = piel.get(Math.round(x / celda) * 9973 + Math.round(p[2] / celda)); if (yy === undefined || p[1] >= yy) break; ab = e; } traba = Math.max(traba, ab); } }
  // en un miembro: cuánto más angosta que él es la abertura
  if (S.zona) { const f = new Map(); borde.uz.forEach(([u, z]) => { const c = Math.round(z / 6), q = f.get(c) ?? [0, 0]; f.set(c, [Math.max(q[0], u), Math.min(q[1], u)]); }); for (const [c, [a, b]] of f) { const g = (a - b) / S.Rm; if (g > Math.PI) traba = Math.max(traba, 2 * S.r(0, tope(c * 6, S.z0, S.z1)) * (1 - Math.sin(Math.min(g, 2 * Math.PI) / 2))); } }
  // ojos libres
  const libre = Math.min(...(S.ojo ? [1, -1] : []).map(s => { const c = S.enUZ(s * S.ojo.u, S.ojo.z).p, en = dentroDe(borde.uz, s * S.ojo.u, S.ojo.z) && !ojos.some(o => dentroDe(o.uz, s * S.ojo.u, S.ojo.z)); return en ? 0 : cerca([c], bordes.flatMap(b => b.p)); }));
  let x0 = [Infinity, Infinity, Infinity], x1 = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < M.V.length; i++) { x0[i % 3] = Math.min(x0[i % 3], M.V[i]); x1[i % 3] = Math.max(x1[i % 3], M.V[i]); }
  const f = v => v.toFixed(1).replace('.', ','), min = sep.reduce((a, b) => Math.min(a, b), Infinity), R = { tam: x1.map((v, i) => v - x0[i]), volumen: sol.volumen, cerrada: sol.cerrada, separacion: mediana(sep), minima: min, lesion: masc.length ? mediana(masc) : null, angosto: angosto.mm, margen, libre, traba, avisos, graves };
  if (cruza) graves.push('El contorno se cruza consigo mismo o con un hueco.');
  if (afuera) graves.push('Un agujero o un ojo se sale del contorno.');
  if (!cruza && !afuera && !(sol.cerrada && sol.volumen > 0)) graves.push('La pieza no quedó cerrada. Separe los puntos que estén muy juntos.');
  if (min < .15) graves.push(`La férula toca la piel (separación mínima ${f(min)} mm).`);
  if (margen < 3) graves.push(`Un agujero queda a ${f(margen)} mm del borde o de otro: se puede romper.`); else if (margen < 4.5) avisos.push(`Un agujero queda a ${f(margen)} mm del borde o de otro. Conviene dejar 4,5 mm o más.`);
  if (angosto.mm < 10) avisos.push(`La parte más angosta mide ${f(angosto.mm)} mm. Con ${f(d.esp)} mm de pared puede doblarse.`);
  if (libre < 12) avisos.push(`El centro de un ojo queda a ${f(libre)} mm de la férula. Puede tapar la vista.`);
  if (S.zona ? traba > 12 : traba > 3) avisos.push(`Los lados se tienen que abrir unos ${f(traba)} mm para ponerla.`);
  const cub = cobertura(S, d); if (cub === 0) avisos.push('La férula no pasa por la zona lesionada. Elija en Forma un modelo que vaya por ese lado.'); else if (cub !== null && cub < .98) avisos.push(`La férula cubre solo el ${Math.round(cub * 100)} % de la zona lesionada. Mueva el borde en Forma.`);
  if (S.zona) {   // qué parte de la férula queda donde el escaneo no trae piel
    let n = 0, sin = 0; const us = borde.uz.map(p => p[0]), zs = borde.uz.map(p => p[1]), u1 = Math.max(...us), z1 = Math.max(...zs); for (let u = Math.min(...us) + 3; u < u1; u += 6) for (let z = Math.min(...zs) + 3; z < z1; z += 6) if (dentroDe(borde.uz, u, z)) { n++; const r = S.rPiel(S.aT(u), z); if (r !== r) sin++; }
    R.supuesto = n ? sin / n : 0; if (R.supuesto > .4) graves.push(`En el ${Math.round(R.supuesto * 100)} % de la férula el escaneo no trae piel. No alcanza para hacerla: escanee de nuevo esa parte o elija un modelo que vaya por donde sí hay piel.`); else if (R.supuesto > .08) avisos.push(`En el ${Math.round(R.supuesto * 100)} % de la férula el escaneo no trae piel: ahí la forma es supuesta. Conviene escanear de nuevo esa parte o probarla con cuidado.`);
  }
  avisos.push(...(S.notas ?? []));
  if (!S.lesion) avisos.push('No se marcó la lesión: la separación es igual en toda la férula.');
  return R;
}
