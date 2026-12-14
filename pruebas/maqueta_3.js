// Maqueta 3: seguimiento (Ernesto, 2026-12-14). No toca el programa: usa su motor y su visor con la horma de la
// biblioteca y datos inventados. No guarda, no exporta.
import { prepararHorma, hormaConContorno, prepararElemento, generar } from '../motor/plantilla.js';
import { crearVisor } from '../app/visor.js';
const $ = s => document.querySelector(s), n1 = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
const leer = async r => (await fetch('../biblioteca/' + r)).json();

const bib = await leer('biblioteca.json'), tallas = (await leer(bib.cuadroTallas)).hombre;
const mh = bib.hormas.find(h => h.id === 'guia_tallas'), base = mh.base ? bib.hormas.find(h => h.id === mh.base) : mh;
let horma = prepararHorma(await leer(base.archivo), base.ref, { ...base.op, relieve: mh.relieve, copaLado: mh.copaLado });
if (mh.contorno) horma = { ...hormaConContorno(horma, (await leer(mh.contorno)).puntos), deMuestra: false };
const ORDEN = ['cuna_ext_antepie', 'cuna_int_antepie', 'cuna_ext_retropie', 'cuna_int_retropie', 'cuna_antisupinacion', 'arco_lateral', 'oliva', 'barra_metatarsal'];
const GRUPO = { 'Todos': ORDEN, 'Antepié': ['cuna_ext_antepie', 'cuna_int_antepie', 'oliva', 'barra_metatarsal'], 'Arco': ['arco_lateral', 'cuna_antisupinacion'], 'Retropié': ['cuna_ext_retropie', 'cuna_int_retropie', 'cuna_antisupinacion'] };
const cat = Object.fromEntries((await leer('elementos.json')).elementos.map(e => [e.id, e])), formas = Object.fromEntries(ORDEN.map(id => [id, prepararElemento(cat[id])]));
const sil = id => `<i class="sil" style="--im:url(../biblioteca/imagenes/${id}.png)"></i>`;

const S = { vista: 'inicio', paso: 2, modo: 'solido', camara: '3d', medir: 'Los dos', pie: { izq: true, der: true }, sel: 0, filtro: 'Todos',
  metodo: 'Fresado EVA', material: 'Relax S20', calzado: 'Deportivas', talla: '9',
  copa: [14, 14], arco: [20, 20], antepie: [2, 2], el: { oliva: 4, cuna_int_retropie: 4 } };
const MAT = { 'Fresado EVA': ['Relax S20', 'Protection S40', 'Dynamic S50'], 'Impresión 3D': ['Class TPU', 'Glam TPU', 'Resina 3D'], '3/4': ['Motion', 'Polipropileno'] };
const CALZ = ['Zapatos', 'Urbanas', 'Deportivas', 'Chimpunes', 'Running', 'Botas', 'Botines', 'Crocs', 'Sandalias', 'Mocasines', 'Tacos'];
const PAR = { antepie: ['Antepié', 1, 5, .1], arco: ['Alto de arco', 14, 32, .5], copa: ['Copa', 6, 20, .5] };
const PASOS = ['Base', 'Diseño', 'Imprimir', 'Exportar'];
// paso: en cuál va; 5 = ya exportado
const PAC = [
  { n: 'Lucía Ejemplo', f: 'hoy', d: [['Deportivas, Relax S20', 2], ['Zapatos, Class TPU', 5]], el: { oliva: 4, cuna_int_retropie: 4 } },
  { n: 'Marco Prueba', f: 'hoy', d: [['Chimpunes, Protection S40', 5]], el: { barra_metatarsal: 3 } },
  { n: 'Elena Muestra', f: 'ayer', d: [['Botines, Glam TPU', 1]], el: {} },
  { n: 'Tomás Ensayo', f: '11 dic', d: [['Crocs, Relax S20', 3], ['Running, Dynamic S50', 5], ['Urbanas, Relax S20', 5]], el: { cuna_ext_retropie: 4, cuna_ext_antepie: 3 } },
  { n: 'Irene Modelo', f: '10 dic', d: [['Tacos, Motion', 5]], el: { oliva: 4 } }];
