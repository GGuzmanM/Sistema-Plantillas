// Maqueta (29/12/2026): 4 propuestas futuristas de la ficha para el paciente y su médico. No toca el programa: usa su motor y su visor
// con la horma de la biblioteca y un paciente inventado. No guarda nada.
import { prepararHorma, hormaConContorno, prepararElemento, generar } from '../motor/plantilla.js';
import { crearVisor } from '../app/visor.js';
import { textoFicha } from '../app/ficha.js';
import { leerSTL, orientar, medirEscaneo, mallaEscaneo } from '../motor/escaneo.js';
const $ = s => document.querySelector(s), leer = async r => (await fetch('../biblioteca/' + r)).json();
const bib = await leer('biblioteca.json'), mh = bib.hormas.find(h => h.id === 'guia_tallas'), base = mh.base ? bib.hormas.find(h => h.id === mh.base) : mh;
let horma = prepararHorma(await leer(base.archivo), base.ref, { ...base.op, relieve: mh.relieve, copaLado: mh.copaLado });
if (mh.contorno) horma = { ...hormaConContorno(horma, (await leer(mh.contorno)).puntos), deMuestra: false };
const cat = Object.fromEntries((await leer('elementos.json')).elementos.map(e => [e.id, e]));

// zona: 0 talón, 1 mediopié, 2 antepié. `cli` = en palabras simples (BORRADOR: lo aprueba el área clínica)
const ELEM = [
  { id: 'cuna_ext_retropie', i: 4, d: 4, zona: 0, cli: 'Levanta un poco el lado de afuera del talón, para que el pie no se incline hacia ese lado.' },
  { id: 'oliva', i: 3, d: 3, zona: 2, cli: 'Un relieve suave antes de los dedos, para repartir mejor el peso.' },
  { id: 'descarga_1mtt', i: 2, d: null, zona: 2, cli: 'Un espacio hundido en la base del dedo gordo, para que esa zona apoye con menos presión.' },
  { id: 'arco_lateral', i: 3, d: 3, zona: 1, cli: 'Da apoyo al borde de afuera, en la mitad del pie.' },
  { id: 'descarga_talon', i: 2, d: 2, zona: 0, cli: 'Un espacio hundido debajo del talón, para que apoye con menos presión.' },
  { id: 'cuna_ext_antepie', i: null, d: 2, zona: 2, cli: 'Levanta un poco el lado de afuera de la parte delantera del pie.' }];
const ORDEN = ['cuna_ext_antepie', 'descarga_1mtt', 'oliva', 'arco_lateral', 'cuna_ext_retropie', 'descarga_talon'];
const MED = [['Arco interno', 20, 20, 1], ['Copa del talón', 10, 10, 0], ['Alza', null, null, 0], ['Espesor antepié', 2, 2, 2], ['Largo', 250, 250, 1]];
const NOM = 'Paciente de ejemplo', DAT = [['Fecha', '29/12/2026'], ['Indicada por', 'Dr. de ejemplo'], ['Plantilla', 'EVA a medida, largo completo'], ['Calzado', 'Deportivas']];
const PIE = 'Esta ficha describe cómo está hecha la plantilla. No es un diagnóstico ni reemplaza la evaluación médica.';
// información justa (Ernesto, 29/12): sin mm, curvas de nivel ni nombre comercial del material, para no dar datos de fabricación.
// El alza sí llevaría sus mm: es una compensación que indica el médico. [nombre, texto, zona]
const JUSTA = [['Tipo de pie', 'Plano grado 1', 1], ['Arco', 'Con apoyo', 1], ['Talón', 'Con copa', 0], ['Alza', 'No lleva', 0]];
const est = { p: 'E', k: '3', i: '0', ...Object.fromEntries(new URLSearchParams(location.hash.slice(1))) };

// ---------- 3D ----------
const lienzo = document.createElement('canvas'); lienzo.style.cssText = 'position:fixed;left:-99px;width:10px;height:10px'; document.body.append(lienzo);
const visor = crearVisor(lienzo), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), OX = { izq: -56, der: 56 };
const pie = (lado, F, largo = 250) => generar(horma, { lado, largo, copa: 10, arco: 20, antepie: 2, arcoPos: .35,
  elementos: F.map((f, ref) => ({ f, ref })).filter(({ f }) => f[lado[0]] != null).map(({ f, ref }) => ({ forma: prepararElemento(cat[f.id]), altura: f[lado[0]], ref, giro: 0, escala: [1, 1] })) });
