// Los elementos sobre las dos plantillas, dibujados como piezas limpias (28/12/2026, pedido de Ernesto: no le gustaba la textura ni la forma).
// La plantilla de fondo sale del motor (dibujoPlantilla.js). Las formas de los elementos son una ilustración para el doctor:
// van donde las pone la biblioteca, pero con contorno propio. No se usan para diseñar.
import { crearBase } from './dibujoPlantilla.js';
export const TEXTURAS = [['goma', 'Goma EVA', 'Piezas de goma con grosor y su grano.'], ['relieve', 'Relieve blanco', 'Todo del color de la plantilla; se nota por el relieve.'], ['clinica', 'Dibujo clínico', 'Líneas limpias y rayado, como en un libro.']];
export async function crearDibujo(idHorma, tresCuartos = false) {
const { pintarBase, PROPORCION, MEDIDA, BORDE, CONTORNO } = await crearBase(idHorma, tresCuartos);
const [W, H] = MEDIDA, K = 2, lienzo = (w = W * K, h = H * K) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const ys = BORDE.map(p => p[1]), abajo = Math.max(...ys), arriba = Math.min(...ys);
// f: 0 = talón, 1 = dedos; t: 0 = borde de afuera, 1 = borde de adentro (pie izquierdo)
const lados = f => { const y = abajo - f * (abajo - arriba), x = []; for (let i = 0; i < BORDE.length; i++) { const [ax, ay] = BORDE[i], [bx, by] = BORDE[(i + 1) % BORDE.length]; if ((ay - y) * (by - y) <= 0 && ay !== by) x.push(ax + (bx - ax) * (y - ay) / (by - ay)); } return [Math.min(...x), Math.max(...x), y]; };
const P = (t, f) => { const [a, b, y] = lados(Math.min(Math.max(f, .012), .988)); return [a + (b - a) * t, y - (f < .012 ? (f - .012) : f > .988 ? f - .988 : 0) * (abajo - arriba)]; };
const curva = l => { const p = l.map(([t, f]) => P(t, f)), n = p.length, c = new Path2D(); c.moveTo(...p[0]); for (let i = 0; i < n; i++) { const a = p[(i + n - 1) % n], b = p[i], d = p[(i + 1) % n], e = p[(i + 2) % n]; c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, ...d); } c.closePath(); return c; };
const ovalo = (t, f, at, lf, giro = 0) => { const [a, b, y] = lados(f), c = new Path2D(); c.ellipse(a + (b - a) * t, y, at * (b - a) / 2, lf * (abajo - arriba) / 2, giro, 0, 7); return c; };
// arco de los metatarsos y de los dedos: más adelante hacia el 1.º y 2.º y baja suave al 5.º. `f` es su punto más alto; en los dedos
// el pie es angosto y la bajada es la mitad, para que la franja no se abra en los filos
const arco = (f, t, k = f > .85 ? .5 : .9) => f - k * .042 * Math.max(0, (.68 - t) / .68) ** 2 - k * .012 * Math.max(0, (t - .68) / .32) ** 2;
const enArco = (f, l) => l.map(([t, at, lf]) => [t, arco(f, t), at, lf]);
const franja = (f, grosor) => {
  const m = Array.from({ length: 41 }, (_, i) => { const t = -.25 + i * 1.5 / 40; return P(t, arco(f, t)); }), h = grosor * (abajo - arriba) / 2;
  const lado = k => m.map((q, i) => { const a = m[Math.max(i - 1, 0)], b = m[Math.min(i + 1, 40)], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [q[0] + k * h * (b[1] - a[1]) / d, q[1] - k * h * (b[0] - a[0]) / d]; });
  const c = new Path2D(); [...lado(1), ...lado(-1).reverse()].forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](...q)); c.closePath(); return c;
};
// fascitis: un círculo en el talón y un brazo derecho, sin inclinación, hasta la altura `punta`, unidos con una curva. r, w y rf: radio del círculo, medio ancho del brazo y radio de la unión; d: cuánto va el brazo corrido hacia adentro (Ernesto 28/12)
const llave = (centro, punta, r, w, rf, d = 0) => {
  const U = abajo - arriba, C = P(...centro), T = [C[0], P(0, punta)[1]], L = Math.hypot(T[0] - C[0], T[1] - C[1]), e = [(T[0] - C[0]) / L, (T[1] - C[1]) / L]; r *= U; w *= U; rf *= U; d *= U;
  const alto = x => Math.sqrt((r + rf) ** 2 - x ** 2), xa = w + rf + d, xb = w + rf - d, ha = alto(xa), hb = alto(xb), ga = Math.atan2(ha, xa), gb = Math.atan2(hb, xb), o = [], arcoDe = (x, y, R, a, b) => { for (let i = 0; i <= 40; i++) { const k = a + (b - a) * i / 40; o.push([x + R * Math.cos(k), y + R * Math.sin(k)]); } };
  arcoDe(d, L - w, w, Math.PI, 0); arcoDe(xa, ha, rf, Math.PI, Math.PI + ga); arcoDe(0, 0, r, ga, -Math.PI - gb); arcoDe(-xb, hb, rf, -gb, 0);
  const c = new Path2D(); o.forEach(([u, v], i) => c[i ? 'lineTo' : 'moveTo'](C[0] - u * e[1] + v * e[0], C[1] + u * e[0] + v * e[1])); c.closePath(); return c;
};
// el círculo del talón es el mismo en la descarga de talón y en la de fascitis (Ernesto 28/12)
const TALON = [.498, .132, .09], circulo = (t, f, r) => { const [x, y] = P(t, f), c = new Path2D(); c.arc(x, y, r * (abajo - arriba), 0, 7); return c; };
const FORMA = {
  // de borde a borde, con la cima al centro y los costados que bajan (marcado por Ernesto sobre la captura, 28/12)
  barra: { lomo: 1, c: curva([[-.3, .60], [0, .643], [.18, .669], [.34, .70], [.5, .719], [.65, .704], [.81, .673], [1, .642], [1.3, .60], [1.3, .46], [1, .50], [.8, .518], [.5, .526], [.22, .52], [0, .50], [-.3, .46]]) },
  oliva: { c: curva([[.5, .725], [.67, .70], [.73, .645], [.65, .575], [.55, .505], [.5, .485], [.45, .505], [.35, .575], [.27, .645], [.33, .70]]) },
  cia: { cu: [1, .28], c: curva([[1.25, .50], [.92, .53], [.66, .60], [.5, .70], [.42, .81], [.41, .91], [.45, 1.0], [1.3, 1.02], [1.4, .75]]) },
  cea: { cu: [0, .72], c: curva([[-.25, .47], [.08, .50], [.34, .57], [.5, .67], [.58, .79], [.59, .90], [.55, 1.0], [-.3, 1.02], [-.4, .74]]) },
  // todo: con los cinco es una franja de borde a borde, del mismo grosor en toda su curva (Ernesto 28/12: "un lado es menos alto que el otro")
  dm: { d: 1, todo: franja(.757, .088), n: enArco(.757, [[.775, .25, .084], [.57, .15, .062], [.415, .15, .06], [.265, .145, .058], [.115, .15, .06]]) },   // metatarsos 1 a 5
  dd: { d: 1, todo: franja(.9, .084), n: enArco(.9, [[.77, .28, .078], [.54, .16, .052], [.375, .15, .048], [.225, .14, .046], [.085, .13, .044]]) },   // dedos 1 a 5
  al: { cu: [0, .4], c: curva([[-.2, .24], [.03, .265], [.2, .34], [.3, .44], [.29, .53], [.17, .605], [.0, .64], [-.25, .64], [-.4, .44]]) },
  cut: { d: 1, c: (() => { const c = new Path2D(), [x] = P(.6, .75), y = P(0, .812)[1]; c.roundRect(x, y, 2 * W, P(0, .688)[1] - y, 20); return c; })() },   // cut out: abierto hacia adentro; es hueco, pero se dibuja como una descarga más (Ernesto 29/12)
  apo: { d: 1, c: ovalo(-.17, .372, .94, .262) },
  fas: { d: 1, c: llave(TALON.slice(0, 2), .53, TALON[2], .021, .045, .035) },
  cir: { cu: [1, .4], c: curva([[1.3, .46], [.98, .455], [.72, .40], [.55, .30], [.47, .18], [.46, .08], [.5, -.03], [1.2, -.05], [1.6, .2]]) },
  cer: { cu: [0, .6], c: curva([[-.3, .41], [.02, .405], [.28, .35], [.45, .26], [.53, .16], [.54, .07], [.5, -.03], [-.2, -.05], [-.6, .2]]) },
  cas: { cu: [0, .46], c: curva([[-.3, .67], [.02, .655], [.2, .57], [.33, .46], [.39, .33], [.42, .2], [.42, .09], [.38, -.03], [-.2, -.05], [-.6, .3]]) },
  dt: { d: 1, c: circulo(...TALON) },
  // zonas enteras, de borde a borde (Ernesto 29/12). bajo: van debajo de los demás elementos, para no taparlos
  da: { d: 1, bajo: 1, c: curva([[-.4, .55], [0, .59], [.3, .617], [.62, .625], [1, .612], [1.4, .59], [1.6, 1.1], [.5, 1.2], [-.6, 1.1]]) },
  dr: { d: 1, bajo: 1, c: curva([[-.4, .29], [0, .325], [.5, .345], [1, .325], [1.4, .29], [1.6, -.1], [.5, -.2], [-.6, -.1]]) },
  dc: { d: 1, bajo: 2, c: (() => { const c = new Path2D(); CONTORNO.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.closePath(); return c; })() },
};
// metatarsos y dedos: se eligen por número (vacío = todos). Los que están seguidos se juntan en una sola descarga
const puntos = ([t, f, at, lf]) => { const [a, b, y] = lados(f); return Array.from({ length: 40 }, (_, i) => { const w = i / 40 * 2 * Math.PI; return [a + (b - a) * t + Math.cos(w) * at * (b - a) / 2, y + Math.sin(w) * lf * (abajo - arriba) / 2]; }); };
const envolver = p => { p = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), media = l => { const r = []; for (const q of l) { while (r.length > 1 && cruz(r.at(-2), r.at(-1), q) <= 0) r.pop(); r.push(q); } r.pop(); return r; }; return [...media(p), ...media([...p].reverse())]; };
// reparte puntos parejos sobre el contorno y los promedia con sus vecinos: quita las esquinas
const redondear = o => { const n = 160, d = [0]; for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; d.push(d[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const T = d.at(-1); let j = 0;
  let r = Array.from({ length: n }, (_, k) => { const s = k / n * T; while (d[j + 1] < s) j++; const a = o[j], b = o[(j + 1) % o.length], t = (s - d[j]) / (d[j + 1] - d[j] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; });
  const v = Math.max(1, Math.round(9 / (T / n))); for (let z = 0; z < 2; z++) r = r.map((_, k) => { let x = 0, y = 0; for (let i = -v; i <= v; i++) { const q = r[(k + i + n) % n]; x += q[0]; y += q[1]; } return [x / (2 * v + 1), y / (2 * v + 1)]; }); return r; };
const juntas = {};
function forma(id, cuales) {
  const F = FORMA[id]; if (!F.n) return F;
  if (!cuales?.length || cuales.length === 5) return (F.entera ??= { d: 1, c: F.todo });
  const l = [...cuales].sort(), k = id + l; if (juntas[k]) return juntas[k];
  const c = new Path2D(), cerrar = g => { let o = envolver(g[0]); for (const q of g.slice(1)) o = envolver([...o, ...q]); if (g.length > 1) o = redondear(o); o.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](...q)); c.closePath(); };
  let g = []; l.forEach((x, i) => { g.push(puntos(F.n[x - 1])); if (l[i + 1] !== x + 1) { cerrar(g); g = []; } });
  return (juntas[k] = { d: 1, c });
}
// qué número (1 a 5) hay en ese punto del dibujo
function numeroEn(lado, id, fx, fy) { const x = (lado === 'der' ? 1 - fx : fx) * W, y = fy * H; let m = null, mejor = 1.7; (FORMA[id].n ?? []).forEach(([t, f, at, lf], i) => { const [a, b, yc] = lados(f), d = Math.hypot((x - a - (b - a) * t) / (at * (b - a) / 2), (y - yc) / (lf * (abajo - arriba) / 2)); if (d < mejor) { mejor = d; m = i + 1; } }); return m; }
function numeros(g, id, cuales, lado) {   // los cinco, para saber cuál es cuál y tocarlos
  const F = FORMA[id].n; F.forEach((q, i) => { const si = cuales?.length && cuales.includes(i + 1), [a, b, y] = lados(q[1]), x = a + (b - a) * q[0];
    if (!si && cuales?.length) { const c = ovalo(...q); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill(c); g.lineWidth = 1.4; g.setLineDash([4, 3]); g.strokeStyle = '#4b78bd'; g.stroke(c); g.setLineDash([]); }
    g.save(); g.translate(x, y); if (lado === 'der') g.scale(-1, 1); g.font = '700 14px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = si || !cuales?.length ? '#00337f' : '#4b78bd'; g.fillText(i + 1, 0, 1); g.restore(); });
}
const silueta = new Path2D(); CONTORNO.forEach((p, i) => silueta[i ? 'lineTo' : 'moveTo'](...p)); silueta.closePath();
let semilla = 7; const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
function grano(n, tonos, r0, r1) { const [c, g] = lienzo(220, 220); for (let i = 0; i < n; i++) { const x = azar() * 220, y = azar() * 220, r = r0 + azar() * (r1 - r0); g.fillStyle = tonos[i % tonos.length]; for (const dx of [-220, 0, 220]) for (const dy of [-220, 0, 220]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fill(); } } return c; }
const GRANO = grano(900, ['rgba(255,255,255,.2)', 'rgba(0,20,70,.2)', 'rgba(255,255,255,.12)'], .5, 1.5), PORO = grano(420, ['rgba(0,60,130,.16)', 'rgba(255,255,255,.35)'], .8, 2.3);
let base = null; const fondo = () => { if (!base) { base = document.createElement('canvas'); pintarBase(base); } return base; };

function tinta(g, e, [bajo, alto]) {   // las cuñas van de claro (fino) a oscuro (alto)
  if (!e.cu) { const q = g.createLinearGradient(0, H * .3, W * .4, H * .7); q.addColorStop(0, alto[0]); q.addColorStop(1, alto[1]); return q; }
  const [t0, t1] = e.cu, q = g.createLinearGradient(W * (.06 + .88 * t0), 0, W * (.06 + .88 * t1), 0); q.addColorStop(0, alto[1]); q.addColorStop(1, bajo); return q;
}
const recorte = (g, c, f) => { g.save(); g.clip(c); f(); g.restore(); };
const trama = (g, img) => { g.save(); g.scale(1 / K, 1 / K); g.fillStyle = g.createPattern(img, 'repeat'); g.fillRect(0, 0, W * K, H * K); g.restore(); };
const afuera = c => { const p = new Path2D(); p.rect(-W, -H, 3 * W, 3 * H); p.addPath(c); return p; };
const sombra = (g, col, b, x, y) => { g.shadowColor = col; g.shadowBlur = b * K; g.shadowOffsetX = x * K; g.shadowOffsetY = y * K; };
// filo: sombra que entra desde el contorno, para dar canto (o hundir)
const filo = (g, c, col, b, x, y) => recorte(g, c, () => { sombra(g, col, b, x, y); g.fillStyle = '#000'; g.fill(afuera(c), 'evenodd'); });
// lomo: la pieza es abombada, cae suave hacia todo su contorno
const lomo = (g, c, col, luz) => { filo(g, c, col, 17, -3, -7); filo(g, c, luz, 13, 4, 8); };
const PINTAR = {
  goma(g, e, k) {
    if (e.d) { g.fillStyle = '#7fbcf5'; g.fill(e.c); recorte(g, e.c, () => trama(g, PORO)); filo(g, e.c, 'rgba(0,40,100,.6)', 8, 2, 6); filo(g, e.c, 'rgba(255,255,255,.7)', 3, -1, -2); g.lineWidth = 1.2; g.strokeStyle = 'rgba(20,80,150,.8)'; g.stroke(e.c); return; }
    g.save(); sombra(g, 'rgba(15,30,70,.5)', 6 * k, 2 * k, 4 * k); g.fillStyle = '#1f5fc4'; g.fill(e.c); g.restore();
    g.fillStyle = tinta(g, e, ['#86b1ea', ['#2f74dc', '#0f4aac']]); g.fill(e.c); recorte(g, e.c, () => trama(g, GRANO)); if (e.lomo) lomo(g, e.c, 'rgba(0,18,75,.7)', 'rgba(150,195,255,.6)');
    filo(g, e.c, 'rgba(0,20,75,.55)', 4 * k, -1.5 * k, -3 * k); filo(g, e.c, 'rgba(255,255,255,.65)', 3 * k, 1.2 * k, 2 * k);
  },
  relieve(g, e, k) {
    if (e.d) { g.fillStyle = '#d3dae4'; g.fill(e.c); filo(g, e.c, 'rgba(35,50,80,.75)', 11, 3, 8); filo(g, e.c, '#fff', 4, -1, -3); g.lineWidth = 1.3; g.strokeStyle = '#4f9ff0'; g.stroke(e.c); return; }
    g.save(); sombra(g, 'rgba(25,38,65,.6)', 9 * k, 3 * k, 6 * k); g.fillStyle = '#eef1f5'; g.fill(e.c); g.restore();
    g.fillStyle = tinta(g, e, ['#f3f5f8', ['#fbfcfd', e.cu ? '#c6d3e6' : '#e9edf3']]); g.fill(e.c); if (e.lomo) lomo(g, e.c, 'rgba(70,90,125,.55)', 'rgba(255,255,255,.9)');
    filo(g, e.c, 'rgba(45,62,95,.5)', 7 * k, -2 * k, -5 * k); filo(g, e.c, '#fff', 4 * k, 1.5 * k, 3 * k); g.lineWidth = 1.3; g.strokeStyle = 'rgba(0,68,171,.75)'; g.stroke(e.c);
  },
  clinica(g, e) {
    g.fillStyle = e.d ? '#e9f4ff' : tinta(g, e, ['#e3ecfa', ['#bfd4f4', e.cu ? '#8fb3e8' : '#b3cbf0']]); g.fill(e.c);
    recorte(g, e.c, () => { g.beginPath(); if (e.d) { g.fillStyle = '#3d94ec'; for (let y = 0, r = 0; y < H; y += 8, r++) for (let x = r % 2 * 4.5; x < W; x += 9) { g.moveTo(x + 1.2, y); g.arc(x, y, 1.2, 0, 7); } g.fill(); } else { g.lineWidth = .9; g.strokeStyle = 'rgba(0,68,171,.6)'; for (let x = -H; x < W + H; x += 8) { g.moveTo(x, 0); g.lineTo(x - H, H); } g.stroke(); } });
    g.lineWidth = 2.2; g.strokeStyle = e.d ? '#1f7fe0' : '#0044ab'; g.setLineDash(e.d ? [7, 4.5] : []); g.stroke(e.c); g.setLineDash([]);
  },
};
const orden = l => [...l].sort((a, b) => nivel(a.id) - nivel(b.id)), nivel = id => (FORMA[id].bajo ? -FORMA[id].bajo : FORMA[id].cu ? 0 : FORMA[id].d ? 2 : 1);
function pintarPie(cv, lado, lista, act, prev, textura = 'goma', editando = false) {
  const [c, g] = lienzo(); g.scale(K, K); g.save(); g.clip(silueta);
  if (textura === 'clinica') { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); } else { g.imageSmoothingQuality = 'high'; g.drawImage(fondo(), 0, 0, W, H); g.fillStyle = 'rgba(238,241,246,.45)'; g.fillRect(0, 0, W, H); if (textura === 'goma') { g.globalAlpha = .55; trama(g, PORO); g.globalAlpha = 1; } }
  for (const e of orden(lista)) PINTAR[textura](g, forma(e.id, e.cuales), Math.min(Math.max((e.mm || 3) / 3, .6), 2));
  if (prev) { const f = forma(prev).c; g.fillStyle = 'rgba(0,68,171,.16)'; g.fill(f); g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeStyle = '#0044ab'; g.stroke(f); g.setLineDash([]); }
  const ab = act && lista.find(e => e.id === act); if (ab) { g.lineWidth = 4; g.strokeStyle = '#ff8c14'; g.stroke(forma(act, ab.cuales).c); if (FORMA[act].n && editando) numeros(g, act, ab.cuales, lado); }
  g.restore(); g.lineWidth = textura === 'clinica' ? 2.2 : 1.4; g.strokeStyle = textura === 'clinica' ? '#39424f' : 'rgba(70,82,100,.65)'; g.stroke(silueta);
  if (cv.width !== W * K || cv.height !== H * K) { cv.width = W * K; cv.height = H * K; }
  const o = cv.getContext('2d'); o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, W * K, H * K); if (lado === 'der') o.setTransform(-1, 0, 0, 1, W * K, 0); o.drawImage(c, 0, 0);
}
const prueba = lienzo(4, 4)[1];
function cual(lado, lista, fx, fy) { const x = (lado === 'der' ? 1 - fx : fx) * W, y = fy * H; return prueba.isPointInPath(silueta, x, y) ? orden(lista).reverse().find(e => prueba.isPointInPath(forma(e.id, e.cuales).c, x, y))?.id ?? null : null; }
return { pintarPie, cual, numeroEn, PROPORCION };
}
