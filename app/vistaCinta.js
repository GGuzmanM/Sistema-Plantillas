// Vista 3D de lo que va a imprimir la impresora de cinta (BETA, Ernesto 2026-11-24; "Máquina en marcha", 2026-12-28).
// Cada línea del laminador (motor/cinta.js, con { capas: true }) es un hilo de plástico de su ancho y del espesor de la
// capa. La cinta corre, los rodillos giran, el cabezal queda en su lugar y las plantillas van saliendo hacia adelante.
// De lejos la luz sigue la forma de la plantilla (antes los hilos se amontonaban y se veía marrón); de cerca, cada hilo.
//
// Mundo: X a lo ancho de la cinta (0–210; app/impresion.js la da vuelta para ver las plantillas como salen), Y a lo largo (lo que sale primero, en Y menor), Z hacia arriba. Un punto de
// una capa (X, s sobre el plano inclinado, cinta z) va a (X, z − s·cos α, s·sen α), y todo se corre −z: la capa que se
// imprime queda siempre en Y = 0, debajo de la boquilla.
// Ratón como el visor del programa: izquierdo mueve, derecho gira (Mayús invierte), rueda acerca.

const LUZ = `
uniform vec3 uOjo, uCielo, uSuelo, uSol; uniform float uBrillo;
vec3 iluminar(vec3 c, vec3 n, vec3 p, float br) {
  vec3 v = normalize(uOjo - p), l = normalize(vec3(-0.55, -0.35, 0.95)), l2 = normalize(vec3(0.8, 0.5, 0.35));
  vec3 amb = mix(uSuelo, uCielo, n.z * 0.5 + 0.5);
  float d = max(dot(n, l), 0.0), d2 = max(dot(n, l2), 0.0), borde = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float s = pow(max(dot(n, normalize(l + v)), 0.0), 38.0);
  return c * (amb + uSol * d + uSol * 0.22 * d2) + uCielo * borde * 0.16 + uSol * s * br;
}`;
const VS_HILO = `#version 300 es
layout(location=0) in vec2 aBase;
layout(location=1) in vec3 iP0; layout(location=2) in vec3 iP1; layout(location=3) in vec4 iDat; layout(location=4) in float iCapa;
uniform mat4 uVista, uProy; uniform vec3 uN; uniform float uDesp, uActual, uEstira; uniform int uModo;
uniform vec3 uColTipo[4]; uniform vec3 uColPieza[6]; uniform vec3 uColMat;
out vec3 vNor; out vec3 vPos; out vec3 vCol; out vec2 vMapa; out float vEdad;
void main() {
  vec3 d = iP1 - iP0; float L = length(d); vec3 dir = d / max(L, 1e-6), S = normalize(cross(uN, dir));
  float a = aBase.y, w = iDat.x * 0.5 * uEstira, e = iDat.y * 0.5 * uEstira, ca = cos(a), sa = sin(a);
  float cx = sign(ca) * pow(abs(ca), 0.6), sy = sign(sa) * pow(abs(sa), 0.6);
  vec3 p = mix(iP0, iP1, aBase.x) + dir * (aBase.x * 2.0 - 1.0) * e + S * cx * w + uN * sy * e;
  vNor = normalize(S * sign(ca) * pow(abs(ca), 1.4) / w + uN * sign(sa) * pow(abs(sa), 1.4) / e);
  int t = int(iDat.z + 0.5), pz = int(iDat.w + 0.5);
  vCol = uModo == 0 ? uColTipo[t] : uModo == 1 ? uColPieza[pz % 6] : uColMat;
  vMapa = p.xy; vEdad = uActual - iCapa; p.y += uDesp; vPos = p; gl_Position = uProy * uVista * vec4(p, 1.0);
}`;
// de lejos la luz sigue la forma de la plantilla (mapa de alturas) y de cerca la de cada hilo: sin manchas ni muaré
const FS_HILO = `#version 300 es
precision highp float;
in vec3 vNor; in vec3 vPos; in vec3 vCol; in vec2 vMapa; in float vEdad; out vec4 color;
uniform sampler2D uMapa; uniform vec2 uTam; uniform vec3 uN, uFresco; uniform float uLejos, uCalor;
${LUZ}
void main() {
  vec3 v = normalize(uOjo - vPos), n = normalize(vNor); if (dot(n, v) < 0.0) n = -n;
  vec3 m = normalize(texture(uMapa, (vMapa - vec2(0.0, -20.0)) / uTam).xyz * 2.0 - 1.0); m = normalize(vec3(m.xy * 1.7, m.z));
  if (vEdad < 0.5) m = uN;
  n = normalize(mix(n, m, uLejos));
  vec3 c = iluminar(vCol, n, vPos, uBrillo);
  float f = uCalor * exp(-max(vEdad, 0.0) / 5.0);
  c = mix(c, uFresco, f * 0.75);
  color = vec4(c, 1.0);
}`;
const VS_SOLIDO = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCol;
uniform mat4 uVista, uProy, uMod; out vec3 vPos, vNor, vCol;
void main() { vec4 p = uMod * vec4(aPos, 1.0); vPos = p.xyz; vNor = mat3(uMod) * aNor; vCol = aCol; gl_Position = uProy * uVista * p; }`;
const FS_SOLIDO = `#version 300 es
precision highp float; in vec3 vPos, vNor, vCol; out vec4 color;
${LUZ}
void main() { color = vec4(iluminar(vCol, normalize(vNor), vPos, 0.35), 1.0); }`;
// la cinta: una banda que da la vuelta en los rodillos; las marcas corren con el avance y la sombra sale de lo ya impreso
const FS_CINTA = `#version 300 es
precision highp float; in vec3 vPos, vNor, vCol; out vec4 color;
uniform sampler2D uPrimera; uniform vec2 uTam; uniform float uDesp, uActual, uMmpx, uSombra, uAncho; uniform vec3 uCinta, uMarca;
${LUZ}
float raya(float u, float paso, float ancho) { float d = abs(fract(u / paso + 0.5) - 0.5) * paso, a = max(uMmpx, 0.12); return (1.0 - smoothstep(ancho - a, ancho + a, d)) * min(1.0, ancho * 2.0 / a); }
void main() {
  vec3 n = normalize(vNor); float u = vCol.x - uDesp, x = vPos.x;
  vec3 c = uCinta;
  float orilla = smoothstep(4.0, 1.0, x) + smoothstep(uAncho - 4.0, uAncho - 1.0, x);
  c = mix(c, uMarca, 0.30 * raya(u, 50.0, 0.35));
  c = mix(c, uMarca, 0.75 * raya(u, 10.0, 0.3) * clamp(orilla, 0.0, 1.0));
  float tej = sin(u * 3.1) * sin(x * 3.1); c *= 1.0 + 0.035 * tej * (1.0 - smoothstep(0.2, 0.7, uMmpx));
  if (n.z > 0.95) {
    float s = 0.0; vec2 q = vec2(x, vPos.y - uDesp);
    for (int i = 0; i < 40; i++) {
      float r = sqrt((float(i) + 0.5) / 40.0) * 13.0, a = float(i) * 2.39996;
      vec2 t = (q + vec2(-3.5, -2.0) + r * vec2(cos(a), sin(a)) + vec2(0.0, 20.0)) / uTam;
      if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0 && texture(uPrimera, t).r <= uActual) s += 1.0;
    }
    c *= 1.0 - uSombra * smoothstep(0.0, 1.0, s / 40.0);
  }
  color = vec4(iluminar(c, n, vPos, 0.03), 1.0);
}`;
const VS_LUZ = `#version 300 es
layout(location=0) in vec2 aP; uniform mat4 uVista, uProy; uniform vec3 uC, uE1, uE2; out vec2 vP;
void main() { vP = aP; gl_Position = uProy * uVista * vec4(uC + uE1 * aP.x + uE2 * aP.y, 1.0); }`;
const FS_LUZ = `#version 300 es
precision highp float; in vec2 vP; uniform vec4 uCol; uniform int uTipo; out vec4 color;
void main() {
  float a;
  if (uTipo == 0) { float r = length(vP); a = pow(max(1.0 - r, 0.0), 2.6); }                          // halo
  else { vec2 d = smoothstep(vec2(1.0), vec2(0.45, 0.72), abs(vP)); a = d.x * d.y; }   // sombra en el piso
  color = vec4(uCol.rgb * uCol.a * a, uTipo == 0 ? 0.0 : uCol.a * a);
}`;

const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
function mirarA(ojo, obj, arriba) {
  const f = unit(obj.map((v, i) => v - ojo[i])), s = unit(cruz(f, arriba)), u = cruz(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -punto(s, ojo), -punto(u, ojo), punto(f, ojo), 1]);
}
function perspectiva(fov, asp, n, l) { const f = 1 / Math.tan(fov / 2), k = 1 / (n - l); return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (l + n) * k, -1, 0, 0, 2 * l * n * k, 0]); }

// ---- piezas de la máquina: triángulos con normal y color ----
function malla() {
  const V = [];
  const cara = (P, n, c) => { for (const i of [0, 1, 2, 0, 2, 3]) V.push(...P[i], ...(Array.isArray(n[0]) ? n[i] : n), ...c); };
  const m = {
    V,
    // caja con centro c, medios tamaños h y ejes propios
    caja(c, h, col, E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const p = (a, b, d) => c.map((v, i) => v + E[0][i] * h[0] * a + E[1][i] * h[1] * b + E[2][i] * h[2] * d);
      for (const s of [-1, 1]) {
        cara([p(s, -1, -1), p(s, 1, -1), p(s, 1, 1), p(s, -1, 1)], E[0].map(v => v * s), col);
        cara([p(-1, s, -1), p(1, s, -1), p(1, s, 1), p(-1, s, 1)], E[1].map(v => v * s), col);
        cara([p(-1, -1, s), p(1, -1, s), p(1, 1, s), p(-1, 1, s)], E[2].map(v => v * s), col);
      }
      return m;
    },
    // torneado: perfil [[radio, distancia], …] alrededor del eje A desde o
    torno(o, A, perfil, col, n = 36) {
      const B = unit(cruz(A, Math.abs(A[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0])), C = cruz(A, B);
      const dir = k => { const a = (k / n) * 2 * Math.PI; return B.map((v, i) => v * Math.cos(a) + C[i] * Math.sin(a)); };
      for (let j = 1; j < perfil.length; j++) {
        const [r0, d0] = perfil[j - 1], [r1, d1] = perfil[j], l = Math.hypot(r1 - r0, d1 - d0) || 1, nr = (d1 - d0) / l, na = -(r1 - r0) / l;
        for (let k = 0; k < n; k++) {
          const u = dir(k), w = dir(k + 1), P = (e, r, d) => o.map((v, i) => v + A[i] * d + e[i] * r), N = e => e.map((v, i) => v * nr + A[i] * na);
          cara([P(u, r0, d0), P(w, r0, d0), P(w, r1, d1), P(u, r1, d1)], [N(u), N(w), N(w), N(u)], col);
        }
      }
      return m;
    },
  };
  return m;
}

// mismos colores que ideaMaker (Ernesto 2026-12-16): cara externa rojo ladrillo, cara interna verde, relleno amarillo
export const COLORES_TIPO = { exterior: '#a8463f', interior: '#1fb81f', relleno: '#f0e23a', costura: '#0044ab' };
export const COLORES_PIEZA = ['#e07a3f', '#3b82c4', '#8d5cc4', '#2e9e6a', '#c4a03b', '#c44f6d'];
const TIPO = { 'WALL-OUTER': 0, 'WALL-INNER': 1, FILL: 2 };
const FRESCO = [1.0, 0.62, 0.25];   // lo recién puesto brilla y se apaga en unas capas
const COL_TIPO = new Float32Array([COLORES_TIPO.exterior, COLORES_TIPO.interior, COLORES_TIPO.relleno, COLORES_TIPO.costura].flatMap(hex)), COL_PIEZA = new Float32Array(COLORES_PIEZA.flatMap(hex));

export function crearVistaCinta(canvas, maquina = {}) {
  const M = { angulo: 30, ancho: 210, ...maquina }, ang = (M.angulo * Math.PI) / 180, sn = Math.sin(ang), cs = Math.cos(ang), AN = M.ancho;
  const N = [0, sn, cs], P = [0, -cs, sn], RR = 15;   // N = eje de la boquilla; P = hacia arriba sobre la capa; RR = radio del rodillo
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl2', { antialias: true });
  if (!gl) throw new Error('Este navegador no puede mostrar 3D (falta WebGL2). Use Chrome o Edge actualizados.');
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const pH = prog(VS_HILO, FS_HILO), pS = prog(VS_SOLIDO, FS_SOLIDO), pC = prog(VS_SOLIDO, FS_CINTA), pL = prog(VS_LUZ, FS_LUZ);

  // hilo: prisma ovalado de 10 lados, repetido por instancias
  const LADOS = 10, base = [], idx = [];
  for (let k = 0; k < LADOS; k++) { for (const t of [0, 1]) base.push(t, (k / LADOS) * 2 * Math.PI); const a = 2 * k, b = 2 * ((k + 1) % LADOS); idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const vaoH = gl.createVertexArray(); gl.bindVertexArray(vaoH);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(base), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  for (const l of [1, 2, 3, 4]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); }
  gl.bindVertexArray(null);
  const bTodo = gl.createBuffer(), bPiel = gl.createBuffer();
  const hilos = (buf, desde, n) => {
    if (n <= 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (const [l, k, o] of [[1, 3, 0], [2, 3, 3], [3, 4, 6], [4, 1, 10]]) gl.vertexAttribPointer(l, k, gl.FLOAT, false, 44, desde * 44 + o * 4);
    gl.drawElementsInstanced(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0, n);
  };
  const vaoL = gl.createVertexArray(); gl.bindVertexArray(vaoL); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  // ---- capas ----
  let capas = [], hTodo = [0], hPiel = [0], info = [], largo = 300, tam = [1, 1], celda = 1, texMapa = null, texPrim = null;
  // capas = las de gcodeCinta({ capas: true }); piezas = r.piezas (para el color por plantilla)
  function poner(nuevas, piezas = []) {
    capas = nuevas; hTodo = [0]; hPiel = [0]; info = []; const antesL = largo; largo = 0; medidaDe = -1;
    let n = 0, ne = 0; for (const c of capas) { largo = Math.max(largo, c.z); for (const r of c.recorridos) { n += r.pts.length + 1; if (r.tipo === 'WALL-OUTER') ne += r.pts.length + 1; } }
    if (!capas.length) largo = 300;
    const A = new Float32Array(n * 11), B = new Float32Array(ne * 11); let qa = 0, qb = 0;
    // mapas de la cinta vista de arriba: alto de lo impreso y en qué capa se cubrió cada punto (para la luz y la sombra)
    celda = Math.max(1, (largo + 40) / 8000);
    const W = Math.ceil(AN / celda) + 1, H = Math.ceil((largo + 40) / celda) + 1, alto = new Float32Array(W * H), prim = new Float32Array(W * H).fill(1e6);
    capas.forEach((c, ci) => {
      const z = c.z - c.esp / sn / 2, inf = { x0: 1e9, x1: -1e9, s1: 0 }, marcas = [];   // mitad de la capa, como corta el laminador
      for (const r of c.recorridos) {
        const t = TIPO[r.tipo] ?? 2, pts = r.pts;
        // costura: una marca azul de 3 mm centrada en el punto donde la vuelta empieza y cierra, apenas por fuera del
        // hilo (si no, desde arriba la tapan las capas vecinas)
        if (r.costura) {
          const N = pts.length, hacia = (paso, de) => { let q = 0; for (let k = de; k > 0 && k < N - 1 && q < 1.5; k += paso) { q += Math.hypot(pts[k][0] - pts[k - paso][0], pts[k][1] - pts[k - paso][1]); if (q >= 1.5) return pts[k]; } return pts[N >> 1]; };
          const c0 = pts[0], media = r.pts.reduce((a, p) => a + p[0], 0) / N, f = Math.sign(c0[0] - media) * 0.35;
          const punta = p => { const l = Math.hypot(p[0] - c0[0], p[1] - c0[1]) || 1, u = Math.min(1, 1.5 / l); return [c0[0] + u * (p[0] - c0[0]) + f, c0[1] + u * (p[1] - c0[1])]; };
          const a = punta(hacia(1, 1)), b = punta(hacia(-1, N - 2)), m = [c0[0] + f, c0[1]], uu = z - c0[1] * cs, pz = Math.max(0, piezas.findIndex(p => uu >= p.b0 - 1 && uu <= p.b0 + p.largo + 1));
          for (const [p, q] of [[a, m], [m, b]]) { const D = [p[0], z - p[1] * cs, p[1] * sn, q[0], z - q[1] * cs, q[1] * sn, 0.8, c.esp, 3, pz, ci]; marcas.push(D); }
        }
        for (let i = 1; i < pts.length; i++) {
          const [xa, sa] = pts[i - 1], [xb, sb] = pts[i], l = Math.hypot(xb - xa, sb - sa); if (l < 1e-3) continue;
          const u = z - sa * cs, pz = Math.max(0, piezas.findIndex(p => u >= p.b0 - 1 && u <= p.b0 + p.largo + 1));
          const D = [xa, u, sa * sn, xb, z - sb * cs, sb * sn, ci === 0 ? 0.88 : 0.8, c.esp, t, pz, ci];
          A.set(D, qa); qa += 11; inf.x0 = Math.min(inf.x0, xa, xb); inf.x1 = Math.max(inf.x1, xa, xb); inf.s1 = Math.max(inf.s1, sa, sb);
          if (t) continue;
          B.set(D, qb); qb += 11;
          const m = Math.ceil(l / (celda * 0.5));
          for (let k = 0; k <= m; k++) {
            const s = sa + ((sb - sa) * k) / m, a = Math.round((xa + ((xb - xa) * k) / m) / celda), b = Math.round((z - s * cs + 20) / celda), q = b * W + a;
            if (a >= 0 && a < W && b >= 0 && b < H) { alto[q] = Math.max(alto[q], s * sn); prim[q] = Math.min(prim[q], ci); }
          }
        }
      }
      // las marcas van al final de la capa: así "Seguir la boquilla" cuenta solo los hilos
      for (const D of marcas) { A.set(D, qa); qa += 11; B.set(D, qb); qb += 11; }
      if (inf.x1 < inf.x0) Object.assign(inf, { x0: AN / 2 - 1, x1: AN / 2 + 1, s1: 4 });
      info.push(inf); hTodo.push(qa / 11); hPiel.push(qb / 11);
    });
    for (const [b, D, q] of [[bTodo, A, qa], [bPiel, B, qb]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, D.subarray(0, q), gl.STATIC_DRAW); }
    // alturas suavizadas → hacia dónde mira la superficie en cada punto
    let S = alto;
    for (let v = 0; v < 3; v++) { const T = new Float32Array(S.length); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const q = y * W + x; T[q] = (4 * S[q] + 2 * (S[q - 1] + S[q + 1] + S[q - W] + S[q + W]) + S[q - W - 1] + S[q - W + 1] + S[q + W - 1] + S[q + W + 1]) / 16; } S = T; }
    const nor = new Uint8Array(W * H * 4);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const q = y * W + x, v = unit([-(S[q + 1] - S[q - 1]) / 2 / celda, -(S[q + W] - S[q - W]) / 2 / celda, 1]); for (let i = 0; i < 3; i++) nor[q * 4 + i] = Math.round((v[i] * 0.5 + 0.5) * 255); }
    const tex = (viejo, f, i, ty, dat, filtro) => {
      if (viejo) gl.deleteTexture(viejo); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, i, W, H, 0, f, ty, dat);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, filtro); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); return t;
    };
    texMapa = tex(texMapa, gl.RGBA, gl.RGBA8, gl.UNSIGNED_BYTE, nor, gl.LINEAR); texPrim = tex(texPrim, gl.RED, gl.R32F, gl.FLOAT, prim, gl.NEAREST);
    tam = [W * celda, H * celda]; actual = capas.length; if (largo !== antesL && camModo !== 'libre') saltar = true; armar(); pedir();
  }

  // ---- máquina: cinta con sus dos rodillos, bastidor, columnas, guía y cabezal ----
  let G = null, buffers = [];
  const subir = m => {
    const vao = gl.createVertexArray(), b = gl.createBuffer(); buffers.push([vao, b]); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.V), gl.STATIC_DRAW);
    for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
    gl.bindVertexArray(null); return { vao, n: m.V.length / 9 };
  };
  function armar() {
    for (const [v, b] of buffers) { gl.deleteVertexArray(v); gl.deleteBuffer(b); } buffers = [];
    const y0 = -largo - 45, y1 = 75, metal = [0.83, 0.855, 0.89], osc = [0.23, 0.26, 0.31], azul = [0, 0.267, 0.67], bronce = [0.86, 0.66, 0.32];
    // cinta: arriba, vuelta en el rodillo de atrás y vuelta en el de adelante; el "color" lleva la distancia recorrida
    const c = malla(), K = 20, atras = [[y0, 0, 0, 1, y0], [y1, 0, 0, 1, y1]], adelante = [];
    for (let i = 0; i <= K; i++) { const a = (i / K) * Math.PI, si = Math.sin(a), co = Math.cos(a); if (i) atras.push([y1 + RR * si, -RR + RR * co, si, co, y1 + a * RR]); adelante.push([y0 - RR * si, -RR + RR * co, -si, co, y0 - a * RR]); }
    for (const L of [atras, adelante]) for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i]; for (const [q, x] of [[a, 0], [a, AN], [b, AN], [a, 0], [b, AN], [b, 0]]) c.V.push(x, q[0], q[1], 0, q[2], q[3], q[4], 0, 0); }
    const f = malla(), yc = (y0 + y1) / 2, hy = (y1 - y0) / 2;
    for (const x of [-9, AN + 9]) { f.caja([x, yc, -RR], [3.5, hy + 8, 7], metal); f.caja([x, yc, -RR + 0.5], [3.7, hy + 2, 1.1], osc); }
    const rodillo = y => {
      const r = malla(); r.torno([-5, 0, 0], [1, 0, 0], [[0, 0], [RR - 1.2, 0], [RR - 1.2, AN + 10], [0, AN + 10]], metal);
      for (const x of [-13.2, AN + 11.2]) { r.torno([x, 0, 0], [1, 0, 0], [[0, 0], [8, 0], [8, 2], [0, 2]], osc); for (let k = 0; k < 3; k++) { const a = (k / 3) * 2 * Math.PI; r.torno([x - 0.4, 4.7 * Math.cos(a), 4.7 * Math.sin(a)], [1, 0, 0], [[0, 0], [1.3, 0], [1.3, 2.8], [0, 2.8]], metal, 12); } }
      return { ...subir(r), y };
    };
    // cabezal: el origen es la punta de la boquilla y el eje, perpendicular a la capa (inclinado como la máquina)
    const h = malla(), en = (x, p, n) => [x, P[1] * p + N[1] * n, P[2] * p + N[2] * n], Ej = [[1, 0, 0], P, N];
    h.torno([0, 0, 0], N, [[0, 0.3], [0.9, 0.3], [4.2, 5], [4.2, 8.5], [2.6, 8.5], [2.6, 11]], bronce);
    h.caja(en(0, 0, 15), [9, 6.5, 4.5], [0.72, 0.75, 0.79], Ej); h.torno([0, 0, 0], N, [[2.4, 19], [2.4, 23]], metal);
    for (let k = 0; k < 6; k++) h.torno([0, 0, 0], N, [[0, 23 + k * 3.4], [9.5, 23 + k * 3.4], [9.5, 24.7 + k * 3.4], [0, 24.7 + k * 3.4]], metal);
    h.caja(en(0, 0, 58), [23, 15, 15], azul, Ej); h.caja(en(0, 15.4, 58), [17, 0.8, 10], [0.93, 0.95, 0.98], Ej); h.caja(en(0, 0, 74), [13, 9, 1.6], osc, Ej);
    const g = malla(), r = malla();
    g.caja([AN / 2, N[1] * 58 + 14, N[2] * 58 + 6], [AN / 2 + 26, 4.5, 6], azul); g.caja([AN / 2, N[1] * 58 + 9.6, N[2] * 58 + 8], [AN / 2 + 20, 1, 1.4], osc);
    for (const x of [-26, AN + 26]) { const a = en(x, 14, 58); r.caja([a[0], a[1] + 14, a[2] + 6], [5, 24, 6], metal, Ej); r.caja([x, 47, 12], [5.4, 9, 36], osc); r.caja([x > 0 ? x - 8 : x + 8, 47, -RR], [12, 9, 5], osc); }
    G = { cinta: subir(c), fijo: subir(f), rodA: rodillo(y0), rodB: rodillo(y1), cab: subir(h), guia: subir(g), puente: subir(r), y0, y1 };
  }

  // ---- cámara ----
  // auto = cerca del cabezal mientras imprime y todo a la vista al terminar; todo = siempre entero; capa = la capa de
  // cerca; libre = la movió la persona con el ratón
  const fov = (28 * Math.PI) / 180, cam = { giro: -60, elev: 38, dist: 900, obj: [AN / 2, 0, 0] };
  let camModo = 'auto', saltar = true, actual = 0, corre = false, detalle = false, modo = 0, ultimo = null, pedido = false, antes = 0, suelto = false, medida = null, medidaDe = -1;
  const boq = { x: AN / 2, s: 4 }, alDibujar = [];
  const ejes = (c = cam) => { const g = (c.giro * Math.PI) / 180, e = (c.elev * Math.PI) / 180, dir = [Math.cos(e) * Math.sin(g), -Math.cos(e) * Math.cos(g), Math.sin(e)], arriba = [-Math.sin(e) * Math.sin(g), Math.sin(e) * Math.cos(g), Math.cos(e)]; return { dir, arriba, der: cruz(arriba, dir) }; };
  // distancia para que una caja entre entera, dejando sitio a las barras de arriba y de abajo
  function cabe(c, giro, elev) {
    const { dir, arriba, der } = ejes({ giro, elev }), obj = [(c[0] + c[3]) / 2, (c[1] + c[4]) / 2, (c[2] + c[5]) / 2], ty = Math.tan(fov / 2) * 0.8, tx = Math.tan(fov / 2) * (canvas.clientWidth / Math.max(1, canvas.clientHeight)) * 0.9; let d = 0;
    for (const x of [c[0], c[3]]) for (const y of [c[1], c[4]]) for (const z of [c[2], c[5]]) { const v = [x - obj[0], y - obj[1], z - obj[2]], pr = punto(v, dir); d = Math.max(d, pr + Math.abs(punto(v, der)) / tx, pr + Math.abs(punto(v, arriba)) / ty); }
    d *= 0.94; return { obj: obj.map((v, i) => v - arriba[i] * d * 0.022), dist: d, giro, elev };
  }
  const mezcla = (a, b, k) => a + (b - a) * k;
  function moverCamara(dt) {   // devuelve true mientras falta llegar
    if (camModo === 'libre') return false;
    const c = info[Math.min(capas.length - 1, Math.floor(actual))];
    const m = camModo === 'capa' && c ? { obj: [medida0, -14, 9], dist: 190, giro: -30, elev: 33 }
      : camModo === 'todo' || actual >= capas.length ? entera() : cabe([-25, -190, -10, AN + 25, 60, 70], -42, 40);
    const k = saltar || quieto ? 1 : 1 - Math.exp(-dt * 2.8); saltar = false;
    cam.dist = mezcla(cam.dist, m.dist, k); cam.giro = mezcla(cam.giro, m.giro, k); cam.elev = mezcla(cam.elev, m.elev, k); cam.obj = cam.obj.map((v, i) => mezcla(v, m.obj[i], k));
    return Math.abs(cam.dist - m.dist) > 0.4 || Math.abs(cam.giro - m.giro) > 0.05 || cam.obj.some((v, i) => Math.abs(v - m.obj[i]) > 0.2);
  }
  let medida0 = AN / 2;
  // toda la cinta: cuanto más larga, más acostada; corrida arriba a la izquierda, para que el recuadro de la capa (abajo a
  // la derecha) no tape el final
  function entera() {
    const k = Math.min(1, Math.max(0, (largo - 500) / 1100)), m = cabe([-20, -largo - 45, -20, AN + 20, 75, 45], -60 - 17 * k, 38 + 6 * k), { arriba, der } = ejes(m);
    m.dist *= 1.06; m.obj = m.obj.map((v, i) => v + der[i] * m.dist * 0.018 - arriba[i] * m.dist * 0.018); return m;
  }

  // recorrido de la capa actual, para seguir la línea: distancia acumulada de cada tramo dibujado
  function medir(c) {
    if (medidaDe === c) return medida; const pts = [], ac = [0]; let s = 0;
    for (const r of capas[c].recorridos) for (let i = 1; i < r.pts.length; i++) { const l = Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); if (l < 1e-3) continue; s += l; pts.push([r.pts[i - 1], r.pts[i]]); ac.push(s); }
    medidaDe = c; return (medida = { pts, ac, total: s });
  }

  function dibujar(ahora = performance.now()) {
    pedido = false; if (suelto || !G) return;
    const dt = Math.min(0.06, Math.max(0, (ahora - antes) / 1000)); antes = ahora;
    const nc = capas.length, vacia = !nc, fin = actual >= nc, c = Math.max(0, Math.min(nc - 1, Math.floor(actual))), fr = fin ? 1 : actual - c;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    let falta = moverCamara(dt);
    const zc = vacia ? 0 : c ? mezcla(capas[c - 1].z, capas[c].z, Math.min(1, fr * (detalle ? 8 : 1) + (corre ? 0 : 1))) : capas[0].z, desp = -zc;
    const { dir, arriba, der } = ejes(), ojo = cam.obj.map((v, i) => v + cam.dist * dir[i]), vista = mirarA(ojo, cam.obj, arriba), proy = perspectiva(fov, w / h, cam.dist * 0.05, cam.dist * 5);
    const mmpx = (cam.dist * Math.tan(fov / 2) * 2) / h; ultimo = { vista, proy, desp };
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    const usar = p => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVista, false, vista); gl.uniformMatrix4fv(p.u.uProy, false, proy); if (p.u.uOjo) { gl.uniform3fv(p.u.uOjo, ojo); gl.uniform3f(p.u.uCielo, 0.48, 0.52, 0.59); gl.uniform3f(p.u.uSuelo, 0.26, 0.27, 0.32); gl.uniform3f(p.u.uSol, 0.66, 0.62, 0.57); } };
    const cuadro = (tipo, C, e1, e2, col) => { gl.uniform1i(pL.u.uTipo, tipo); gl.uniform3fv(pL.u.uC, C); gl.uniform3fv(pL.u.uE1, e1); gl.uniform3fv(pL.u.uE2, e2); gl.uniform4fv(pL.u.uCol, col); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    // sombra de la máquina en el piso
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); usar(pL); gl.bindVertexArray(vaoL);
    cuadro(1, [AN / 2 + 8, (G.y0 + G.y1) / 2, -60], [AN * 0.95, 0, 0], [0, (G.y1 - G.y0) / 2 + 80, 0], [0.06, 0.16, 0.36, 0.24]);
    gl.depthMask(true); gl.disable(gl.BLEND);
    const mod = (tr, a = 0) => { const co = Math.cos(a), si = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, co, si, 0, 0, -si, co, 0, ...tr, 1]); };
    const pieza = (g, tr, a) => { gl.uniformMatrix4fv(pS.u.uMod, false, mod(tr, a)); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n); };
    usar(pS); pieza(G.fijo, [0, 0, 0]); for (const r of [G.rodA, G.rodB]) pieza(r, [0, r.y, -RR], -desp / RR);

    // boquilla: siguiendo la línea va justo donde se pone el hilo; en el resumen barre la capa; quieta, al medio
    let kI = vacia ? 0 : hTodo[c + 1] - hTodo[c], bx = AN / 2, bs = vacia || fin ? 45 : info[c].s1, sigo = false;
    if (!vacia && !fin && detalle) {
      const m = medir(c), d = m.total * Math.min(1, Math.max(0, (fr - 0.1) / 0.9)); let lo = 0, hi = m.pts.length;
      while (hi - lo > 1) { const x = (lo + hi) >> 1; if (m.ac[x] <= d) lo = x; else hi = x; }
      if (m.pts.length) { const [a, b] = m.pts[lo], f = (d - m.ac[lo]) / (m.ac[lo + 1] - m.ac[lo] || 1); bx = mezcla(a[0], b[0], f); bs = mezcla(a[1], b[1], f); kI = lo; sigo = true; }
    } else if (corre && !fin && !vacia) { const a = ahora / 260, I = info[c]; bx = mezcla(I.x0, I.x1, 0.5 + 0.5 * Math.sin(a)); bs = I.s1 * (0.55 + 0.4 * Math.cos(a * 0.5)); }
    const kb = sigo || quieto ? 1 : 1 - Math.exp(-dt * 9); boq.x = mezcla(boq.x, bx, kb); boq.s = mezcla(boq.s, bs, kb);
    if (Math.abs(boq.x - bx) + Math.abs(boq.s - bs) > 0.1) falta = true;
    const B = [boq.x, P[1] * boq.s, P[2] * boq.s];
    pieza(G.cab, B); pieza(G.guia, [0, B[1], B[2]]); pieza(G.puente, [0, 0, 0]);
    usar(pC); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texPrim); gl.uniform1i(pC.u.uPrimera, 0); gl.uniform2fv(pC.u.uTam, tam); gl.uniform1f(pC.u.uAncho, AN);
    gl.uniform1f(pC.u.uDesp, desp); gl.uniform1f(pC.u.uActual, c + 0.5); gl.uniform1f(pC.u.uMmpx, mmpx); gl.uniform1f(pC.u.uSombra, vacia ? 0 : 0.62); gl.uniform3f(pC.u.uCinta, 0.224, 0.263, 0.31); gl.uniform3f(pC.u.uMarca, 0.682, 0.737, 0.804);
    gl.uniformMatrix4fv(pC.u.uMod, false, mod([0, 0, 0])); gl.bindVertexArray(G.cinta.vao); gl.drawArrays(gl.TRIANGLES, 0, G.cinta.n);
    if (!vacia) {
      // hilos: de lejos, la pared exterior de lo terminado y todo lo de las últimas capas (lo de adentro no se ve)
      usar(pH); const u = pH.u, lejos = Math.min(1, Math.max(0, (mmpx - 0.07) / 0.17));
      gl.bindTexture(gl.TEXTURE_2D, texMapa); gl.uniform1i(u.uMapa, 0); gl.uniform2fv(u.uTam, tam); gl.uniform3fv(u.uN, N); gl.uniform1f(u.uDesp, desp); gl.uniform1f(u.uActual, c); gl.uniform1i(u.uModo, modo);
      gl.uniform1f(u.uEstira, 1 + 0.9 * lejos); gl.uniform1f(u.uLejos, 0.94 * lejos); gl.uniform1f(u.uCalor, fin ? 0 : 0.9); gl.uniform3fv(u.uFresco, FRESCO); gl.uniform1f(u.uBrillo, 0.1);
      gl.uniform3fv(u.uColTipo, COL_TIPO); gl.uniform3fv(u.uColPieza, COL_PIEZA); gl.uniform3f(u.uColMat, 0.9, 0.89, 0.86);
      gl.bindVertexArray(vaoH); const a0 = mmpx < 0.16 ? 0 : Math.max(0, c - 3); hilos(bPiel, 0, hPiel[a0]); hilos(bTodo, hTodo[a0], hTodo[c] + kI - hTodo[a0]);
      if (!fin) { usar(pL); gl.bindVertexArray(vaoL); gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST); cuadro(0, B, der.map(v => v * 17), arriba.map(v => v * 17), [...FRESCO, 0.5]); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); }
    }
    gl.bindVertexArray(null);
    for (const f of alDibujar) f();
    if (corre || falta) pedir();
  }
  function pedir() { if (!pedido && !suelto) { pedido = true; requestAnimationFrame(dibujar); } }

  // un punto del mundo (con la plantilla quieta) → dónde se ve en la pantalla
  function proyectar(p) {
    if (!ultimo) return null; const m = (A, v) => [0, 1, 2, 3].map(i => A[i] * v[0] + A[4 + i] * v[1] + A[8 + i] * v[2] + A[12 + i] * v[3]);
    const c = m(ultimo.proy, m(ultimo.vista, [p[0], p[1] + ultimo.desp, p[2], 1])); return { x: ((c[0] / c[3] + 1) / 2) * canvas.clientWidth, y: ((1 - c[1] / c[3]) / 2) * canvas.clientHeight, visible: c[3] > 0 };
  }
  let arr = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => { try { canvas.setPointerCapture(e.pointerId); } catch { /* sin captura */ } arr = { x: e.clientX, y: e.clientY, mover: (e.button !== 2) !== e.shiftKey }; });
  canvas.addEventListener('pointermove', e => {
    if (!arr) return; const dx = e.clientX - arr.x, dy = e.clientY - arr.y; arr.x = e.clientX; arr.y = e.clientY; if (dx || dy) camModo = 'libre';
    if (arr.mover) { const { arriba, der } = ejes(), k = (cam.dist * Math.tan(fov / 2) * 2) / canvas.clientHeight; cam.obj = cam.obj.map((v, i) => v - der[i] * dx * k + arriba[i] * dy * k); }
    else { cam.giro -= dx * 0.4; cam.elev = Math.max(-89, Math.min(89, cam.elev + dy * 0.4)); }
    pedir();
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { arr = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); camModo = 'libre'; cam.dist = Math.min(8000, Math.max(15, cam.dist * Math.exp(e.deltaY * 0.0012))); pedir(); }, { passive: false });
  const obs = new ResizeObserver(() => { if (camModo !== 'libre') saltar = true; pedir(); }); obs.observe(canvas);
  // al salir de la pantalla (módulo Impresión): devuelve la placa de video; el navegador admite pocas vistas 3D a la vez
  function soltarGL() {
    if (suelto) return; suelto = true; obs.disconnect(); alDibujar.length = 0;
    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ya estaba perdida */ }
  }
  poner([], []);

  return {
    poner: (c, p) => { if (!suelto) poner(c, p); }, pedir, proyectar, soltar: soltarGL,
    // capa con decimales: 0 = empieza la primera; numCapas = terminado
    capa: t => { actual = Math.max(0, Math.min(capas.length, t)); pedir(); },
    animar: v => { corre = v; antes = performance.now(); pedir(); },
    seguirBoquilla: v => { detalle = v; pedir(); },
    camara: m => { camModo = m; if (m === 'capa' && info.length) { const I = info[Math.min(capas.length - 1, Math.floor(actual))]; medida0 = (I.x0 + I.x1) / 2; } antes = performance.now(); pedir(); },
    modo: m => { modo = { tipo: 0, plantilla: 1, material: 2 }[m] ?? 0; pedir(); },
    alDibujar: f => alDibujar.push(f),
  };
}