function normales(pos, idx) {
  const nor = new Float32Array(pos.length);
  for (let k = 0; k < idx.length; k += 3) { const [a, c, d] = [3 * idx[k], 3 * idx[k + 1], 3 * idx[k + 2]], u = [0, 1, 2].map(i => pos[c + i] - pos[a + i]), v = [0, 1, 2].map(i => pos[d + i] - pos[a + i]);
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const p of [a, c, d]) for (let i = 0; i < 3; i++) nor[p + i] += m[i]; }
  for (let v = 0; v < nor.length; v += 3) { const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]) || 1; nor[v] /= l; nor[v + 1] /= l; nor[v + 2] /= l; }
  return nor;
}
// de qué elemento es cada punto: la descarga va encima; si no, el que más sube
const um = e => /oliva|barra/.test(e.forma.id ?? '') || e.forma.descarga ? .35 * e.altura : .15;
function duenos(g, F) {
  const n = g.x.length, quien = new Int16Array(n).fill(-1), marca = new Float32Array(n);
  for (let q = 0; q < n; q++) { let mejor = 0; g.p.elementos.forEach((e, k) => { const a = (g.dibujos?.[k] ?? g.aportes[k])[q]; const u = um(e); marca[q] = Math.max(marca[q], a / (2 * u)); if (a <= u) return; const v = a + (e.forma.descarga ? 100 : 0); if (v > mejor) { mejor = v; quien[q] = e.ref; } }); }
  return { quien, marca };
}
function malla(g, ox, F, colores, cuerpo) {
  const { ns, nr, x, y, z, zb } = g, n = ns * nr, N = 2 * n + 2 * ns, b = 2 * n, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), col2 = new Float32Array(N * 3), marca = new Float32Array(N), idx = [];
  for (let q = 0; q < n; q++) { pos.set([x[q] + ox, y[q], z[q]], 3 * q); pos.set([x[q] + ox, y[q], zb[q]], 3 * (n + q)); }
  for (let i = 0; i < ns; i++) { const q = i * nr; pos.set([x[q] + ox, y[q], z[q]], 3 * (b + i)); pos.set([x[q] + ox, y[q], zb[q]], 3 * (b + ns + i)); }
  for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, c = j * nr + k; idx.push(a, c, c + 1, a, c + 1, a + 1, n + a, n + c, n + c + 1, n + a, n + c + 1, n + a + 1); } idx.push(b + i, b + ns + i, b + ns + j, b + i, b + ns + j, b + j); }
  for (let v = 0; v < N; v++) { const f = v < n || cuerpo.length > 3 ? 1 : .8; col.set((v < n || cuerpo.length < 4 ? cuerpo.slice(0, 3) : cuerpo.slice(3)).map(c => c * f), 3 * v); }
  const D = duenos(g, F);
  for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) { const q = i * nr + k; let w = D.quien[q]; marca[q] = D.marca[q];
    for (let di = -1; di <= 1 && w < 0; di++) for (let dk = -1; dk <= 1 && w < 0; dk++) if (k + dk >= 0 && k + dk < nr) w = D.quien[((i + di + ns) % ns) * nr + k + dk];
    if (w >= 0) col2.set(hex(colores[w]), 3 * q); }
  return { pos, nor: normales(pos, idx), idx: new Uint32Array(idx), col, col2, marca, D };
}
// solo la pieza de un elemento, para levantarla (vista por capas)
function pieza(g, ox, ref, dz, color) {
  const { ns, nr, x, y, z } = g, n = ns * nr, k0 = g.p.elementos.findIndex(e => e.ref === ref), ap = g.dibujos?.[k0] ?? g.aportes[k0], s = q => ap[q] - .15, P = [], num = new Map(), sup = [], borde = [], c = hex(color);
  const en = q => { if (!num.has(q)) { num.set(q, P.length); P.push([x[q] + ox, y[q], z[q] + dz]); } return num.get(q); };
  const corte = (a, b) => { const k = Math.min(a, b) + '_' + Math.max(a, b); if (!num.has(k)) { const u = s(a) / (s(a) - s(b)); num.set(k, P.length); P.push([x[a] + u * (x[b] - x[a]) + ox, y[a] + u * (y[b] - y[a]), z[a] + u * (z[b] - z[a]) + dz]); } return num.get(k); };
  const T = (...v) => { const r = [], cor = []; v.forEach((a, i) => { const b = v[(i + 1) % 3]; if (s(a) > 0) r.push(en(a)); if ((s(a) > 0) !== (s(b) > 0)) { const m = corte(a, b); cor.push(m); r.push(m); } }); for (let i = 1; i + 1 < r.length; i++) sup.push(r[0], r[i], r[i + 1]); if (cor.length === 2) borde.push(cor); };
  for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; if (s(i * nr) > 0 && s(j * nr) > 0) borde.push([en(i * nr), en(j * nr)]); for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, e = j * nr + k; T(a, e, e + 1); T(a, e + 1, a + 1); } }
  const N = P.length, pos = new Float32Array([...P.flat(), ...P.flatMap(p => [p[0], p[1], p[2] - 2.2]), ...P.flat(), ...P.flatMap(p => [p[0], p[1], p[2] - 2.2])]), idx = [];
  for (let q = 0; q < sup.length; q += 3) idx.push(sup[q], sup[q + 1], sup[q + 2], N + sup[q], N + sup[q + 2], N + sup[q + 1]);
  for (const [a, b] of borde) idx.push(2 * N + a, 3 * N + a, 3 * N + b, 2 * N + a, 3 * N + b, 2 * N + b);
  const col = new Float32Array(N * 12); for (let q = 0; q < 4 * N; q++) col.set(q < N ? c : c.map(v => v * .75), 3 * q);
  return { pos, nor: normales(pos, idx), idx: new Uint32Array(idx), col };
}
function centros(g, D, F) {
  return F.map((f, ref) => { const P = []; for (let q = 0; q < g.x.length; q++) if (D.quien[q] === ref) P.push(q); if (!P.length) return null;
    const C = new Map(P.map(q => [Math.round(g.x[q] / 3) + ',' + Math.round(g.y[q] / 3), q])), L = [...C.values()], cx = L.reduce((s, q) => s + g.x[q], 0) / L.length, cy = L.reduce((s, q) => s + g.y[q], 0) / L.length;
    const q = L.reduce((a, c) => (Math.hypot(g.x[c] - cx, g.y[c] - cy) < Math.hypot(g.x[a] - cx, g.y[a] - cy) ? c : a)); return [g.x[q], g.y[q], g.z[q]]; });
}
// curvas de nivel reales de la cara de arriba, cada `cada` mm
function niveles(g, ox, im, cada) {
  const { ns, nr, x, y, z } = g; let s = '', zm = 0; for (const v of z) zm = Math.max(zm, v);
  const P = (a, b, h) => { const t = (h - z[a]) / (z[b] - z[a]), p = im.donde([x[a] + t * (x[b] - x[a]) + ox, y[a] + t * (y[b] - y[a]), h]); return (p.x * 1000).toFixed(1) + ' ' + (p.y * 1000 / im.prop).toFixed(1); };
  const T = (a, b, c) => { const lo = Math.min(z[a], z[b], z[c]), hi = Math.max(z[a], z[b], z[c]); for (let k = Math.ceil(lo / cada + 1e-6); k * cada < hi; k++) { const h = k * cada + .013, r = []; for (const [p, q] of [[a, b], [b, c], [c, a]]) if ((z[p] < h) !== (z[q] < h)) r.push(P(p, q, h)); if (r.length === 2) s += `M${r[0]}L${r[1]}`; } };
  for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, c = j * nr + k; T(a, c, c + 1); T(a, c + 1, a + 1); } }
  return s;
}
const cajaDe = (L, alto = 0) => { const c = [1e9, 1e9, 0, -1e9, -1e9, 0]; for (const { g, ox } of L) for (let q = 0; q < g.x.length; q++) { c[0] = Math.min(c[0], g.x[q] + ox); c[3] = Math.max(c[3], g.x[q] + ox); c[1] = Math.min(c[1], g.y[q]); c[4] = Math.max(c[4], g.y[q]); c[5] = Math.max(c[5], g.z[q] + alto); } return c; };
const guardado = {};
// vista = figura con los números puestos y, si se pide, las curvas de nivel
function escena(F, { giro, elev, colores, cuerpo, cada = 0, capas = 0, sep = 56, linea = '#fff', solo = null }) {
  if (est.i === '0') cada = 0; const k = [est.k, cada, solo, giro, elev, capas, sep, cuerpo].join('|'); if (guardado[k]) return guardado[k];
  const L = ['izq', 'der'].filter(p => !solo || p === solo).map(p => ({ p, ox: p === 'izq' ? -sep : sep, g: pie(p, F) })), mallas = [], M = [], guias = [];
  for (const l of L) { l.m = malla(l.g, l.ox, F, colores, cuerpo); l.c = centros(l.g, l.m.D, F);
    if (capas) { const b = pie(l.p, F.map(f => cat[f.id].descarga ? f : { ...f, i: null, d: null })), mb = malla(b, l.ox, F, colores, cuerpo), cb = centros(b, mb.D, F), c2 = l.m.col2;
      for (let q = 0; q < b.x.length; q++) if (mb.D.quien[q] < 0 && !(mb.marca[q] > 0)) { for (let i = 0; i < 3; i++) mb.col2[3 * q + i] = .35 * c2[3 * q + i] + .65 * cuerpo[i]; const r = l.m.D.quien[q]; mb.marca[q] = r >= 0 && cat[F[r].id].descarga ? 0 : l.m.marca[q]; }
      cb.forEach((c, r) => { if (c) l.c[r] = c; }); mallas.push(mb); } else mallas.push(l.m); }
  const alto = r => capas && !cat[F[r].id].descarga ? capas : 0;
  if (capas) for (const l of L) F.forEach((f, r) => { if (l.c[r] && alto(r)) mallas.push(pieza(l.g, l.ox, r, capas, colores[r])); });
  const im = visor.imagen(mallas, { giro, elev, caja: cajaDe(L, capas), lado: 2000 });
  for (const l of L) l.c.forEach((c, r) => { if (!c) return; const a = im.donde([c[0] + l.ox, c[1], c[2] + alto(r)]); M.push({ r, p: l.p, ...a }); if (alto(r)) { const b = im.donde([c[0] + l.ox, c[1], c[2]]); guias.push(`M${a.x * 1000} ${a.y * 1000 / im.prop}L${b.x * 1000} ${b.y * 1000 / im.prop}`); } });
  const cur = cada ? L.map(l => niveles(l.g, l.ox, im, cada)).join('') : '';
  const E = p => im.donde(p), pun = { talon: E([-sep, 0, 0]), puntas: [E([-sep, 250, 0]), E([sep, 250, 0])], t: [0, 78, 140, 250].map(y => E([sep, y, 0])) };
  return guardado[k] = { prop: im.prop, pun, html: `<img src="${im.src}" alt="Las dos plantillas, con sus elementos numerados"><svg class="cur" viewBox="0 0 1000 ${(1000 / im.prop).toFixed(1)}" fill="none" stroke="${linea}"><path d="${cur}" stroke-width="1" opacity=".55"/><path d="${guias.join('')}" stroke-width="2" stroke-dasharray="7 6"/></svg>${M.map(m => `<b class="n" data-m="${m.r}" data-p="${m.p}" style="left:${(m.x * 100).toFixed(2)}%;top:${(m.y * 100).toFixed(2)}%">${m.r + 1}</b>`).join('')}` };
}
// ---------- piezas de la hoja ----------
let F;
const v = x => x == null ? '<span class="no">no lleva</span>' : `<b>${x}</b> mm`, num = r => `<b class="n">${r + 1}</b>`;
const par = f => est.i === '0' ? `<p class="par"><b class="pz">${f.i != null && f.d != null ? 'En los dos pies' : f.i != null ? 'Solo pie izquierdo' : 'Solo pie derecho'}</b></p>` : `<p class="par"><span><i>Izquierdo</i> ${v(f.i)}</span><span><i>Derecho</i> ${v(f.d)}</span></p>`;
const t = f => textoFicha(f.id, cat[f.id].nombre), logo = '<div class="marca">limablue</div>';
const obs = '<div class="obs"><h2>Observaciones del médico</h2><i></i></div>', foot = `<footer><span>${PIE}</span><span>Lima Blue</span></footer>`;
const justa = l => l.length ? `<div class="meds ju">${l.map(m => `<div><span>${m[0]}</span><strong>${m[1]}</strong></div>`).join('')}</div>` : '';
const dl = a => `<dl>${a.map(([x, y]) => `<div><dt>${x}</dt><dd>${y}</dd></div>`).join('')}</dl>`;
const meds = l => est.i === '0' ? justa(JUSTA) : `<div class="meds">${l.map(m => `<div><span>${m[0]}</span>${m[1] === m[2] ? `<strong>${m[1] == null ? '<span class="no">no lleva</span>' : m[1] + '<small> mm</small>'}</strong><em>${m[1] == null ? 'ningún pie' : 'en los dos pies'}</em>` : `<strong>${m[1]} · ${m[2]}<small> mm</small></strong><em>izquierdo · derecho</em>`}</div>`).join('')}</div>`;
const CLARO = ['#00a3e0', '#0a5fe0', '#002f7a', '#58c4ee', '#6f9df0', '#0044ab'], NEON = ['#19c8ff', '#ffffff', '#8fc3ff', '#58e6f2', '#c9e4ff', '#4f9dff'], CELESTE = ['#12b8f5', '#ffffff', '#0a4fd0', '#5fe3f0', '#00307f', '#3b86f5'];
const P = {
  A: ['A · Holograma', () => { const e = escena(F, { giro: 28, elev: 48, colores: NEON, cuerpo: [.1, .36, .86], cada: 1.5, linea: '#bfe6ff' }), I = [], D = []; F.forEach((f, r) => (f.d == null ? I : f.i == null ? D : I.length <= D.length ? I : D).push(r));
    const col = (l, p) => `<section class="col info">${l.map(r => `<article data-a="${r}" data-p="${p}"><h3>${num(r)}${t(F[r]).nombre}</h3><p>${F[r].cli}</p><p class="tec">${t(F[r]).para}</p>${par(F[r])}</article>`).join('')}</section>`;
    return `<div class="hoja A${F.length > 3 ? " muchos" : ""}"><header>${logo}<div><h1>${NOM}</h1><p>Ficha de la plantilla ortopédica</p></div>${dl(DAT)}</header><div class="cuerpo">${col(I, 'izq')}<div class="caja"><div class="fig" style="--p:${e.prop}">${e.html}${e.pun.puntas.map((p, i) => `<span class="pp" style="left:${p.x * 100}%;top:${p.y * 100}%">${['Izquierdo', 'Derecho'][i]}</span>`).join('')}</div></div>${col(D, 'der')}</div>${meds(MED)}${obs}${foot}</div>`; }],
  B: ['B · Dos lecturas', () => { const e = escena(F, { giro: 0, elev: 90, colores: CLARO, cuerpo: [.86, .92, 1], cada: 1, linea: '#0044ab' });
    return `<div class="hoja B${F.length > 3 ? " muchos" : ""}"><header><div><h1>${NOM}</h1><p>Ficha de la plantilla ortopédica</p></div>${dl(DAT)}${logo}</header><div class="cuerpo"><section class="col info"><h2>Para usted</h2>${F.map((f, r) => `<article data-a="${r}" data-p="izq"><h3>${num(r)}${t(f).nombre}</h3><p class="gr">${f.cli}</p></article>`).join('')}</section>
<div class="caja"><div class="pies"><span>Izquierdo</span><span>Derecho</span></div><div class="fig" style="--p:${e.prop}">${e.html}${est.i === '0' ? '' : '<u class="alto"><span>250 mm</span></u>'}</div></div>
<section class="col info"><h2>Para su médico</h2>${F.map((f, r) => `<article data-a="${r}" data-p="der"><h3>${num(r)}${t(f).nombre}</h3><p>${t(f).para}</p>${par(f)}</article>`).join('')}</section></div>${meds(MED.slice(0, 4))}${obs}${foot}</div>`; }],
  C: ['C · Recorrido del pie', () => { const e = escena(F, { giro: 90, elev: 34, colores: CELESTE, cuerpo: [.62, .78, 1], cada: 1.5, sep: 54, linea: '#0044ab' }), Z = [['Talón', 'Donde el pie recibe el primer apoyo'], ['Arco y mediopié', 'Donde la plantilla acompaña la curva del pie y le da apoyo'], ['Antepié', 'Donde el pie empuja al caminar']];
    return `<div class="hoja C${F.length > 3 ? " muchos" : ""}"><div class="banda"><aside>${logo}<h1>${NOM}</h1>${dl(est.i === '0' ? DAT : [...DAT, ['Largo', '250 mm']])}</aside><div class="fig" style="--p:${e.prop}">${e.html}<span class="et" style="top:6%">Izquierdo</span><span class="et" style="bottom:12%">Derecho</span>${e.pun.t.slice(1, 3).map(p => `<s style="left:${p.x * 100}%"></s>`).join('')}${[0, 1, 2].map(i => `<span class="zo" style="left:${(e.pun.t[i].x + e.pun.t[i + 1].x) * 50}%">${['Talón', 'Arco', 'Antepié'][i]}</span>`).join('')}</div></div>
<div class="cuerpo">${Z.map(([a, b], z) => `<section class="info z${z}"><h2>${a}</h2><p class="gr">${b}</p>${est.i === '0' ? justa(JUSTA.filter(m => m[2] === z)) : meds(MED.filter(m => m[3] === z && m[0] !== 'Largo'))}${F.map((f, r) => f.zona === z ? `<article><h3>${num(r)}${t(f).nombre}</h3><p>${f.cli}</p><p class="tec">${t(f).para}</p>${par(f)}</article>` : '').join('')}</section>`).join('')}</div>${obs}${foot}</div>`; }],
  D: ['D · Por capas', () => { const e = escena(F, { giro: 32, elev: 38, colores: CELESTE, cuerpo: [.55, .73, 1], capas: 52, linea: '#d6efff' });
    return `<div class="hoja D${F.length > 3 ? " muchos" : ""}"><div class="panel">${logo}<p>Ficha de la plantilla ortopédica</p><h1>${NOM}</h1><div class="caja"><div class="fig" style="--p:${e.prop}">${e.html}${e.pun.puntas.map((p, i) => `<span class="pp" style="left:${p.x * 100}%;top:${p.y * 100}%">${['Izquierdo', 'Derecho'][i]}</span>`).join('')}</div></div><p class="nota">Las piezas están levantadas para que se vean. En la plantilla real todo es un solo cuerpo.</p></div><div class="der">${dl(DAT)}<section class="info">${F.map((f, r) => `<article>${num(r)}<div><h3>${t(f).nombre}</h3><p>${f.cli}</p><p class="tec">${t(f).para}</p></div>${par(f)}</article>`).join('')}<article>${'<b class="n base"></b>'}<div><h3>Base de la plantilla</h3><p>El cuerpo hecho a la medida del pie, con el arco y la copa del talón.</p></div></article></section>${meds(MED)}${obs}${foot}</div></div>`; }] };
