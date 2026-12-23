// G-code para la fresadora de EVA (Sensor Medica VX1R con EdingCNC 4.03), 2026-11-17.
// Copia el formato de los trabajos que ya fresa la máquina (ejemplo de Ernesto: "... BAROFLEX DEPORTIVAS DYNAMIC.iso"):
// · el par en un solo bloque, cero en el centro del bloque; Z 0 = base del bloque; mm, absolutos (G90)
// · cada plantilla acostada a lo largo de X (talón en X negativo, dedos en X positivo); la izquierda en Y positivo y
//   la derecha en Y negativo, con el arco mirando al centro
// · relieve en zigzag: filas a lo largo cada 0,5 mm a lo ancho, un punto cada 2 mm; después el contorno, una vuelta a
//   Z 15 y otra a Z 1 (queda 1 mm sin cortar para que no se suelten)
// · S24000 M03, G64, todo con G01: F14400 para trasladar, F900 para bajar, F1800 para entrar (primeras filas) y el
//   contorno, F6000 para el resto del relieve (LutraCAD 14400; punto medio, 2026-11-21); al final Z 55, G28, M5
// La fresa es de punta redonda (bola): la altura de cada punto se calcula para que la bola no toque la plantilla en
// ningún lado (no "come" las paredes de la copa ni del arco).
//
// 2026-12-03 (Ernesto: "que con las configuraciones podamos obtener un G-code como el de prueba 2 o 3", hechos en
// Aspire; 12 min contra 30 del nuestro): estrategias configurables en la mesa de trabajo.
// · Desbaste: ninguno / paralelo en una pasada dejando un sobreespesor / por niveles Z (solo donde queda EVA); en toda la
//   plantilla, en la mitad del talón o donde sobre más de un mínimo.
// · Acabado: paralelo (zigzag o un solo sentido, con ángulo) u offset (vueltas a la misma distancia del borde, del centro
//   hacia afuera o al revés).
// · Menos líneas: la superficie se muestrea cada 0,5 mm y se dejan solo los puntos necesarios para no pasar la
//   tolerancia, hasta la distancia máxima entre puntos (la VX1R procesa unas 2000 líneas por minuto: el tiempo real lo
//   manda la cantidad de líneas, no la F).
// · Contorno: vueltas desde la piel cada "profundidad por vuelta"; entrada recta o en arco (y salida en arco); arcos
//   G2/G3 en las curvas.
// · Alturas: aproximación sobre el bloque (rápido hasta ahí); al terminar, el pie o volver a X0 Y0.
// · Formato: EdingCNC como LutraCAD (de fábrica, sale igual que antes) o compacto como Aspire (G y ejes modales, F en la
//   línea).


// Pasa la plantilla generada (pie izquierdo o derecho, talón en y = 0) a coordenadas de la máquina: X a lo largo
// (centrado), Y a lo ancho con el lado interno hacia el centro del bloque. `y0` = Y del borde interno (positivo para
// la izquierda, negativo para la derecha).
function aMaquina(g, lado, y0) {
  const { x, y } = g; let L = 0, xmin = Infinity, xmax = -Infinity;
  for (let q = 0; q < y.length; q++) { L = Math.max(L, y[q]); xmin = Math.min(xmin, x[q]); xmax = Math.max(xmax, x[q]); }
  // izquierda: interno = +x → Y = c - x con el mínimo en y0; derecha: interno = -x → Y = c - x con el máximo en y0
  const c = lado === 'izq' ? y0 + xmax : y0 + xmin;
  return { X: q => y[q] - L / 2, Y: q => c - x[q], largo: L };
}

// Mapa de alturas de la cara de arriba en coordenadas de la máquina (celdas de `R` mm)
function mapa(g, M, R) {
  const { ns, nr, z } = g; let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
  for (let q = 0; q < z.length; q++) { const a = M.X(q), b = M.Y(q); X0 = Math.min(X0, a); X1 = Math.max(X1, a); Y0 = Math.min(Y0, b); Y1 = Math.max(Y1, b); }
  X0 -= 1; Y0 -= 1; const NX = Math.ceil((X1 - X0) / R) + 3, NY = Math.ceil((Y1 - Y0) / R) + 3, H = new Float32Array(NX * NY).fill(-1);
  const tri = (a, b, c) => {
    const ax = (M.X(a) - X0) / R, ay = (M.Y(a) - Y0) / R, bx = (M.X(b) - X0) / R, by = (M.Y(b) - Y0) / R, cx = (M.X(c) - X0) / R, cy = (M.Y(c) - Y0) / R;
    const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(d) < 1e-12) return;
    for (let j = Math.max(0, Math.floor(Math.min(ay, by, cy))); j <= Math.min(NY - 1, Math.ceil(Math.max(ay, by, cy))); j++)
      for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= Math.min(NX - 1, Math.ceil(Math.max(ax, bx, cx))); i++) {
        const s = ((i - ax) * (cy - ay) - (j - ay) * (cx - ax)) / d, t = ((bx - ax) * (j - ay) - (by - ay) * (i - ax)) / d;
        if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
        const zz = z[a] + s * (z[b] - z[a]) + t * (z[c] - z[a]), k = j * NX + i; if (zz > H[k]) H[k] = zz;
      }
  };
  for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, b = j * nr + k, c = j * nr + k + 1, d = i * nr + k + 1; tri(a, b, c); tri(a, c, d); } }
  // 2026-11-21: también cada vértice en el nodo más cercano (la cresta del borde puede quedar entre dos nodos y la
  // fresa bajaba hasta 0,4 mm de más en las paredes empinadas); queda del lado seguro
  for (let q = 0; q < z.length; q++) { const i = Math.round((M.X(q) - X0) / R), j = Math.round((M.Y(q) - Y0) / R), k = j * NX + i; if (i >= 0 && j >= 0 && i < NX && j < NY && z[q] > H[k]) H[k] = z[q]; }
  // borde de la plantilla en coordenadas de la máquina (para las filas y el contorno)
  const borde = []; for (let i = 0; i < ns; i++) borde.push([M.X(i * nr), M.Y(i * nr)]);
  return { H, NX, NY, X0, Y0, R, borde };
}

// Altura de la punta de la bola en (X, Y) sin tocar la plantilla: el máximo, sobre la superficie a menos de r, de
// h + √(r² − d²) − r (nunca menos que 0, la base del bloque)
function alturaBola(m, X, Y, r) {
  const { H, NX, NY, X0, Y0, R } = m, ci = (X - X0) / R, cj = (Y - Y0) / R, n = Math.ceil(r / R);
  let z = 0;
  for (let j = Math.max(0, Math.floor(cj - n)); j <= Math.min(NY - 1, Math.ceil(cj + n)); j++)
    for (let i = Math.max(0, Math.floor(ci - n)); i <= Math.min(NX - 1, Math.ceil(ci + n)); i++) {
      const h = H[j * NX + i]; if (h < 0) continue;
      const dx = (i - ci) * R, dy = (j - cj) * R, d2 = dx * dx + dy * dy; if (d2 > r * r) continue;
      const zz = h + Math.sqrt(r * r - d2) - r; if (zz > z) z = zz;
    }
  return z;
}

// Tramo de X que ocupa la plantilla en la fila Y (del borde)
function tramo(borde, Y) {
  const xs = [];
  for (let i = 0; i < borde.length; i++) { const [ax, ay] = borde[i], [bx, by] = borde[(i + 1) % borde.length]; if ((ay - Y) * (by - Y) <= 0 && ay !== by) xs.push(ax + (Y - ay) / (by - ay) * (bx - ax)); }
  return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
}

