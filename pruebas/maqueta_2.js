// Maqueta 2: mesa celeste (Ernesto, 2026-12-14). No toca el programa: usa su motor y su visor con la horma de la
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
const cat = Object.fromEntries((await leer('elementos.json')).elementos.map(e => [e.id, e])), formas = Object.fromEntries(ORDEN.map(id => [id, prepararElemento(cat[id])]));
const sil = id => `<i class="sil" style="--im:url(../biblioteca/imagenes/${id}.png)"></i>`;

const S = { vista: 'inicio', paso: 2, modo: 'solido', camara: '3d', unir: true, pie: { izq: true, der: true },
  metodo: 'Fresado EVA', material: 'Relax S20', calzado: 'Deportivas', talla: '9',
  copa: [14, 14], arco: [20, 20], antepie: [2, 2], el: { oliva: 4, cuna_int_retropie: 4 } };
const MAT = { 'Fresado EVA': ['Relax S20', 'Protection S40', 'Dynamic S50'], 'Impresión 3D': ['Class TPU', 'Glam TPU', 'Resina 3D'], '3/4': ['Motion', 'Polipropileno'] };
const CALZ = ['Zapatos', 'Urbanas', 'Deportivas', 'Chimpunes', 'Running', 'Botas', 'Botines', 'Crocs', 'Sandalias', 'Mocasines', 'Tacos'];
const PAR = { arco: ['Alto de arco', 14, 32, .5], copa: ['Copa', 6, 20, .5], antepie: ['Antepié', 1, 5, .1] };
const PASOS = ['Base', 'Diseño', 'Imprimir', 'Exportar'];
// [paciente, [[diseño, paso en que va (4 = exportado)]], fecha]
const PAC = [
  ['Lucía Ejemplo', [['Deportivas, Relax S20', 2], ['Zapatos, Class TPU', 4]], 'hoy'],
  ['Marco Prueba', [['Chimpunes, Protection S40', 4]], 'hoy'],
  ['Elena Muestra', [['Botines, Glam TPU', 1]], 'ayer'],
  ['Tomás Ensayo', [['Crocs, Relax S20', 3], ['Running, Dynamic S50', 4], ['Urbanas, Relax S20', 4]], '11 dic'],
  ['Irene Modelo', [['Tacos, Motion', 4]], '10 dic'],
  ['Bruno Maqueta', [['Botas, Protection S40', 4], ['Sandalias, Relax S20', 4]], '9 dic']];
const largo = () => tallas.find(t => String(t.us) === S.talla)?.largo ?? 270;

// ---------- 3D ----------
const lienzo = document.createElement('canvas'); lienzo.className = 'vivo'; lienzo.setAttribute('aria-label', 'Plantillas en 3D; arrastre para mover y girar'); document.body.append(lienzo);
let visor = null; try { visor = crearVisor(lienzo); } catch { /* sin WebGL: queda el campo sin la pieza */ }
const OX = { izq: -60, der: 60 };
const mez = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// el mismo acabado de la Maqueta 1 (Ernesto, 2026-12-14): blanco, con los elementos en celeste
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
function generarYa(encuadra) {
  if (!visor || !lienzo.isConnected) return;
  const L = largo(), elementos = Object.entries(S.el).map(([id, a], ref) => ({ forma: formas[id], altura: a, ref, giro: 0, escala: [1, 1] }));
  const uno = (lado, i) => generar(horma, { lado, largo: L, copa: S.copa[i], arco: Math.max(S.arco[i], S.copa[i] + 2), antepie: S.antepie[i], arcoPos: .35, elementos });
  visor.poner(['izq', 'der'].filter(p => S.vista === 'inicio' || S.pie[p]).map(p => malla(uno(p, p === 'izq' ? 0 : 1), OX[p])));
  if (encuadra) {
    const asp = (lienzo.clientWidth || 1) / (lienzo.clientHeight || 1), k = Math.max(L / 2 * 1.1, 122 / asp) * (S.vista === 'inicio' ? .92 : 1) / .9525 / Math.sqrt(3);
    visor.encuadrar([-k, L / 2 - k, 8 - k, k, L / 2 + k, 8 + k]); visor.vista(S.vista === 'inicio' ? '3d' : S.camara);
  }
}
let pend; const refrescar = () => { clearTimeout(pend); pend = setTimeout(generarYa, 30); };

