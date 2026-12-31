// Miembros inventados para las pruebas (no son de una persona): una pierna con su pie y un antebrazo con la mano y el pulgar.
// Salen girados y corridos, como un escaneo cualquiera. Devuelven { tri, guias } como rostro_ejemplo.js.
const sv = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, tabla = (l, x) => { let i = 0; while (i < l.length - 2 && x > l[i + 1][0]) i++; const f = Math.max(0, Math.min(1, (x - l[i][0]) / (l[i + 1][0] - l[i][0]))); return l[i][1] + sv(f) * (l[i + 1][1] - l[i][1]); };
const G = [[.36, -.8, .48], [.8, .52, .3], [-.48, .28, .83]].map(v => v), orto = () => { const [a, b] = G, n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, x = n(a), d = b.reduce((s, v, i) => s + v * x[i], 0), y = n(b.map((v, i) => v - d * x[i])); return [x, y, [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]]; };
const Q = orto(), gira = p => [0, 1, 2].map(i => Q[0][i] * p[0] + Q[1][i] * p[1] + Q[2][i] * p[2] + [40, -25, 130][i]);
// tubo de anillos: f(a, i) → punto, con a = ángulo; tapado en las puntas
function tubo(f, na, ni) {
  const P = [], tri = []; for (let i = 0; i <= ni; i++) for (let a = 0; a < na; a++) P.push(gira(f(2 * Math.PI * a / na, i / ni)));
  for (let i = 0; i < ni; i++) for (let a = 0; a < na; a++) { const b = (a + 1) % na, q = [i * na + a, i * na + b, (i + 1) * na + a, (i + 1) * na + b]; tri.push(...P[q[0]], ...P[q[1]], ...P[q[2]], ...P[q[1]], ...P[q[3]], ...P[q[2]]); }
  return Float32Array.from(tri);
}
export function piernaEjemplo() {
  const pierna = z => tabla([[60, 36], [110, 38], [280, 58], [400, 54]], z), H = 400;   // z = alto desde el piso
  // tramo de la pierna (0 a .62) y del pie (.62 a 1); en el medio los anillos giran por el tobillo
  const f = (a, x) => {
    const c = Math.cos(a), s = Math.sin(a);
    if (x < .6) { const z = H - (H - 95) * x / .6, r = pierna(z); return [r * .92 * s, r * c - 6 * Math.max(0, -c) * sv((z - 150) / 90), z]; }
    const g = Math.min(1, (x - .6) / .2) * Math.PI / 2, y = x > .8 ? (x - .8) / .2 * 125 : 0;   // giro alrededor de un punto delante del tobillo
    const an = x > .8 ? tabla([[0, 34], [90, 44], [125, 42]], y) : tabla([[0, 34], [1, 34]], g), dentro = x > .8 ? tabla([[0, 40], [125, 16]], y) : tabla([[0, 36], [Math.PI / 2, 40]], g), fuera = x > .8 ? tabla([[0, 40], [125, 27]], y) : tabla([[0, 36], [Math.PI / 4, 50], [Math.PI / 2, 40]], g);
    const n = c > 0 ? dentro * c : fuera * c, yy = 46 - n * 1, R = 46, py = R - (R - n) * Math.cos(g) + y, pz = 95 - (R - n) * Math.sin(g); return [an * s, py, pz];
  };
  const en = (a, x) => gira(f(a, x)); return { tri: tubo(f, 90, 150), guias: { arriba: en(0, .04), abajo: en(0, .52), talon: en(Math.PI, .7), dedos: en(0, .95) } };
}
export function brazoEjemplo() {
  // z = alto desde los nudillos; palma hacia +Y; pulgar hacia +X
  const f = (a, x) => { const z = 330 * (1 - x), c = Math.cos(a), s = Math.sin(a), an = tabla([[0, 41], [55, 42], [95, 29], [140, 30], [300, 43]], z), al = tabla([[0, 14], [55, 18], [95, 20], [140, 23], [300, 40]], z), p = 34 * Math.exp(-(((z - 52) / 15) ** 2)) * Math.max(0, Math.cos(a - 1.35)) ** 14; return [(an + p) * s, (al + p * .5) * c + .22 * p, z]; };
  const en = (a, z) => gira(f(a, 1 - z / 330)); return { tri: tubo(f, 100, 120), guias: { arriba: en(0, 270), abajo: en(0, 95), dedos: en(0, 8), pulgar: en(.9, 52) } };
}