// Contorno corrido r hacia afuera (centro de la bola), repartido cada ~0,6 mm. Empieza en la punta de los dedos (X
// máximo) o, con lado 'talon' (2026-12-03, como Aspire), en el talón (X mínimo).
function contornoFresa(borde, r, lado = 'punta') {
  let area = 0; for (let i = 0; i < borde.length; i++) { const [a, b] = borde[i], [c, d] = borde[(i + 1) % borde.length]; area += a * d - c * b; }
  const s = area > 0 ? 1 : -1, n = borde.length, out = [];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = borde[(i - 3 + n) % n], [bx, by] = borde[(i + 3) % n], tx = bx - ax, ty = by - ay, l = Math.hypot(tx, ty) || 1;
    // normal hacia afuera: para un polígono antihorario es (ty, -tx)
    out.push([borde[i][0] + s * (ty / l) * r, borde[i][1] - s * (tx / l) * r]);
  }
  // repartir parejo
  const ac = [0]; for (let i = 1; i <= n; i++) ac.push(ac[i - 1] + Math.hypot(out[i % n][0] - out[i - 1][0], out[i % n][1] - out[i - 1][1]));
  const tot = ac[n], m = Math.max(50, Math.round(tot / 0.6)), P = [];
  for (let k = 0, i = 0; k < m; k++) { const t = (k / m) * tot; while (i < n - 1 && ac[i + 1] < t) i++; const u = (t - ac[i]) / ((ac[i + 1] - ac[i]) || 1), a = out[i], b = out[(i + 1) % n]; P.push([a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])]); }
  // empezar en la punta de los dedos (X máximo). Antes empezaba en el antepié interno, junto al arco, como el ejemplo
  // de LutraCAD; 2026-11-21, Ernesto: en el pie derecho la fresa mordió ahí, donde bajaba y volvía en cada vuelta.
  // En la punta la pared es la más baja y lo que sobra es desperdicio.
  const sg = lado === 'talon' ? -1 : 1;
  let k0 = 0, mejor = -Infinity; P.forEach(([x], k) => { if (sg * x > mejor) { mejor = sg * x; k0 = k; } });
  return [...P.slice(k0), ...P.slice(0, k0)];
}

// Entrada y salida del contorno P (empieza en P[0]): normal hacia afuera y tangente en P[0]; E = punto de la entrada
// recta (a `entrada` mm afuera); con arco de radio R: centro C, comienzo S (un cuarto de vuelta antes de P[0]) y fin
// Sal (un cuarto de vuelta después, sobre el mismo círculo), y el sentido del giro.
function entradaDe(P, entrada, R) {
  const n = P.length, tx0 = P[1][0] - P[n - 1][0], ty0 = P[1][1] - P[n - 1][1], tl = Math.hypot(tx0, ty0) || 1, t = [tx0 / tl, ty0 / tl];
  let cx = 0, cy = 0; for (const [x, y] of P) { cx += x / n; cy += y / n; }
  let N = [t[1], -t[0]]; if (N[0] * (P[0][0] - cx) + N[1] * (P[0][1] - cy) < 0) N = [-N[0], -N[1]];
  const E = [P[0][0] + entrada * N[0], P[0][1] + entrada * N[1]];
  const C = [P[0][0] + R * N[0], P[0][1] + R * N[1]], S = [C[0] - R * t[0], C[1] - R * t[1]], Sal = [C[0] + R * t[0], C[1] + R * t[1]];
  // antihorario (G3) si la velocidad del giro antihorario en P[0] va como la tangente
  const ccw = N[1] * t[0] - N[0] * t[1] > 0;
  return { N, t, E, C, S, Sal, ccw };
}

// Rectas y arcos del contorno: Q = puntos en orden (abierto). Une puntos en una recta mientras ninguno se aparte más de
// `tol`; con arcos, en un arco (G2/G3, menos de media vuelta) si abarca más puntos que la recta.
function tramosContorno(Q, tol, arcos) {
  const n = Q.length, out = [];
  const rectaOk = (i, j) => {
    const [ax, ay] = Q[i], dx = Q[j][0] - ax, dy = Q[j][1] - ay, l = Math.hypot(dx, dy) || 1e-9;
    for (let k = i + 1; k < j; k++) if (Math.abs((Q[k][0] - ax) * dy - (Q[k][1] - ay) * dx) / l > tol) return false;
    return true;
  };
  const arcoDe = (i, j) => {
    const [ax, ay] = Q[i], [bx, by] = Q[(i + j) >> 1], [cx, cy] = Q[j];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)); if (Math.abs(d) < 1e-9) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ox = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, oy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d, R = Math.hypot(ax - ox, ay - oy);
    if (R > 150) return null;   // arcos muy abiertos: mejor recta (el control compara el radio al principio y al final)
    let barrido = 0, ang = Math.atan2(ay - oy, ax - ox);
    for (let k = i + 1; k <= j; k++) {
      if (Math.abs(Math.hypot(Q[k][0] - ox, Q[k][1] - oy) - R) > tol) return null;
      const a = Math.atan2(Q[k][1] - oy, Q[k][0] - ox); let da = a - ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      if (barrido && Math.sign(da) !== Math.sign(barrido) && Math.abs(da) > 1e-9) return null;
      barrido += da; ang = a;
    }
    if (Math.abs(barrido) > 0.95 * Math.PI) return null;
    return { cx: ox, cy: oy, cw: barrido < 0 };
  };
  let i = 0;
  while (i < n - 1) {
    let jl = i + 1; while (jl + 1 < n && jl - i < 300 && rectaOk(i, jl + 1)) jl++;
    let ja = 0, arco = null;
    if (arcos) for (let j = i + 4; j < n && j - i < 400; j++) { const a = arcoDe(i, j); if (!a) break; ja = j; arco = a; }
    if (arco && ja > jl + 1) { out.push({ X: Q[ja][0], Y: Q[ja][1], arco }); i = ja; }
    else { out.push({ X: Q[jl][0], Y: Q[jl][1] }); i = jl; }
  }
  return out;
}

// Menos líneas (2026-12-03): de una serie de puntos [X, Y, Z] deja los necesarios para que ninguno de los quitados
// quede a más de `tol` de la recta (en 3D) y ningún tramo pase de `maxLen` mm.
function simplificar(P, tol, maxLen) {
  const n = P.length; if (n <= 2) return P;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const pila = [[0, n - 1]];
  while (pila.length) {
    const [i, j] = pila.pop(); if (j - i < 2) continue;
    const [ax, ay, az] = P[i], ex = P[j][0] - ax, ey = P[j][1] - ay, ez = P[j][2] - az, l2 = ex * ex + ey * ey + ez * ez;
    let peor = -1, dmax = 0;
    for (let k = i + 1; k < j; k++) {
      const px = P[k][0] - ax, py = P[k][1] - ay, pz = P[k][2] - az, t = l2 ? Math.min(1, Math.max(0, (px * ex + py * ey + pz * ez) / l2)) : 0;
      const d = Math.hypot(px - t * ex, py - t * ey, pz - t * ez); if (d > dmax) { dmax = d; peor = k; }
    }
    let k = -1;
    if (dmax > tol) k = peor; else if (Math.hypot(ex, ey) > maxLen) k = (i + j) >> 1;
    if (k > i && k < j) { keep[k] = 1; pila.push([i, k], [k, j]); }
  }
  return P.filter((_, k) => keep[k]);
}

