// Maqueta (Ernesto, 2026-12-28): propuestas para la animación de la Fuse 1. No la usa el programa todavía.
// Mundo: el de la cámara (X, Y 0–165 mm, Z hacia arriba); en "máquina" todo baja con el pistón y la capa que se hace queda a ras de la mesa.
import { caja3, tramosEn } from '../app/fuseLote.js';

const LUZ = `
uniform vec3 uOjo, uCielo, uSuelo, uSol; uniform float uBrillo;
vec3 iluminar(vec3 c, vec3 n, vec3 p, float br) {
  vec3 v = normalize(uOjo - p), l = normalize(vec3(-0.55, -0.35, 0.95)), l2 = normalize(vec3(0.8, 0.5, 0.35));
  vec3 amb = mix(uSuelo, uCielo, n.z * 0.5 + 0.5);
  float d = max(dot(n, l), 0.0), d2 = max(dot(n, l2), 0.0), borde = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float s = pow(max(dot(n, normalize(l + v)), 0.0), 38.0);
  return c * (amb + uSol * d + uSol * 0.22 * d2) + uCielo * borde * 0.16 + uSol * s * br;
}`;
const VS_SOLIDO = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aCol;
uniform mat4 uVista, uProy, uMod; out vec3 vPos, vNor, vCol;
void main() { vec4 p = uMod * vec4(aPos, 1.0); vPos = p.xyz; vNor = mat3(uMod) * aNor; vCol = aCol; gl_Position = uProy * uVista * p; }`;
const FS_SOLIDO = `#version 300 es
precision highp float; in vec3 vPos, vNor, vCol; out vec4 color;
${LUZ}
void main() { color = vec4(iluminar(vCol, normalize(vNor), vPos, 0.35), 1.0); }`;
const VS_LUZ = `#version 300 es
layout(location=0) in vec2 aP; uniform mat4 uVista, uProy; uniform vec3 uC, uE1, uE2; out vec2 vP;
void main() { vP = aP; gl_Position = uProy * uVista * vec4(uC + uE1 * aP.x + uE2 * aP.y, 1.0); }`;
const FS_LUZ = `#version 300 es
precision highp float; in vec2 vP; uniform vec4 uCol; uniform int uTipo; out vec4 color;
void main() {
  float a;
  if (uTipo == 0) { float r = length(vP); a = pow(max(1.0 - r, 0.0), 2.6); }                          // halo
  else if (uTipo == 1) { vec2 d = smoothstep(vec2(1.0), vec2(0.45, 0.72), abs(vP)); a = d.x * d.y; }   // sombra en el piso
  else if (uTipo == 3) a = smoothstep(1.0, 0.0, abs(vP.x));     // rayo
  else a = pow(max(1.0 - length(vP), 0.0), 2.0);                // punto del láser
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

export const COLORES = [[0.16, 0.42, 0.85], [0.93, 0.52, 0.16], [0.2, 0.66, 0.42], [0.78, 0.25, 0.4]];
const CAPA = 0.11, NYLON = [0.44, 0.46, 0.5], POLVO = [0.66, 0.68, 0.72], FRESCO = [1.0, 0.42, 0.1];
export const ESTILOS = {
  estudio: { marcha: false, polvo: 0, vidrio: true, fantasma: 0.1, plano: true },
  maquina: { marcha: true, polvo: 0.5, vidrio: false, fantasma: 0, plano: false },
  polvo: { marcha: false, polvo: 1, vidrio: false, fantasma: 0, plano: false },
};
const VS_PIEZA = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;
uniform mat4 uVista, uProy; uniform float uSube; out vec3 vPos, vNor; out float vZ;
void main() { vZ = aPos.z; vec3 p = aPos + vec3(0.0, 0.0, uSube); vPos = p; vNor = aNor; gl_Position = uProy * uVista * vec4(p, 1.0); }`;
const FS_PIEZA = `#version 300 es
precision highp float; in vec3 vPos, vNor; in float vZ; out vec4 color;
uniform float uZc, uCalor, uAlfa; uniform vec3 uCol, uFresco;
${LUZ}
void main() {
  if (uAlfa > 0.99 && vZ > uZc) discard;
  vec3 v = normalize(uOjo - vPos), n = normalize(vNor); if (dot(n, v) < 0.0) n = -n;
  vec3 c = iluminar(uCol, n, vPos, 0.18);
  if (uAlfa < 0.99) { if (vZ < uZc) discard; float b = pow(1.0 - abs(dot(n, v)), 1.6), a = uAlfa * (0.5 + 2.2 * b); color = vec4(uCol * a, a); return; }
  c = mix(c, uFresco, uCalor * exp(-(uZc - vZ) / 2.6) * 0.85);
  color = vec4(c, 1.0);
}`;
// caras planas de la cámara: polvo, corte de la pieza, vidrio
const VS_PLANO = `#version 300 es
layout(location=0) in vec2 aP; uniform mat4 uVista, uProy; uniform vec3 uC, uE1, uE2; out vec3 vPos;
void main() { vPos = uC + uE1 * aP.x + uE2 * aP.y; gl_Position = uProy * uVista * vec4(vPos, 1.0); }`;
const FS_PLANO = `#version 300 es
precision highp float; in vec3 vPos; out vec4 color;
uniform int uTipo; uniform vec3 uNor, uCol, uFresco; uniform float uAlfa, uFin, uAlto, uSube, uFila, uBarre, uMmpx;
${LUZ}
float azar(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float nube(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(azar(i), azar(i + vec3(1,0,0)), f.x), mix(azar(i + vec3(0,1,0)), azar(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(azar(i + vec3(0,0,1)), azar(i + vec3(1,0,1)), f.x), mix(azar(i + vec3(0,1,1)), azar(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 q = vPos - vec3(0.0, 0.0, uSube);
  if (uTipo == 0) {                         // polvo: grano fino, y al terminar se deshace de arriba hacia abajo
    float g = nube(q * 0.09) * 0.6 + nube(q * 0.35) * 0.4, corte = q.z / max(uAlto, 1.0) * 0.72 + g * 0.5;
    float lim = 1.25 * (1.0 - uFin); if (uFin > 0.0 && corte > lim) discard;
    float fino = nube(q * 1.6) * (1.0 - smoothstep(0.3, 1.2, uMmpx));
    vec3 c = iluminar(uCol * (0.93 + 0.10 * g + 0.08 * fino), uNor, vPos, 0.0);
    if (uFin > 0.0) c = mix(c, c * 0.72, smoothstep(0.05, 0.0, lim - corte));
    if (uNor.z < 0.5) c *= 1.0 - 0.05 * step(0.9, fract(q.z / 10.0));
    color = vec4(c, 1.0) * uAlfa;
  } else if (uTipo == 1) {                  // corte: lo que ya pasó el láser queda sinterizado y se enfría
    bool todo = uFila > 1e5; float hecho = todo ? 1.0 : smoothstep(0.25, -0.25, vPos.y - uFila), calor = todo ? uBarre : exp(-max(uFila - vPos.y, 0.0) / 7.0) * uBarre;
    vec3 c = mix(iluminar(uCol, vec3(0.0, 0.0, 1.0), vPos, 0.0) * 0.82, uFresco, 0.06 + 0.9 * calor);
    c *= 1.0 - 0.16 * abs(fract(vPos.y / 1.2) - 0.5) * 2.0 * (1.0 - smoothstep(0.12, 0.45, uMmpx));
    color = vec4(c, 1.0) * mix(0.14, 1.0, hecho);
  } else color = vec4(uCol, 1.0) * uAlfa;
}`;
const VS_GRANO = `#version 300 es
layout(location=0) in vec4 aG; uniform mat4 uVista, uProy; uniform float uFin, uAlto, uPx; out float vA;
void main() {
  float k = (aG.z / uAlto) * 0.72 + 0.25, sale = 1.0 - k / 1.25, t = (uFin - sale) * 4.0;   // sale cuando el polvo llega a su altura
  vec2 lado = aG.xy - 82.5; vec3 p = vec3(aG.xy + normalize(lado + 0.01) * t * (14.0 + 26.0 * aG.w), aG.z + 12.0 * t * aG.w - 130.0 * t * t);
  vA = t < 0.0 || p.z < 0.0 ? 0.0 : 1.0; gl_Position = uProy * uVista * vec4(p, 1.0); gl_PointSize = vA * max(1.5, uPx * (0.9 + 1.3 * aG.w) / gl_Position.w);
}`;
const FS_GRANO = `#version 300 es
precision highp float; in float vA; uniform vec3 uCol; out vec4 color;
void main() { if (vA < 0.5 || length(gl_PointCoord - 0.5) > 0.5) discard; color = vec4(uCol * (1.05 - 0.4 * gl_PointCoord.y), 1.0); }`;

// normales suaves, sin redondear los cantos (más de unos 50° entre caras)
function suavizar(tri) {
  const n = tri.length / 3, nor = new Float32Array(tri.length), cara = new Float32Array(tri.length), id = new Int32Array(n), mapa = new Map(), suma = [];
  for (let i = 0; i < tri.length; i += 9) {
    const f = cruz([tri[i + 3] - tri[i], tri[i + 4] - tri[i + 1], tri[i + 5] - tri[i + 2]], [tri[i + 6] - tri[i], tri[i + 7] - tri[i + 1], tri[i + 8] - tri[i + 2]]);
    for (let k = 0; k < 9; k += 3) {
      const q = i + k, c = Math.round(tri[q] * 50) + '_' + Math.round(tri[q + 1] * 50) + '_' + Math.round(tri[q + 2] * 50); let j = mapa.get(c); if (j === undefined) { j = suma.length; mapa.set(c, j); suma.push([0, 0, 0]); }
      id[q / 3] = j; for (let a = 0; a < 3; a++) { suma[j][a] += f[a]; cara[q + a] = f[a]; }
    }
  }
  const S = suma.map(unit);
  for (let i = 0; i < n; i++) { const f = unit([cara[3 * i], cara[3 * i + 1], cara[3 * i + 2]]), s = S[id[i]], r = punto(f, s) > 0.62 ? s : f; nor.set(r, 3 * i); }
  return nor;
}

export function crearVistaFuse(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, stencil: true }); if (!gl) throw new Error('Este navegador no puede mostrar 3D (falta WebGL2).');
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  };
  const pP = prog(VS_PIEZA, FS_PIEZA), pS = prog(VS_SOLIDO, FS_SOLIDO), pC = prog(VS_PLANO, FS_PLANO), pL = prog(VS_LUZ, FS_LUZ), pG = prog(VS_GRANO, FS_GRANO);
  const X = 165, Y = 165, Z = 300, AZUL = [0, 0.267, 0.67], METAL = [0.83, 0.855, 0.89], OSC = [0.2, 0.225, 0.27];
  const vaoC = gl.createVertexArray(); gl.bindVertexArray(vaoC); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const vaoG = gl.createVertexArray(), bG = gl.createBuffer(), NG = 5000;
  const subir = m => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.V), gl.STATIC_DRAW); for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); } return { vao, n: m.V.length / 9 }; };
  // máquina: mesa con el hueco de la cámara, paredes por dentro (solo se ven las del fondo), pistón, rodillo y láser
  const cx = X / 2, cy = Y / 2, LENTE = Z + 128;
  const mesa = malla(); for (const [c, h] of [[[-27, cy, Z - 6], [27, cy + 16, 6]], [[X + 27, cy, Z - 6], [27, cy + 16, 6]], [[cx, -8, Z - 6], [cx, 8, 6]], [[cx, Y + 8, Z - 6], [cx, 8, 6]]]) mesa.caja(c, h, METAL);
  for (const y of [-9, Y + 9]) mesa.caja([cx, y, Z + 3], [cx + 52, 2.4, 3], OSC);
  for (const x of [-46, X + 46]) mesa.caja([x, Y + 9, Z + 74], [6, 6, 74], METAL);
  mesa.caja([cx, Y + 9, Z + 146], [cx + 52, 7, 8], AZUL); mesa.caja([cx, cy + 30, Z + 146], [26, 58, 17], AZUL); mesa.caja([cx, cy + 30, Z + 163.6], [18, 48, 0.8], [0.93, 0.95, 0.98]);
  mesa.torno([cx, cy, Z + 130], [0, 0, -1], [[0, 0], [15, 0], [15, 5], [11, 5], [11, 2], [0, 2]], OSC);
  const muro = malla(); { const a = [0.27, 0.31, 0.37]; const Q = (P, n) => { for (const i of [0, 1, 2, 0, 2, 3]) muro.V.push(...P[i], ...n, ...a); }; const b = -4, t = Z - 0.2; Q([[0, 0, b], [0, Y, b], [0, Y, t], [0, 0, t]], [1, 0, 0]); Q([[X, Y, b], [X, 0, b], [X, 0, t], [X, Y, t]], [-1, 0, 0]); Q([[X, 0, b], [0, 0, b], [0, 0, t], [X, 0, t]], [0, 1, 0]); Q([[0, Y, b], [X, Y, b], [X, Y, t], [0, Y, t]], [0, -1, 0]); }
  const esq = malla(); for (const x of [0, X]) for (const y of [0, Y]) esq.caja([x, y, Z / 2 - 2], [1.6, 1.6, Z / 2 - 4], METAL); for (const s of [0, X]) esq.caja([s, cy, -4], [1.6, cy, 1.6], METAL); for (const s of [0, Y]) esq.caja([cx, s, -4], [cx, 1.6, 1.6], METAL);
  const piston = malla(); piston.caja([cx, cy, -4], [cx - 1, cy - 1, 4], METAL); piston.caja([cx, cy, -9], [cx - 6, cy - 6, 1], OSC);
  const rodillo = malla(); rodillo.torno([0, -2, 9.2], [0, 1, 0], [[0, 0], [8.6, 0], [8.6, Y + 4], [0, Y + 4]], [0.9, 0.915, 0.94]); for (let k = 0; k < 3; k++) { const a = k * 2.094; rodillo.caja([8.5 * Math.cos(a), cy, 9.2 + 8.5 * Math.sin(a)], [0.5, cy, 0.5], [0.62, 0.66, 0.72]); }
  const carro = malla(); for (const y of [-9, Y + 9]) carro.caja([0, y, 12], [13, 5, 9], AZUL); carro.caja([0, cy, 24], [6, cy + 14, 3], AZUL);
  const base = malla(); base.caja([cx, cy, -5], [cx + 9, cy + 9, 5], METAL); base.caja([cx, cy, -5], [cx + 9.6, cy + 9.6, 1.4], AZUL);
  const marco = malla(); for (const x of [0, X]) for (const y of [0, Y]) marco.caja([x, y, Z / 2], [0.7, 0.7, Z / 2], [0.55, 0.66, 0.83]); for (const s of [0, X]) marco.caja([s, cy, Z], [0.7, cy, 0.7], [0.55, 0.66, 0.83]); for (const s of [0, Y]) marco.caja([cx, s, Z], [cx, 0.7, 0.7], [0.55, 0.66, 0.83]);
  const regla = malla(); for (let z = 0; z <= Z; z += 10) regla.caja([-1.4 - (z % 50 ? 2 : 4), -1.4, z], [z % 50 ? 2 : 4, 0.35, 0.35], [0.4, 0.5, 0.66]);
  const G = Object.fromEntries(Object.entries({ mesa, muro, esq, piston, rodillo, carro, base, marco, regla }).map(([k, m]) => [k, subir(m)]));

  let piezas = [], alto = 100, nc = 1, ST = ESTILOS.maquina, detalle = false, modo = 'paciente', fin = 0, reloj = 0;
  // cada pieza: triángulos en su lugar + triángulos repartidos por altura, para cortar una capa sin recorrerlos todos
  function poner(lista) {
    piezas = lista.map(p => {
      const nt = p.mundo.length / 9, zm = new Float32Array(nt); for (let i = 0; i < nt; i++) zm[i] = Math.min(p.mundo[9 * i + 2], p.mundo[9 * i + 5], p.mundo[9 * i + 8]);
      const ord = Uint32Array.from({ length: nt }, (_, i) => i).sort((a, b) => zm[a] - zm[b]), M = new Float32Array(p.mundo.length); ord.forEach((o, i) => M.set(p.mundo.subarray(9 * o, 9 * o + 9), 9 * i)); p = { ...p, mundo: M };
      const hasta = new Uint32Array(310); { let q = 0; for (let z = 0; z < 310; z++) { while (q < nt && zm[ord[q]] <= z) q++; hasta[z] = q; } }
      const nor = suavizar(M), vert = new Map(), idx = new Uint32Array(nt * 3), D = []; for (let i = 0; i < nt * 3; i++) { const a = 3 * i, c = `${M[a]},${M[a + 1]},${M[a + 2]},${nor[a].toFixed(2)},${nor[a + 1].toFixed(2)},${nor[a + 2].toFixed(2)}`; let v = vert.get(c); if (v === undefined) { v = D.length / 6; vert.set(c, v); D.push(M[a], M[a + 1], M[a + 2], nor[a], nor[a + 1], nor[a + 2]); } idx[i] = v; }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.STATIC_DRAW); for (const k of [0, 1]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 24, k * 12); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null);
      const cajon = Array.from({ length: 152 }, () => []); for (let i = 0; i < p.mundo.length; i += 9) { const a = Math.min(p.mundo[i + 2], p.mundo[i + 5], p.mundo[i + 8]), b = Math.max(p.mundo[i + 2], p.mundo[i + 5], p.mundo[i + 8]); for (let k = Math.max(0, Math.floor(a / 2)); k <= Math.min(151, Math.floor((b + 0.01) / 2)); k++) cajon[k].push(i); }
      return { ...p, vao, n: nt, hasta, cajon };
    });
    alto = Math.max(...piezas.map(p => p.caja[1][2])) + 5; nc = Math.ceil(alto / CAPA);
    const g = new Float32Array(NG * 4); for (let i = 0; i < NG; i++) { const c = Math.random() * 4 | 0, u = Math.random() * X; g.set([c === 0 ? 0 : c === 1 ? X : u, c === 2 ? 0 : c === 3 ? Y : c < 2 ? u : 0, Math.random() * alto, Math.random()], i * 4); }
    gl.bindVertexArray(vaoG); gl.bindBuffer(gl.ARRAY_BUFFER, bG); gl.bufferData(gl.ARRAY_BUFFER, g, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    return { alto, nc };
  }
  function tramos(p, z) {
    if (z < p.caja[0][2] || z > p.caja[1][2]) return []; const L = p.cajon[Math.min(151, Math.max(0, Math.floor(z / 2)))], T = new Float32Array(L.length * 9);
    L.forEach((i, k) => T.set(p.mundo.subarray(i, i + 9), k * 9)); return tramosEn(T, z);
  }
  // camino del láser en una capa: fila por fila, pieza por pieza
  let ruta = null, rutaDe = -1;
  function camino(c) {
    if (rutaDe === c) return ruta; const z = (c + 0.5) * CAPA, R = []; let s = 0; rutaDe = c;
    piezas.forEach((p, pi) => {
      const T = tramos(p, z), filas = new Map();
      for (let i = 0; i < T.length; i += 4) { let [x1, y1, x2, y2] = T.slice(i, i + 4); if (y1 > y2) [x1, y1, x2, y2] = [x2, y2, x1, y1]; for (let f = Math.ceil(y1 / 1.2 - 0.5); (f + 0.5) * 1.2 < y2; f++) { if (!filas.has(f)) filas.set(f, []); filas.get(f).push(x1 + ((f + 0.5) * 1.2 - y1) / (y2 - y1) * (x2 - x1)); } }
      [...filas.keys()].sort((a, b) => a - b).forEach(f => { const xs = filas.get(f).sort((a, b) => a - b), y = (f + 0.5) * 1.2; for (let i = 0; i + 1 < xs.length; i += 2) { const [a, b] = f % 2 ? [xs[i + 1], xs[i]] : [xs[i], xs[i + 1]]; R.push({ pi, y, a, b, s0: s }); s += Math.abs(b - a) + 1.2; } });
    });
    return (ruta = { R, total: s });
  }

  const fov = (28 * Math.PI) / 180, cam = { giro: -35, elev: 26, dist: 1100, obj: [cx, cy, 150] }; let camModo = 'auto', salta = true, foco = [cx, cy], ultimo = null;
  const ejes = (c = cam) => { const g = (c.giro * Math.PI) / 180, e = (c.elev * Math.PI) / 180, dir = [Math.cos(e) * Math.sin(g), -Math.cos(e) * Math.cos(g), Math.sin(e)], arriba = [-Math.sin(e) * Math.sin(g), Math.sin(e) * Math.cos(g), Math.cos(e)]; return { dir, arriba, der: cruz(arriba, dir) }; };
  function cabe(c, giro, elev) {
    const { dir, arriba, der } = ejes({ giro, elev }), obj = [(c[0] + c[3]) / 2, (c[1] + c[4]) / 2, (c[2] + c[5]) / 2], ty = Math.tan(fov / 2) * 0.8, tx = Math.tan(fov / 2) * (canvas.clientWidth / Math.max(1, canvas.clientHeight)) * 0.9; let d = 0;
    for (const x of [c[0], c[3]]) for (const y of [c[1], c[4]]) for (const z of [c[2], c[5]]) { const v = [x - obj[0], y - obj[1], z - obj[2]], pr = punto(v, dir); d = Math.max(d, pr + Math.abs(punto(v, der)) / tx, pr + Math.abs(punto(v, arriba)) / ty); }
    return { obj: obj.map((v, i) => v - arriba[i] * d * 0.02), dist: d, giro, elev };
  }
  const mezcla = (a, b, k) => a + (b - a) * k, quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function moverCamara(dt, termino, arribaZ) {
    if (camModo === 'libre') return; const M = ST.marcha;
    const m = camModo === 'cerca' ? { obj: [foco[0], foco[1], arribaZ + 6], dist: 300, giro: -30, elev: 40 }
      : camModo === 'auto' && M && !termino ? cabe([-40, -12, Z - 170, X + 40, Y + 12, Z + 150], -34, 27) : cabe(M && camModo === 'todo' ? [-50, -16, -8, X + 50, Y + 16, Z + 160] : M ? [-14, -12, -12, X + 14, Y + 12, Z + 6] : [-6, -6, -10, X + 6, Y + 6, ST.vidrio ? Z : alto + 8], M ? -38 : -35, M ? 17 : 24);
    const k = salta || quieto ? 1 : 1 - Math.exp(-dt * 2.6); salta = false;
    cam.dist = mezcla(cam.dist, m.dist, k); cam.giro = mezcla(cam.giro, m.giro, k); cam.elev = mezcla(cam.elev, m.elev, k); cam.obj = cam.obj.map((v, i) => mezcla(v, m.obj[i], k));
  }

  function dibujar(t, dt) {
    reloj += dt; const termino = t >= nc, zc = Math.min(t, nc) * CAPA, c = Math.min(nc - 1, Math.floor(t)), fr = t - Math.floor(t);
    fin = termino ? Math.min(1, fin + dt / (quieto ? 0.01 : ST.marcha ? 2 : 3.4)) : 0;
    const sube = ST.marcha ? Z - (detalle && !termino ? (c + Math.min(1, fr * 6)) * CAPA : zc) : 0, zt = zc + sube;
    // láser: siguiéndolo, va por la línea que se está sinterizando; en el resumen recorre las piezas de la capa
    let L = null, filaDe = null;
    if (!termino) {
      const r = camino(c), a = detalle ? Math.min(1, Math.max(0, (fr - 0.26) / 0.74)) : (reloj * 0.55) % 1, d = a * r.total;
      if (r.R.length && (!detalle || fr > 0.26)) { let lo = 0, hi = r.R.length; while (hi - lo > 1) { const x = (lo + hi) >> 1; if (r.R[x].s0 <= d) lo = x; else hi = x; } const q = r.R[lo], f = Math.min(1, (d - q.s0) / (Math.abs(q.b - q.a) || 1)); L = { x: mezcla(q.a, q.b, f), y: q.y, pi: q.pi }; }
      if (detalle) { filaDe = { pi: L ? L.pi : -1, y: L ? L.y : -1e4 }; if (L) { const b = piezas[L.pi].caja; foco = [mezcla(foco[0], (b[0][0] + b[1][0]) / 2, Math.min(1, dt * 2)), mezcla(foco[1], (b[0][1] + b[1][1]) / 2, Math.min(1, dt * 2))]; } }
    }
    moverCamara(dt, termino, zt);
    const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { dir, arriba, der } = ejes(), ojo = cam.obj.map((v, i) => v + cam.dist * dir[i]), vista = mirarA(ojo, cam.obj, arriba), proy = perspectiva(fov, w / h, cam.dist * 0.05, cam.dist * 4 + 800), mmpx = (cam.dist * Math.tan(fov / 2) * 2) / h; ultimo = { vista, proy, sube };
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const usar = p => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVista, false, vista); gl.uniformMatrix4fv(p.u.uProy, false, proy); if (p.u.uOjo) { gl.uniform3fv(p.u.uOjo, ojo); gl.uniform3f(p.u.uCielo, 0.5, 0.54, 0.6); gl.uniform3f(p.u.uSuelo, 0.28, 0.29, 0.34); gl.uniform3f(p.u.uSol, 0.62, 0.59, 0.55); } };
    const luz = (tipo, C, e1, e2, col) => { gl.uniform1i(pL.u.uTipo, tipo); gl.uniform3fv(pL.u.uC, C); gl.uniform3fv(pL.u.uE1, e1); gl.uniform3fv(pL.u.uE2, e2); gl.uniform4fv(pL.u.uCol, col); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], solido = (g, tr = [0, 0, 0], giro = 0) => { const M = [...ident, ...tr, 1]; if (giro) { const co = Math.cos(giro), si = Math.sin(giro), z0 = 9.2; M[0] = co; M[2] = -si; M[8] = si; M[10] = co; M[12] += -si * z0; M[14] += z0 - co * z0; } gl.uniformMatrix4fv(pS.u.uMod, false, new Float32Array(M)); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.n); };
    gl.enable(gl.BLEND); gl.depthMask(false); usar(pL); gl.bindVertexArray(vaoC); luz(1, [cx + 10, cy, -14], [ST.marcha ? 165 : 135, 0, 0], [0, 125, 0], [0.06, 0.16, 0.36, 0.3]); gl.depthMask(true); gl.disable(gl.BLEND);

    usar(pS); let rx = 0;
    if (ST.marcha) {
      gl.enable(gl.CULL_FACE); solido(G.muro); gl.disable(gl.CULL_FACE); solido(G.mesa); solido(G.esq); solido(G.piston, [0, 0, sube]);
      if (termino) rx = -34; else if (detalle) { const a = Math.min(1, fr / 0.24), s = a * a * (3 - 2 * a); rx = mezcla(-34, X + 34, c % 2 ? 1 - s : s); } else rx = cx + (cx + 34) * Math.sin(reloj * 2.1);
      solido(G.carro, [rx, 0, Z]); solido(G.rodillo, [rx, 0, Z], rx / 8.6);
    } else { solido(G.base); if (ST.vidrio) { solido(G.marco); solido(G.regla); } }

    // piezas hasta la capa actual
    usar(pP); gl.uniform1f(pP.u.uSube, sube); gl.uniform1f(pP.u.uZc, termino ? 1e6 : zc); gl.uniform3fv(pP.u.uFresco, FRESCO); gl.uniform1f(pP.u.uCalor, termino ? 0 : detalle ? 0.35 : 1);
    const color = p => modo === 'nylon' ? NYLON : p.color, U = pP.u;
    gl.uniform1f(U.uAlfa, 1); const encima = ojo[2] > zt;
    const hechas = () => { for (const p of piezas) { const n = termino ? p.n : p.hasta[Math.min(309, Math.ceil(zc))]; if (!n) continue; gl.uniform3fv(U.uCol, color(p)); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, n * 3, gl.UNSIGNED_INT, 0); } };
    hechas();
    if (!termino && encima) {   // dónde corta la capa a las piezas: la mirada cruza un número impar de caras
      gl.enable(gl.STENCIL_TEST); gl.colorMask(false, false, false, false); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.stencilFunc(gl.ALWAYS, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT); hechas();
      gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST);
    }
    // polvo alrededor
    usar(pC); gl.bindVertexArray(vaoC); const u = pC.u; gl.uniform1f(u.uMmpx, mmpx); gl.uniform1f(u.uSube, sube); gl.uniform1f(u.uAlto, alto); gl.uniform3fv(u.uFresco, FRESCO);
    const cara = (tipo, C, e1, e2, n, col, alfa) => { gl.uniform1i(u.uTipo, tipo); gl.uniform3fv(u.uC, C); gl.uniform3fv(u.uE1, e1); gl.uniform3fv(u.uE2, e2); gl.uniform3fv(u.uNor, n); gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uAlfa, alfa); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    gl.enable(gl.BLEND);
    if (ST.polvo && fin < 1 && zc > 0) {
      const lleno = ST.polvo > 0.9, zm = sube + zc / 2, a = ST.polvo; gl.uniform1f(u.uFin, fin); gl.depthMask(lleno);
      for (const [C, e, n] of [[[0.3, cy, zm], [0, cy, 0], [-1, 0, 0]], [[X - 0.3, cy, zm], [0, cy, 0], [1, 0, 0]], [[cx, 0.3, zm], [cx, 0, 0], [0, -1, 0]], [[cx, Y - 0.3, zm], [cx, 0, 0], [0, 1, 0]]]) if (lleno || n[0] * (ojo[0] - C[0]) + n[1] * (ojo[1] - C[1]) > 0) cara(0, C, e, [0, 0, zc / 2], n, POLVO, a);
      cara(0, [cx, cy, zt], [cx - 0.3, 0, 0], [0, cy - 0.3, 0], [0, 0, 1], POLVO.map(v => v * 1.08), lleno ? 1 : 0.95); gl.depthMask(true);
    }
    if (ST.plano && !termino) { gl.depthMask(false); cara(2, [cx, cy, zt], [cx, 0, 0], [0, cy, 0], [0, 0, 1], [0.35, 0.6, 1], 0.16); gl.depthMask(true); }
    if (!termino && encima) {
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.NOTEQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.depthMask(false);
      piezas.forEach((p, i) => { const [a, b] = p.caja; if (zc < a[2] || zc > b[2]) return; gl.uniform1f(u.uFila, !filaDe || i < filaDe.pi ? 1e6 : i > filaDe.pi ? -1e4 : filaDe.y); gl.uniform1f(u.uBarre, filaDe && i < filaDe.pi ? 0.05 : 1); cara(1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zt + 0.12], [(b[0] - a[0]) / 2 + 1, 0, 0], [0, (b[1] - a[1]) / 2 + 1, 0], [0, 0, 1], color(p), 1); });
      gl.disable(gl.STENCIL_TEST); gl.depthMask(true);
    }
    if (ST.fantasma && !termino) { gl.depthMask(false); usar(pP); gl.uniform1f(U.uAlfa, ST.fantasma); for (const p of piezas) { const a = zc < 1 ? 0 : p.hasta[Math.floor(zc) - 1]; gl.uniform3fv(U.uCol, color(p)); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, (p.n - a) * 3, gl.UNSIGNED_INT, a * 12); } gl.depthMask(true); }
    if (ST.polvo > 0.9 && fin > 0 && fin < 1) { usar(pG); gl.uniform1f(pG.u.uFin, fin); gl.uniform1f(pG.u.uAlto, alto); gl.uniform1f(pG.u.uPx, h / (2 * Math.tan(fov / 2))); gl.uniform3f(pG.u.uCol, 0.6, 0.62, 0.66); gl.bindVertexArray(vaoG); gl.drawArrays(gl.POINTS, 0, NG); }
    if (L) {   // rayo y punto del láser
      usar(pL); gl.bindVertexArray(vaoC); const S = [L.x, L.y, zt + 0.3]; gl.depthMask(false);
      const O = ST.marcha ? [cx, cy, LENTE] : [cx, cy, zt + 260], v = O.map((q, i) => q - S[i]), l = unit(cruz(v, ojo.map((q, i) => q - S[i]))), g = Math.max(0.35, mmpx * 1.1), me = O.map((q, i) => (q + S[i]) / 2), hv = v.map(q => q / 2);
      if (ST.marcha) { luz(3, me, l.map(q => q * g * 4), hv, [1, 0.35, 0.12, 0.22]); luz(3, me, l.map(q => q * g), hv, [1, 0.3, 0.1, 0.95]); }
      gl.disable(gl.DEPTH_TEST); if (encima) { luz(4, S, der.map(q => q * 9), arriba.map(q => q * 9), [1, 0.5, 0.15, 0.8]); luz(4, S, der.map(q => q * 2.6), arriba.map(q => q * 2.6), [1, 0.95, 0.8, 1]); } gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  function proyectar(p) { if (!ultimo) return null; const m = (A, v) => [0, 1, 2, 3].map(i => A[i] * v[0] + A[4 + i] * v[1] + A[8 + i] * v[2] + A[12 + i] * v[3]), c = m(ultimo.proy, m(ultimo.vista, [p[0], p[1], p[2] + ultimo.sube, 1])); return { x: ((c[0] / c[3] + 1) / 2) * canvas.clientWidth, y: ((1 - c[1] / c[3]) / 2) * canvas.clientHeight }; }
  let arr = null; canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => { try { canvas.setPointerCapture(e.pointerId); } catch { /* sin captura */ } arr = { x: e.clientX, y: e.clientY, mover: (e.button !== 2) !== e.shiftKey }; });
  canvas.addEventListener('pointermove', e => { if (!arr) return; const dx = e.clientX - arr.x, dy = e.clientY - arr.y; arr.x = e.clientX; arr.y = e.clientY; if (dx || dy) camModo = 'libre'; if (arr.mover) { const { arriba, der } = ejes(), k = (cam.dist * Math.tan(fov / 2) * 2) / canvas.clientHeight; cam.obj = cam.obj.map((v, i) => v - der[i] * dx * k + arriba[i] * dy * k); } else { cam.giro -= dx * 0.4; cam.elev = Math.max(-80, Math.min(89, cam.elev + dy * 0.4)); } });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { arr = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); camModo = 'libre'; cam.dist = Math.min(4000, Math.max(40, cam.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
  new ResizeObserver(() => { if (camModo !== 'libre') salta = true; }).observe(canvas);
  return { poner, dibujar, proyectar, tramos: (i, z) => tramos(piezas[i], z), estilo: n => { ST = ESTILOS[n]; salta = true; fin = 0; }, modo: m => { modo = m; }, detalle: v => { detalle = v; }, camara: m => { camModo = m; } };
}

// ---- lo de hoy, copiado de app/fuse.js para comparar (allá no se exporta) ----
const MARGEN = 5, PARED = 6.1;
export function deCanto(tri) {
  const [a, b] = caja3(tri), d = [0, 1, 2].map(k => b[k] - a[k]);
  const orden = [0, 1, 2].sort((i, j) => d[i] - d[j]);   // del más corto al más largo
  const [ey, ex, ez] = orden, par = ((ey - ex + 3) % 3 === 1) ? 1 : -1;   // signo para que sea un giro (det = +1)
  const out = new Float32Array(tri.length);
  for (let i = 0; i < tri.length; i += 3) { out[i] = tri[i + ex] - a[ex]; out[i + 1] = par * (tri[i + ey] - a[ey]); out[i + 2] = tri[i + ez] - a[ez]; }
  if (par < 0) for (let i = 1; i < out.length; i += 3) out[i] += d[ey];
  // abajo: hacia qué lado de Y quedó la cara de abajo (0 = no se sabe: la pieza no venía acostada)
  return { tri: out, w: d[ex], p: d[ey], h: d[ez], abajo: ey === 2 ? -par : 0 };
}
export function acomodar(piezas, M, sep, techo) {
  const W = M.x - 2 * PARED + sep, D = M.y - 2 * PARED + sep, ZT = M.z - techo;
  let resto = [...piezas].sort((a, b) => b.h - a.h || b.w * b.p - a.w * a.p), z0 = MARGEN;
  const puestas = [];
  while (resto.length) {
    let libres = [{ x: 0, y: 0, w: W, d: D }], capa = [], alto = 0;
    for (const p of resto) {
      if (z0 + p.h > ZT) continue;
      let mejor = null;
      for (const giro of [0, 1]) {
        const w = (giro ? p.p : p.w) + sep, d = (giro ? p.w : p.p) + sep;
        for (const r of libres) if (w <= r.w + 1e-6 && d <= r.d + 1e-6) {
          const corto = Math.min(r.w - w, r.d - d), largo = Math.max(r.w - w, r.d - d);
          if (!mejor || corto < mejor.corto || (corto === mejor.corto && largo < mejor.largo)) mejor = { corto, largo, x: r.x, y: r.y, w, d, giro };
        }
      }
      if (!mejor) continue;
      capa.push({ ...p, x: PARED + mejor.x, y: PARED + mejor.y, z: z0, giro: mejor.giro }); alto = Math.max(alto, p.h);
      const u = { x: mejor.x, y: mejor.y, w: mejor.w, d: mejor.d }, nuevas = [];
      for (const r of libres) {
        if (u.x >= r.x + r.w || u.x + u.w <= r.x || u.y >= r.y + r.d || u.y + u.d <= r.y) { nuevas.push(r); continue; }
        if (u.x > r.x) nuevas.push({ x: r.x, y: r.y, w: u.x - r.x, d: r.d });
        if (u.x + u.w < r.x + r.w) nuevas.push({ x: u.x + u.w, y: r.y, w: r.x + r.w - u.x - u.w, d: r.d });
        if (u.y > r.y) nuevas.push({ x: r.x, y: r.y, w: r.w, d: u.y - r.y });
        if (u.y + u.d < r.y + r.d) nuevas.push({ x: r.x, y: u.y + u.d, w: r.w, d: r.y + r.d - u.y - u.d });
      }
      libres = nuevas.filter((r, i) => !nuevas.some((s, j) => j !== i && s.x <= r.x && s.y <= r.y && s.x + s.w >= r.x + r.w && s.y + s.d >= r.y + r.d && (j < i || s.w * s.d > r.w * r.d)));
    }
    if (!capa.length) break;
    puestas.push(...capa); const ids = new Set(capa.map(p => p.id)); resto = resto.filter(p => !ids.has(p.id));
    z0 += alto + sep;
  }
  return { puestas, fuera: resto };
}
export function mallaTri(tri, col) {
  const n = tri.length / 3, pos = new Float32Array(tri), nor = new Float32Array(tri.length), c = new Float32Array(tri.length), idx = new Uint32Array(n);
  for (let i = 0; i < tri.length; i += 9) {
    const ux = tri[i + 3] - tri[i], uy = tri[i + 4] - tri[i + 1], uz = tri[i + 5] - tri[i + 2], vx = tri[i + 6] - tri[i], vy = tri[i + 7] - tri[i + 1], vz = tri[i + 8] - tri[i + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (let k = 0; k < 9; k += 3) { nor[i + k] = nx; nor[i + k + 1] = ny; nor[i + k + 2] = nz; c[i + k] = col[0]; c[i + k + 1] = col[1]; c[i + k + 2] = col[2]; }
  }
  for (let i = 0; i < n; i++) idx[i] = i;
  return { pos, nor, col: c, idx };
}
export function cajaTri(x0, y0, z0, x1, y1, z1) {
  const P = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0], t = [];
  for (const F of [[[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]]) {
    const [a, b, c, d] = F.map(v => P(...v)); t.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  return t;
}
export function mallaCamara(M, altoLote) {
  const r = 0.8, aristas = [];
  for (const [x, y] of [[0, 0], [M.x, 0], [0, M.y], [M.x, M.y]]) aristas.push(...cajaTri(x - r, y - r, 0, x + r, y + r, M.z));
  for (const z of [0, M.z]) { aristas.push(...cajaTri(-r, -r, z - r, M.x + r, r, z + r), ...cajaTri(-r, M.y - r, z - r, M.x + r, M.y + r, z + r), ...cajaTri(-r, -r, z - r, r, M.y + r, z + r), ...cajaTri(M.x - r, -r, z - r, M.x + r, M.y + r, z + r)); }
  const lista = [mallaTri(new Float32Array(aristas), [0.0, 0.27, 0.67]), mallaTri(new Float32Array(cajaTri(0, 0, -3, M.x, M.y, 0)), [0.82, 0.83, 0.86])];
  if (altoLote > 0) lista.push({ ...mallaTri(new Float32Array(cajaTri(0.5, 0.5, 0, M.x - 0.5, M.y - 0.5, altoLote)), [0.86, 0.8, 0.68]), alfa: 0.16 });
  return lista;
}
export function juntar(lista) {
  const grupos = new Map();
  for (const m of lista) { if (!m || !m.idx.length) continue; const a = m.alfa ?? 1; if (!grupos.has(a)) grupos.set(a, []); grupos.get(a).push(m); }
  return [...grupos].map(([alfa, ms]) => {
    let nv = 0, ni = 0; for (const m of ms) { nv += m.pos.length; ni += m.idx.length; }
    const pos = new Float32Array(nv), nor = new Float32Array(nv), col = new Float32Array(nv), idx = new Uint32Array(ni);
    let o = 0, oi = 0;
    for (const m of ms) { pos.set(m.pos, o); nor.set(m.nor, o); col.set(m.col, o); const b = o / 3; for (let k = 0; k < m.idx.length; k++) idx[oi + k] = m.idx[k] + b; o += m.pos.length; oi += m.idx.length; }
    return { pos, nor, col, idx, alfa };
  });
}