const estado = p => p > 4 ? 'Exportado' : `En ${['base', 'diseño', 'imprimir', 'exportar'][p - 1]}`;
const largo = () => tallas.find(t => String(t.us) === S.talla)?.largo ?? 270;

// ---------- 3D ----------
const lienzo = document.createElement('canvas'); lienzo.className = 'vivo'; lienzo.setAttribute('aria-label', 'Plantillas en 3D; arrastre para mover y girar'); document.body.append(lienzo);
let visor = null; try { visor = crearVisor(lienzo); } catch { /* sin WebGL: queda el fondo sin la pieza */ }
let R = null;
const OX = { izq: -60, der: 60 };
const mez = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function malla(g, ox) {
  const { ns, nr, x, y, z, zb: zbg } = g, n = ns * nr, N = 2 * n + 2 * ns;
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), col2 = new Float32Array(N * 3), marca = new Float32Array(N);
  const entera = S.vista === 'diseno' && S.paso > 2, zb = q => entera ? Math.min(zbg[q], z[q] - 1) : z[q] - 1.4, b = 2 * n, idx = [];
  for (let q = 0; q < n; q++) { pos.set([x[q] + ox, y[q], z[q]], 3 * q); pos.set([x[q] + ox, y[q], zb(q)], 3 * (n + q)); }
  for (let i = 0; i < ns; i++) { const q = i * nr; pos.set([x[q] + ox, y[q], z[q]], 3 * (b + i)); pos.set([x[q] + ox, y[q], zb(q)], 3 * (b + ns + i)); }
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, c = j * nr + k; idx.push(a, c, c + 1, a, c + 1, a + 1, n + a, n + c, n + c + 1, n + a, n + c + 1, n + a + 1); }
    idx.push(b + i, b + ns + i, b + ns + j, b + i, b + ns + j, b + j);
  }
  for (let k = 0; k < idx.length; k += 3) {
    const a = 3 * idx[k], c = 3 * idx[k + 1], d = 3 * idx[k + 2];
    const ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
    const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx;
    for (const p of [a, c, d]) { nor[p] += mx; nor[p + 1] += my; nor[p + 2] += mz; }
  }
  for (let v = 0; v < nor.length; v += 3) { const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]) || 1; nor[v] /= l; nor[v + 1] /= l; nor[v + 2] /= l; }
  let zmax = 1; for (let q = 0; q < n; q++) zmax = Math.max(zmax, z[q]);
  for (let v = 0; v < N; v++) {
    const f = v < n ? 1 : .72; let c = [.99, .99, .985];
    if (S.modo === 'alturas') c = mez([1.2, 1.25, 1.3], [0, .36, .95], Math.min(1, Math.max(0, pos[3 * v + 2] / zmax)) ** .8);
    col.set(c.map(t => t * f), 3 * v); col2.set(S.modo === 'alturas' ? c : [.22, .62, 1], 3 * v);
  }
  g.p.elementos?.forEach((_, k) => { const ap = g.aportes[k]; for (let q = 0; q < n; q++) marca[q] = Math.max(marca[q], Math.min(Math.max(ap[q], 0) / .5, 1)); });
  return { pos, nor, idx: new Uint32Array(idx), col, col2, marca };
}
const elems = el => Object.entries(el).map(([id, a], ref) => ({ forma: formas[id], altura: a, ref, giro: 0, escala: [1, 1] }));
function generarYa(encuadra) {
  if (!visor || !lienzo.isConnected) return;
  const L = largo(), ini = S.vista === 'inicio', elementos = elems(S.el);
  const uno = (lado, i) => generar(horma, { lado, largo: L, copa: S.copa[i], arco: Math.max(S.arco[i], S.copa[i] + 2), antepie: S.antepie[i], arcoPos: .35, elementos });
  R = { izq: uno('izq', 0), der: uno('der', 1) };
  visor.poner(['izq', 'der'].filter(p => ini || S.pie[p]).map(p => malla(R[p], OX[p])));
  if (encuadra) {
    const asp = (lienzo.clientWidth || 1) / (lienzo.clientHeight || 1), k = Math.max(L / 2 * 1.1, 122 / asp) * (ini ? .9 : 1.12) / .9525 / Math.sqrt(3), dz = ini ? 0 : -6;
    visor.encuadrar([-k, L / 2 - k, 8 + dz - k, k, L / 2 + k, 8 + dz + k]); visor.vista(ini ? '3d' : S.camara);
  }
}
let pend; const refrescar = () => { clearTimeout(pend); pend = setTimeout(generarYa, 30); };
// retratos: la plantilla de cada paciente, para no usar fotos de personas
const FOTO = [];
{
  const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:-900px;top:0;width:260px;height:260px'; document.body.append(c);
  try {
    const v = crearVisor(c);
    for (const p of PAC) { v.poner([malla(generar(horma, { lado: 'der', largo: 260, copa: 14, arco: 20, antepie: 2, arcoPos: .35, elementos: elems(p.el) }), 0)]); const k = 92; v.encuadrar([-k, 130 - k, 8 - k, k, 130 + k, 8 + k]); FOTO.push(v.captura('3d')); }
  } catch { /* sin WebGL: quedan los círculos celestes */ }
  c.remove();
}
const cara = i => `<span class="cara">${FOTO[i] ? `<img src="${FOTO[i]}" alt="">` : ''}</span>`;