// Filas de una pasada paralela: en el marco girado `angulo` (u a lo largo de la fila, v a lo ancho), cada `paso` mm.
// Muestrea cada `h` mm (alineado con la grilla de `pasoX` de siempre), corta en trazos donde `incluir` es falso y
// simplifica cada trazo. Devuelve los trazos en el orden en que se fresan, con su avance.
function pasadaRaster(m, o) {
  const { paso, angulo = 0, techo, altura, incluir = () => true, zigzag = true, lento, pasoX, tol } = o;
  const a = (angulo * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const aXY = (u, v) => [u * c - v * s, u * s + v * c];
  const B = m.borde.map(([X, Y]) => [X * c + Y * s, -X * s + Y * c]);
  let v0 = Infinity, v1 = -Infinity; for (const [, v] of B) { v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  // filas: la izquierda desde v redondeado hacia abajo y la derecha hacia arriba (así quedaron los G-code de siempre)
  const filas = [];
  if (!techo) for (let v = Math.floor(v1 / paso) * paso; v >= v0; v -= paso) filas.push(v);
  else for (let v = Math.ceil(v1 / paso) * paso; v >= v0; v -= paso) filas.push(v);
  const h = Math.min(0.5, pasoX), trazos = [];
  let vIni = null, sentido = 1;
  for (const v of filas) {
    const t = tramo(B, v); if (!t) continue;
    let u = Math.ceil((t[0] + 1) / pasoX) * pasoX - 1; if (u > t[1]) continue;
    u -= Math.floor((u - t[0]) / h + 1e-9) * h;
    const runs = []; let cur = null;
    for (; u <= t[1] + 1e-9; u += h) {
      const [X, Y] = aXY(u, v), z = altura(m, X, Y);
      if (incluir(X, Y, z)) { (cur ??= []).push([X, Y, z]); } else if (cur) { runs.push(cur); cur = null; }
    }
    if (cur) runs.push(cur);
    if (vIni === null) vIni = v;
    const feed = lento(Math.abs(v - vIni));
    const filaTrazos = runs.map(r => simplificar(r, tol, pasoX));
    if (sentido < 0) { filaTrazos.reverse(); filaTrazos.forEach(r => r.reverse()); }
    for (const r of filaTrazos) trazos.push({ pts: r, feed });
    if (zigzag) sentido = -sentido;
  }
  return trazos;
}

// ---- Offset (2026-12-03, como Aspire): vueltas a la misma distancia del borde ----
// Distancia al borde en una grilla (exacta a los segmentos, con cubetas para buscar cerca) y curvas de nivel (marching
// squares) cada `paso` mm. Devuelve el árbol de vueltas: la raíz es el borde y cada vuelta cuelga de la que la rodea.
function vueltasOffset(borde, paso) {
  const g = Math.min(0.5, paso / 2);
  let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
  for (const [x, y] of borde) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); }
  const ox = X0 - 2 * g, oy = Y0 - 2 * g, nx = Math.ceil((X1 - X0) / g) + 5, ny = Math.ceil((Y1 - Y0) / g) + 5, n = borde.length;
  // cubetas de segmentos (5 mm)
  const B = 5, bx = Math.ceil((nx * g) / B) + 1, by = Math.ceil((ny * g) / B) + 1, cub = Array.from({ length: bx * by }, () => []);
  for (let i = 0; i < n; i++) {
    const [ax, ay] = borde[i], [cx, cy] = borde[(i + 1) % n];
    for (let j = Math.floor((Math.min(ay, cy) - oy) / B); j <= Math.floor((Math.max(ay, cy) - oy) / B); j++)
      for (let k = Math.floor((Math.min(ax, cx) - ox) / B); k <= Math.floor((Math.max(ax, cx) - ox) / B); k++) if (j >= 0 && k >= 0 && j < by && k < bx) cub[j * bx + k].push(i);
  }
  const distSeg = (px, py, i) => {
    const [ax, ay] = borde[i], [cx, cy] = borde[(i + 1) % n], ex = cx - ax, ey = cy - ay, l2 = ex * ex + ey * ey;
    const t = l2 ? Math.min(1, Math.max(0, ((px - ax) * ex + (py - ay) * ey) / l2)) : 0; return Math.hypot(px - ax - t * ex, py - ay - t * ey);
  };
  const dist = (px, py) => {
    const ck = Math.floor((px - ox) / B), cj = Math.floor((py - oy) / B); let best = Infinity;
    for (let r = 0; r < Math.max(bx, by); r++) {
      if (best <= (r - 1) * B) break;
      for (let j = cj - r; j <= cj + r; j++) for (let k = ck - r; k <= ck + r; k++) {
        if (Math.max(Math.abs(j - cj), Math.abs(k - ck)) !== r || j < 0 || k < 0 || j >= by || k >= bx) continue;
        for (const i of cub[j * bx + k]) { const d = distSeg(px, py, i); if (d < best) best = d; }
      }
    }
    return best;
  };
  // adentro por filas (cruces con el borde) y distancia
  const D = new Float32Array(nx * ny).fill(-g); let dMax = 0;
  for (let j = 0; j < ny; j++) {
    const y = oy + j * g, xs = [];
    for (let i = 0; i < n; i++) { const [ax, ay] = borde[i], [cx, cy] = borde[(i + 1) % n]; if ((ay <= y) !== (cy <= y)) xs.push(ax + ((y - ay) / (cy - ay)) * (cx - ax)); }
    xs.sort((a, b) => a - b);
    for (let p = 0; p + 1 < xs.length; p += 2)
      for (let i = Math.max(0, Math.ceil((xs[p] - ox) / g)); i <= Math.min(nx - 1, Math.floor((xs[p + 1] - ox) / g)); i++) { const d = dist(ox + i * g, y); D[j * nx + i] = d; if (d > dMax) dMax = d; }
  }
  // curvas de nivel
  const isolinea = L => {
    const val = (i, j) => D[j * nx + i], segs = [], porArista = new Map();
    const punto = id => {
      const c = id >> 1, i = c % nx, j = (c - i) / nx;
      if (id & 1) { const a = val(i, j), b = val(i, j + 1), t = (L - a) / (b - a); return [ox + i * g, oy + (j + t) * g]; }
      const a = val(i, j), b = val(i + 1, j), t = (L - a) / (b - a); return [ox + (i + t) * g, oy + j * g];
    };
    const H = (i, j) => 2 * (j * nx + i), V = (i, j) => 2 * (j * nx + i) + 1;
    const agregar = (e1, e2) => { const s = segs.length; segs.push([e1, e2]); for (const e of [e1, e2]) { const l = porArista.get(e); if (l) l.push(s); else porArista.set(e, [s]); } };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = val(i, j), b = val(i + 1, j), c = val(i + 1, j + 1), d = val(i, j + 1);
      const k = (a >= L ? 1 : 0) | (b >= L ? 2 : 0) | (c >= L ? 4 : 0) | (d >= L ? 8 : 0); if (k === 0 || k === 15) continue;
      const Bo = H(i, j), Ri = V(i + 1, j), To = H(i, j + 1), Le = V(i, j), centro = (a + b + c + d) / 4 >= L;
      switch (k) {
        case 1: case 14: agregar(Le, Bo); break;
        case 2: case 13: agregar(Bo, Ri); break;
        case 3: case 12: agregar(Le, Ri); break;
        case 4: case 11: agregar(Ri, To); break;
        case 6: case 9: agregar(Bo, To); break;
        case 7: case 8: agregar(Le, To); break;
        case 5: if (centro) { agregar(Bo, Ri); agregar(To, Le); } else { agregar(Le, Bo); agregar(Ri, To); } break;
        case 10: if (centro) { agregar(Le, Bo); agregar(Ri, To); } else { agregar(Bo, Ri); agregar(To, Le); } break;
      }
    }
    const usado = new Uint8Array(segs.length), lazos = [];
    for (let s0 = 0; s0 < segs.length; s0++) {
      if (usado[s0]) continue;
      usado[s0] = 1; const inicio = segs[s0][0]; let e = segs[s0][1]; const ids = [inicio, e];
      for (let guard = 0; guard < segs.length && e !== inicio; guard++) {
        const sig = (porArista.get(e) ?? []).find(s => !usado[s]); if (sig === undefined) break;
        usado[sig] = 1; e = segs[sig][0] === e ? segs[sig][1] : segs[sig][0]; if (e !== inicio) ids.push(e);
      }
      if (ids.length >= 3) lazos.push(ids.map(punto));
    }
    return lazos;
  };
  // todas antihorarias
  const orientar = P => { let a = 0; for (let i = 0; i < P.length; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length]; a += x0 * y1 - x1 * y0; } return a < 0 ? [...P].reverse() : P; };
  const dentro = (P, X, Y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx2, by2] = P[i]; if ((ay > Y) !== (by2 > Y) && X < ax + ((Y - ay) / (by2 - ay)) * (bx2 - ax)) c = !c; } return c; };
  // el borde repartido cada g
  const bordeFino = []; for (let i = 0; i < n; i++) { const [ax, ay] = borde[i], [cx, cy] = borde[(i + 1) % n], k = Math.max(1, Math.ceil(Math.hypot(cx - ax, cy - ay) / g)); for (let q = 0; q < k; q++) bordeFino.push([ax + ((cx - ax) * q) / k, ay + ((cy - ay) * q) / k]); }
  const raiz = { d: 0, pts: orientar(bordeFino), hijos: [] };
  let nivel = [raiz];
  for (let k = 1; k * paso < dMax; k++) {
    const nuevos = isolinea(k * paso).map(P => ({ d: k * paso, pts: orientar(P), hijos: [] }));
    if (!nuevos.length) break;
    for (const v of nuevos) {
      const [X, Y] = v.pts[0];
      let padre = nivel.find(p => dentro(p.pts, X, Y));
      if (!padre) { let mejor = Infinity; for (const p of nivel) for (const [a, b] of p.pts) { const dd = Math.hypot(a - X, b - Y); if (dd < mejor) { mejor = dd; padre = p; } } }
      padre.hijos.push(v);
    }
    nivel = nuevos;
  }
  const hondo = v => (v.hondo ??= v.hijos.length ? 1 + Math.max(...v.hijos.map(hondo)) : 0);
  hondo(raiz);
  return raiz;
}

