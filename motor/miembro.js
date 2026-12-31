// Férulas de pierna, pie, antebrazo y mano (2026-12-26). Entrega una superficie S con las mismas funciones que la del
// rostro (motor/ferula.js), así el contorno, la malla, los agujeros y la revisión son los mismos.
// Cada punto se ubica por s (mm a lo largo del eje, sube hacia el cuerpo), t (ángulo alrededor) y r (mm desde el eje).
// El eje es recto o, en el pie y la mano, dos tramos unidos por un arco. t = 0 es el medio de la férula.
// Ejes del mundo: Z sube por el miembro, +Y es la cara donde se marcaron los puntos (delante, o la palma).
import { normales, enLesion, resolverBanda, splineGrilla, curva, contorno } from './ferula.js';

const RAD = Math.PI / 180, resta = (a, b) => a.map((v, i) => v - b[i]), punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], largo = a => Math.hypot(...a), unit = a => { const l = largo(a) || 1; return a.map(v => v / l); };
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], tope = (v, a, b) => Math.max(a, Math.min(b, v)), suave = x => { x = tope(x, 0, 1); return x * x * (3 - 2 * x); };
const mediana = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const GMAX = 150;

// guias: [clave, nombre, qué buscar, x, y en el dibujo]. formas: [nombre, para qué, cara, grados que abraza]
export const ZONAS = {
  pierna: { nombre: 'Pierna', nota: 'Canilla o pantorrilla', vecinos: 170,
    guias: [['arriba', 'Debajo de la rodilla', 'Al frente, sobre el hueso, donde termina la rodilla.', 50, 22], ['abajo', 'Encima del tobillo', 'Al frente, sobre el hueso, donde empieza el tobillo.', 50, 78]],
    formas: { canillera: ['Canillera', 'Cubre el frente de la canilla', 1, 165], envolvente: ['Canillera envolvente', 'Abraza más y se mueve menos', 1, 235], corta: ['Canillera corta', 'Solo el tramo del medio', 1, 165], pantorrilla: ['Pantorrilla', 'Apoyo por detrás', -1, 190] } },
  pie: { nombre: 'Pie y tobillo', nota: 'Bota por detrás o plantilla con talón', vecinos: 170, curva: 32,
    guias: [['arriba', 'Canilla, arriba', 'Al frente de la pierna, hasta donde subirá la férula.', 34, 14], ['abajo', 'Encima del tobillo', 'Al frente, sobre el hueso, antes de que empiece el pie.', 38, 55], ['talon', 'Talón', 'Lo más saliente del talón, por detrás.', 13, 80], ['dedos', 'Base de los dedos', 'Encima del pie, donde empieza el segundo dedo.', 78, 76]],
    formas: { bota: ['Bota posterior', 'Pierna, talón y planta', -1, 170], botin: ['Botín', 'Igual, pero más bajo en la pierna', -1, 170], talonera: ['Planta y talón', 'Abraza el talón y deja libre el tobillo', -1, 170] } },
  antebrazo: { nombre: 'Antebrazo', nota: 'Entre el codo y la muñeca', vecinos: 130,
    guias: [['arriba', 'Cerca del codo', 'Del lado de la palma, dos dedos debajo del pliegue del codo.', 50, 20], ['abajo', 'Encima de la muñeca', 'Del lado de la palma, antes del pliegue de la muñeca.', 50, 80]],
    formas: { palmar: ['Por la palma', 'Cubre la cara de la palma', 1, 180], dorsal: ['Por el dorso', 'Cubre la cara de atrás', -1, 180], envolvente: ['Envolvente', 'Abraza más y se mueve menos', 1, 235] } },
  mano: { nombre: 'Muñeca y mano', nota: 'Deja libres los dedos y el pulgar', vecinos: 130, curva: 60,
    guias: [['arriba', 'Antebrazo', 'Del lado de la palma, hasta donde subirá la férula.', 46, 10], ['abajo', 'Muñeca', 'En el pliegue de la muñeca, del lado de la palma.', 48, 47], ['dedos', 'Base del dedo medio', 'En la palma, donde empieza el dedo medio.', 50, 74], ['pulgar', 'Base del pulgar', 'Donde el pulgar sale de la mano.', 72, 58]],
    formas: { palmar: ['Por la palma', 'Muñeca fija, dedos y pulgar libres', 1, 170], dorsal: ['Por el dorso', 'Deja libre casi toda la palma', -1, 160], corta: ['Muñequera', 'Más corta en el antebrazo', 1, 170] } },
};
export const caraDe = (zona, forma) => typeof forma === 'object' ? forma.cara : ZONAS[zona].formas[forma][2];

