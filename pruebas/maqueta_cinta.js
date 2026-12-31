// Maqueta (Ernesto, 2026-12-28): propuestas para la animación de la impresora de cinta. Dibuja las capas reales del
// laminador (motor/cinta.js con { capas: true }). Mismo mundo que app/vistaCinta.js: X a lo ancho, Y a lo largo, Z arriba;
// un punto (X, s) de la capa con cinta z va a (X, z − s·cos α, s·sen α). No la usa el programa todavía.
import { COLORES_TIPO, COLORES_PIEZA } from './vistaCinta_antes.js';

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
uniform vec3 uColTipo[3]; uniform vec3 uColPieza[6]; uniform vec3 uColMat;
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
uniform sampler2D uMapa; uniform vec2 uTam; uniform vec3 uN, uFresco; uniform float uLejos, uCalor, uAlfa;
${LUZ}
void main() {
  vec3 v = normalize(uOjo - vPos), n = normalize(vNor); if (dot(n, v) < 0.0) n = -n;
  vec3 m = normalize(texture(uMapa, (vMapa - vec2(0.0, -20.0)) / uTam).xyz * 2.0 - 1.0); m = normalize(vec3(m.xy * 1.7, m.z));
  if (vEdad < 0.5) m = uN;
  n = normalize(mix(n, m, uLejos));
  vec3 c = iluminar(vCol, n, vPos, uBrillo);
  float f = uCalor * exp(-max(vEdad, 0.0) / 5.0);
  c = mix(c, uFresco, f * 0.75);
  color = vec4(c * uAlfa, uAlfa);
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
uniform sampler2D uPrimera; uniform vec2 uTam; uniform float uDesp, uActual, uMmpx, uSombra; uniform vec3 uCinta, uMarca;
${LUZ}
float raya(float u, float paso, float ancho) { float d = abs(fract(u / paso + 0.5) - 0.5) * paso, a = max(uMmpx, 0.12); return (1.0 - smoothstep(ancho - a, ancho + a, d)) * min(1.0, ancho * 2.0 / a); }
void main() {
  vec3 n = normalize(vNor); float u = vCol.x - uDesp, x = vPos.x;
  vec3 c = uCinta;
  float orilla = smoothstep(4.0, 1.0, x) + smoothstep(206.0, 209.0, x);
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
  else if (uTipo == 1) { vec2 d = smoothstep(vec2(1.0), vec2(0.45, 0.72), abs(vP)); a = d.x * d.y; }   // sombra en el piso
  else { a = smoothstep(1.0, 0.75, abs(vP.x)) * pow(1.0 - (vP.y * 0.5 + 0.5), 1.8); }                  // plano del cabezal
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

export const ESTILOS = {
  estudio: { cinta: '#dfe5ee', marca: '#8fa0b8', sombra: 0.5, cielo: [0.50, 0.53, 0.58], suelo: [0.30, 0.31, 0.36], sol: [0.60, 0.57, 0.53], calor: 0.55, fresco: [1.0, 0.72, 0.42], mover: false, maquina: 'boquilla', fantasma: 0, piso: 0.16, metal: '#c3ccd8' },
  maquina: { cinta: '#39434f', marca: '#aebccd', sombra: 0.62, cielo: [0.48, 0.52, 0.59], suelo: [0.26, 0.27, 0.32], sol: [0.66, 0.62, 0.57], calor: 0.9, fresco: [1.0, 0.62, 0.25], mover: true, maquina: 'entera', fantasma: 0, piso: 0.24, metal: '#d3dae3' },
  noche: { cinta: '#152238', marca: '#4f7fc4', sombra: 0.7, cielo: [0.40, 0.47, 0.62], suelo: [0.12, 0.15, 0.24], sol: [0.58, 0.55, 0.52], calor: 1, fresco: [1.0, 0.58, 0.20], mover: false, maquina: 'boquilla', fantasma: 0.34, piso: 0, metal: '#3a4c69' },
};

export function crearVistaNueva(canvas) {
  const ang = Math.PI / 6, sn = Math.sin(ang), cs = Math.cos(ang), AN = 210, N = [0, sn, cs], P = [0, -cs, sn], RR = 15;
  const gl = canvas.getContext('webgl2', { antialias: true }); if (!gl) throw new Error('Este navegador no puede mostrar 3D.');
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const pH = prog(VS_HILO, FS_HILO), pS = prog(VS_SOLIDO, FS_SOLIDO), pC = prog(VS_SOLIDO, FS_CINTA), pL = prog(VS_LUZ, FS_LUZ);

  // hilo: prisma ovalado de 10 lados
  const LADOS = 10, base = [], idx = [];
  for (let k = 0; k < LADOS; k++) { for (const t of [0, 1]) base.push(t, (k / LADOS) * 2 * Math.PI); const a = 2 * k, b = 2 * ((k + 1) % LADOS); idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const vaoH = gl.createVertexArray(); gl.bindVertexArray(vaoH);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(base), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  for (const l of [1, 2, 3, 4]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); }
  gl.bindVertexArray(null);
  const bTodo = gl.createBuffer(), bPiel = gl.createBuffer(), bFant = gl.createBuffer();
  const hilos = (buf, desde, n) => { if (n <= 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [l, k, o] of [[1, 3, 0], [2, 3, 3], [3, 4, 6], [4, 1, 10]]) gl.vertexAttribPointer(l, k, gl.FLOAT, false, 44, desde * 44 + o * 4); gl.drawElementsInstanced(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0, n); };
  const subir = m => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.V), gl.STATIC_DRAW); for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); } gl.bindVertexArray(null); return { vao, n: m.V.length / 9 }; };
  const vaoL = gl.createVertexArray(); gl.bindVertexArray(vaoL); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  // ---- datos de las capas ----
  let capas = [], hTodo = [0], hPiel = [0], fantDe = [0], info = [], largo = 300, tam = [AN, 400], texMapa = null, texPrim = null;
  function poner(cs0, piezas) {
    capas = cs0; hTodo = [0]; hPiel = [0]; fantDe = [0]; info = []; largo = 0;
    const T = [], E = [], F = []; const tipo = { 'WALL-OUTER': 0, 'WALL-INNER': 1, FILL: 2 };
    for (const c of capas) largo = Math.max(largo, c.z);
    const W = AN + 1, H = Math.ceil(largo) + 41, alto = new Float32Array(W * H), prim = new Float32Array(W * H).fill(30000);
    capas.forEach((c, ci) => {
      const z = c.z - c.esp / sn / 2, inf = { x0: 1e9, x1: -1e9, s1: 0 };
      for (const r of c.recorridos) {
        const t = tipo[r.tipo] ?? 2;
        for (let i = 1; i < r.pts.length; i++) {
          const [xa, sa] = r.pts[i - 1], [xb, sb] = r.pts[i], l = Math.hypot(xb - xa, sb - sa); if (l < 1e-3) continue;
          const u = z - sa * cs, pz = Math.max(0, piezas.findIndex(p => u >= p.b0 - 1 && u <= p.b0 + p.largo + 1));
          const D = [xa, u, sa * sn, xb, z - sb * cs, sb * sn, ci === 0 ? 0.88 : 0.8, c.esp, t, pz, ci];
          T.push(D); inf.x0 = Math.min(inf.x0, xa); inf.x1 = Math.max(inf.x1, xa); inf.s1 = Math.max(inf.s1, sa);
          if (t === 0) {
            E.push(D); if (ci % 9 === 4) F.push(D);
            const n = Math.ceil(l / 0.5);
            for (let k = 0; k <= n; k++) { const x = xa + ((xb - xa) * k) / n, s = sa + ((sb - sa) * k) / n, a = Math.round(x), b = Math.round(z - s * cs + 20), q = b * W + a; if (a >= 0 && a < W && b >= 0 && b < H) { alto[q] = Math.max(alto[q], s * sn); prim[q] = Math.min(prim[q], ci); } }
          }
        }
      }
      info.push(inf); hTodo.push(T.length); hPiel.push(E.length); fantDe.push(F.length);
    });
    const plano = L => { const A = new Float32Array(L.length * 11); L.forEach((d, i) => A.set(d, i * 11)); return A; };
    for (const [b, L] of [[bTodo, T], [bPiel, E], [bFant, F]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, plano(L), gl.STATIC_DRAW); }
    // mapa de alturas suavizado → hacia dónde mira la superficie en cada punto
    let A = alto; for (let v = 0; v < 3; v++) { const B = new Float32Array(A.length); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const q = y * W + x; B[q] = (4 * A[q] + 2 * (A[q - 1] + A[q + 1] + A[q - W] + A[q + W]) + A[q - W - 1] + A[q - W + 1] + A[q + W - 1] + A[q + W + 1]) / 16; } A = B; }
    const nor = new Uint8Array(W * H * 4);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const q = y * W + x, n = unit([-(A[q + 1] - A[q - 1]) / 2, -(A[q + W] - A[q - W]) / 2, 1]); for (let i = 0; i < 3; i++) nor[q * 4 + i] = Math.round((n[i] * 0.5 + 0.5) * 255); }
    const tex = (viejo, f, i, ty, dat, filtro) => { if (viejo) gl.deleteTexture(viejo); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, i, W, H, 0, f, ty, dat); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, filtro); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); return t; };
    texMapa = tex(texMapa, gl.RGBA, gl.RGBA8, gl.UNSIGNED_BYTE, nor, gl.LINEAR); texPrim = tex(texPrim, gl.RED, gl.R32F, gl.FLOAT, prim, gl.NEAREST);
    tam = [W, H]; armar();
  }

  // ---- máquina ----
  let est = ESTILOS.estudio, G = null;
  function armar() {
    if (!capas.length) return;
    const y0 = est.mover ? -largo - 45 : -45, y1 = est.mover ? 75 : largo + 45, metal = hex(est.metal), osc = est === ESTILOS.noche ? [0.10, 0.14, 0.22] : [0.23, 0.26, 0.31], azul = [0, 0.267, 0.67], bronce = [0.86, 0.66, 0.32];
    // cinta: arriba, vuelta en el rodillo de atrás, abajo, vuelta en el de adelante; el color lleva la distancia recorrida
    const c = malla(), pf = [], K = 20; let u = y0;
    const add = (y, z, ny, nz) => { const a = pf.at(-1); if (a) u += Math.hypot(y - a[0], z - a[1]); pf.push([y, z, ny, nz, u]); };
    add(y0, 0, 0, 1); add(y1, 0, 0, 1);
    for (let i = 1; i <= K; i++) { const a = (i / K) * Math.PI; add(y1 + RR * Math.sin(a), -RR + RR * Math.cos(a), Math.sin(a), Math.cos(a)); }
    const vuelta = []; for (let i = 0; i <= K; i++) { const a = (i / K) * Math.PI; vuelta.push([y0 - RR * Math.sin(a), -RR + RR * Math.cos(a), -Math.sin(a), Math.cos(a), y0 - a * RR]); }
    for (const L of [pf, vuelta]) for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i]; for (const [q, x] of [[a, 0], [a, AN], [b, AN], [a, 0], [b, AN], [b, 0]]) c.V.push(x, q[0], q[1], 0, q[2], q[3], q[4], 0, 0); }
    // bastidor y rodillos
    const f = malla(), yc = (y0 + y1) / 2, hy = (y1 - y0) / 2;
    for (const x of [-9, AN + 9]) { f.caja([x, yc, -RR], [3.5, hy + 8, 7], metal); f.caja([x, yc, -RR + 0.5], [3.7, hy + 2, 1.1], osc); }
    const rod = y => { const r = malla(); r.torno([-5, 0, 0], [1, 0, 0], [[0, 0], [RR - 1.2, 0], [RR - 1.2, AN + 10], [0, AN + 10]], metal); for (const x of [-13.2, AN + 11.2]) { r.torno([x, 0, 0], [1, 0, 0], [[0, 0], [8, 0], [8, 2], [0, 2]], osc); for (let k = 0; k < 3; k++) { const a = (k / 3) * 2 * Math.PI; r.torno([x - 0.4, 4.7 * Math.cos(a), 4.7 * Math.sin(a)], [1, 0, 0], [[0, 0], [1.3, 0], [1.3, 2.8], [0, 2.8]], metal, 12); } } return { ...subir(r), y }; };
    // cabezal: el origen es la punta de la boquilla y el eje, perpendicular a la capa (inclinado 30°)
    const h = malla(), X = [1, 0, 0], en = (x, p, n) => [x, P[1] * p + N[1] * n, P[2] * p + N[2] * n], Ej = [X, P, N];
    h.torno([0, 0, 0], N, [[0, 0.3], [0.9, 0.3], [4.2, 5], [4.2, 8.5], [2.6, 8.5], [2.6, 11]], bronce);
    h.caja(en(0, 0, 15), [9, 6.5, 4.5], [0.72, 0.75, 0.79], Ej);
    if (est.maquina === 'entera') {
      h.torno([0, 0, 0], N, [[2.4, 19], [2.4, 23]], metal);
      for (let k = 0; k < 6; k++) h.torno([0, 0, 0], N, [[0, 23 + k * 3.4], [9.5, 23 + k * 3.4], [9.5, 24.7 + k * 3.4], [0, 24.7 + k * 3.4]], metal);
      h.caja(en(0, 0, 58), [23, 15, 15], azul, Ej); h.caja(en(0, 15.4, 58), [17, 0.8, 10], [0.93, 0.95, 0.98], Ej); h.caja(en(0, 0, 74), [13, 9, 1.6], osc, Ej);
    } else h.torno([0, 0, 0], N, [[0, 19.5], [6, 19.5], [7, 21], [7, 40], [5.6, 42], [0, 42]], est === ESTILOS.noche ? [0.75, 0.82, 0.93] : azul);
    const g = malla(), r = malla();
    if (est.maquina === 'entera') {
      g.caja([AN / 2, P[1] * 0 + N[1] * 58 + 14, N[2] * 58 + 6], [AN / 2 + 26, 4.5, 6], azul); // guía a lo ancho
      g.caja([AN / 2, N[1] * 58 + 9.6, N[2] * 58 + 8], [AN / 2 + 20, 1, 1.4], osc);
      for (const x of [-26, AN + 26]) { // columnas inclinadas, base y pie
        const a = en(x, 14, 58); r.caja([a[0], a[1] + 14, a[2] + 6], [5, 24, 6], metal, Ej); r.caja([x, 47, 12], [5.4, 9, 36], osc); r.caja([x > 0 ? x - 8 : x + 8, 47, -RR], [12, 9, 5], osc);
      }
    }
    G = { cinta: subir(c), fijo: subir(f), rodA: rod(y0), rodB: rod(y1), cab: subir(h), guia: subir(g), puente: subir(r), y0, y1 };
  }

  // ---- cámara ----
  const fov = (28 * Math.PI) / 180, cam = { giro: -38, elev: 34, dist: 900, obj: [AN / 2, 200, 0] };
  let meta = null, libre = false, prog0 = 0, detalle = false, modo = 0, ultimo = null, mat = [0.90, 0.89, 0.86];
  const boq = { x: AN / 2, s: 2 };
  const ejes = () => { const g = (cam.giro * Math.PI) / 180, e = (cam.elev * Math.PI) / 180, dir = [Math.cos(e) * Math.sin(g), -Math.cos(e) * Math.cos(g), Math.sin(e)], arriba = [-Math.sin(e) * Math.sin(g), Math.sin(e) * Math.cos(g), Math.cos(e)]; return { dir, arriba, der: cruz(arriba, dir) }; };
  // distancia para que una caja entre entera en la ventana, dejando sitio a la barra de abajo
  function cabe(c, giro, elev) {
    const viejo = { giro: cam.giro, elev: cam.elev }; cam.giro = giro; cam.elev = elev; const { dir, arriba, der } = ejes(); Object.assign(cam, viejo);
    const obj = [(c[0] + c[3]) / 2, (c[1] + c[4]) / 2, (c[2] + c[5]) / 2], ty = Math.tan(fov / 2) * 0.80, tx = Math.tan(fov / 2) * (canvas.clientWidth / Math.max(1, canvas.clientHeight)) * 0.90; let d = 0;
    for (const x of [c[0], c[3]]) for (const y of [c[1], c[4]]) for (const z of [c[2], c[5]]) { const v = [x - obj[0], y - obj[1], z - obj[2]], pr = punto(v, dir); d = Math.max(d, pr + Math.abs(punto(v, der)) / tx, pr + Math.abs(punto(v, arriba)) / ty); }
    d *= 0.94; return { obj: obj.map((v, i) => v - arriba[i] * d * 0.022), dist: d, giro, elev };
  }
  function plano(fin) {
    if (est.mover && !fin) return cabe([-25, -190, -10, AN + 25, 60, 70], -42, 40);
    if (est.mover) return cabe([-20, -largo - 45, -20, AN + 20, 75, 45], -60, 38);
    return cabe([-5, -40, -12, AN + 5, largo + 40, 20], -60, 40);
  }
  const mezcla = (a, b, k) => a + (b - a) * k;
  function camara(dt, fin) {
    if (libre) return; const m = { ...plano(fin) };
    if (est === ESTILOS.noche) m.giro += 7 * Math.sin(performance.now() / 9000);
    if (!meta) { Object.assign(cam, m); meta = true; return; }
    const k = 1 - Math.exp(-dt * 1.7); cam.dist = mezcla(cam.dist, m.dist, k); cam.giro = mezcla(cam.giro, m.giro, k); cam.elev = mezcla(cam.elev, m.elev, k); cam.obj = cam.obj.map((v, i) => mezcla(v, m.obj[i], k));
  }

  function dibujar(t, dt = 0) {   // t = capa con decimales
    if (!capas.length || !G) return; prog0 = t;
    const nc = capas.length, fin = t >= nc, c = Math.min(nc - 1, Math.floor(t)), fr = fin ? 1 : t - c;
    const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    camara(dt, fin);
    const zc = c ? mezcla(capas[c - 1].z, capas[c].z, Math.min(1, fr * (detalle ? 6 : 1))) : capas[0].z, desp = est.mover ? -zc : 0;
    const { dir, arriba } = ejes(), ojo = cam.obj.map((v, i) => v + cam.dist * dir[i]), vista = mirarA(ojo, cam.obj, arriba), proy = perspectiva(fov, w / h, cam.dist * 0.05, cam.dist * 5);
    const mmpx = (cam.dist * Math.tan(fov / 2) * 2) / h; ultimo = { vista, proy, desp };
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    const usar = p => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVista, false, vista); gl.uniformMatrix4fv(p.u.uProy, false, proy); if (p.u.uOjo) { gl.uniform3fv(p.u.uOjo, ojo); gl.uniform3fv(p.u.uCielo, est.cielo); gl.uniform3fv(p.u.uSuelo, est.suelo); gl.uniform3fv(p.u.uSol, est.sol); } };
    const cuadro = (tipo, C, e1, e2, col) => { gl.uniform1i(pL.u.uTipo, tipo); gl.uniform3fv(pL.u.uC, C); gl.uniform3fv(pL.u.uE1, e1); gl.uniform3fv(pL.u.uE2, e2); gl.uniform4fv(pL.u.uCol, col); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); usar(pL); gl.bindVertexArray(vaoL);
    if (est.piso) cuadro(1, [AN / 2 + 8, (G.y0 + G.y1) / 2, -60], [AN * 0.95, 0, 0], [0, (G.y1 - G.y0) * 0.62, 0], [0.06, 0.16, 0.36, est.piso]);
    gl.depthMask(true); gl.disable(gl.BLEND);
    // sólidos
    const mod = (tr, a = 0) => { const co = Math.cos(a), si = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, co, si, 0, 0, -si, co, 0, ...tr, 1]); };
    const pieza = (g, tr, a) => { if (!g.n) return; gl.uniformMatrix4fv(pS.u.uMod, false, mod(tr, a)); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n); };
    usar(pS); pieza(G.fijo, [0, 0, 0]); for (const r of [G.rodA, G.rodB]) pieza(r, [0, r.y, -RR], -desp / RR);
    // boquilla: en detalle sigue la línea; rápido, barre la capa
    const cuantos = hTodo[c + 1] - hTodo[c], kI = Math.round(cuantos * fr), I = info[c];
    let bx = AN / 2, bs = 45;
    if (!fin && I.x1 > I.x0) {
      if (detalle) { let n = kI; for (const r of capas[c].recorridos) { if (n < r.pts.length - 1) { [bx, bs] = r.pts[n]; break; } n -= r.pts.length - 1; } if (bs === 45) { const u = capas[c].recorridos.at(-1).pts.at(-1); [bx, bs] = u; } boq.x = bx; boq.s = bs; }
      else { const a = performance.now() / 260; bx = mezcla(I.x0, I.x1, 0.5 + 0.5 * Math.sin(a)); bs = I.s1 * (0.55 + 0.4 * Math.cos(a * 0.5)); }
    }
    const kb = detalle && !fin ? 1 : 1 - Math.exp(-(dt || 0.016) * 9); boq.x = mezcla(boq.x, bx, kb); boq.s = mezcla(boq.s, bs, kb);
    const yp = zc + desp, B = [boq.x, yp + P[1] * boq.s, P[2] * boq.s];
    const verCab = !(fin && est.maquina !== 'entera');
    if (verCab) pieza(G.cab, B); pieza(G.guia, [0, B[1], B[2]]); pieza(G.puente, [0, yp, 0]);
    usar(pC); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texPrim); gl.uniform1i(pC.u.uPrimera, 0); gl.uniform2fv(pC.u.uTam, tam);
    gl.uniform1f(pC.u.uDesp, desp); gl.uniform1f(pC.u.uActual, c + 0.5); gl.uniform1f(pC.u.uMmpx, mmpx); gl.uniform1f(pC.u.uSombra, est.sombra); gl.uniform3fv(pC.u.uCinta, hex(est.cinta)); gl.uniform3fv(pC.u.uMarca, hex(est.marca));
    gl.uniformMatrix4fv(pC.u.uMod, false, mod([0, 0, 0])); gl.bindVertexArray(G.cinta.vao); gl.drawArrays(gl.TRIANGLES, 0, G.cinta.n);
    // hilos: la piel de lo terminado y todos los de las últimas capas (lo de adentro no se ve)
    usar(pH); const u = pH.u; gl.bindTexture(gl.TEXTURE_2D, texMapa); gl.uniform1i(u.uMapa, 0); gl.uniform2fv(u.uTam, tam);
    gl.uniform3fv(u.uN, N); gl.uniform1f(u.uDesp, desp); gl.uniform1f(u.uActual, c); gl.uniform1i(u.uModo, modo); const lejos = Math.min(1, Math.max(0, (mmpx - 0.07) / 0.17)); gl.uniform1f(u.uEstira, 1 + 0.9 * lejos);
    gl.uniform1f(u.uLejos, 0.94 * lejos); gl.uniform1f(u.uCalor, fin ? 0 : est.calor); gl.uniform3fv(u.uFresco, est.fresco); gl.uniform1f(u.uBrillo, 0.10); gl.uniform1f(u.uAlfa, 1);
    gl.uniform3fv(u.uColTipo, new Float32Array([COLORES_TIPO.exterior, COLORES_TIPO.interior, COLORES_TIPO.relleno].flatMap(hex))); gl.uniform3fv(u.uColPieza, new Float32Array(COLORES_PIEZA.flatMap(hex))); gl.uniform3fv(u.uColMat, mat);
    gl.bindVertexArray(vaoH); const a0 = mmpx < 0.16 ? 0 : Math.max(0, c - 3); hilos(bPiel, 0, hPiel[a0]); hilos(bTodo, hTodo[a0], hTodo[c] + kI - hTodo[a0]);
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (est.fantasma && !fin) { gl.uniform1i(u.uModo, 2); gl.uniform3fv(u.uColMat, [0.55, 0.85, 1.5]); gl.uniform1f(u.uCalor, 0); gl.uniform1f(u.uAlfa, est.fantasma); gl.uniform1f(u.uEstira, Math.max(1, mmpx * 1.6)); hilos(bFant, fantDe[c + 1], fantDe[nc] - fantDe[c + 1]); }
    usar(pL); gl.bindVertexArray(vaoL);
    if (!fin) {
      if (!est.mover) cuadro(2, [AN / 2, yp + P[1] * 24, P[2] * 24], [AN / 2 + 4, 0, 0], P.map(v => v * 24), est === ESTILOS.noche ? [0.35, 0.62, 1, 0.34] : [0.05, 0.32, 0.8, 0.2]);
      gl.disable(gl.DEPTH_TEST); const { der, arriba: ar } = ejes(), R = est === ESTILOS.noche ? 40 : 17; cuadro(0, B, der.map(v => v * R), ar.map(v => v * R), [...est.fresco, est === ESTILOS.noche ? 0.85 : 0.5]);
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null);
  }

  function proyectar(p) {
    if (!ultimo) return null; const m = (A, v) => [0, 1, 2, 3].map(i => A[i] * v[0] + A[4 + i] * v[1] + A[8 + i] * v[2] + A[12 + i] * v[3]);
    const c = m(ultimo.proy, m(ultimo.vista, [p[0], p[1] + ultimo.desp, p[2], 1])); return { x: ((c[0] / c[3] + 1) / 2) * canvas.clientWidth, y: ((1 - c[1] / c[3]) / 2) * canvas.clientHeight, visible: c[3] > 0 };
  }
  // ratón como el programa: izquierdo mueve, derecho (o Mayús) gira, rueda acerca. Al tocar, la cámara queda libre
  let arr = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => { try { canvas.setPointerCapture(e.pointerId); } catch { /* */ } arr = { x: e.clientX, y: e.clientY, mover: (e.button !== 2) !== e.shiftKey }; });
  canvas.addEventListener('pointermove', e => {
    if (!arr) return; const dx = e.clientX - arr.x, dy = e.clientY - arr.y; arr.x = e.clientX; arr.y = e.clientY; if (dx || dy) libre = true;
    if (arr.mover) { const { arriba, der } = ejes(), k = (cam.dist * Math.tan(fov / 2) * 2) / canvas.clientHeight; cam.obj = cam.obj.map((v, i) => v - der[i] * dx * k + arriba[i] * dy * k); }
    else { cam.giro -= dx * 0.4; cam.elev = Math.max(-20, Math.min(89, cam.elev + dy * 0.4)); }
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { arr = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); libre = true; cam.dist = Math.min(4000, Math.max(25, cam.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });

  return {
    poner, dibujar, proyectar, cam,
    estilo: n => { est = ESTILOS[n]; meta = null; libre = false; armar(); },
    modo: m => { modo = { tipo: 0, plantilla: 1, material: 2 }[m] ?? 0; }, detalle: v => { detalle = v; },
    seguir: () => { libre = false; }, libre: () => libre, saltar: () => { meta = null; },
    acercar: () => { const c = Math.min(capas.length - 1, Math.floor(prog0)), I = info[c], y = est.mover ? 0 : capas[c].z; libre = true; Object.assign(cam, { obj: [(I.x0 + I.x1) / 2, y - 14, 9], dist: 190, giro: -30, elev: 33 }); },
  };
}