// Pasada offset: recorre el árbol (del centro hacia afuera: primero las vueltas de adentro; o al revés). Cada vuelta
// empieza en su punto más cercano a donde quedó la fresa.
function pasadaOffset(m, o) {
  const { paso, altura, orden = 'afuera', lento, pasoX, tol } = o;
  const raiz = vueltasOffset(m.borde, paso), lista = [];
  let cur = null;
  const masCerca = hijos => {
    if (!cur) return hijos.reduce((a, b) => (b.hondo > a.hondo ? b : a));
    let mejor = null, dm = Infinity; for (const h of hijos) for (const [x, y] of h.pts) { const d = Math.hypot(x - cur[0], y - cur[1]); if (d < dm) { dm = d; mejor = h; } }
    return mejor;
  };
  const tomar = v => {
    let k0 = 0; if (cur) { let dm = Infinity; v.pts.forEach(([x, y], k) => { const d = Math.hypot(x - cur[0], y - cur[1]); if (d < dm) { dm = d; k0 = k; } }); }
    const P = [...v.pts.slice(k0), ...v.pts.slice(0, k0)]; P.push(P[0]);
    lista.push({ d: v.d, P }); cur = P[0];
  };
  const visitar = v => {
    if (orden === 'adentro') tomar(v);
    const pend = [...v.hijos];
    while (pend.length) { const h = masCerca(pend); pend.splice(pend.indexOf(h), 1); visitar(h); }
    if (orden !== 'adentro') tomar(v);
  };
  visitar(raiz);
  const d0 = lista[0]?.d ?? 0;
  return lista.map(({ d, P }) => ({ pts: simplificar(P.map(([X, Y]) => [X, Y, altura(m, X, Y)]), tol, pasoX), feed: lento(Math.abs(d - d0)) }));
}

// Vueltas del contorno: la piel y hacia arriba cada `d` mm mientras queden debajo de la cara del bloque (2026-12-03).
// Piel 1 y 14 mm = Z 15 y Z 1, como siempre; piel 5 y 8,33 con bloque de 30 = las tres de Aspire.
function nivelesContorno(piel, d, alto) {
  const r = []; d = Math.max(0.5, d);
  for (let z = piel; z < alto - 0.01; z += d) r.push(Math.round(z * 1e4) / 1e4);
  return r.reverse();
}

// izq, der = plantillas generadas (generar); op = { nombre, radio (5), bloque {largo 350, ancho 260, alto 26},
// pasoY (0,5), pasoX (2), separacion (7 = Y del borde interno), zSeguro (55), zContorno ([15, 1]), velocidades }
// Parámetros comunes del G-code (de la mesa de trabajo y el material)
// Cero de la pieza (2026-11-27, como el "Punto cero" de LutraCAD): adentro el programa trabaja con X 0 e Y 0 en el
// centro del bloque y Z 0 en la base. ceroModo = { x: 'centro' | 'menos' | 'mas', y: igual, z: 'abajo' | 'arriba' } pone
// el cero en ese lado del bloque (o del taco); op.cero = { x, y, z } en mm se suma además (corrección fina).
function ceroDe(op, bloque) {
  const M = op.ceroModo ?? {}, lado = (modo, medida) => modo === 'menos' ? medida / 2 : modo === 'mas' ? -medida / 2 : 0;
  return { x: lado(M.x, bloque.largo) + (op.cero?.x ?? 0), y: lado(M.y, bloque.ancho) + (op.cero?.y ?? 0),
           z: (M.z === 'arriba' ? -bloque.alto : 0) + (op.cero?.z ?? 0) };
}
function parametros(op) {
  const bloque = { largo: 350, ancho: 260, alto: 26, ...op.bloque };
  const F = { trasladar: 14400, bajar: 900, cortar: 1800, relieve: 6000, ...op.velocidades };
  F.contorno ??= F.cortar;   // 2026-11-27: el contorno con su propia velocidad (sin ella, la de cortar, como antes)
  F.desbaste ??= F.cortar; F.bajarDesbaste ??= F.bajar; F.bajarContorno ??= F.bajar;   // 2026-12-03
  const desbaste = op.desbaste ?? 0;
  return {
    r: op.radio ?? 5, bloque, pasoY: op.pasoY ?? 0.5, pasoX: op.pasoX ?? 2,
    zSeg: op.zSeguro ?? 55,
    // contorno: las Z de cada vuelta (de fábrica 15 y 1); con piel (2026-12-03) desde la piel cada pasadaContorno
    zCont: op.contorno === false ? [] : op.zContorno ?? (op.piel != null ? nivelesContorno(op.piel, op.pasadaContorno ?? 14, bloque.alto) : [15, 1]),
    // mesa de trabajo (2026-11-19): material que queda de más arriba (para pulir) y corte del contorno más afuera
    sobre: op.sobreespesor ?? 0, masAfuera: op.margenContorno ?? 0,
    F, S: op.husillo ?? 24000,
    // velocidad del relieve (2026-11-21, Ernesto: tardaba 40 min y LutraCAD 15-20): como LutraCAD ("Marketing PLANTILLA
    // T38.5"), solo las primeras filas de cada plantilla (3,5 mm, mientras la fresa entra en el bloque) van a F1800;
    // el resto del relieve más rápido: LutraCAD usa F14400; aquí punto medio F6000 (≈14 min el par) para no forzar la
    // fresa (Ernesto). El contorno sigue a F1800.
    entradaLenta: op.entradaLenta ?? 3.5,
    // 2026-11-27 (Ernesto: "un profesional lo va a configurar y quiero que pueda modificar lo que quiera"): lo que
    // antes estaba fijo. Con los valores de fábrica el G-code sale igual que antes.
    inicio: op.inicio ?? INICIO_FABRICA, final: op.final ?? FINAL_FABRICA,
    espera: op.espera ?? 0,                    // s de pausa (G04) después de arrancar la fresa
    dec: Math.round(Math.min(4, Math.max(1, op.decimales ?? 2))),
    g0: !!op.trasladarG00,                     // trasladar en el aire con G00 (rápido de la máquina) en vez de G01
    cero: ceroDe(op, bloque),                  // se suma a todas las coordenadas
    antesContorno: op.antesContorno ?? '', despuesContorno: op.despuesContorno ?? '',   // G-code propio del contorno
    precision: op.precision ?? 0.03,           // cuánto puede apartarse la recta entre dos puntos
    entrada: op.entradaContorno ?? 3,          // mm afuera de la punta donde baja la fresa para el contorno
    // 2026-12-03 (como Aspire): desbaste, acabado, contorno, alturas y formato
    desbasteTipo: op.desbasteTipo ?? (desbaste > 0 ? 'niveles' : 'ninguno'), desbasteZona: op.desbasteZona ?? 'todo',
    desbasteMin: op.desbasteMin ?? 3, desbastePaso: op.desbastePaso ?? op.pasoY ?? 0.5, desbasteSobre: op.desbasteSobre ?? 0, nivel: desbaste > 0 ? desbaste : 5,
    acabado: op.acabado ?? 'paralelo', sentido: op.sentido ?? 'zigzag', angulo: op.angulo ?? 0, ordenOffset: op.ordenOffset ?? 'afuera',
    entradaArco: op.entradaTipo === 'arco', radioEntrada: op.radioEntrada ?? 5, salidaArco: op.salidaArco ?? true, entraPor: op.entraPor ?? 'punta', arcos: !!op.arcosContorno,
    aprox: op.aproximacion ?? 0, fin: op.fin ?? 'pie', compacto: op.formato === 'compacto', lineasMin: op.lineasMin ?? 2000,
  };
}
// inicio y final del programa (EdingCNC) como en los trabajos de LutraCAD. {nombre} = nombre del trabajo, {S} = giro
export const INICIO_FABRICA = '(({nombre}))\n%\nG90\nG28\nS{S}\nM03\nG64';
export const FINAL_FABRICA = 'G28\nM5\n%';