// ---------- eje y posición ----------
// eje = { R, a, b }: radio del arco, ángulo que dobla y hacia qué lado (b = ±1 en Y). a = 0 → recto
function marco({ R, a, b }, s) {   // centro, dirección que sube y dirección hacia el lado que dobla, en (y, z)
  if (!a || s >= 0) return { c: [0, s], T: [0, 1], M: [b, 0], arco: false };
  const f = Math.min(-s / R, a), sn = Math.sin(f), cs = Math.cos(f), m = Math.max(0, -s - R * a);
  return { c: [b * (R - R * cs + sn * m), -R * sn - cs * m], T: [-b * sn, cs], M: [b * cs, sn], arco: -s < R * a };
}
function polarDe(eje, cara, [x, y, z]) {
  const { R, a, b } = eje, sg = cara * b; let s = z, n = b * y;
  if (a && z < 0) { const f = Math.atan2(-z, R - b * y); if (f <= a) { s = -R * f; n = R - Math.hypot(R - b * y, z); } else { const m = marco(eje, -R * a - 1e-6), d = [y - m.c[0], z - m.c[1]]; s = -R * a + Math.min(0, d[0] * m.T[0] + d[1] * m.T[1]); n = d[0] * m.M[0] + d[1] * m.M[1]; } }
  // N = sg · M hacia afuera por el medio de la férula; a lo ancho, X = N × T
  return [Math.atan2(cara * x, sg * n), s, Math.hypot(x, n)];
}
function puntoDe(eje, cara, t, s, r) {
  const { c, M } = marco(eje, s), n = cara * eje.b * r * Math.cos(t); return [cara * r * Math.sin(t), c[0] + M[0] * n, c[1] + M[1] * n];
}