// ---------- Medidas sobre la plantilla ----------
function puntoDe(k) {
  const lado = S.pie.izq ? 'izq' : 'der', g = R?.[lado]; if (!g) return null;
  const L = largo(), n = g.ns * g.nr; let q = -1, m = -Infinity;
  for (let i = 0; i < n; i++) {
    const t = g.y[i] / L, v = k === 'arco' ? (t > .4 && t < .46 ? g.z[i] : -1e9) : k === 'copa' ? (t < .12 ? g.z[i] - 60 * Math.abs(t - .02) : -1e9) : -Math.abs(t - .84) * 400 - Math.abs(g.x[i]);
    if (v > m) { m = v; q = i; }
  }
  return q < 0 ? null : [g.x[q] + OX[lado], g.y[q], g.z[q]];
}
// camino en codo con las esquinas redondeadas, como la ruta de un mapa
function codo(a, b) {
  const mx = (a.x + b.x) / 2, r = Math.min(16, Math.abs(b.y - a.y) / 2, Math.abs(mx - a.x)), sx = Math.sign(b.x - a.x) || 1, sy = Math.sign(b.y - a.y) || 1;
  return `M${a.x} ${a.y}H${mx - sx * r}Q${mx} ${a.y} ${mx} ${a.y + sy * r}V${b.y - sy * r}Q${mx} ${b.y} ${mx + sx * r} ${b.y}H${b.x}`;
}
let ANC = null;
function hilos() {
  const h = $('#hilos'); if (!h || !visor) return;
  if (!ANC || ANC.de !== R || ANC.p !== S.pie.izq) { ANC = { de: R, p: S.pie.izq }; for (const k in PAR) ANC[k] = puntoDe(k); }
  const o = h.getBoundingClientRect(); let t = '';
  if (S.pie.izq || S.pie.der) for (const k in PAR) {
    const c = $('.cota.' + k), p = ANC[k] && visor.proyectar(ANC[k]); if (!c || !p?.visible) continue;
    const b = c.getBoundingClientRect(), der = p.x > b.left + b.width / 2 - o.left, a = { x: (der ? b.right : b.left) - o.left, y: b.top + b.height / 2 - o.top }, d = codo(a, p);
    t += `<path class="fun" d="${d}"/><path d="${d}"/><circle cx="${p.x}" cy="${p.y}" r="7"/>`;
  }
  h.innerHTML = t;
}
visor?.alDibujar(hilos);