export function gcodeEVA(izq, der, op = {}) {
  const { r, bloque, zSeg, sobre, masAfuera } = parametros(op), sep = op.separacion ?? 7;
  const avisos = [];
  const pies = [['izq', izq, sep], ['der', der, -sep]].filter(p => p[1]);
  // talón = X negativo (la plantilla va centrada a lo largo)
  const datos = pies.map(([lado, g, y0]) => { const M = aMaquina(g, lado, y0); return { lado, M, m: mapa(g, M, 0.5) }; });
  // que entre en el bloque (con la fresa) y no pase su alto
  let zMax = 0;
  for (const { m, lado } of datos) {
    let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
    for (const [x, y] of m.borde) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); }
    if (X0 - r - masAfuera < -bloque.largo / 2 || X1 + r + masAfuera + 3 > bloque.largo / 2) avisos.push(`La plantilla ${lado === 'izq' ? 'izquierda' : 'derecha'} no entra a lo largo del bloque (${Math.round(X1 - X0 + 2 * r)} mm con la fresa; el bloque mide ${bloque.largo}).`);
    if (Math.max(Math.abs(Y0), Math.abs(Y1)) + r + masAfuera > bloque.ancho / 2) avisos.push(`La plantilla ${lado === 'izq' ? 'izquierda' : 'derecha'} no entra a lo ancho del bloque.`);
    for (const v of m.H) zMax = Math.max(zMax, v);
  }
  if (zMax + sobre > bloque.alto - 0.5) avisos.push(`La plantilla mide ${zMax.toFixed(1)} mm de alto y el bloque ${bloque.alto} mm: no alcanza.`);
  // el corte de una no puede morder a la otra (auditoría 2026-12-21: no se revisaba; con fresa grande, desfase del contorno o
  // poca separación la fresa entraba en la vecina)
  if (datos.length === 2 && op.contorno !== false) {
    const [A, B] = datos.map(d => d.m.borde), ancho = 2 * r + masAfuera; let d2 = Infinity;
    for (const [x, y] of A) for (const [u, v] of B) d2 = Math.min(d2, (x - u) ** 2 + (y - v) ** 2);
    if (Math.sqrt(d2) < ancho - 0.5) avisos.push(`Las dos plantillas quedan a ${Math.sqrt(d2).toFixed(1)} mm y el corte necesita ${ancho.toFixed(1)} mm: la fresa mordería la otra. Suba la separación o baje el desfase del contorno en Fresado → Ajustes.`);
  }
  // auditoría 2026-11-19 (seguridad): con la altura segura por debajo del bloque la fresa se trasladaría a través del EVA
  if (zSeg < bloque.alto + 10) avisos.push(`La altura segura (${zSeg} mm) debe quedar al menos 10 mm sobre el bloque (${bloque.alto} mm): cámbiela en Inicio → Máquinas.`);
  // filas: la izquierda desde Y redondeado hacia abajo y la derecha hacia arriba (así quedaron los G-code de siempre)
  return escribirGcode(datos.map(d => ({ m: d.m, techo: d.lado === 'der', talon: X => X < 0 })), op, avisos, zMax);
}

// Salida del G-code (2026-12-03): escribe solo los ejes que cambian. Formato EdingCNC (como LutraCAD): "G01 X.. Z.." con
// la F en su propia línea; compacto (como Aspire): la G solo si cambia, sin espacios, la F al final de la línea.
function crearSalida(p) {
  const { dec, cero, compacto, F } = p, L = [];
  const fm = v => (Math.abs(v) < 0.5 * 10 ** -dec ? 0 : v).toFixed(dec);
  let gAct = null, fAct = null, pos = {};
  const nombreG = n => (compacto ? 'G' : 'G0') + n;
  const linea = (g, ejes, f) => {
    if (compacto) L.push((g !== gAct ? nombreG(g) : '') + ejes.map(([k, v]) => k + v).join('') + (f != null && f !== fAct ? 'F' + f : ''));
    else { if (f != null && f !== fAct) L.push('F' + f); L.push(nombreG(g) + ' ' + ejes.map(([k, v]) => k + v).join(' ')); }
    gAct = g; if (f != null) fAct = f;
  };
  const ejes = (X, Y, Z) => { const e = []; for (const [k, v, c] of [['X', X, cero.x], ['Y', Y, cero.y], ['Z', Z, cero.z]]) if (v != null) { const s = fm(v + c); if (s !== pos[k]) e.push([k, s]); } return e; };
  return {
    L,
    // tipo 'rapido' (G00 si la mesa lo pide; si no, G01 al avance de traslado) o 'corte' (G01 al avance f)
    mover(tipo, X, Y, Z, f) {
      const e = ejes(X, Y, Z); if (!e.length) return;
      for (const [k, s] of e) pos[k] = s;
      if (tipo === 'rapido') {
        if (p.g0) { if (!compacto && F.trasladar !== fAct) { L.push('F' + F.trasladar); fAct = F.trasladar; } linea(0, e, null); }
        else linea(1, e, F.trasladar);
      } else linea(1, e, f);
    },
    // arco hasta (X, Y) con centro en (cx, cy); I y J relativos al punto de partida (dx, dy desde ahí)
    arco(cw, X, Y, I, J, f) {
      const e = ejes(X, Y, null); for (const [k, s] of e) pos[k] = s;
      e.push(['I', fm(I)], ['J', fm(J)]); linea(cw ? 2 : 3, e, f);
    },
    texto(lineas) { if (!lineas.length) return; L.push(...lineas); pos = {}; gAct = null; fAct = null; },
  };
}

