// La cámara de la Fuse en 3D (Ernesto, 2026-12-23: eligió la propuesta 1, "La máquina"). Dibuja las plantillas del lote en el
// lugar que tienen en la cámara: lo ya impreso, lleno; lo que falta, transparente; y la capa donde va. Se gira arrastrando.
const LADO = 165, ALTO = 300, INCLINA = 0.34;

// Malla más liviana solo para mirar: junta los puntos que caen en la misma celda de 1,5 mm.
export function aligerar(tri, paso = 1.5) {
  const celda = new Map(), suma = [], ind = [];
  const punto = i => { const x = tri[i], y = tri[i + 1], z = tri[i + 2], k = Math.round(x / paso) + 512 + (Math.round(y / paso) + 512) * 2048 + (Math.round(z / paso) + 512) * 4194304;
    let n = celda.get(k); if (n === undefined) { n = suma.length; celda.set(k, n); suma.push([0, 0, 0, 0]); } const s = suma[n]; s[0] += x; s[1] += y; s[2] += z; s[3]++; return n; };
  for (let i = 0; i + 8 < tri.length; i += 9) { const a = punto(i), b = punto(i + 3), c = punto(i + 6); if (a !== b && b !== c && a !== c) ind.push(a, b, c); }
  const p = new Float32Array(suma.length * 3), n = new Float32Array(suma.length * 3);
  suma.forEach((s, i) => { for (let k = 0; k < 3; k++) p[3 * i + k] = s[k] / s[3]; });
  for (let i = 0; i < ind.length; i += 3) {
    const [a, b, c] = [ind[i] * 3, ind[i + 1] * 3, ind[i + 2] * 3], u = [0, 1, 2].map(k => p[b + k] - p[a + k]), v = [0, 1, 2].map(k => p[c + k] - p[a + k]);
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) n[q + k] += m[k];
  }
  return { p, n, ind: new Uint32Array(ind) };
}

const VER = `#version 300 es
in vec3 p; in vec3 n; uniform vec4 g; uniform vec2 e; out float z; out vec3 nn;   // g = coseno y seno del giro y de la inclinación
vec3 gira(vec3 q){ float X=q.x*g.x-q.y*g.y, Y=q.x*g.y+q.y*g.x; return vec3(X, q.z*g.z+Y*g.w, Y*g.z-q.z*g.w); }
void main(){ vec3 q=gira(p-vec3(${LADO / 2}.,${LADO / 2}.,${ALTO / 2}.)); z=p.z; nn=gira(n); gl_Position=vec4(q.x*e.x,q.y*e.y,q.z/420.,1.); }`.replace(/(\d+\.\d+)\./g, '$1');
const PIN = `#version 300 es
precision highp float; in float z; in vec3 nn; uniform vec4 a; uniform vec3 b; uniform float nivel; uniform int modo; out vec4 c;   // modo 0 plano, 1 impreso, 2 por imprimir
void main(){ if(modo==1&&z>nivel||modo==2&&z<=nivel)discard; if(modo!=1){c=vec4(a.rgb*a.a,a.a);return;}
 vec3 m=normalize(nn); float t=clamp(abs(dot(m,vec3(-.42,.5,-.76)))*1.15-.06,0.,1.); c=vec4(mix(b,a.rgb,t),1.); }`;

