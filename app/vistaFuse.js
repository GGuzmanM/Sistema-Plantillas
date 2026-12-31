// Animación del lote de la Fuse ("Desempolvado", Ernesto, 2026-12-28): el bloque de polvo crece capa por capa, el láser dibuja
// arriba cada corte y, al terminar, el polvo se cae y descubre las plantillas. Solo muestra: acomodar piezas sigue en
// app/fuse.js con app/visor.js. Las otras dos propuestas quedaron en pruebas/maqueta_fuse_anim.html.
// Mundo: el de la cámara (X, Y 0–165 mm, Z hacia arriba). La capa se tapa con el truco de contar caras (stencil): donde la
// mirada cruza un número impar de caras de las piezas abiertas, ahí se ve el corte.
import { caja3, tramosEn } from './fuseLote.js';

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
  if (uTipo == 0) { vec2 d = smoothstep(vec2(1.0), vec2(0.45, 0.72), abs(vP)); a = d.x * d.y; }   // sombra en el piso
  else a = pow(max(1.0 - length(vP), 0.0), 2.0);                                                   // punto del láser
  color = vec4(uCol.rgb * uCol.a * a, uCol.a * a);
}`;

const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function mirarA(ojo, obj, arriba) {
  const f = unit(obj.map((v, i) => v - ojo[i])), s = unit(cruz(f, arriba)), u = cruz(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -punto(s, ojo), -punto(u, ojo), punto(f, ojo), 1]);
}
function perspectiva(fov, asp, n, l) { const f = 1 / Math.tan(fov / 2), k = 1 / (n - l); return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (l + n) * k, -1, 0, 0, 2 * l * n * k, 0]); }

const VS_PIEZA = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;
uniform mat4 uVista, uProy; out vec3 vPos, vNor; out float vZ;
void main() { vZ = aPos.z; vec3 p = aPos; vPos = p; vNor = aNor; gl_Position = uProy * uVista * vec4(p, 1.0); }`;
const FS_PIEZA = `#version 300 es
precision highp float; in vec3 vPos, vNor; in float vZ; out vec4 color;
uniform float uZc, uCalor; uniform vec3 uCol, uFresco;
${LUZ}
void main() {
  if (vZ > uZc) discard;
  vec3 v = normalize(uOjo - vPos), n = normalize(vNor); if (dot(n, v) < 0.0) n = -n;
  vec3 c = iluminar(uCol, n, vPos, 0.18);
  c = mix(c, uFresco, uCalor * exp(-(uZc - vZ) / 2.6) * 0.85);
  color = vec4(c, 1.0);
}`;
// caras planas: polvo y corte de la pieza
const VS_PLANO = `#version 300 es
layout(location=0) in vec2 aP; uniform mat4 uVista, uProy; uniform vec3 uC, uE1, uE2; out vec3 vPos;
void main() { vPos = uC + uE1 * aP.x + uE2 * aP.y; gl_Position = uProy * uVista * vec4(vPos, 1.0); }`;
const FS_PLANO = `#version 300 es
precision highp float; in vec3 vPos; out vec4 color;
uniform int uTipo; uniform vec3 uNor, uCol, uFresco; uniform float uAlfa, uFin, uAlto, uFila, uBarre, uMmpx;
${LUZ}
float azar(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float nube(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(azar(i), azar(i + vec3(1,0,0)), f.x), mix(azar(i + vec3(0,1,0)), azar(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(azar(i + vec3(0,0,1)), azar(i + vec3(1,0,1)), f.x), mix(azar(i + vec3(0,1,1)), azar(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
  vec3 q = vPos;
  if (uTipo == 0) {                         // polvo: grano fino, y al terminar se deshace de arriba hacia abajo
    float g = nube(q * 0.09) * 0.6 + nube(q * 0.35) * 0.4, corte = q.z / max(uAlto, 1.0) * 0.72 + g * 0.5;
    float lim = 1.25 * (1.0 - uFin); if (uFin > 0.0 && corte > lim) discard;
    float fino = nube(q * 1.6) * (1.0 - smoothstep(0.3, 1.2, uMmpx));
    vec3 c = iluminar(uCol * (0.93 + 0.10 * g + 0.08 * fino), uNor, vPos, 0.0);
    if (uFin > 0.0) c = mix(c, c * 0.72, smoothstep(0.05, 0.0, lim - corte));
    if (uNor.z < 0.5) c *= 1.0 - 0.05 * step(0.9, fract(q.z / 10.0));
    color = vec4(c, 1.0) * uAlfa;
  } else {                                  // corte: lo que ya pasó el láser queda sinterizado y se enfría
    bool todo = uFila > 1e5; float hecho = todo ? 1.0 : smoothstep(0.25, -0.25, vPos.y - uFila), calor = todo ? uBarre : exp(-max(uFila - vPos.y, 0.0) / 7.0) * uBarre;
    vec3 c = mix(iluminar(uCol, vec3(0.0, 0.0, 1.0), vPos, 0.0) * 0.82, uFresco, 0.06 + 0.9 * calor);
    c *= 1.0 - 0.16 * abs(fract(vPos.y / 1.2) - 0.5) * 2.0 * (1.0 - smoothstep(0.12, 0.45, uMmpx));
    color = vec4(c, 1.0) * mix(0.14, 1.0, hecho);
  }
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

const CAPA = 0.11, NYLON = [0.44, 0.46, 0.5], POLVO = [0.66, 0.68, 0.72], FRESCO = [1.0, 0.42, 0.1], METAL = [0.83, 0.855, 0.89], AZUL = [0, 0.267, 0.67];
const mezcla = (a, b, k) => a + (b - a) * k;

// Triángulos → puntos compartidos con normal suave (los cantos de más de unos 50° quedan marcados), ordenados de abajo hacia
// arriba para dibujar solo lo ya impreso. Con tablas de números: una plantilla tiene unos 130 mil triángulos.
function armar(tri) {
  const nt = tri.length / 9, cuantos = new Uint32Array(402), nivel = new Uint16Array(nt);
  for (let t = 0; t < nt; t++) { const z = Math.min(tri[9 * t + 2], tri[9 * t + 5], tri[9 * t + 8]); nivel[t] = Math.max(0, Math.min(400, Math.ceil(z))); cuantos[nivel[t] + 1]++; }
  for (let i = 1; i < 402; i++) cuantos[i] += cuantos[i - 1];
  const hasta = cuantos.slice(1), sitio = cuantos.slice(), M = new Float32Array(tri.length); for (let t = 0; t < nt; t++) M.set(tri.subarray(9 * t, 9 * t + 9), 9 * sitio[nivel[t]]++);
  let tam = 1; while (tam < nt * 2) tam *= 2; const tabla = new Int32Array(tam).fill(-1), id = new Uint32Array(nt * 3), pun = new Float32Array(nt * 9), sum = new Float32Array(nt * 9), car = new Float32Array(nt * 3); let n = 0;
  const R = v => Math.round(v * 200);
  for (let t = 0; t < nt; t++) {
    const o = 9 * t, f = cruz([M[o + 3] - M[o], M[o + 4] - M[o + 1], M[o + 5] - M[o + 2]], [M[o + 6] - M[o], M[o + 7] - M[o + 1], M[o + 8] - M[o + 2]]); car.set(unit(f), 3 * t);
    for (let k = 0; k < 3; k++) {
      const a = o + 3 * k, x = R(M[a]), y = R(M[a + 1]), z = R(M[a + 2]); let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (tam - 1), v;
      while ((v = tabla[h]) >= 0 && (R(pun[3 * v]) !== x || R(pun[3 * v + 1]) !== y || R(pun[3 * v + 2]) !== z)) h = (h + 1) & (tam - 1);
      if (v < 0) { v = tabla[h] = n++; pun[3 * v] = M[a]; pun[3 * v + 1] = M[a + 1]; pun[3 * v + 2] = M[a + 2]; }
      id[3 * t + k] = v; for (let c = 0; c < 3; c++) sum[3 * v + c] += f[c];
    }
  }
  const pos = new Float32Array((n + nt * 3) * 3), nor = new Float32Array((n + nt * 3) * 3); pos.set(pun.subarray(0, 3 * n)); for (let v = 0; v < n; v++) nor.set(unit([sum[3 * v], sum[3 * v + 1], sum[3 * v + 2]]), 3 * v);
  let total = n; for (let i = 0; i < nt * 3; i++) { const v = id[i], c = 3 * Math.floor(i / 3); if (car[c] * nor[3 * v] + car[c + 1] * nor[3 * v + 1] + car[c + 2] * nor[3 * v + 2] > 0.62) continue; pos.set(pun.subarray(3 * v, 3 * v + 3), 3 * total); nor.set(car.subarray(c, c + 3), 3 * total); id[i] = total++; }
  return { M, nt, hasta, idx: id, pos: pos.subarray(0, 3 * total), nor: nor.subarray(0, 3 * total) };
}

export function crearVistaFuse(canvas, X = 165, Y = 165) {
  const gl = canvas.getContext('webgl2', { antialias: true, stencil: true }); if (!gl) throw new Error('Este navegador no puede mostrar 3D (falta WebGL2). Use Chrome o Edge actualizados.');
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  };
  const pP = prog(VS_PIEZA, FS_PIEZA), pS = prog(VS_SOLIDO, FS_SOLIDO), pC = prog(VS_PLANO, FS_PLANO), pL = prog(VS_LUZ, FS_LUZ), pG = prog(VS_GRANO, FS_GRANO);
  const cx = X / 2, cy = Y / 2, NG = 5000, quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const buf = (d, tipo = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(tipo, b); gl.bufferData(tipo, d, gl.STATIC_DRAW); return b; }, attr = (i, n, paso = 0, o = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, paso, o); };
  const vaoC = gl.createVertexArray(); gl.bindVertexArray(vaoC); buf(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1])); attr(0, 2);
  const vaoG = gl.createVertexArray(); let bG = null;
  // bandeja donde se apoya el bloque
  const V = [], caja = (c, h, col) => { for (let e = 0; e < 3; e++) for (const s of [-1, 1]) { const a = (e + 1) % 3, b = (e + 2) % 3, n = [0, 0, 0]; n[e] = s; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const p = [...c]; p[e] += s * h[e]; p[a] += i * h[a]; p[b] += j * h[b]; V.push(...p, ...n, ...col); } } };
  caja([cx, cy, -5], [cx + 9, cy + 9, 5], METAL); caja([cx, cy, -5], [cx + 9.6, cy + 9.6, 1.4], AZUL);
  const vaoB = gl.createVertexArray(), nB = V.length / 9; gl.bindVertexArray(vaoB); buf(new Float32Array(V)); for (const i of [0, 1, 2]) attr(i, 3, 36, i * 12);

  // lista: { mundo, color, caja, texto } (texto = letras de una etiqueta: se ven, pero no cuentan como corte)
  let piezas = [], alto = 100, nc = 1, detalle = false, nylon = false, fin = 0, reloj = 0, suelto = false;
  function poner(lista) {
    for (const p of piezas) { gl.deleteVertexArray(p.vao); p.bufs.forEach(b => gl.deleteBuffer(b)); }
    piezas = lista.map(p => {
      const a = armar(p.mundo), vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bufs = [buf(a.pos)]; attr(0, 3); bufs.push(buf(a.nor)); attr(1, 3); bufs.push(buf(a.idx, gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null);
      // triángulos repartidos cada 2 mm de alto, para cortar una capa sin recorrerlos todos
      const cajon = Array.from({ length: 201 }, () => []); if (!p.texto) for (let i = 0; i < a.M.length; i += 9) { const z0 = Math.min(a.M[i + 2], a.M[i + 5], a.M[i + 8]), z1 = Math.max(a.M[i + 2], a.M[i + 5], a.M[i + 8]); for (let k = Math.max(0, Math.floor(z0 / 2)); k <= Math.min(200, Math.floor((z1 + 0.01) / 2)); k++) cajon[k].push(i); }
      return { ...p, mundo: a.M, vao, bufs, n: a.nt, hasta: a.hasta, cajon, caja: p.caja ?? caja3(p.mundo) };
    });
    alto = Math.max(1, ...piezas.map(p => p.caja[1][2])) + 5; nc = Math.ceil(alto / CAPA); rutaDe = -1;
    const g = new Float32Array(NG * 4); for (let i = 0; i < NG; i++) { const c = Math.floor(Math.random() * 4), u = Math.random(); g.set([c === 0 ? 0 : c === 1 ? X : u * X, c === 2 ? 0 : c === 3 ? Y : u * Y, Math.random() * alto, Math.random()], i * 4); }
    gl.bindVertexArray(vaoG); if (bG) gl.deleteBuffer(bG); bG = buf(g); attr(0, 4); gl.bindVertexArray(null);
    return nc;
  }
  function tramos(p, z) {
    if (p.texto || z < p.caja[0][2] || z > p.caja[1][2]) return []; const L = p.cajon[Math.min(200, Math.max(0, Math.floor(z / 2)))], T = new Float32Array(L.length * 9);
    for (let k = 0; k < L.length; k++) T.set(p.mundo.subarray(L[k], L[k] + 9), k * 9); return tramosEn(T, z);
  }
  // camino del láser en una capa: pieza por pieza, fila por fila (cada 1,2 mm, para que se note)
  let ruta = null, rutaDe = -1; const PASO = 1.2;
  function camino(c) {
    if (rutaDe === c) return ruta; const z = (c + 0.5) * CAPA, R = []; let s = 0; rutaDe = c;
    piezas.forEach((p, pi) => {
      const T = tramos(p, z), filas = new Map();
      for (let i = 0; i < T.length; i += 4) { let x1 = T[i], y1 = T[i + 1], x2 = T[i + 2], y2 = T[i + 3]; if (y1 > y2) [x1, y1, x2, y2] = [x2, y2, x1, y1]; for (let f = Math.ceil(y1 / PASO - 0.5); (f + 0.5) * PASO < y2; f++) { if (!filas.has(f)) filas.set(f, []); filas.get(f).push(x1 + ((f + 0.5) * PASO - y1) / (y2 - y1) * (x2 - x1)); } }
      for (const f of [...filas.keys()].sort((a, b) => a - b)) { const xs = filas.get(f).sort((a, b) => a - b), y = (f + 0.5) * PASO; for (let i = 0; i + 1 < xs.length; i += 2) { const [a, b] = f % 2 ? [xs[i + 1], xs[i]] : [xs[i], xs[i + 1]]; R.push({ pi, y, a, b, s0: s }); s += Math.abs(b - a) + PASO; } }
    });
    return (ruta = { R, total: s });
  }

  // cámara: auto = todo el bloque; cerca = la capa, siguiendo al láser; libre = la movió la persona
  const fov = (28 * Math.PI) / 180, cam = { giro: -35, elev: 24, dist: 900, obj: [cx, cy, 130] }; let camModo = 'auto', salta = true, foco = [cx, cy], ultimo = null, alMover = () => {};
  const ejes = (c = cam) => { const g = (c.giro * Math.PI) / 180, e = (c.elev * Math.PI) / 180, dir = [Math.cos(e) * Math.sin(g), -Math.cos(e) * Math.cos(g), Math.sin(e)], arriba = [-Math.sin(e) * Math.sin(g), Math.sin(e) * Math.cos(g), Math.cos(e)]; return { dir, arriba, der: cruz(arriba, dir) }; };
  function cabe(c, giro, elev) {
    const { dir, arriba, der } = ejes({ giro, elev }), obj = [(c[0] + c[3]) / 2, (c[1] + c[4]) / 2, (c[2] + c[5]) / 2], ty = Math.tan(fov / 2) * 0.78, tx = Math.tan(fov / 2) * (canvas.clientWidth / Math.max(1, canvas.clientHeight)) * 0.9; let d = 0;
    for (const x of [c[0], c[3]]) for (const y of [c[1], c[4]]) for (const z of [c[2], c[5]]) { const v = [x - obj[0], y - obj[1], z - obj[2]], pr = punto(v, dir); d = Math.max(d, pr + Math.abs(punto(v, der)) / tx, pr + Math.abs(punto(v, arriba)) / ty); }
    return { obj: obj.map((v, i) => v - arriba[i] * d * 0.02), dist: d, giro, elev };
  }
  function moverCamara(dt, zc) {
    if (camModo === 'libre') return false;
    const m = camModo === 'cerca' ? { obj: [foco[0], foco[1], zc + 6], dist: 300, giro: -30, elev: 40 } : cabe([-6, -6, -10, X + 6, Y + 6, Math.max(alto + 8, 120)], -35, 24);
    const k = salta || quieto ? 1 : 1 - Math.exp(-dt * 2.6); salta = false;
    cam.dist = mezcla(cam.dist, m.dist, k); cam.giro = mezcla(cam.giro, m.giro, k); cam.elev = mezcla(cam.elev, m.elev, k); cam.obj = cam.obj.map((v, i) => mezcla(v, m.obj[i], k));
    return Math.abs(cam.dist - m.dist) > 0.3 || Math.abs(cam.giro - m.giro) > 0.05 || cam.obj.some((v, i) => Math.abs(v - m.obj[i]) > 0.1);
  }

  // t = capa con decimales (nc = terminado). Devuelve true mientras falte moverse algo aunque t no cambie.
  function dibujar(t, dt) {
    if (suelto) return false; reloj += dt;
    const termino = t >= nc, zc = Math.min(t, nc) * CAPA, c = Math.min(nc - 1, Math.floor(t)), fr = t - Math.floor(t);
    fin = termino ? Math.min(1, fin + dt / (quieto ? 0.01 : 3.4)) : 0;
    // siguiéndolo, el láser va por la línea que se está sinterizando; en el resumen recorre las piezas de la capa
    let L = null, fila = null;
    if (!termino) {
      const r = camino(c), a = detalle ? Math.min(1, Math.max(0, (fr - 0.08) / 0.92)) : (reloj * 0.55) % 1, d = a * r.total;
      if (r.R.length && (!detalle || fr > 0.08)) { let lo = 0, hi = r.R.length; while (hi - lo > 1) { const x = (lo + hi) >> 1; if (r.R[x].s0 <= d) lo = x; else hi = x; } const q = r.R[lo]; L = { x: mezcla(q.a, q.b, Math.min(1, (d - q.s0) / (Math.abs(q.b - q.a) || 1))), y: q.y, pi: q.pi }; }
      if (detalle) { fila = { pi: L ? L.pi : -1, y: L ? L.y : -1e4 }; if (L) { const b = piezas[L.pi].caja, k = salta ? 1 : Math.min(1, dt * 2); foco = [mezcla(foco[0], (b[0][0] + b[1][0]) / 2, k), mezcla(foco[1], (b[0][1] + b[1][1]) / 2, k)]; } }
    }
    const falta = moverCamara(dt, zc);
    const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { dir, arriba, der } = ejes(), ojo = cam.obj.map((v, i) => v + cam.dist * dir[i]), vista = mirarA(ojo, cam.obj, arriba), proy = perspectiva(fov, w / h, cam.dist * 0.05, cam.dist * 4 + 800), mmpx = (cam.dist * Math.tan(fov / 2) * 2) / h; ultimo = { vista, proy };
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const usar = p => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVista, false, vista); gl.uniformMatrix4fv(p.u.uProy, false, proy); if (p.u.uOjo) { gl.uniform3fv(p.u.uOjo, ojo); gl.uniform3f(p.u.uCielo, 0.5, 0.54, 0.6); gl.uniform3f(p.u.uSuelo, 0.28, 0.29, 0.34); gl.uniform3f(p.u.uSol, 0.62, 0.59, 0.55); } };
    const luz = (tipo, C, e1, e2, col) => { gl.uniform1i(pL.u.uTipo, tipo); gl.uniform3fv(pL.u.uC, C); gl.uniform3fv(pL.u.uE1, e1); gl.uniform3fv(pL.u.uE2, e2); gl.uniform4fv(pL.u.uCol, col); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    gl.enable(gl.BLEND); gl.depthMask(false); usar(pL); gl.bindVertexArray(vaoC); luz(0, [cx + 10, cy, -14], [135, 0, 0], [0, 125, 0], [0.06, 0.16, 0.36, 0.3]); gl.depthMask(true); gl.disable(gl.BLEND);
    usar(pS); gl.uniformMatrix4fv(pS.u.uMod, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); gl.bindVertexArray(vaoB); gl.drawArrays(gl.TRIANGLES, 0, nB);

    // piezas hasta la capa actual; el polvo después las tapa. Terminado, se ven a medida que el polvo se cae
    usar(pP); gl.uniform1f(pP.u.uZc, termino ? 1e6 : zc); gl.uniform3fv(pP.u.uFresco, FRESCO); gl.uniform1f(pP.u.uCalor, termino ? 0 : 1);
    const color = p => nylon && !p.texto ? NYLON : p.color, encima = ojo[2] > zc;
    const hechas = textos => { for (const p of piezas) { if (p.texto && !textos) continue; const n = termino ? p.n : p.hasta[Math.min(400, Math.ceil(zc))]; if (!n) continue; gl.uniform3fv(pP.u.uCol, color(p)); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, n * 3, gl.UNSIGNED_INT, 0); } };
    if (termino) hechas(true);
    else if (encima) {
      gl.enable(gl.STENCIL_TEST); gl.colorMask(false, false, false, false); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.stencilFunc(gl.ALWAYS, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT); hechas(false);
      gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST);
    }
    usar(pC); gl.bindVertexArray(vaoC); const u = pC.u; gl.uniform1f(u.uMmpx, mmpx); gl.uniform1f(u.uAlto, alto); gl.uniform1f(u.uFin, fin); gl.uniform1f(u.uAlfa, 1); gl.uniform3fv(u.uFresco, FRESCO);
    const cara = (tipo, C, e1, e2, n, col) => { gl.uniform1i(u.uTipo, tipo); gl.uniform3fv(u.uC, C); gl.uniform3fv(u.uE1, e1); gl.uniform3fv(u.uE2, e2); gl.uniform3fv(u.uNor, n); gl.uniform3fv(u.uCol, col); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    if (fin < 1 && zc > 0) {
      for (const [C, e, n] of [[[0.3, cy, zc / 2], [0, cy, 0], [-1, 0, 0]], [[X - 0.3, cy, zc / 2], [0, cy, 0], [1, 0, 0]], [[cx, 0.3, zc / 2], [cx, 0, 0], [0, -1, 0]], [[cx, Y - 0.3, zc / 2], [cx, 0, 0], [0, 1, 0]]]) cara(0, C, e, [0, 0, zc / 2], n, POLVO);
      cara(0, [cx, cy, zc], [cx - 0.3, 0, 0], [0, cy - 0.3, 0], [0, 0, 1], POLVO.map(v => v * 1.08));
    }
    gl.enable(gl.BLEND);
    if (!termino && encima) {
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.NOTEQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.depthMask(false);
      piezas.forEach((p, i) => { const [a, b] = p.caja; if (p.texto || zc < a[2] || zc > b[2]) return; gl.uniform1f(u.uFila, !fila || i < fila.pi ? 1e6 : i > fila.pi ? -1e4 : fila.y); gl.uniform1f(u.uBarre, fila && i < fila.pi ? 0.05 : 1); cara(1, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, zc + 0.12], [(b[0] - a[0]) / 2 + 1, 0, 0], [0, (b[1] - a[1]) / 2 + 1, 0], [0, 0, 1], color(p)); });
      gl.disable(gl.STENCIL_TEST); gl.depthMask(true);
    }
    if (fin > 0 && fin < 1) { usar(pG); gl.uniform1f(pG.u.uFin, fin); gl.uniform1f(pG.u.uAlto, alto); gl.uniform1f(pG.u.uPx, h / (2 * Math.tan(fov / 2))); gl.uniform3f(pG.u.uCol, 0.6, 0.62, 0.66); gl.bindVertexArray(vaoG); gl.drawArrays(gl.POINTS, 0, NG); }
    if (L && encima) { usar(pL); gl.bindVertexArray(vaoC); const S = [L.x, L.y, zc + 0.3]; gl.depthMask(false); gl.disable(gl.DEPTH_TEST); luz(1, S, der.map(q => q * 9), arriba.map(q => q * 9), [1, 0.5, 0.15, 0.8]); luz(1, S, der.map(q => q * 2.6), arriba.map(q => q * 2.6), [1, 0.95, 0.8, 1]); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
    return falta || (termino && fin < 1);
  }
  function proyectar(p) { if (!ultimo) return null; const m = (A, v) => [0, 1, 2, 3].map(i => A[i] * v[0] + A[4 + i] * v[1] + A[8 + i] * v[2] + A[12 + i] * v[3]), c = m(ultimo.proy, m(ultimo.vista, [...p, 1])); return { x: ((c[0] / c[3] + 1) / 2) * canvas.clientWidth, y: ((1 - c[1] / c[3]) / 2) * canvas.clientHeight }; }

  // ratón como el resto del programa: izquierdo mueve, derecho gira (Mayús invierte), rueda acerca
  let arr = null; canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => { try { canvas.setPointerCapture(e.pointerId); } catch { /* sin captura */ } arr = { x: e.clientX, y: e.clientY, mover: (e.button !== 2) !== e.shiftKey }; });
  canvas.addEventListener('pointermove', e => {
    if (!arr) return; const dx = e.clientX - arr.x, dy = e.clientY - arr.y; arr.x = e.clientX; arr.y = e.clientY; if (!dx && !dy) return; camModo = 'libre';
    if (arr.mover) { const { arriba, der } = ejes(), k = (cam.dist * Math.tan(fov / 2) * 2) / canvas.clientHeight; cam.obj = cam.obj.map((v, i) => v - der[i] * dx * k + arriba[i] * dy * k); } else { cam.giro -= dx * 0.4; cam.elev = Math.max(-80, Math.min(89, cam.elev + dy * 0.4)); }
    alMover();
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { arr = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); camModo = 'libre'; cam.dist = Math.min(4000, Math.max(40, cam.dist * Math.exp(e.deltaY * 0.0012))); alMover(); }, { passive: false });
  const obs = new ResizeObserver(() => { if (camModo !== 'libre') salta = true; alMover(); }); obs.observe(canvas);
  return { poner, dibujar, proyectar, tramos: (i, z) => tramos(piezas[i], z), nylon: v => { nylon = v; }, seguirLaser: v => { detalle = v; }, camara: (m, ya) => { camModo = m; if (ya) salta = true; }, alMover: f => { alMover = f; },
    soltar() { if (suelto) return; suelto = true; obs.disconnect(); alMover = () => {}; try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ya suelto */ } } };
}