// ---------- Pantallas ----------
const ic = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const huella = '<path d="M9 21c-2 0-3-1.600-2.800-3.600.2-2.400-.9-4-1-7C5 6.500 7 3 10 3s4.600 3 4.200 6.500c-.3 2.700-1.700 4-1.700 7C12.500 19.500 11.200 21 9 21Z"/>';
const RIEL = [['inicio', 'Inicio', '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z"/>'], ['pacientes', 'Pacientes', '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c.5-4 3.300-6 7-6s6.500 2 7 6"/>'], ['diseno', 'Diseño', huella + '<path d="M17 6v12M15.500 6h3M15.500 18h3"/>'], ['biblioteca', 'Biblioteca', '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'],
  ['x', 'Fresado', '<path d="M9 3h6v6l-3 3-3-3ZM12 12v5M4 20h16"/>'], ['x', 'Impresión', '<path d="M5 4h14M12 4v5M9.500 9h5L12 12.500ZM5 20h14M7 17h10"/>'], ['x', 'Máquinas', '<circle cx="12" cy="12" r="3"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.500 6.500l2 2M15.500 15.500l2 2M17.500 6.500l-2 2M8.500 15.500l-2 2"/>'], ['x', 'Reportes', '<path d="M6 21V4h11l-2 4 2 4H6"/>']];