// Lleva el escaneo a los ejes del miembro con los puntos marcados.
export function enderezarMiembro({ V, F }, zona, g) {
  const Z = ZONAS[zona]; for (const [k, n] of Z.guias) if (!g[k]) throw new Error('Falta marcar: ' + n + '.');
  const nv = V.length / 3, L0 = largo(resta(g.arriba, g.abajo)); if (L0 < 50 || L0 > 520) throw new Error(`Entre "${Z.guias[0][1]}" y "${Z.guias[1][1]}" hay ${L0.toFixed(0)} mm. Revise esos puntos y que el escaneo esté en milímetros.`);
  // centro del corte del miembro que pasa por un punto
  const centro = (p, d, nombre) => {
    const l = []; for (let i = 0; i < nv; i++) { const q = [V[3 * i], V[3 * i + 1], V[3 * i + 2]], e = resta(q, p); if (Math.abs(punto(e, d)) < 6 && largo(e) < Z.vecinos) l.push(q); }
    if (l.length < 12) throw new Error(`El escaneo casi no tiene superficie a la altura de "${nombre}". Revise ese punto.`);
    const m = [0, 1, 2].map(k => l.reduce((s, q) => s + q[k], 0) / l.length); let a = resta(p, m); a = unit(a.map((v, i) => v - punto(a, d) * d[i])); const b = cruz(d, a), me = e => { let x = Infinity, y = -Infinity; for (const q of l) { const v = punto(q, e); x = Math.min(x, v); y = Math.max(y, v); } return (x + y) / 2; };
    const ca = me(a), cb = me(b), cd = punto(p, d); return [0, 1, 2].map(k => a[k] * ca + b[k] * cb + d[k] * cd);
  };
  const [nA, nB] = [Z.guias[0][1], Z.guias[1][1]]; let d = unit(resta(g.arriba, g.abajo)), cA, cB;
  for (let i = 0; i < 5; i++) { cA = centro(g.arriba, d, nA); cB = centro(g.abajo, d, nB); d = unit(resta(cA, cB)); }
  const sin = v => { const p = punto(v, d); return v.map((x, i) => x - p * d[i]); };
  let Y = unit(sin(resta(g.arriba, cA)).map((v, i) => v + sin(resta(g.abajo, cB))[i])), O = cB, eje = { R: 1, a: 0, b: 1 };
  if (Z.curva) {
    if (zona === 'pie') {
      Y = unit(sin(resta(g.dedos, g.talon)));
      // el talón queda más cerca de la pierna que los dedos
      if (punto(resta(g.dedos, cB), Y) < 1.15 * -punto(resta(g.talon, cB), Y)) throw new Error('El talón y la base de los dedos parecen estar al revés. Revise esos dos puntos.');
      const f = unit(resta(g.dedos, g.talon)), cD = centro(g.dedos, f, Z.guias[3][1]);
      // el eje del pie sale de la pierna a la altura del medio del pie
      const zD = punto(resta(cD, cB), d), zT = punto(resta(g.talon, cB), d); O = cB.map((v, i) => v + d[i] * tope((zD + zT) / 2, zT - 25, zT + 30));
      const w = resta(cD, O), a = Math.atan2(punto(w, Y), -punto(w, d)); if (!(a > 45 * RAD && a < 150 * RAD)) throw new Error('El talón y la base de los dedos no forman un pie. Revise esos dos puntos.');
      eje = { R: Z.curva, a, b: 1 };
    } else {
      const u = resta(g.dedos, g.abajo), lu = largo(u); if (lu < 35 || lu > 160) throw new Error(`De la muñeca a la base del dedo medio hay ${lu.toFixed(0)} mm. Revise esos puntos.`);
      if (punto(u, d) > -20) throw new Error('La base del dedo medio debe quedar más allá de la muñeca. Revise esos puntos.');
      const cD = centro(g.dedos, unit(u), Z.guias[2][1]), w = resta(cD, O), a = Math.atan2(punto(w, Y), -punto(w, d)); if (Math.abs(a) > 80 * RAD) throw new Error('La mano está demasiado doblada para esta férula. Revise los puntos.');
      if (Math.abs(a) > 3 * RAD) eje = { R: Z.curva, a: Math.abs(a), b: Math.sign(a) };
    }
    if (eje.a) O = O.map((v, i) => v + d[i] * eje.R * Math.tan(eje.a / 2));
  }
  const X = cruz(Y, d), llevar = p => { const q = resta(p, O); return [punto(X, q), punto(Y, q), punto(d, q)]; }, W = new Float32Array(V.length);
  for (let i = 0; i < V.length; i += 3) W.set(llevar([V[i], V[i + 1], V[i + 2]]), i);
  const pts = Object.fromEntries(Z.guias.map(([k]) => [k, llevar(g[k])])), S = k => polarDe(eje, 1, pts[k])[1], sA = S('arriba'), sFin = Z.curva ? S('dedos') : S('abajo');
  let N = normales(W, F), G = F, s = 0;
  for (let i = 0; i < W.length; i += 3) { const q = [W[i], W[i + 1], W[i + 2]], [t, l, r] = polarDe(eje, 1, q); if (l < sFin || l > sA || r > 110) continue; const f = puntoDe(eje, 1, t, l, r + 1); s += Math.sign((f[0] - q[0]) * N[i] + (f[1] - q[1]) * N[i + 1] + (f[2] - q[2]) * N[i + 2]); }
  if (s < 0) { G = F.slice(); for (let i = 0; i < G.length; i += 3) [G[i], G[i + 1]] = [G[i + 1], G[i]]; N = N.map(x => -x); }
  return { V: W, F: G, N, pts, zona, eje, extra: {}, k: 1, largo: sA - sFin };
}