// Escaneo de ejemplo (sin nombre; carpeta local que no se sube a GitHub), alineado como lo hace el programa (alinearEscaneo)
const ESC = {};
for (const [p, n] of [['izq', 'IZ'], ['der', 'DC']]) try { const r = await fetch(`../escaneos/Podoscan3D_${n}.stl`); if (!r.ok) throw 0; const e = orientar(leerSTL(await r.arrayBuffer())); ESC[p] = { m: medirEscaneo(e), malla: mallaEscaneo(e) }; } catch { /* sin escaneo: la ficha sale con la vista superior */ }
const HAY = ESC.izq && ESC.der, LARGO = HAY ? Math.round(Math.max(ESC.izq.m.largo, ESC.der.m.largo) + 8) : 250;
function centroPl(g, f) { let y1 = 0, lo = 1e9, hi = -1e9; for (const y of g.y) y1 = Math.max(y1, y); for (let q = 0; q < g.y.length; q++) if (Math.abs(g.y[q] / y1 - f) < .03) { lo = Math.min(lo, g.x[q]); hi = Math.max(hi, g.x[q]); } return [(lo + hi) / 2, f * y1]; }
function alinear({ m, malla: { pos, nor, idx } }, g, apoyo) {
  const S1 = [m.centro(.15), .15 * m.largo], S2 = [m.centro(.7), .7 * m.largo], I1 = centroPl(g, .15), I2 = centroPl(g, .7), a = Math.atan2(I2[0] - I1[0], I2[1] - I1[1]) - Math.atan2(S2[0] - S1[0], S2[1] - S1[1]), k = Math.cos(a), s = Math.sin(a);
  const P = new Float32Array(pos.length), N = new Float32Array(nor.length);
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i] - S1[0], y = pos[i + 1] - S1[1]; P[i] = x * k + y * s + I1[0]; P[i + 1] = -x * s + y * k + S1[1]; P[i + 2] = pos[i + 2] + apoyo; N[i] = nor[i] * k + nor[i + 1] * s; N[i + 1] = -nor[i] * s + nor[i + 1] * k; N[i + 2] = nor[i + 2]; }
  return { P, N, idx };
}
const mezcla = (a, b, u) => a.map((v, i) => v + (b[i] - v) * Math.min(Math.max(u, 0), 1));
const mover = (P, ox, dz) => { const r = new Float32Array(P); for (let i = 0; i < r.length; i += 3) { r[i] += ox; r[i + 2] += dz; } return r; };
// vistas rectas (como un plano): cámara exactamente de frente, sin inclinar. modo: 'pie' = plantilla sobre el escaneo; 'arriba'; 'lado'
const SEPE = 58;
function recta(F, modo, giro, solo = null) {
  const k = ['E', est.k, modo, giro, solo].join('|'); if (guardado[k]) return guardado[k];
  const CU = [.97, .985, 1], L = ['izq', 'der'].filter(p => !solo || p === solo).map(p => ({ p, ox: solo ? 0 : p === 'izq' ? -SEPE : SEPE, g: pie(p, F, LARGO) })), M = [], marcas = [], caja = [1e9, 1e9, 0, -1e9, -1e9, 0], entra = (x, y, z) => { caja[0] = Math.min(caja[0], x); caja[3] = Math.max(caja[3], x); caja[1] = Math.min(caja[1], y); caja[4] = Math.max(caja[4], y); caja[5] = Math.max(caja[5], z); };
  for (const l of L) { const { g, ox } = l, m = malla(g, ox, F, CLARO, [...CU, .56, .76, .99]), { ns, nr } = g, n = ns * nr; l.D = m.D;
    for (let q = 0; q < n; q++) entra(g.x[q] + ox, g.y[q], g.z[q]);
    if (modo === 'lado') { for (let v = 0; v < 2 * n; v++) m.marca[v] = 0;   // el elemento se marca en el costado donde está, no asomando por detrás
      for (let i = 0; i < ns; i++) { const w = m.D.quien[i * nr]; if (w >= 0) for (const v of [2 * n + i, 2 * n + ns + i]) { m.col2.set(hex(CLARO[w]), 3 * v); m.marca[v] = 1; } } }
    if (HAY && modo === 'pie') {   // solo en la vista de arriba: de costado los bordes del escaneo ensucian
      const a = alinear(ESC[l.p], g, 2), col = new Float32Array(a.P.length);
      for (let i = 0; i < a.P.length; i += 3) { col.set(mezcla([.74, .78, .84], [.98, .985, 1], (a.P[i + 2] - 2) / 13), i); entra(a.P[i] + ox, a.P[i + 1], 0); }
      M.push({ pos: mover(a.P, ox, -200), nor: a.N, idx: a.idx, col }); }
    if (modo === 'pie' && HAY) F.forEach((f, r) => { if (!g.p.elementos.some(e => e.ref === r)) return; const p = pieza(g, ox, r, 60, CLARO[r]); p.alfa = .72; M.push(p); }); else M.push(m);
    if (modo === 'pie') centros(g, m.D, F).forEach((q, r) => { if (q) marcas.push({ r, p: l.p, q: [q[0] + ox, q[1], q[2]] }); }); }
  const im = visor.imagen(M, { giro, elev: modo === 'lado' ? 0 : 90, caja: modo === 'pie' ? [caja[0], caja[1], -205, caja[3], caja[4], 70] : caja, lado: 2000 }), pt = p => { const d = im.donde(p); return `${(d.x * 1000).toFixed(1)} ${(d.y * 1000 / im.prop).toFixed(1)}`; };
  const borde = modo === 'lado' ? '' : L.map(({ g, ox }) => 'M' + Array.from({ length: g.ns }, (_, i) => pt([g.x[i * g.nr] + ox, g.y[i * g.nr], 0])).join('L') + 'Z').join('');
  const ejes = modo === 'pie' ? L.map(l => { const a = centroPl(l.g, .06), b = centroPl(l.g, .8), y = u => a[0] + (b[0] - a[0]) * u; return `M${pt([y(-.12) + l.ox, a[1] - .12 * (b[1] - a[1]), 0])}L${pt([y(1.32) + l.ox, a[1] + 1.32 * (b[1] - a[1]), 0])}`; }).join('') : '';
  return guardado[k] = { prop: im.prop, html: `<img src="${im.src}" alt=""><svg class="cur" viewBox="0 0 1000 ${(1000 / im.prop).toFixed(1)}" fill="none" stroke="#0044ab"><path d="${borde}" stroke-width="${modo === 'pie' ? 4 : 6}"/><path d="${ejes}" stroke-width="1.6" stroke-dasharray="26 7 5 7"/></svg>${marcas.map(m => { const d = im.donde(m.q); return `<b class="n" data-m="${m.r}" data-p="${m.p}" style="left:${d.x * 100}%;top:${d.y * 100}%">${m.r + 1}</b>`; }).join('')}` };
}
// E · Plano CAD (Ernesto, 29/12): distintas vistas, más CAD, con el escaneo del paciente y sin perspectiva
P.E = ['E · Plano CAD', () => {
  const a = recta(F, 'pie', 0), img = e => `<div class="v" style="--p:${e.prop}">${e.html}</div>`;
  const lado = (tit, gi, gd) => `<figure><figcaption>${tit}</figcaption>${[['izq', gi, 'Izq.'], ['der', gd, 'Der.']].map(([p, g, n]) => `<div class="fila"><span>${n}</span>${img(recta(F, 'lado', g, p))}</div>`).join('')}</figure>`;
  const par2 = (tit, e) => `<figure class="uno"><figcaption>${tit}</figcaption>${img(e)}<p><span>Izquierdo</span><span>Derecho</span></p></figure>`;
  const caja = [['Paciente', NOM, 'g'], ['Fecha', DAT[0][1]], ['Indicada por', DAT[1][1]], ['Plantilla', DAT[2][1], 'g'], ['Calzado', DAT[3][1]], ['Tipo de pie', JUSTA[0][1]]];
  return `<div class="hoja E${F.length > 3 ? ' muchos' : ''}"><div class="marco"><div class="cuerpo"><section class="col info"><h2>Para usted</h2>${F.map((f, r) => `<article data-a="${r}" data-p="izq"><h3>${num(r)}${t(f).nombre}</h3><p class="gr">${f.cli}</p></article>`).join('')}</section>
<div class="caja"><h4>${HAY ? 'Plantilla sobre el escaneo del pie' : 'Vista superior'}</h4><div class="fig" style="--p:${a.prop}">${a.html}</div><div class="pies"><span>Izquierdo</span><span>Derecho</span></div></div>
<section class="col info"><h2>Para su médico</h2>${F.map((f, r) => `<article data-a="${r}" data-p="der"><h3>${num(r)}${t(f).nombre}</h3><p>${t(f).para}</p>${par(f)}</article>`).join('')}</section></div>
<div class="vistas">${par2('Vista superior', recta(F, 'arriba', 0))}${lado('Lado interno', 90, -90)}${lado('Lado externo', -90, 90)}${par2('Desde el talón', recta(F, 'lado', 0))}</div>
<div class="bajo">${obs}<div class="cajetin"><div class="lg">${logo}<span>Ficha de la plantilla ortopédica</span></div>${caja.map(([x, y, k]) => `<div class="${k ?? ''}"><span>${x}</span><strong>${y}</strong></div>`).join('')}</div></div></div>${foot}</div>`; }];
window.revision = () => ({ LARGO, HAY: !!HAY, izq: ESC.izq?.m, der: ESC.der?.m });
const INFO = { 0: 'Info justa', 1: 'Info completa' }, K = { 1: 'Con 1 elemento', 3: 'Con 3', 6: 'Con 6' };
function ajustar() { document.querySelectorAll('.info').forEach(i => { const s = () => i.scrollHeight > i.clientHeight + 1; i.style.fontSize = ''; for (let q = 3.35; s() && q > 2.5; q -= .05) i.style.fontSize = q + 'mm'; }); const I = [...document.querySelectorAll('.info')], m = Math.min(...I.map(i => parseFloat(i.style.fontSize) || 3.35)); I.forEach(i => i.style.fontSize = m + 'mm'); lineas(); }
// línea de cada número a su texto
function lineas() {
  const h = $('.hoja'); h.querySelector('.lin')?.remove(); const A = [...h.querySelectorAll('[data-a]')]; if (!A.length) return; const o = h.getBoundingClientRect(); let d = '';
  for (const a of A) { const m = h.querySelector(`[data-m="${a.dataset.a}"][data-p="${a.dataset.p}"]`); if (!m) continue; const q = a.querySelector('h3').getBoundingClientRect(), c = m.getBoundingClientRect(), izq = a.dataset.p === 'izq', x0 = (izq ? a.getBoundingClientRect().right + 3 : a.getBoundingClientRect().left - 3) - o.left, y0 = q.top + 11 - o.top, x1 = (izq ? c.left : c.right) - o.left, y1 = c.top + c.height / 2 - o.top, xm = x0 + (izq ? 1 : -1) * 14; d += `M${x0} ${y0}H${xm}L${x1} ${y1}`; }
  h.insertAdjacentHTML('beforeend', `<svg class="lin"><path d="${d}"/></svg>`);
}
function pintar() {
  F = ELEM.slice(0, +est.k).sort((a, b) => ORDEN.indexOf(a.id) - ORDEN.indexOf(b.id)); if (!P[est.p]) est.p = 'A'; $('#hoja').innerHTML = P[est.p][1](); history.replaceState(null, '', '#' + new URLSearchParams(est));
  const bot = (id, o, c, f) => { $(id).innerHTML = Object.keys(o).map(k => `<button data-k="${k}" aria-pressed="${est[c] === k}">${f(o[k])}</button>`).join(''); $(id).onclick = e => { const k = e.target.dataset.k; if (k) { est[c] = k; pintar(); } }; };
  bot('#props', P, 'p', x => x[0]); bot('#casos', K, 'k', x => x); bot('#info', INFO, 'i', x => x); ajustar(); document.fonts.ready.then(ajustar);
}
window.maqueta = { est, pintar }; pintar();