// Escribe el G-code de una o varias plantillas ya puestas en la máquina: datos = [{ m (mapa), techo?, talon(X, Y) }],
// en orden. Primero el desbaste de todas, después el acabado de cada una y al final los contornos.
function escribirGcode(datos, op, avisos, zMax) {
  const p = parametros(op), { r, bloque, pasoY, pasoX, zSeg, zCont, sobre, masAfuera, F, S: giro, entradaLenta, precision } = p;
  const S = crearSalida(p);
  const plantillaTexto = t => String(t).replace(/\{nombre\}/g, (op.nombre ?? 'plantilla').replace(/[()]/g, '')).replace(/\{S\}/g, giro)
    .split(/\r?\n/).map(l => l.trimEnd()).filter(l => l !== '');
  if (op.contorno !== false && op.piel != null && !zCont.length) avisos.push(`La piel del contorno (${op.piel} mm) debe ser menor que el alto del bloque (${bloque.alto} mm).`);
  S.texto(plantillaTexto(p.inicio));
  if (p.espera > 0) S.texto([`G04 P${p.espera}`]);
  S.mover('rapido', null, null, zSeg);
  // donde se sube entre trazos: la altura de aproximación sobre el bloque o, sin ella, la segura (como siempre)
  const zLibre = p.aprox > 0 ? Math.min(zSeg, bloque.alto + p.aprox) : zSeg;
  let enAire = true, ant = null, puntos = 0;
  const alturaFin = (m, X, Y) => Math.min(alturaBola(m, X, Y, r) + sobre, bloque.alto);
  // 2026-11-21: entre dos puntos la fresa va en recta; si a 1/4, 1/2 o 3/4 del tramo la bola tocaría la plantilla
  // (más de `precision` mm, 0,03 de fábrica), se agrega el punto del medio con su altura y se revisan las dos mitades
  // (hasta 6 veces)
  const intermedios = (altura, m, a, b, n) => {
    if (n >= 6 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.1) return [];
    const en = t => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
    if (![0.25, 0.5, 0.75].some(t => { const q = en(t); return altura(m, q[0], q[1]) - q[2] > precision; })) return [];
    const c = en(0.5); c[2] = Math.max(altura(m, c[0], c[1]), c[2]);
    return [...intermedios(altura, m, a, c, n + 1), c, ...intermedios(altura, m, c, b, n + 1)];
  };
  // subir (si está cortando), ir en rápido a (X, Y), bajar en rápido hasta la aproximación y entrar a fBajar.
  // 2026-12-04 (Ernesto, prueba en el aire: "un cambio un poco brusco"): los traslados largos iban en rápido a 1,5 mm
  // sobre el bloque (hasta 200 mm de un pie al otro). Ahora, como Aspire, si el salto es largo sube a la altura
  // segura, se traslada ahí y baja en rápido hasta la aproximación; los saltos cortos siguen a la aproximación.
  const bajarEn = (X, Y, z, fBajar, arriba = zLibre) => {
    const lejos = !ant || Math.hypot(X - ant[0], Y - ant[1]) > enlaceMax;
    if (!enAire || lejos) S.mover('rapido', null, null, lejos ? zSeg : arriba);
    S.mover('rapido', X, Y, null);
    S.mover('rapido', null, null, arriba);
    S.mover('corte', null, null, z, fBajar);
    enAire = false; ant = [X, Y, z];
  };
  const cortarHasta = (altura, m, X, Y, z, f) => {
    for (const q of intermedios(altura, m, ant, [X, Y, z], 0)) S.mover('corte', q[0], q[1], q[2], f);
    S.mover('corte', X, Y, z, f); ant = [X, Y, z];
  };
  // trazos seguidos: si el siguiente empieza cerca, va cortando hasta él; si no, sube y baja ahí (2026-12-03: antes
  // unía siempre, y en el talón hacía diagonales de 100 mm a ras de la pieza)
  const enlaceMax = Math.max(4 * r, 3 * pasoY);
  // libre(a, b): en el desbaste por niveles, si el camino recto a la misma Z está libre se va cortando aunque sea largo;
  // arriba: hasta dónde sube para saltar (en el desbaste, 2 mm sobre el bloque: el EVA de arriba ya no está)
  const trazar = (trazos, altura, m, fBajar, libre = null, arriba = zLibre) => {
    for (const t of trazos) {
      const [X, Y, Z] = t.pts[0];
      const cerca = !enAire && (Math.hypot(X - ant[0], Y - ant[1]) <= enlaceMax || (libre && libre(ant, t.pts[0])));
      if (!cerca) bajarEn(X, Y, Z, fBajar, arriba);
      else cortarHasta(altura, m, X, Y, Z, t.feed);
      puntos++;
      for (let k = 1; k < t.pts.length; k++) { cortarHasta(altura, m, t.pts[k][0], t.pts[k][1], t.pts[k][2], t.feed); puntos++; }
    }
  };
  // ---- desbaste ----
  if (p.desbasteTipo !== 'ninguno') for (const d of datos) {
    const { m } = d, hz = (mm, X, Y) => Math.min(alturaBola(mm, X, Y, r) + sobre + p.desbasteSobre, bloque.alto);
    const enZona = (X, Y) => p.desbasteZona !== 'talon' || d.talon(X, Y);
    const sobra = (X, Y, z) => p.desbasteZona !== 'sobrante' || bloque.alto - z >= p.desbasteMin;
    const comun = { paso: p.desbastePaso, techo: d.techo, zigzag: true, lento: () => F.desbaste, pasoX, tol: precision };
    const arriba = Math.min(zLibre, bloque.alto + Math.max(p.aprox, 2));
    if (p.desbasteTipo === 'paralelo') {
      trazar(pasadaRaster(m, { ...comun, altura: hz, incluir: (X, Y, z) => enZona(X, Y) && z < bloque.alto - 0.05 && sobra(X, Y, z) }), hz, m, F.bajarDesbaste, null, arriba);
    } else {
      // por niveles Z: cada capa plana solo donde la superficie (más los sobreespesores) queda debajo
      let zMinM = Infinity; for (const v of m.H) if (v >= 0 && v < zMinM) zMinM = v;
      for (let n = bloque.alto - p.nivel; n > zMinM + sobre + p.desbasteSobre + 0.2; n -= p.nivel) {
        const alt = (mm, X, Y) => Math.max(hz(mm, X, Y), n);
        const libre = (a, b) => {
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L));
          for (let q = 0; q <= k; q++) { const X = a[0] + ((b[0] - a[0]) * q) / k, Y = a[1] + ((b[1] - a[1]) * q) / k; if (!enZona(X, Y) || hz(m, X, Y) > n + 1e-6) return false; }
          return true;
        };
        trazar(pasadaRaster(m, { ...comun, altura: alt, incluir: (X, Y, z) => enZona(X, Y) && z <= n + 1e-6 && (p.desbasteZona !== 'sobrante' || sobra(X, Y, hz(m, X, Y))) }), alt, m, F.bajarDesbaste, libre, arriba);
      }
    }
  }
  // ---- acabado ----
  for (const d of datos) {
    // los primeros `entradaLenta` mm al avance de entrada; con 0, todo al del acabado (como Aspire)
    const lento = dv => (entradaLenta > 0 && dv <= entradaLenta ? F.cortar : F.relieve);
    const trazos = p.acabado === 'offset'
      ? pasadaOffset(d.m, { paso: pasoY, altura: alturaFin, orden: p.ordenOffset, lento, pasoX, tol: precision })
      : pasadaRaster(d.m, { paso: pasoY, angulo: p.angulo, techo: d.techo, altura: alturaFin, zigzag: p.sentido !== 'uno', lento, pasoX, tol: precision });
    trazar(trazos, alturaFin, d.m, F.bajar);
  }
  const inicioContorno = S.L.length;
  // G-code propio antes de cortar los bordes (2026-11-27, como LutraCAD "Comienzo del contorno"): con la fresa ya
  // arriba, a la altura segura
  const antesC = zCont.length ? plantillaTexto(p.antesContorno) : [], despuesC = zCont.length ? plantillaTexto(p.despuesContorno) : [];
  if (antesC.length) { S.mover('rapido', null, null, zSeg); enAire = true; S.texto(antesC); }
  // contornos: una vuelta por cada Z, de arriba hacia abajo
  if (zCont.length) for (const { m } of datos) {
    const P = contornoFresa(m.borde, r + masAfuera, p.entraPor), en = entradaDe(P, p.entrada, p.radioEntrada);
    const tramos = tramosContorno([...P, P[0]], Math.min(precision, 0.05), p.arcos);
    const recorrer = zc => {
      let [x, y] = P[0];
      for (const t of tramos) {
        if (t.arco) S.arco(t.arco.cw, t.X, t.Y, t.arco.cx - x, t.arco.cy - y, F.contorno);
        else S.mover('corte', t.X, t.Y, zc, F.contorno);
        [x, y] = [t.X, t.Y];
      }
    };
    if (!p.entradaArco) {
      // entrada (2026-11-21): baja ENTRE 3 mm más afuera de la punta, en el EVA que sobra, y de ahí entra al contorno;
      // al terminar cada vuelta sale otra vez ahí. Así la fresa nunca baja ni se detiene pegada a la plantilla.
      zCont.forEach((zc, i) => {
        if (i === 0) { if (!enAire) S.mover('rapido', null, null, zSeg); enAire = true; bajarEn(en.E[0], en.E[1], zc, F.bajarContorno); }
        else S.mover('corte', null, null, zc, F.bajarContorno);
        S.mover('corte', P[0][0], P[0][1], zc, F.contorno);
        recorrer(zc);
        S.mover('corte', en.E[0], en.E[1], zc, F.contorno);
      });
    } else {
      // entrada y salida en arco (2026-12-03, como Aspire): baja en S, un cuarto de vuelta hasta el contorno, la vuelta
      // y otro cuarto de vuelta hacia afuera; entre vueltas sube a la aproximación y vuelve a S
      for (const zc of zCont) {
        // bajarEn sube: a la aproximación si vuelve al mismo pie (la salida queda a pocos mm de S) o a la segura si viene de lejos
        bajarEn(en.S[0], en.S[1], zc, F.bajarContorno);
        S.arco(!en.ccw, P[0][0], P[0][1], en.C[0] - en.S[0], en.C[1] - en.S[1], F.contorno);
        recorrer(zc);
        if (p.salidaArco) S.arco(!en.ccw, en.Sal[0], en.Sal[1], en.C[0] - P[0][0], en.C[1] - P[0][1], F.contorno);
        else S.mover('corte', P[0][0] + p.radioEntrada * en.N[0], P[0][1] + p.radioEntrada * en.N[1], zc, F.contorno);
      }
    }
  }
  // al final arriba a la altura segura, al avance de traslado (2026-12-03: antes subía al avance del contorno)
  S.mover('rapido', null, null, zSeg);
  S.texto(despuesC);
  if (p.fin === 'x0y0') S.mover('rapido', -p.cero.x, -p.cero.y, null);
  S.texto(plantillaTexto(p.final));
  const texto = S.L.join('\n') + '\n', minutos = minutosGcode(texto, F.trasladar);
  return { texto, avisos, lineas: S.L.length, puntos, alturaMax: zMax, inicioContorno, minutos,
           // tiempo en la máquina (2026-12-03): la VX1R procesa unas 2000 líneas por minuto
           minutosReales: Math.max(minutos, S.L.length / p.lineasMin) };
}