// ---------- superficie interior ----------
export function crearMiembro(m, { holgura = 1, lesion = null, cara = 1 } = {}) {
  const { V, F, N, pts, eje, zona } = m, pol = p => polarDe(eje, cara, p), sde = k => pol(pts[k])[1], Z = ZONAS[zona], marcas = (Z.curva ? ['dedos', 'abajo', 'arriba'] : ['abajo', 'arriba']).map(sde);
  // hasta 20 mm más allá de los puntos; en el pie y la mano, hasta la base de los dedos
  const z0 = marcas[0] - (Z.curva ? 6 : 20), z1 = marcas.at(-1) + 20, nt = 61, ns = Math.max(24, Math.round((z1 - z0) / 4.5) + 1), hs = (z1 - z0) / (ns - 1), ht = 2 * GMAX * RAD / (nt - 1), t0 = -GMAX * RAD, n = nt * ns, nv = V.length / 3;
  const T = new Float64Array(nv), H = new Float64Array(nv), Rr = new Float64Array(nv), les = new Float64Array(nv), si = new Uint8Array(nv), fuera = new Float64Array(nv), cubos = Array.from({ length: ns }, () => []);
  for (let i = 0; i < nv; i++) {
    const p = [V[3 * i], V[3 * i + 1], V[3 * i + 2]], [t, s, r] = pol(p); if (s < z0 - 12 || s > z1 + 12 || r > 125) continue;
    const f = puntoDe(eje, cara, t, s, r + 1); fuera[i] = (f[0] - p[0]) * N[3 * i] + (f[1] - p[1]) * N[3 * i + 1] + (f[2] - p[2]) * N[3 * i + 2]; if (fuera[i] < .12) continue;
    T[i] = t; H[i] = s; Rr[i] = r; si[i] = 1; les[i] = enLesion(lesion, ...p); cubos[tope(Math.round((s - z0) / hs), 0, ns - 1)].push(r);
  }
  const med = cubos.map(mediana), Rm = mediana(med.filter(v => v === v)); if (!(Rm > 8)) throw new Error('No se encontró el miembro alrededor de los puntos. Revíselos.');
  // el pulgar sale de la mano: no se envuelve, la férula lo rodea
  const guia = si.slice(); if (zona === 'mano') for (let i = 0; i < nv; i++) if (si[i] && Rr[i] > 1.5 * (med[tope(Math.round((H[i] - z0) / hs), 0, ns - 1)] || Rm)) guia[i] = 0;
  const mapa = (sep, ok) => {
    const A = new Float64Array(nv), B = new Float64Array(nv), R = new Float64Array(nv), M = new Float64Array(n).fill(NaN);
    for (let i = 0; i < nv; i++) if (ok[i]) { const s = sep(i), q = s ? pol([V[3 * i] + N[3 * i] * s, V[3 * i + 1] + N[3 * i + 1] * s, V[3 * i + 2] + N[3 * i + 2] * s]) : [T[i], H[i], Rr[i]]; A[i] = (q[0] - t0) / ht; B[i] = (q[1] - z0) / hs; R[i] = q[2]; }
    for (let f = 0; f < F.length; f += 3) {
      const a = F[f], b = F[f + 1], c = F[f + 2]; if (!(ok[a] && ok[b] && ok[c])) continue;
      const j0 = Math.max(0, Math.ceil(Math.min(A[a], A[b], A[c]))), j1 = Math.min(nt - 1, Math.floor(Math.max(A[a], A[b], A[c]))); if (j1 - j0 > 24) continue;   // cruza por detrás
      const i0 = Math.max(0, Math.ceil(Math.min(B[a], B[b], B[c]))), i1 = Math.min(ns - 1, Math.floor(Math.max(B[a], B[b], B[c]))); if (i1 - i0 > 24) continue;
      const det = (A[b] - A[a]) * (B[c] - B[a]) - (A[c] - A[a]) * (B[b] - B[a]); if (Math.abs(det) < 1e-12) continue;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const p = ((j - A[a]) * (B[c] - B[a]) - (A[c] - A[a]) * (i - B[a])) / det, q = ((A[b] - A[a]) * (i - B[a]) - (j - A[a]) * (B[b] - B[a])) / det; if (p < -1e-6 || q < -1e-6 || p + q > 1 + 1e-6) continue;
        const r = R[a] + p * (R[b] - R[a]) + q * (R[c] - R[a]), o = i * nt + j; if (!(M[o] >= r)) M[o] = r;
      }
    }
    return M;
  };
  const extra = lesion?.extra ?? 0, minimo = Math.min(.6, holgura * .6), falta = lesion ? holgura + extra - minimo : 0, meta = mapa(i => holgura + extra * les[i], guia), bajo = mapa(i => minimo + falta * les[i], guia);
  // De pie sobre el piso, el escáner no ve la planta: donde falta se supone un apoyo plano, entre los costados y el talón.
  const W = meta.map(v => v === v ? 1 : 0), notas = [];
  if (zona === 'pie') {
    const fin = marco(eje, -eje.R * eje.a), pl = [-fin.M[0], -fin.M[1]], pct = (l, f) => l.sort((a, b) => a - b)[Math.floor(f * (l.length - 1))], piso = [], ancho = Array.from({ length: ns }, () => [[], []]);
    for (let i = 0; i < nv; i++) if (si[i] && H[i] < -eje.R * eje.a * .5) { piso.push(V[3 * i + 1] * pl[0] + V[3 * i + 2] * pl[1]); ancho[tope(Math.round((H[i] - z0) / hs), 0, ns - 1)][V[3 * i] > 0 ? 1 : 0].push(Math.abs(V[3 * i])); }
    const dp = pct(piso, .985) + holgura, todo = [0, 1].map(k => pct(ancho.flatMap(a => a[k]), .85) ?? 38); let falto = 0, suelo = 0;
    // distancia (en casillas) a la piel escaneada: cerca de ella manda la piel, no la suposición
    const lejos = Uint8Array.from(W, v => v ? 0 : 9); for (let v = 0; v < 6; v++) for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) { const o = i * nt + j; for (const [x, y] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (x >= 0 && x < ns && y >= 0 && y < nt) lejos[o] = Math.min(lejos[o], lejos[x * nt + y] + 1); }
    for (let i = 0; i < ns; i++) { const s = z0 + i * hs; if (s > 0) break; const { c, M } = marco(eje, s), an = [0, 1].map(k => ancho[i][k].length > 5 ? pct(ancho[i][k], .95) : todo[k]);
      for (let j = 0; j < nt; j++) { const t = t0 + j * ht; if (Math.abs(t) > 75 * RAD) continue; suelo++; const o = i * nt + j; if (!lejos[o]) continue;
        const e = puntoDe({ R: 1, a: 0, b: eje.b }, cara, t, 0, 1), dy = cara * eje.b * Math.cos(t) * M[0], dz = cara * eje.b * Math.cos(t) * M[1], q = [];   // rayo desde el eje hacia el piso, el costado y el talón
        const v = dy * pl[0] + dz * pl[1]; if (v > .05) q.push((dp - c[0] * pl[0] - c[1] * pl[1]) / v); if (Math.abs(e[0]) > .05) q.push((an[e[0] > 0 ? 1 : 0] + holgura) / Math.abs(e[0])); if (dy < -.05) q.push((pts.talon[1] - holgura - c[0]) / dy);
        const u = q.filter(x => x > 5); if (!u.length) continue; const r = u.reduce((s, x) => s + x ** -4, 0) ** -.25; if (r > 120) continue; meta[o] = r; W[o] = .3 * suave((lejos[o] - 1) / 4) * (s < -eje.R * eje.a * .6 ? 1 : .1); falto++; } }
    if (falto > suelo * .15) notas.push('El escaneo no trae toda la planta del pie: se supuso plana. Pruébela en el paciente antes de usarla.');
  }
  let hay = 0, tot = 0; for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) if (Math.abs(t0 + j * ht) < 80 * RAD) { tot++; if (meta[i * nt + j] === meta[i * nt + j]) hay++; }
  if (hay < tot * .5) throw new Error('El escaneo tiene muy poca superficie del lado donde va la férula. Revise los puntos o el escaneo.');
  // placa delgada como la del rostro: pasa lisa sobre huesos, venas y ruido
  const b = 2 * nt, w = b + 1, K = new Float64Array(n * w), ha = ht * Rm, rig = 8 ** 4;
  const suma = (idx, co, p) => { for (let x = 0; x < idx.length; x++) for (let y = 0; y < idx.length; y++) if (idx[x] >= idx[y]) K[idx[x] * w + idx[x] - idx[y]] += p * co[x] * co[y]; };
  for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) {
    const o = i * nt + j; if (i > 0 && i < ns - 1) suma([o - nt, o, o + nt], [1, -2, 1], rig / hs ** 4); if (j > 0 && j < nt - 1) suma([o - 1, o, o + 1], [1, -2, 1], rig / ha ** 4);
    if (i < ns - 1 && j < nt - 1) suma([o, o + 1, o + nt, o + nt + 1], [1, -1, -1, 1], 2 * rig / (ha * hs) ** 2);
  }
  const media = i => med[i] === med[i] ? med[i] : Rm;
  // puntos del escaneo para comprobar: [t, s, r, inclinación, lesión, x, y, z, se envuelve]
  const Q = [], agrega = (p, no, l, g) => { const [t, s, r] = pol(p); if (Math.abs(t) > (GMAX - 5) * RAD || s < z0 + 3 || s > z1 - 3) return; const f = puntoDe(eje, cara, t, s, r + 1); Q.push([t, s, r, tope((f[0] - p[0]) * no[0] + (f[1] - p[1]) * no[1] + (f[2] - p[2]) * no[2], .3, 1), l, ...p, g]); };
  for (let i = 0; i < nv; i++) if (si[i]) agrega([V[3 * i], V[3 * i + 1], V[3 * i + 2]], [N[3 * i], N[3 * i + 1], N[3 * i + 2]], les[i], guia[i]);
  for (let f = 0; f < F.length; f += 3) { const t = [F[f], F[f + 1], F[f + 2]]; if (!t.every(i => si[i])) continue; for (const c of [t, [t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const me = A => [0, 1, 2].map(e => c.reduce((s, i) => s + A[3 * i + e], 0) / c.length); agrega(me(V), me(N), c.reduce((s, i) => s + les[i], 0) / c.length, c.every(i => guia[i]) ? 1 : 0); } }
  const lo = bajo.map(v => v === v ? v : -1), act = new Float64Array(n); let r, ev;
  for (let it = 0; it < 48; it++) {
    const A = K.slice(), y = new Float64Array(n);
    for (let o = 0; o < n; o++) { const q = W[o] || 1e-5; A[o * w] += q + act[o]; y[o] = (W[o] ? meta[o] : media(Math.floor(o / nt))) * q + act[o] * (lo[o] + .05); }
    r = resolverBanda(A, n, b, y); for (let o = 0; o < n; o++) act[o] = r[o] < lo[o] ? Math.max(act[o] * 2.5, 3) : act[o] * .9;
    if (it % 3 !== 2) continue;
    ev = splineGrilla(r, ns, nt, z0, t0, hs, ht); let peor = 0; const sube = new Map();
    for (const q of Q) {
      if (!q[8]) continue; const e = minimo + .1 * (1 - q[4]) + falta * q[4] - (ev(q[1], q[0])[0] - q[2]) * q[3]; if (e <= 0) continue; peor = Math.max(peor, e);
      const i = tope(Math.round((q[1] - z0) / hs), 1, ns - 2), j = tope(Math.round((q[0] - t0) / ht), 1, nt - 2), d = Math.min(e, 3) * .7; for (let x = -1; x < 2; x++) for (let y2 = -1; y2 < 2; y2++) { const o = (i + x) * nt + j + y2; sube.set(o, Math.max(sube.get(o) ?? -1, r[o] + d)); }
    }
    if (peor < .02) break; for (const [o, v] of sube) lo[o] = Math.max(lo[o], v);
  }
  ev = splineGrilla(r, ns, nt, z0, t0, hs, ht);
  const sup = (t, s) => {
    const [rr, rs, rt] = ev(s, t), { c, T: Tt, M, arco } = marco(eje, s), sg = cara * eje.b, cs = Math.cos(t), sn = Math.sin(t), er = [cara * sn, sg * cs * M[0], sg * cs * M[1]], et = [cara * cs, -sg * sn * M[0], -sg * sn * M[1]];
    const f = arco ? 1 - sg * rr * cs / eje.R : 1, pt = er.map((v, i) => rt * v + rr * et[i]), pz = [rs * er[0], f * Tt[0] + rs * er[1], f * Tt[1] + rs * er[2]]; let no = unit(cruz(pz, pt)); if (punto(no, er) < 0) no = no.map(v => -v);
    return { p: [rr * er[0], c[0] + rr * er[1], c[1] + rr * er[2]], n: no, pt, pz };
  };
  const S = { zona, cara, eje, notas, marcas, Rm, sup, aU: t => t * Rm, aT: u => u / Rm, r: (t, s) => ev(s, t)[0], enUZ: (u, s) => sup(u / Rm, s), uz: p => { const [t, s] = pol(p); return [t * Rm, s]; }, polar: pol, punto: (t, s, q) => puntoDe(eje, cara, t, s, q),
    piel: Q, holgura, lesion, ojo: null, extra: {}, k: 1, z0, z1, uMax: GMAX * RAD * Rm, pulgar: pts.pulgar ? pol(pts.pulgar) : null, uBrazo: g => Math.abs(g) / 2 * RAD * Rm };
  S.tocar = ({ o, d }) => {
    const f = l => { const p = o.map((v, i) => v + d[i] * l), [t, s, q] = pol(p); return s < z0 || s > z1 || Math.abs(t) > GMAX * RAD || q > 140 ? null : [q - ev(s, t)[0], p]; }, me = sup(0, (z0 + z1) / 2).p, c = me.reduce((s, v, i) => s + (v - o[i]) * d[i], 0), R = (z1 - z0) / 2 + 160; let a = null;
    for (let l = c - R; l < c + R; l += 2) { const v = f(l); if (a && v && a[0] > 0 && v[0] <= 0) { let x = l - 2, y = l; for (let i = 0; i < 24; i++) { const m = (x + y) / 2, q = f(m); q && q[0] > 0 ? x = m : y = m; } return S.uz(o.map((v, i) => v + d[i] * x)); } a = v; }
    return null;
  };
  const cruda = mapa(() => 0, si);
  S.rPiel = (t, s) => { const x = (s - z0) / hs, y = (t - t0) / ht, i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i > ns - 2 || j > nt - 2) return NaN; const a = x - i, b = y - j, o = i * nt + j; return (1 - a) * ((1 - b) * cruda[o] + b * cruda[o + 1]) + a * ((1 - b) * cruda[o + nt] + b * cruda[o + nt + 1]); };
  S.separacion = (t, s) => { const { n: no } = sup(t, s), a = S.punto(t, s, 1), c = S.punto(t, s, 0); return (ev(s, t)[0] - S.rPiel(t, s)) * punto(no, resta(a, c)); };
  S.base = function (forma, o) { return baseMiembro(this, forma, o); };
  // la misma superficie mirada desde la otra cara, solo para dibujar los modelos de la biblioteca
  S.deCara = c => c === cara ? S : { ...S, cara: c, r: () => Rm, pulgar: S.pulgar && [S.pulgar[0] - Math.sign(S.pulgar[0] || 1) * Math.PI, ...S.pulgar.slice(1)] };
  return S;
}