export function crearCamara(cv) {
  const gl = cv.getContext('webgl2', { antialias: true, premultipliedAlpha: true }); if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VER)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, PIN)); gl.linkProgram(pr); gl.useProgram(pr);
  const U = Object.fromEntries(['g', 'e', 'a', 'b', 'nivel', 'modo'].map(k => [k, gl.getUniformLocation(pr, k)])), aP = gl.getAttribLocation(pr, 'p'), aN = gl.getAttribLocation(pr, 'n');
  const suelto = gl.createBuffer(); let piezas = [], giro = 0.8, o = { nivel: 0, sel: null, calor: false }, pedido = 0;
  const vertices = (b, donde) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(donde); gl.vertexAttribPointer(donde, 3, gl.FLOAT, false, 0, 0); };
  function plano(puntos, forma, color) {
    gl.bindBuffer(gl.ARRAY_BUFFER, suelto); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(puntos), gl.DYNAMIC_DRAW); vertices(suelto, aP); gl.disableVertexAttribArray(aN); gl.vertexAttrib3f(aN, 0, 0, 1);
    gl.uniform1i(U.modo, 0); gl.uniform4fv(U.a, color); gl.drawArrays(forma, 0, puntos.length / 3);
  }
  const Q = [[0, 0], [LADO, 0], [LADO, LADO], [0, LADO]];
  const cara = (i, z) => { const [a, b] = Q[i], [c, d] = Q[(i + 1) % 4]; return [a, b, 0, c, d, 0, c, d, z, a, b, 0, c, d, z, a, b, z]; };
  const aro = z => Q.flatMap((q, i) => [...q, z, ...Q[(i + 1) % 4], z]), tapa = z => [0, 1, 2, 0, 2, 3].flatMap(i => [...Q[i], z]);
  function dibujar() {
    pedido = 0; const D = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * D) || cv.height !== Math.round(H * D)) { cv.width = Math.round(W * D); cv.height = Math.round(H * D); }
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    const cy = Math.cos(giro), sy = Math.sin(giro), cp = Math.cos(INCLINA), sp = Math.sin(INCLINA), E = Math.min(H / (ALTO * cp + LADO * Math.SQRT2 * sp + 14), W / (LADO * Math.SQRT2 + 12));
    gl.uniform4f(U.g, cy, sy, cp, sp); gl.uniform2f(U.e, 2 * E / W, 2 * E / H); gl.uniform1f(U.nivel, o.nivel);
    const lejos = [0, 1, 2, 3].filter(i => { const a = Q[i], b = Q[(i + 1) % 4]; return (a[0] + b[0] - LADO) * sy + (a[1] + b[1] - LADO) * cy > 0; }), cerca = [0, 1, 2, 3].filter(i => !lejos.includes(i));
    gl.disable(gl.BLEND);
    const malla = x => { vertices(x.bp, aP); vertices(x.bn, aN); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, x.bi); gl.drawElements(gl.TRIANGLES, x.n, gl.UNSIGNED_INT, 0); };
    if (o.nivel > 0) { gl.uniform1i(U.modo, 1); for (const x of piezas) { const si = o.sel == null || x.grupo === o.sel; gl.uniform4fv(U.a, si ? [1, 1, 1, 1] : [.4, .48, .62, 1]); gl.uniform3fv(U.b, si ? [.07, .3, .66] : [.16, .22, .34]); malla(x); } }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const polvo = o.calor ? [1, .55, .28] : [.8, .88, 1];
    plano([...tapa(0), ...lejos.flatMap(i => cara(i, ALTO))], gl.TRIANGLES, [1, 1, 1, .05]);
    if (o.nivel > 0) plano(lejos.flatMap(i => cara(i, o.nivel)), gl.TRIANGLES, [...polvo, .13]);
    gl.uniform1i(U.modo, 2); for (const x of piezas) { gl.uniform4fv(U.a, [.62, .78, 1, o.sel == null ? .09 : x.grupo === o.sel ? .2 : .03]); gl.uniform1i(U.modo, 2); malla(x); }
    if (o.nivel > 0) { plano(cerca.flatMap(i => cara(i, o.nivel)), gl.TRIANGLES, [...polvo, o.calor ? .13 : .08]); if (o.capa) { plano(tapa(o.nivel), gl.TRIANGLES, [1, .7, .45, .3]); plano(aro(o.nivel), gl.LINES, [1, .6, .3, 1]); } }
    plano([...aro(0), ...aro(ALTO), ...Q.flatMap(q => [...q, 0, ...q, ALTO])], gl.LINES, [.72, .82, .97, .55]);
    gl.depthMask(true);
  }
  const pedir = () => { pedido ||= requestAnimationFrame(dibujar); };
  let ultima = null;
  cv.onpointerdown = e => { ultima = e.clientX; cv.setPointerCapture(e.pointerId); }; cv.onpointermove = e => { if (ultima == null) return; giro += (e.clientX - ultima) * .01; ultima = e.clientX; pedir(); }; cv.onpointerup = cv.onpointercancel = () => { ultima = null; };
  cv.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { giro += d * .15; pedir(); e.preventDefault(); } };
  const mira = new ResizeObserver(pedir); mira.observe(cv);
  const vaciar = () => { for (const x of piezas) [x.bp, x.bn, x.bi].forEach(b => gl.deleteBuffer(b)); piezas = []; };
  return {
    vaciar() { vaciar(); pedir(); },
    agregar(tri, grupo) { const m = aligerar(tri), b = (t, d) => { const x = gl.createBuffer(); gl.bindBuffer(t, x); gl.bufferData(t, d, gl.STATIC_DRAW); return x; };
      piezas.push({ grupo, n: m.ind.length, bp: b(gl.ARRAY_BUFFER, m.p), bn: b(gl.ARRAY_BUFFER, m.n), bi: b(gl.ELEMENT_ARRAY_BUFFER, m.ind) }); pedir(); },
    poner(x) { o = { ...o, ...x }; pedir(); },
    soltar() { cancelAnimationFrame(pedido); mira.disconnect(); vaciar(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