// Recorre un G-code (EdingCNC o compacto: G y ejes modales, F en cualquier línea, arcos G2/G3 con I J relativos) y
// llama a fn(x0, y0, z0, x1, y1, z1, g, f) por cada tramo recto (los arcos, en pedacitos de 0,5 mm).
function recorrerGcode(texto, fn, hasta = Infinity) {
  let x = 0, y = 0, z = 0, g = 1, f = 1;
  const lineas = texto.split('\n'), n = Math.min(lineas.length, hasta);
  for (let i = 0; i < n; i++) {
    const l = lineas[i].replace(/\([^)]*\)?/g, '').toUpperCase(); if (!l.trim() || l.trim()[0] === '%') continue;
    const w = {};
    for (const m of l.matchAll(/([A-Z])\s*(-?\d*\.?\d+)/g)) { if (m[1] === 'G') { const v = +m[2]; if (v <= 3) g = v; } else w[m[1]] = +m[2]; }
    if (w.F != null) f = w.F;
    if (w.X == null && w.Y == null && w.Z == null) continue;
    const nx = w.X ?? x, ny = w.Y ?? y, nz = w.Z ?? z;
    if (g >= 2) {
      const cx = x + (w.I ?? 0), cy = y + (w.J ?? 0), R = Math.hypot(x - cx, y - cy), a0 = Math.atan2(y - cy, x - cx);
      let da = Math.atan2(ny - cy, nx - cx) - a0;
      if (g === 3 && da <= 0) da += 2 * Math.PI; if (g === 2 && da >= 0) da -= 2 * Math.PI;
      const k = Math.max(1, Math.ceil((Math.abs(da) * R) / 0.5));
      let px = x, py = y, pz = z;
      for (let q = 1; q <= k; q++) { const a = a0 + (da * q) / k, qx = q === k ? nx : cx + R * Math.cos(a), qy = q === k ? ny : cy + R * Math.sin(a), qz = z + ((nz - z) * q) / k; fn(px, py, pz, qx, qy, qz, g, f); px = qx; py = qy; pz = qz; }
    } else fn(x, y, z, nx, ny, nz, g, f);
    x = nx; y = ny; z = nz;
  }
}

// Tiempo teórico del G-code en minutos (largo de cada tramo / su velocidad, sin aceleraciones). Los G00 sin F, al
// `rapido` (de fábrica el avance de traslado).
export function minutosGcode(texto, rapido = 14400) {
  let s = 0;
  recorrerGcode(texto, (x0, y0, z0, x1, y1, z1, g, f) => { s += Math.hypot(x1 - x0, y1 - y0, z1 - z0) / (g === 0 ? rapido : f); });
  return s;
}

// ---- Varias plantillas en un taco (módulo Fresado, beta; Ernesto 2026-11-23) ----
// Cada pieza = { g (plantilla generada), x, y (centro en la máquina, mm), giro (grados, antihorario), nombre }.
// Giro 0 = como en el par de siempre: acostada a lo largo de X con el talón en X negativo; en el pie izquierdo el lado
// interno mira a Y negativo y en el derecho a Y positivo (si la izquierda va arriba, los arcos se miran).
export function colocarPieza(g, { x = 0, y = 0, giro = 0 } = {}) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let q = 0; q < g.x.length; q++) { x0 = Math.min(x0, g.x[q]); x1 = Math.max(x1, g.x[q]); y0 = Math.min(y0, g.y[q]); y1 = Math.max(y1, g.y[q]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = (giro * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // primero acostada (X = a lo largo, Y = -ancho: es un giro, no un espejo), después el giro y el lugar
  const X = q => { const u = g.y[q] - cy, v = -(g.x[q] - cx); return x + u * c - v * s; };
  const Y = q => { const u = g.y[q] - cy, v = -(g.x[q] - cx); return y + u * s + v * c; };
  // talón (2026-12-03, desbaste en la mitad del talón): u < 0 a lo largo de la pieza
  const talon = (PX, PY) => (PX - x) * c + (PY - y) * s < 0;
  return { X, Y, talon, largo: y1 - y0, ancho: x1 - x0 };
}

// distancia de un punto a un polígono cerrado (0 si está adentro)
function distPoligono(P, X, Y) {
  let d = Infinity, dentro = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, ay] = P[j], [bx, by] = P[i];
    if ((ay > Y) !== (by > Y) && X < ax + ((Y - ay) / (by - ay)) * (bx - ax)) dentro = !dentro;
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey, t = l2 ? Math.min(1, Math.max(0, ((X - ax) * ex + (Y - ay) * ey) / l2)) : 0;
    d = Math.min(d, Math.hypot(X - ax - t * ex, Y - ay - t * ey));
  }
  return dentro ? 0 : d;
}

