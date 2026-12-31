// Rostro inventado (no es de nadie) para probar Férulas sin datos de pacientes: un ovoide con frente, nariz, cuencas,
// pómulos y mentón. Mismos ejes que motor/ferula.js. tri = 9 números por triángulo; guias = los puntos ya conocidos.
export function rostroEjemplo(ruido = 0) {
  const g = (x, c, s) => Math.exp(-(((x - c) / s) ** 2));
  const piel = (t, z) => {
    const x = Math.sin(t) * 72, h = 1 - ((z - 12) / 125) ** 2; let r = (76 - 6 * Math.sin(t) ** 2) * Math.sqrt(Math.max(.05, h));
    r += 21 * g(x, 0, 9 + 5 * g(z, 2, 9)) * (z < 0 ? g(z, 0, 7) : Math.max(0, 1 - z / 40) ** .8) * (z > 40 ? 0 : 1);
    r -= 9 * (g(x, 31, 13) + g(x, -31, 13)) * g(z, 26, 10); r += 5 * (g(x, 45, 16) + g(x, -45, 16)) * g(z, 3, 14); r += 9 * g(x, 0, 20) * g(z, -68, 16);
    return r + ruido * Math.sin(t * 57 + z * 1.7) * Math.cos(z * 2.3);
  };
  const r0 = piel(0, 0), P = (t, z) => { const r = piel(t, z); return [r * Math.sin(t), r * Math.cos(t) - r0, z]; }, nt = 150, nz = 80, tri = [];
  const T = i => (-1.95 + 3.9 * i / nt), Z = j => -95 + 200 * j / nz;
  for (let i = 0; i < nt; i++) for (let j = 0; j < nz; j++) { const a = P(T(i), Z(j)), b = P(T(i + 1), Z(j)), c = P(T(i + 1), Z(j + 1)), d = P(T(i), Z(j + 1)); tri.push(...a, ...c, ...b, ...a, ...d, ...c); }
  const en = (x, z) => { let t = 0; for (let i = 0; i < 30; i++) t = Math.asin(x / piel(t, z)); return P(t, z); };
  return { tri: new Float32Array(tri), guias: { nariz: P(0, 0), entrecejo: P(0, 35), ojoDer: en(30, 26), ojoIzq: en(-30, 26), menton: P(0, -70) } };
}