// ---------- Pantallas ----------
const ic = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = { casa: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z"/>', pac: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c.5-4 3.300-6 7-6s6.500 2 7 6"/>', bib: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>', maq: '<path d="M9 3h6v6l-3 3-3-3ZM12 12v5M4 20h16"/>', rep: '<path d="M6 21V4h11l-2 4 2 4H6"/>', mas: '<path d="M12 5v14M5 12h14"/>', vis: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', atras: '<path d="M19 12H5M11 6l-6 6 6 6"/>', bus: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>', esc: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/>', carp: '<path d="M4 7a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/>' };
const via = (p, nav) => `<div class="via" ${nav ? 'role="tablist" aria-label="Pasos"' : `role="img" aria-label="${estado(p)}"`}>${PASOS.map((t, i) => { const c = i + 1 < p ? 'ya' : i + 1 === p ? 'aqui' : '', d = `<span class="pto">${ic(I.vis)}</span>${t}`; return nav ? `<button role="tab" aria-selected="${c === 'aqui'}" data-paso="${i + 1}" class="${c}">${d}</button>` : `<span class="${c}">${d}</span>`; }).join('')}</div>`;
const chip = p => `<span class="est ${p > 4 ? 'listo' : ''}">${estado(p)}</span>`;
const env = (p, i, extra) => `<button class="tar env" ${extra}>${cara(i)}<span><strong>${p.n}</strong><span class="nota">${p.d[0][0]}</span></span>${chip(p.d[0][1])}</button>`;
// arco que engorda a medida que avanza
function medidor(f, t) {
  const C = [150, 146], r = 128, pt = (a, rr) => `${(C[0] - rr * Math.cos(a)).toFixed(1)} ${(C[1] - rr * Math.sin(a)).toFixed(1)}`, A = Math.PI * f, N = 40, w = u => 1.5 + 9 * u ** 1.6, ext = [], int = [];
  for (let i = 0; i <= N; i++) { const u = i / N; ext.push(pt(A * u, r + w(u))); int.unshift(pt(A * u, r - w(u))); }
  return `<svg viewBox="0 0 300 152" role="img" aria-label="${t}"><path d="M${pt(A, r)}A${r} ${r} 0 0 1 ${pt(Math.PI, r)}" fill="none" stroke="#4a4e55" stroke-width="3"/><path d="M${ext.join('L')}L${int.join('L')}Z" fill="#6ea4f0"/><text x="150" y="104" font-size="50" font-weight="500" letter-spacing="-1.5">${Math.round(f * 100)} %</text><text x="150" y="132" font-size="15" style="fill:#b3b8bf">36 de 48</text></svg>`;
}
const barra = () => `<nav class="barra" aria-label="Secciones">${[['inicio', 'Inicio', I.casa], ['pacientes', 'Pacientes', I.pac], null, ['biblioteca', 'Biblioteca', I.bib], ['x', 'Máquinas', I.maq], ['x', 'Reportes', I.rep]].map(b => b ? `<button ${b[0] === 'x' ? `data-nada="${b[1]}"` : `data-ir="${b[0]}"`} class="${S.vista === b[0] ? 'si' : ''}" ${S.vista === b[0] ? 'aria-current="page"' : ''} aria-label="${b[1]}">${ic(b[2])}<span>${b[1]}</span></button>` : `<button class="nuevo" data-nuevo="1" aria-label="Nuevo diseño" title="Nuevo diseño">${ic(I.mas)}</button>`).join('')}</nav>`;
const P = {
  inicio: () => `<h1 class="tit">Hoy quedan <b>3 diseños</b> <span class="foto" aria-hidden="true">${FOTO[0] ? `<img src="${FOTO[0]}" alt="">` : ''}</span><br>por exportar</h1>
    <section class="ini"><div class="tar curso"><div class="lugar" id="lugar"></div><div class="sube"><div><h2>Lucía Ejemplo</h2><p class="nota">Deportivas, Relax S20, US 9</p></div></div><span class="est">En diseño</span>${via(2)}<button class="bot negro" data-ir="diseno">Seguir diseñando</button></div>
      <div class="tar negra medidor"><h2>Diseños de diciembre<br>ya exportados</h2>${medidor(36 / 48, '75 % exportado, 36 de 48')}</div>
      <button class="tar acc" data-nuevo="1"><strong>Nuevo<br>diseño</strong><span class="ico">${ic(I.mas)}</span></button><button class="tar acc" data-nada="Abrir muestra"><strong>Abrir muestra<br>o escaneo</strong><span class="ico">${ic(I.esc)}</span></button><button class="tar acc" data-nada="Fresado"><strong>4 pares en cola<br>de fresado</strong><span class="ico">${ic(I.maq)}</span></button></section>
    <div class="sub"><h2>Recientes</h2><button data-ir="pacientes">Ver todos</button></div><div class="rec">${[1, 2, 3].map(i => env(PAC[i], i, `data-pac="${i}"`)).join('')}</div>${barra()}`,
  pacientes: () => { const p = PAC[S.sel]; return `<div class="cab"><h1 class="tit">Pacientes de <b>Ernesto</b></h1><label class="busca">${ic(I.bus)}<input type="search" id="busca" placeholder="Buscar paciente" aria-label="Buscar paciente"></label><button class="bot" data-nada="Nuevo desde carpeta">${ic(I.carp)}Desde carpeta</button></div>
    <div class="dos"><div class="lis" id="lis">${PAC.map((q, i) => env(q, i, `data-pac="${i}" aria-pressed="${i === S.sel}"`)).join('')}</div>
      <section class="tar pila hoja"><div class="sube">${cara(S.sel)}<div><h2>${p.n}</h2><p class="nota">${p.d.length === 1 ? '1 diseño' : p.d.length + ' diseños'}, último cambio ${p.f}</p></div><button class="bot negro" data-nuevo="1">Nuevo diseño</button></div>${p.d.map(([t, k]) => `<button class="dise" data-ir="diseno"><span class="a">${t}${chip(k)}</span>${via(k)}</button>`).join('')}</section></div>${barra()}`; },
  biblioteca: () => `<div class="cab"><h1 class="tit">Elementos de la <b>biblioteca</b></h1><button class="bot" data-nada="Hormas">Hormas</button><button class="bot" data-nada="Descargas">Descargas</button><button class="bot negro" data-nada="Nuevo elemento">Nuevo elemento</button></div>
    <div class="filtro">${Object.keys(GRUPO).map(g => `<button data-filtro="${g}" class="${S.filtro === g ? 'si' : ''}" aria-pressed="${S.filtro === g}">${g}</button>`).join('')}</div><div class="pzs">${GRUPO[S.filtro].map(id => `<button class="tar pz" data-nada="Editar ${cat[id].nombre}">${sil(id)}<span>${cat[id].nombre}<b>${String(cat[id].altura).replace('.', ',')} mm</b></span></button>`).join('')}</div>${barra()}`,
  diseno: () => `<section class="esc"><header class="top"><button class="red" data-ir="inicio" aria-label="Volver al inicio">${ic(I.atras)}</button><div><h1>Lucía Ejemplo</h1><span class="nota" id="resumen"></span></div><div id="via" style="display:contents"></div><button class="bot negro" data-paso="4">Ir a exportar</button></header>
    <div class="lugar3"><div id="lugar" style="position:absolute;inset:0"></div><svg id="hilos" aria-hidden="true"></svg>${Object.entries(PAR).map(([k, [t]]) => `<div class="cota ${k}"><div class="n">${t}<span>mm</span></div><div class="m"><button class="mas" data-mas="${k}:-1" aria-label="Bajar ${t}">−</button><input data-val="${k}" inputmode="decimal" aria-label="${t} en milímetros"><button class="mas" data-mas="${k}:1" aria-label="Subir ${t}">+</button></div></div>`).join('')}</div>
    <aside class="tar pan" id="cont"></aside>
    <div class="barra" role="toolbar" aria-label="Vistas">${[['3d', '3D'], ['arriba', 'Arriba'], ['lado', 'Lado'], ['atras', 'Talón']].map(([v, t]) => `<button data-cam="${v}" class="${S.camara === v ? 'si' : ''}">${t}</button>`).join('')}<hr>${[['izq', 'Izquierdo'], ['der', 'Derecho']].map(([p, t]) => `<button data-pie="${p}" class="ojo ${S.pie[p] ? 'si' : ''}" aria-pressed="${S.pie[p]}">${t}</button>`).join('')}<hr><button data-modo="1" class="ojo ${S.modo === 'alturas' ? 'si' : ''}" aria-pressed="${S.modo === 'alturas'}">Alturas</button></div></section>`,
};
const ops = (k, l) => `<div class="ops">${l.map(v => `<button data-pon="${k}=${v}" class="${S[k] === v ? 'si' : ''}" aria-pressed="${S[k] === v}">${v}</button>`).join('')}</div>`;
const sel = (k, t, l) => `<label class="sel">${t}<select data-sel="${k}">${l.map(v => { const [a, b] = Array.isArray(v) ? v : [v, v]; return `<option value="${a}" ${S[k] === a ? 'selected' : ''}>${b}</option>`; }).join('')}</select></label>`;
const lin = l => `<div>${l.map(([a, b]) => `<div class="lin"><span>${a}</span><b>${b}</b></div>`).join('')}</div>`;
const PASO = {
  1: () => `<h2>Con qué se hace</h2><div><h3>Método</h3>${ops('metodo', Object.keys(MAT))}</div><div><h3>Material</h3>${ops('material', MAT[S.metodo])}</div>${sel('calzado', 'Tipo de calzado', CALZ)}${sel('talla', 'Talla (hombre)', tallas.map(t => [String(t.us), `US ${t.us}, EU ${t.eu}, ${t.largo} mm`]))}<div class="ult"><button class="bot" data-nada="Abrir escaneo">Abrir escaneo del pie</button><button class="bot" data-nada="Abrir muestra">Abrir muestra</button></div>`,
  2: () => `<h2>Medidas y elementos</h2><div><h3>Las medidas cambian en</h3>${ops('medir', ['Los dos', 'Izquierdo', 'Derecho'])}</div><div><h3>Elementos</h3><div class="elems">${ORDEN.map(id => `<button data-elem="${id}" class="${S.el[id] ? 'si' : ''}" aria-pressed="${!!S.el[id]}" title="${cat[id].nombre}" aria-label="${cat[id].nombre}">${sil(id)}</button>`).join('')}</div></div>
    ${Object.entries(S.el).map(([id, v]) => `<div class="des"><div class="n">${cat[id].nombre}<output>${n1(v)} mm</output></div><input type="range" data-r="${id}" min="0.5" max="10" step="0.5" value="${v}" aria-label="${cat[id].nombre}" style="--p:${(v - .5) / 9.5 * 100}%"></div>`).join('')}`,
  3: () => `<h2>En qué máquina</h2><p class="nota">${S.metodo === 'Fresado EVA' ? 'El par va a la fresadora, las dos plantillas en el mismo bloque.' : 'El par va a la impresora de cinta, una plantilla detrás de la otra.'}</p>${lin([['Método', S.metodo], ['Material', S.material], ['Máquina', S.metodo === 'Fresado EVA' ? 'Fresadora' : 'Impresora de cinta']])}<div class="ult"><button class="bot negro" data-nada="Enviar a la cola">Enviar a la cola</button></div>`,
  4: () => `<h2>Listo para exportar</h2><p class="nota">Sin avisos en ninguno de los dos pies.</p>${lin([['Plantilla izquierda', 'STL'], ['Plantilla derecha', 'STL'], ['Código de la máquina', 'G-code'], ['Hoja del diseño', 'PDF']])}<div class="ult"><button class="bot negro" data-nada="Exportar el par">Exportar el par</button></div>`,
};
const cuales = () => S.medir === 'Los dos' ? [0, 1] : S.medir === 'Izquierdo' ? [0] : [1];
function valores() {
  for (const k in PAR) { const i = $(`[data-val="${k}"]`), v = cuales().map(j => n1(S[k][j])); if (i) { i.value = v.length > 1 && v[0] !== v[1] ? v.join(' · ') : v[0]; i.style.fontSize = i.value.length > 5 ? '17px' : ''; } }
}
function poner(k, f) { const [, a, z] = PAR[k], v = [...S[k]]; for (const i of cuales()) v[i] = Math.round(Math.min(z, Math.max(a, f(v[i]))) * 10) / 10; S[k] = v; valores(); refrescar(); }
function pintarPaso() {
  const c = $('#cont'); if (!c) return;
  const y = c.scrollTop, f = document.activeElement, foco = ['elem', 'pon', 'sel', 'paso'].map(k => f?.dataset?.[k] ? `[data-${k}="${f.dataset[k]}"]` : null).find(Boolean);
  c.innerHTML = PASO[S.paso](); c.scrollTop = y; $('#via').innerHTML = via(S.paso, true); if (foco) $(foco)?.focus({ preventScroll: true });
  $('.top > .bot').style.visibility = S.paso === 4 ? 'hidden' : ''; $('#resumen').textContent = `${S.calzado}, ${S.material}, US ${S.talla}`; valores();
}
function pintar() {
  lienzo.remove(); $('#cuerpo').className = S.vista === 'diseno' ? 'mesa' : ''; $('#cuerpo').innerHTML = P[S.vista](); scrollTo(0, 0);
  const l = $('#lugar'); if (l) { l.append(lienzo); requestAnimationFrame(() => generarYa(true)); }
  pintarPaso();
}
let tA; const aviso = t => { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(tA); tA = setTimeout(() => { a.hidden = true; }, 2600); };
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.nuevo) { S.vista = 'diseno'; S.paso = 1; pintar(); }
  else if (d.ir) { if (d.ir === 'inicio') S.modo = 'solido'; if (d.ir === 'diseno') S.paso = 2; S.vista = d.ir; pintar(); }
  else if (d.pac) { S.sel = +d.pac; const ya = S.vista === 'pacientes'; S.vista = 'pacientes'; const q = ya ? $('#busca').value : ''; pintar(); if (q) { $('#busca').value = q; filtrar(); } if (ya) $(`[data-pac="${S.sel}"]`)?.focus({ preventScroll: true }); }
  else if (d.filtro) { S.filtro = d.filtro; pintar(); $(`[data-filtro="${d.filtro}"]`)?.focus(); }
  else if (d.nada) aviso(`${d.nada}: todavía no está en la maqueta`);
  else if (d.paso) { S.paso = +d.paso; $('#cont').scrollTop = 0; pintarPaso(); refrescar(); }
  else if (d.cam) { S.camara = d.cam; document.querySelectorAll('[data-cam]').forEach(x => x.classList.toggle('si', x === b)); visor?.vista(d.cam); }
  else if (d.modo) { S.modo = S.modo === 'alturas' ? 'solido' : 'alturas'; b.classList.toggle('si', S.modo === 'alturas'); b.setAttribute('aria-pressed', S.modo === 'alturas'); refrescar(); }
  else if (d.pie) { S.pie[d.pie] = !S.pie[d.pie]; b.classList.toggle('si', S.pie[d.pie]); b.setAttribute('aria-pressed', S.pie[d.pie]); refrescar(); }
  else if (d.pon) { const [k, v] = d.pon.split('='); S[k] = v; if (k === 'metodo') S.material = MAT[v][0]; pintarPaso(); refrescar(); }
  else if (d.elem) { if (S.el[d.elem]) delete S.el[d.elem]; else S.el[d.elem] = cat[d.elem].altura; pintarPaso(); refrescar(); }
  else if (d.mas) { const [k, s] = d.mas.split(':'); poner(k, v => v + s * PAR[k][3]); }
});
const filtrar = () => { const q = $('#busca').value.trim().toLowerCase(); document.querySelectorAll('#lis .env').forEach((f, i) => { f.hidden = !PAC[i].n.toLowerCase().includes(q); }); };
document.addEventListener('input', ev => {
  const t = ev.target; if (t.id === 'busca') filtrar();
  if (t.dataset.r) { S.el[t.dataset.r] = +t.value; t.style.setProperty('--p', (t.value - t.min) / (t.max - t.min) * 100 + '%'); t.previousElementSibling.querySelector('output').textContent = n1(+t.value) + ' mm'; refrescar(); }
});
document.addEventListener('change', ev => {
  const t = ev.target; if (t.dataset.sel) { S[t.dataset.sel] = t.value; pintarPaso(); refrescar(); }
  if (t.dataset.val) { const v = parseFloat(t.value.replace(',', '.')); if (Number.isFinite(v)) poner(t.dataset.val, () => v); else valores(); }
});
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.dataset?.val) ev.target.blur(); });
document.addEventListener('focusin', ev => { if (ev.target.dataset?.val) ev.target.select(); });
let tR; addEventListener('resize', () => { clearTimeout(tR); tR = setTimeout(() => generarYa(true), 150); });
window.maqueta = { S, pintar, generarYa };
pintar();