// ---------- formas de partida ----------
// lados = [[s, fracción de lo que abraza], …] de arriba hacia abajo; los agujeros siguen ese borde
function baseMiembro(S, forma, { cinta, esp = 3, brazo = null }) {
  const Z = ZONAS[S.zona], [, , cara, grados] = Z.formas[forma]; brazo ??= grados; const m = S.marcas, A = m.at(-1), B = m.at(-2), L = A - B, U = brazo / 2 * RAD * S.Rm, alto = cinta / 2 + 13; let l, agu, l2 = null;
  if (S.zona === 'pierna' || S.zona === 'antebrazo') {
    const c = forma === 'corta' ? [B + L * .28, B + L * .78] : S.zona === 'pierna' ? [B + 12, A - 8] : [B + 6, A - 4], h = c[1] - c[0]; l = [[c[1], .8], [c[1] - h * .3, 1], [c[1] - h * .7, 1], [c[0], .85]];
    const q = alto + (h > 2 * alto + cinta + 22 ? 6 : 0); agu = h > 230 ? [c[1] - alto - 8, (c[0] + c[1]) / 2, c[0] + alto + 8] : [c[1] - q, c[0] + q];
  } else if (S.zona === 'pie') {
    const fin = m[0] + 6, ar = S.eje.R * S.eje.a, sube = forma === 'bota' ? A - 6 : forma === 'botin' ? Math.min(A - 6, B + 70) : 26, planta = -ar - 8;
    l = forma === 'talonera' ? [[sube, .55], [2, .85], [-ar * .6, 1], [planta - 15, 1.05], [(planta + fin) / 2, 1], [fin, .85]] : [[sube, .95], [(sube + 45) / 2 + 10, 1], [45, .85], [5, .8], [-ar * .6, .95], [planta - 15, 1.08], [(planta + fin) / 2, 1.02], [fin, .85]];
    agu = forma === 'talonera' ? [-ar * .55, fin + alto + 10] : [sube - alto - 6, ...(sube - 45 > 2 * alto + 20 ? [48] : []), fin + alto + 10];
  } else {
    const fin = m[0] + 10, sube = forma === 'corta' ? Math.min(A - 4, B + 75) : A - 4, [tp, sp] = S.pulgar, u = Math.abs(tp) * S.Rm, lib = tope(u - 16, 14, U * .8) / U;
    l = [[sube, .9], [(sube + B) / 2, 1], [B + 14, .95], [(B + fin) / 2, .95], [fin, .78]];
    // del lado del pulgar el borde se mete para dejarlo salir
    if (Math.abs(tp) < 140 * RAD) l2 = [[sube, .9], [(sube + B) / 2, 1], [Math.max(B + 16, sp + 34), .9], [sp + 12, lib], [sp - 12, lib], [fin, Math.min(.62, lib + .15)]].sort((a, b) => b[0] - a[0]);
    agu = [sube - alto - 4, ...((sube + B) / 2 - B > alto + 12 ? [B + 20] : [])];
  }
  const lado = l => { const a = l[0], z = l.at(-1); return [[U * a[1] * .5, a[0]], [U * a[1] * .86, a[0] - 3], [U * a[1], a[0] - 14], ...l.slice(1, -1).map(([s, f]) => [U * f, s]), [U * z[1], z[0] + 14], [U * z[1] * .86, z[0] + 3], [U * z[1] * .5, z[0]]].filter((p, i, t) => !i || i > t.length - 4 || p[1] < t[i - 1][1] - 6 || i < 3); };
  const pul = l2 ? Math.sign(S.pulgar[0]) : 0, der = lado(pul > 0 ? l2 : l), izq = lado(pul < 0 ? l2 : l).map(([u, s]) => [-u, s]), d = { forma, esp, cinta, brazo, simetrica: !l2, arriba: l[0][0], abajo: l.at(-1)[0], der, izq, ojos: null };
  agu = agu.filter((s, i) => !i || agu[i - 1] - s > cinta + 9); if (agu.length === 2 && agu[0] - agu[1] < cinta + 9) agu = [(l[0][0] + l.at(-1)[0]) / 2];   // en un miembro corto no caben todos
  // cada agujero, a 9 mm de la parte del borde real que tiene más cerca
  const c = curva(contorno(d), 900).pts, h = alto - 4;
  const hueco = (s, g) => { let u = Infinity; for (const [a, b] of c) if (a * g > 0 && Math.abs(b - s) < h && Math.abs(a) > U * .15) u = Math.min(u, Math.abs(a)); return { u: g * (u - 9 * S.Rm / S.r(g * u / S.Rm, s)), z: s }; };
  return { ...d, ranuras: [1, -1].flatMap(g => agu.map(s => hueco(s, g))) };
}