const rayas = (...g) => `<div class="rayas" aria-hidden="true">${g.map(([c, n]) => `<i class="${c}"></i>`.repeat(n)).join('')}</div>`;
const ley = (...g) => `<div class="ley">${g.map(([c, t, n]) => `<div><span class="${c}">${t}</span><b>${n}</b></div>`).join('')}</div>`;
const caso = ([n, d, f]) => `<button class="ficha caso ${d.length > 1 ? 'pila' : ''} ${d.length > 2 ? 'tres' : ''}" data-ir="diseno"><strong>${n}<span>${f}</span></strong><ul>${d.map(([t, p]) => `<li><span>${t}</span><span><span class="etapas" role="img" aria-label="Paso ${p} de 4">${[1, 2, 3, 4].map(i => `<i class="${i <= p ? 'a' : ''}"></i>`).join('')}</span><span class="nota" style="font-size:13px">${p === 4 ? 'Exportado' : PASOS[p - 1]}</span></span></li>`).join('')}</ul></button>`;
const P = {
  inicio: () => `<section class="ini"><div class="lugar" id="lugar"></div><div class="saludo"><h1 class="tit">Lucía Ejemplo quedó <em>en diseño</em></h1><p class="nota">Deportivas, Relax S20. Falta revisar y exportar.</p><button class="bot lleno" data-ir="diseno">Seguir diseñando</button></div>
    <div class="tarjetas"><button class="tar" data-ir="pacientes"><h2>Diseños de diciembre</h2><span class="num">48</span>${rayas(['a', 36], ['b', 9], ['', 3])}${ley(['a', 'Exportados', 36], ['b', 'En diseño', 9], ['', 'Sin empezar', 3])}</button>
      <div class="tar"><h2>Cómo se hacen</h2><span class="num">27 <span style="font-size:17px;font-weight:450;letter-spacing:0">van a fresado</span></span>${rayas(['a', 27], ['b', 15], ['', 6])}${ley(['a', 'Fresado EVA', 27], ['b', 'Impresión 3D', 15], ['', '3/4', 6])}</div>
      <button class="tar media" data-nada="Fresado"><h2>Cola de fresado</h2><span class="num">4</span><span class="nota">pares en espera</span></button><button class="tar media" data-nada="Reportes"><h2>Reportes</h2><span class="num">2</span><span class="nota">por resolver</span></button>
      <p class="nota" style="grid-column:1/-1;padding:0 4px">Cada raya es un diseño.</p></div></section>`,
  pacientes: () => `<section class="hoja"><div class="cab"><h1 class="tit">Pacientes de <em>Ernesto</em></h1><div class="der"><input class="busca" type="search" id="busca" placeholder="Buscar paciente" aria-label="Buscar paciente"><button class="bot" data-nada="Nuevo desde carpeta">Desde carpeta</button><button class="bot lleno" data-ir="diseno">Nuevo paciente</button></div></div><div class="casos" id="casos">${PAC.map(caso).join('')}</div></section>`,
  biblioteca: () => `<section class="hoja"><div class="cab"><h1 class="tit">Elementos <em>de la biblioteca</em></h1><div class="der"><button class="bot" data-nada="Hormas">Hormas</button><button class="bot" data-nada="Descargas">Descargas</button><button class="bot lleno" data-nada="Nuevo elemento">Nuevo elemento</button></div></div><div class="pzs">${ORDEN.map(id => `<button class="pz" data-nada="Editar ${cat[id].nombre}">${sil(id)}<div><b>${cat[id].nombre}</b><span class="num">${String(cat[id].altura).replace('.', ',')} mm</span></div></button>`).join('')}</div></section>`,
  diseno: () => `<section class="dis"><div class="panel"><div class="pasos" role="tablist" aria-label="Pasos">${PASOS.map((t, i) => `<button role="tab" data-paso="${i + 1}">${t}</button>`).join('')}</div><div class="cont" id="cont"></div></div>
    <div class="escena"><div id="lugar" style="position:absolute;inset:0"></div><div class="sup"><div class="grupo">${[['solido', 'Plantilla'], ['alturas', 'Alturas']].map(([v, t]) => `<button data-modo="${v}" class="${S.modo === v ? 'si' : ''}"><i class="mu ${v}"></i>${t}</button>`).join('')}</div><div class="grupo">${[['izq', 'Izquierdo'], ['der', 'Derecho']].map(([p, t]) => `<button data-pie="${p}" class="${S.pie[p] ? 'si' : ''}" aria-pressed="${S.pie[p]}">${t}</button>`).join('')}</div></div>
      <div class="inf"><div class="ficha pila"><strong style="font-size:20px;font-weight:500;letter-spacing:-.02em">Lucía Ejemplo</strong><div class="nota" id="resumen"></div></div><div style="display:grid;justify-items:end;gap:8px"><span class="escala" id="escala"></span><div class="grupo">${[['3d', '3D'], ['arriba', 'Arriba'], ['lado', 'Lado'], ['atras', 'Talón']].map(([v, t]) => `<button data-cam="${v}" class="${S.camara === v ? 'si' : ''}">${t}</button>`).join('')}</div></div></div></div></section>`,
};
const desl = (k, i, v, a, z, p, l, nom) => `<div class="desl" style="${l ? '' : 'grid-template-columns:minmax(0,1fr) 66px'}">${l ? `<label>${l}</label>` : ''}<input type="range" data-r="${k}:${i}" min="${a}" max="${z}" step="${p}" value="${v}" aria-label="${nom}" style="--p:${(v - a) / (z - a) * 100}%"><output class="num">${n1(v)}</output></div>`;
const ops = (k, l) => `<div class="dosc">${l.map(v => `<button data-pon="${k}=${v}" class="${S[k] === v ? 'si' : ''}" aria-pressed="${S[k] === v}">${v}</button>`).join('')}</div>`;
const sel = (k, t, l) => `<label class="sel"><span>${t}</span><select data-sel="${k}">${l.map(v => { const [a, b] = Array.isArray(v) ? v : [v, v]; return `<option value="${a}" ${S[k] === a ? 'selected' : ''}>${b}</option>`; }).join('')}</select></label>`;
const lin = l => `<div>${l.map(([a, b]) => `<div class="lin"><b>${a}</b><span>${b}</span></div>`).join('')}</div>`;
const PASO = {
  1: () => `<div><h3>Método</h3>${ops('metodo', Object.keys(MAT))}</div><div><h3>Material</h3>${ops('material', MAT[S.metodo])}</div>${sel('calzado', 'Tipo de calzado', CALZ)}${sel('talla', 'Talla (hombre)', tallas.map(t => [String(t.us), `US ${t.us}, EU ${t.eu}, ${t.largo} mm`]))}<div class="ult"><button class="bot" data-nada="Abrir escaneo">Abrir escaneo del pie</button><button class="bot" data-nada="Abrir muestra">Abrir muestra</button></div>`,
  2: () => `<label class="unir"><input type="checkbox" id="unir" ${S.unir ? 'checked' : ''}>Igual en los dos pies</label>${Object.entries(PAR).map(([k, [t, a, z, p]]) => `<div class="med"><div class="cab"><b>${t}</b><span class="nota">mm</span></div>${S.unir ? desl(k, 'x', S[k][0], a, z, p, '', t) : desl(k, 0, S[k][0], a, z, p, 'Izq', t + ' izquierdo') + desl(k, 1, S[k][1], a, z, p, 'Der', t + ' derecho')}</div>`).join('')}
    <div><h3>Elementos</h3><div class="elems">${ORDEN.map(id => `<button data-elem="${id}" class="${S.el[id] ? 'si' : ''}" aria-pressed="${!!S.el[id]}" title="${cat[id].nombre}" aria-label="${cat[id].nombre}">${sil(id)}</button>`).join('')}</div></div>
    ${Object.entries(S.el).map(([id, v]) => `<div class="med"><div class="cab"><b>${cat[id].nombre}</b><span class="nota">mm</span></div>${desl('el', id, v, .5, 10, .5, '', cat[id].nombre)}</div>`).join('')}`,
  3: () => `<p>${S.metodo === 'Fresado EVA' ? 'El par va a la fresadora, las dos plantillas en el mismo bloque.' : 'El par va a la impresora de cinta, una plantilla detrás de la otra.'}</p>${lin([['Método', S.metodo], ['Material', S.material], ['Máquina', S.metodo === 'Fresado EVA' ? 'Fresadora' : 'Impresora de cinta']])}<div class="ult"><button class="bot lleno" data-nada="Enviar a la cola">Enviar a la cola</button></div>`,
  4: () => `<p>Sin avisos en ninguno de los dos pies.</p>${lin([['Plantilla izquierda', 'STL'], ['Plantilla derecha', 'STL'], ['Código de la máquina', 'G-code'], ['Hoja del diseño', 'PDF']])}<div class="ult"><button class="bot lleno" data-nada="Exportar el par">Exportar el par</button></div>`,
};
function pintarPaso() {
  const c = $('#cont'); if (!c) return;
  const y = c.scrollTop, f = document.activeElement, foco = ['elem', 'pon', 'sel'].map(k => f?.dataset?.[k] ? `[data-${k}="${f.dataset[k]}"]` : null).find(Boolean) ?? (f?.id === 'unir' ? '#unir' : null);
  c.innerHTML = PASO[S.paso](); c.scrollTop = y; if (foco) c.querySelector(foco)?.focus({ preventScroll: true });
  document.querySelectorAll('[data-paso]').forEach(b => { b.setAttribute('aria-selected', +b.dataset.paso === S.paso); b.classList.toggle('hecho', +b.dataset.paso < S.paso); });
  $('#resumen').textContent = `${S.calzado}, ${S.material}, US ${S.talla} (${String(largo()).replace('.', ',')} mm)`;
  $('#escala').textContent = { alturas: 'Más azul, más alto', solido: '' }[S.modo];
}
function pintar() {
  $('#riel').innerHTML = `<div class="logo"><svg class="ic" viewBox="0 0 20 24" aria-hidden="true">${huella}</svg></div>` + RIEL.map(([v, t, d], i) => `<button ${v === 'x' ? `data-nada="${t}"` : `data-ir="${v}"`} class="${i === 7 ? 'fin' : ''}" ${S.vista === v ? 'aria-current="page"' : ''}>${ic(d)}${t}</button>`).join('');
  lienzo.remove(); $('#lado').innerHTML = P[S.vista](); $('#lado').scrollTop = 0;
  const l = $('#lugar'); if (l) { l.append(lienzo); requestAnimationFrame(() => generarYa(true)); }
  pintarPaso();
}
let tA; const aviso = t => { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(tA); tA = setTimeout(() => { a.hidden = true; }, 2600); };
const marcar = (k, b) => document.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle('si', x === b));
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.ir) { S.vista = d.ir; if (d.ir === 'inicio') S.modo = 'solido'; pintar(); }
  else if (d.nada) aviso(`${d.nada}: todavía no está en la maqueta`);
  else if (d.paso) { S.paso = +d.paso; $('#cont').scrollTop = 0; pintarPaso(); refrescar(); }
  else if (d.modo) { S.modo = d.modo; marcar('modo', b); pintarPaso(); refrescar(); }
  else if (d.cam) { S.camara = d.cam; marcar('cam', b); visor?.vista(d.cam); }
  else if (d.pie) { S.pie[d.pie] = !S.pie[d.pie]; b.classList.toggle('si', S.pie[d.pie]); b.setAttribute('aria-pressed', S.pie[d.pie]); refrescar(); }
  else if (d.pon) { const [k, v] = d.pon.split('='); S[k] = v; if (k === 'metodo') S.material = MAT[v][0]; pintarPaso(); refrescar(); }
  else if (d.elem) { if (S.el[d.elem]) delete S.el[d.elem]; else S.el[d.elem] = cat[d.elem].altura; pintarPaso(); refrescar(); }
});
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'busca') { const q = t.value.trim().toLowerCase(); document.querySelectorAll('#casos .caso').forEach((f, i) => { f.hidden = !PAC[i][0].toLowerCase().includes(q); }); }
  if (t.dataset.r) {
    const [k, i] = t.dataset.r.split(':'), v = +t.value;
    if (k === 'el') S.el[i] = v; else if (i === 'x') S[k] = [v, v]; else S[k][+i] = v;
    t.style.setProperty('--p', (v - t.min) / (t.max - t.min) * 100 + '%'); t.nextElementSibling.textContent = n1(v); refrescar();
  }
});
document.addEventListener('change', ev => { const t = ev.target; if (t.dataset.sel) { S[t.dataset.sel] = t.value; pintarPaso(); refrescar(); } if (t.id === 'unir') { S.unir = t.checked; if (S.unir) for (const k in PAR) S[k] = [S[k][0], S[k][0]]; pintarPaso(); refrescar(); } });
let tR; addEventListener('resize', () => { clearTimeout(tR); tR = setTimeout(() => generarYa(true), 150); });
window.maqueta = { S, pintar, generarYa };
pintar();