// G-code de un taco con varias plantillas. op = lo mismo que gcodeEVA más: margen (mm libres desde el corte de la
// fresa hasta el borde del taco, 5 por defecto; Ernesto 2026-11-23) y altoEn(X, Y) (alto del taco en ese punto, para
// el preformado; sin él, el taco es recto de bloque.alto).
// Revisa antes de escribir: que cada plantilla con su corte quede dentro del taco con el margen, que la fresa de una no
// toque a otra (contorno y entrada del contorno a más de un radio de la otra), y que el taco alcance de alto.
export function gcodeTaco(piezas, op = {}) {
  const pr = parametros(op), { r, bloque, zSeg, sobre, masAfuera, entrada } = pr, margen = op.margen ?? 5, altoEn = op.altoEn ?? (() => bloque.alto);
  const avisos = [];
  if (!piezas.length) avisos.push('No hay plantillas en el taco.');
  const datos = piezas.map((p, i) => { const M = colocarPieza(p.g, p); return { nombre: p.nombre ?? `plantilla ${i + 1}`, M, g: p.g, m: mapa(p.g, M, 0.5) }; });
  let zMax = 0;
  for (const d of datos) {
    // dentro del taco con el corte de la fresa y el margen: el corte llega a 2 radios (más el corte más afuera) del
    // borde de la plantilla, y de ahí al borde del taco quedan `margen` mm
    let fuera = 0;
    for (const [x, y] of d.m.borde) fuera = Math.max(fuera, Math.abs(x) + 2 * r + masAfuera + margen - bloque.largo / 2, Math.abs(y) + 2 * r + masAfuera + margen - bloque.ancho / 2);
    if (fuera > 0.05) avisos.push(`${d.nombre}: se sale del taco o no deja ${margen} mm de margen al borde (faltan ${fuera.toFixed(1)} mm).`);
    // alto del taco en cada punto
    let falta = 0;
    for (let q = 0; q < d.g.z.length; q++) { const z = d.g.z[q] + sobre; zMax = Math.max(zMax, d.g.z[q]); falta = Math.max(falta, z - (altoEn(d.M.X(q), d.M.Y(q)) - 0.5)); }
    if (falta > 0) avisos.push(`${d.nombre}: el taco no alcanza de alto (faltan ${falta.toFixed(1)} mm).`);
  }
  // la fresa de una plantilla (contorno, con su entrada recta o en arco) no puede tocar a otra
  for (let i = 0; i < datos.length; i++) {
    const P = contornoFresa(datos[i].m.borde, r + masAfuera, pr.entraPor), en = entradaDe(P, entrada, pr.radioEntrada);
    const extra = pr.entradaArco ? [en.S, en.C, en.Sal] : [en.E];
    const camino = [...P, ...extra];
    let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity; for (const [x, y] of camino) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); }
    for (let j = 0; j < datos.length; j++) {
      if (j === i) continue;
      const B = datos[j].m.borde;
      if (!B.some(([x, y]) => x > X0 - r && x < X1 + r && y > Y0 - r && y < Y1 + r)) continue;
      let dmin = Infinity; for (let k = 0; k < P.length; k += 2) dmin = Math.min(dmin, distPoligono(B, P[k][0], P[k][1]));
      for (const q of extra) dmin = Math.min(dmin, distPoligono(B, q[0], q[1]));
      if (dmin < r + 0.3) avisos.push(`${datos[i].nombre} y ${datos[j].nombre} quedan muy juntas: la fresa de una tocaría la otra (separe un poco más).`);
    }
  }
  if (zMax + sobre > bloque.alto - 0.5) avisos.push(`Las plantillas miden hasta ${zMax.toFixed(1)} mm de alto y el taco ${bloque.alto} mm: no alcanza.`);
  if (zSeg < bloque.alto + 10) avisos.push(`La altura segura (${zSeg} mm) debe quedar al menos 10 mm sobre el bloque (${bloque.alto} mm): cámbiela en Inicio → Máquinas.`);
  const unicos = [...new Set(avisos)];
  return escribirGcode(datos.map(d => ({ m: d.m, techo: false, talon: d.M.talon })), op, unicos, zMax);
}

// Revisión del G-code de un taco (como revisarTrayecto): cuánto entraría la bola en cada pieza como máximo, mm.
export function revisarTaco(piezas, texto, op = {}) {
  const r = op.radio ?? 5, mapas = piezas.map(p => mapa(p.g, colocarPieza(p.g, p), 0.5)), peor = piezas.map(() => 0);
  const { x: cx0, y: cy0, z: cz0 } = parametros(op).cero;   // cero de la pieza de la mesa (2026-11-27)
  recorrerGcode(texto, (ax, ay, az, bx, by, bz) => {
    const x = ax - cx0, y = ay - cy0, z = az - cz0, nx = bx - cx0, ny = by - cy0, nz = bz - cz0;
    const d = Math.hypot(nx - x, ny - y), n = Math.max(1, Math.ceil(d / 0.2));
    if (Math.min(z, nz) < 40) for (let k = 0; k <= n; k++) {
      const t = k / n, X = x + t * (nx - x), Y = y + t * (ny - y), Z = z + t * (nz - z);
      mapas.forEach((m, i) => { const e = alturaBola(m, X, Y, r) - Z; if (e > peor[i]) peor[i] = e; });
    }
  }, op.hasta ?? Infinity);
  return peor;
}

// Revisión (2026-11-21, Ernesto: en el pie derecho la fresa tocó el arco): recorre el G-code cada 0,2 mm, también
// ENTRE los puntos, y devuelve cuánto entraría la bola como máximo en cada plantilla (mm) y dónde.
export function revisarTrayecto(izq, der, texto, op = {}) {
  const r = op.radio ?? 5, sep = op.separacion ?? 7;
  const { x: cx0, y: cy0, z: cz0 } = parametros(op).cero;   // cero de la pieza de la mesa (2026-11-27)
  const mapas = [['izq', izq, sep], ['der', der, -sep]].filter(p => p[1]).map(([lado, g, y0]) => ({ lado, m: mapa(g, aMaquina(g, lado, y0), 0.5) }));
  const peor = Object.fromEntries(mapas.map(({ lado }) => [lado, { mm: 0, X: 0, Y: 0 }]));
  recorrerGcode(texto, (ax, ay, az, bx, by, bz) => {
    const x = ax - cx0, y = ay - cy0, z = az - cz0, nx = bx - cx0, ny = by - cy0, nz = bz - cz0;
    const d = Math.hypot(nx - x, ny - y), n = Math.max(1, Math.ceil(d / 0.2));
    if (Math.min(z, nz) < 40) for (let k = 0; k <= n; k++) {
      const t = k / n, X = x + t * (nx - x), Y = y + t * (ny - y), Z = z + t * (nz - z);
      for (const { lado, m } of mapas) { const e = alturaBola(m, X, Y, r) - Z; if (e > peor[lado].mm) peor[lado] = { mm: e, X, Y }; }
    }
  }, op.hasta ?? Infinity);
  return peor;
}
