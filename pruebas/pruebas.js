// Pruebas del motor. Cada prueba deja una fila en la página y en window.resultados.
import { bordeExterno, prepararHorma, prepararAcabado, generar as generarConBorde, medidas, lisura, solido, revisarSolido, volumen, aSTL } from '../motor/plantilla.js';

// El borde redondeado de la impresa (2026-12-28) afina a propósito el último milímetro del canto. Las pruebas de
// forma (pliegues, espesores, cantos, comparaciones) miran la plantilla de antes de redondear; el redondeo se prueba
// aparte en "Borde redondeado en la impresa".
const generar = (h, p) => { const g = generarConBorde(h, p); return g.zAntes ? { ...g, z: g.zAntes, zb: g.zbAntes, zAntes: null, zbAntes: null } : g; };

const leer = ruta => fetch(ruta).then(r => r.json());
const bib = await leer('../biblioteca/biblioteca.json');
const meta = bib.hormas[0];
const datos = await leer('../biblioteca/' + meta.archivo);
const horma = prepararHorma(datos, meta.ref);
const acabado = prepararAcabado(await leer('../biblioteca/' + bib.acabados[0].archivo));

const filas = [], resultados = {};
const prueba = (nombre, pasa, detalle) => { filas.push({ nombre, pasa, detalle }); resultados[nombre] = { pasa, detalle }; };
const n1 = v => v.toFixed(1), n2 = v => v.toFixed(2);
const muestrasProbadas = [];   // las muestras 2D que se leyeron (para la prueba de la forma de la muestra)

// 1. El contorno suave sigue al de la horma (fuera de las puntas, donde se redondea a propósito).
{
  let a = Infinity, b = -Infinity;
  for (const f of datos.estaciones) { a = Math.min(a, f.xi); b = Math.max(b, f.xd); }
  const cx = (a + b) / 2, yT = datos.puntaTalon[1];
  let dif = 0;
  for (const f of datos.estaciones) {
    const y = f.y - yT, t = y / horma.largo;
    if (t < 0.06 || t > 0.94) continue;
    const [xi, xd] = horma.borde(y);
    dif = Math.max(dif, Math.abs(xi - (f.xi - cx)), Math.abs(xd - (f.xd - cx)));
  }
  prueba('El contorno suave sigue a la horma', dif < 1, `diferencia máxima ${n2(dif)} mm; largo ${n1(horma.largo)}, ancho ${n1(horma.ancho)} mm`);
}

// 2. Resina para una talla real, con la base curva: medidas pedidas, canto mínimo, lisura y sólido cerrado.
const pedido = { largo: 240, antepie: 1.5, copa: 10, acabado, canto: 1.2 };
const pies = {};
for (const lado of ['izq', 'der']) {
  const g = generar(horma, { ...pedido, lado }), m = medidas(g), tri = solido(g), rev = revisarSolido(tri);
  pies[lado] = { g, m, tri };
  prueba(`Resina 240 mm, pie ${lado}: medidas`,
    Math.abs(m.largo - 240) < 0.05 && Math.abs(m.copa - 10) < 0.15 && Math.abs(m.antepie - 1.5) < 0.02,
    `largo ${n1(m.largo)}, ancho antepié ${n1(m.anchoAntepie)}, ancho talón ${n1(m.anchoTalon)}, ` +
    `copa ${n2(m.copa)} (de ${n2(m.copaMin)} a ${n2(m.copaMax)}), ` +
    `antepié ${n2(m.antepie)}, arco ${n1(m.arco)} mm a ${Math.round(m.arcoDesdeTalon * 100)} % desde el talón`);
  prueba(`Resina 240 mm, pie ${lado}: base curva`, m.espesor >= 1.19 && m.apoyo > 0.5,
    `canto mínimo ${n2(m.canto)} mm, espesor mínimo ${n2(m.espesor)} mm, apoya plano el ${Math.round(m.apoyo * 100)} % de la base`);
  prueba(`Resina 240 mm, pie ${lado}: sólido cerrado`, rev.cerrado,
    `${rev.triangulos} triángulos, ${rev.aristasMalas} aristas abiertas, volumen ${n1(volumen(tri))} cm³`);
}
{
  const l = lisura(pies.izq.g);
  // abajo se permite más: donde la base curva se une con la base plana hay un quiebre suave, como en la referencia
  prueba('Acabado liso', l.quiebreContorno < 4 && l.pliegueArriba < 12 && l.pliegueAbajo < 30,
    `mayor quiebre del contorno ${n1(l.quiebreContorno)}°, mayor pliegue arriba ${n1(l.pliegueArriba)}°, abajo ${n1(l.pliegueAbajo)}°`);
  const plano = solido(generar(horma, { largo: 240, antepie: 1.5, copa: 10, lado: 'izq' }));
  prueba('La base curva ahorra material', volumen(pies.izq.tri) < volumen(plano),
    `${n1(volumen(pies.izq.tri))} cm³ con base curva contra ${n1(volumen(plano))} cm³ con base plana`);
}
// 2b. Borde redondeado en la impresa: solo cambia el último milímetro hacia el borde, arriba baja y abajo sube en
// curva (sin pared recta), las medidas no cambian, el sólido queda cerrado y en EVA no se toca.
{
  const txt = [];
  let pasa = true;
  for (const lado of ['izq', 'der']) {
    const g = generarConBorde(horma, { ...pedido, lado }), s = generarConBorde(horma, { ...pedido, lado, bordeRedondo: false });
    let lejos = 0, pared = Infinity, paredAntes = Infinity, fino = Infinity;
    for (let i = 0; i < g.ns; i++) {
      const q0 = i * g.nr;
      pared = Math.min(pared, g.z[q0] - g.zb[q0]); paredAntes = Math.min(paredAntes, s.z[q0] - s.zb[q0]);
      for (let k = 0; k < g.nr; k++) {
        const q = q0 + k, d = Math.hypot(g.x[q] - g.x[q0], g.y[q] - g.y[q0]);
        if (d >= 1) lejos = Math.max(lejos, Math.abs(g.z[q] - s.z[q]), Math.abs(g.zb[q] - s.zb[q]));
        if (g.z[q] - g.zb[q] < -1e-6) fino = -1;
      }
    }
    const m = medidas(g), ms = medidas(s), dm = Math.max(...['largo', 'copa', 'arco', 'antepie', 'canto', 'espesor'].map(k => Math.abs(m[k] - ms[k])));
    const cerrado = revisarSolido(solido(g)).cerrado;
    const ok = lejos < 1e-6 && dm < 1e-6 && cerrado && fino >= 0 && pared < 0.3 * paredAntes;
    pasa &&= ok;
    txt.push(`resina ${lado}: ${ok ? 'bien' : 'MAL'} (pared del borde ${n2(pared)} mm, antes ${n2(paredAntes)}; a más de 1 mm cambia ${n2(lejos)} mm; medidas ${n2(dm)}; cerrado ${cerrado})`);
  }
  const e = generarConBorde(horma, { largo: 240, antepie: 2, copa: 12, lado: 'izq' });
  const evaIgual = !e.zAntes;
  pasa &&= evaIgual;
  txt.push(`EVA ${evaIgual ? 'sin cambio' : 'MAL: también se redondeó'}`);
  prueba('Borde redondeado en la impresa', pasa, txt.join(' · '));
}

// 3. El derecho es el espejo exacto del izquierdo.
{
  const a = pies.izq.g, b = pies.der.g; let d = 0;
  for (let q = 0; q < a.x.length; q++) d = Math.max(d, Math.abs(a.x[q] + b.x[q]), Math.abs(a.z[q] - b.z[q]), Math.abs(a.zb[q] - b.zb[q]));
  prueba('El pie derecho es espejo del izquierdo', d < 1e-4, `diferencia máxima ${d.toExponential(1)} mm`);
}

// 4. Tallas extremas de la tabla y un arco pedido a mano.
{
  const tallas = (await leer('../biblioteca/' + bib.tallas)).tallas;
  const chico = tallas[0], grande = tallas[tallas.length - 1];
  let bien = true, texto = [];
  for (const t of [chico, grande]) {
    const g = generar(horma, { largo: t.largo, antepie: 1.5, copa: 10, acabado, lado: 'izq' }), m = medidas(g);
    const rev = revisarSolido(solido(g));
    bien = bien && rev.cerrado && Math.abs(m.copa - 10) < 0.15 && Math.abs(m.largo - t.largo) < 0.05 && m.espesor >= 1.19;
    texto.push(`talla ${t.talla}: ${n1(m.largo)} × ${n1(m.anchoAntepie)} mm, copa ${n2(m.copa)}, arco ${n1(m.arco)}, canto ${n2(m.canto)}`);
  }
  prueba('Tallas 27 y 48', bien, texto.join(' · '));
  const m = medidas(generar(horma, { largo: 240, antepie: 1.5, copa: 10, arco: 18, lado: 'izq' }));
  prueba('Arco pedido de 18 mm', Math.abs(m.arco - 18) < 0.05 && Math.abs(m.copa - 10) < 0.15,
    `arco ${n2(m.arco)} mm, copa ${n2(m.copa)} mm`);
}

// 5. Elementos: cada uno llega a su altura, queda liso, no adelgaza el canto y deja el sólido cerrado.
{
  const { prepararElemento } = await import('../motor/plantilla.js');
  // las descargas hunden en vez de subir: tienen su propia prueba (18)
  const catalogo = (await leer('../biblioteca/elementos.json')).elementos.filter(e => !e.descarga);
  const texto = []; let bien = true;
  for (const e of catalogo) {
    const g = generar(horma, { ...pedido, lado: 'izq', elementos: [{ forma: prepararElemento(e), altura: e.altura }] });
    let mx = 0; for (const v of g.he) mx = Math.max(mx, v);
    const l = lisura(g), m = medidas(g), rev = revisarSolido(solido(g));
    // las cuñas que llenan en recta (retropié, 2026-11-24) suben su altura en el borde y además rellenan la curva de
    // la copa debajo de la recta: ahí pueden sumar más que su altura
    const alturaOk = e.llenar ? mx >= e.altura - 0.05 && mx <= e.altura + 6 : Math.abs(mx - e.altura) < 0.05;
    const ok = alturaOk && l.pliegueArriba < 12 && m.espesor >= 1.19 && rev.cerrado;
    bien = bien && ok;
    texto.push(`${e.nombre} ${n1(mx)} mm${ok ? '' : ` (pliegue ${n1(l.pliegueArriba)}°, cerrado ${rev.cerrado})`}`);
  }
  prueba(`Los ${catalogo.length} elementos`, bien, texto.join(' · '));
}

// 7. Ubicación del arco: el punto más alto va donde se pide; la copa y el antepié no cambian.
{
  const texto = []; let bien = true;
  for (const pos of [0.32, 0.48]) {
    const g = generar(horma, { ...pedido, lado: 'izq', arcoPos: pos }), m = medidas(g), l = lisura(g), rev = revisarSolido(solido(g));
    const ok = Math.abs(m.arcoDesdeTalon - pos) < 0.015 && Math.abs(m.copa - 10) < 0.15 && Math.abs(m.antepie - 1.5) < 0.02 && rev.cerrado && l.pliegueArriba < 12;
    bien = bien && ok;
    texto.push(`pedido ${Math.round(pos * 100)} % → ${Math.round(m.arcoDesdeTalon * 100)} %, copa ${n2(m.copa)}, pliegue ${n1(l.pliegueArriba)}°`);
  }
  prueba('Ubicación del arco', bien, texto.join(' · '));
}

// 8. Mover, girar y agrandar un elemento: cambia de lugar o de forma, pero no de altura.
{
  const { prepararElemento } = await import('../motor/plantilla.js');
  const oliva = (await leer('../biblioteca/elementos.json')).elementos.find(e => e.id === 'oliva');
  const forma = prepararElemento(oliva);
  const planta = extra => {
    const g = generar(horma, { ...pedido, lado: 'izq', elementos: [{ forma, altura: 4, ...extra }] });
    let sw = 0, cx = 0, cy = 0, sxx = 0, syy = 0, sxy = 0, mx = 0;
    for (let q = 0; q < g.he.length; q++) { const h = g.he[q]; mx = Math.max(mx, h); if (h > 0.5) { sw += h; cx += h * g.x[q]; cy += h * g.y[q]; } }
    cx /= sw; cy /= sw;
    for (let q = 0; q < g.he.length; q++) { const h = g.he[q]; if (h > 0.5) { sxx += h * (g.x[q] - cx) ** 2; syy += h * (g.y[q] - cy) ** 2; sxy += h * (g.x[q] - cx) * (g.y[q] - cy); } }
    return { cx, cy, eje: (0.5 * Math.atan2(2 * sxy, syy - sxx) * 180) / Math.PI, prop: Math.sqrt(syy / sxx), mx, cerrado: revisarSolido(solido(g)).cerrado };
  };
  const base = planta({}), movido = planta({ mover: [20, 5] }), girado = planta({ giro: 30 }), grande = planta({ escala: [1.3, 0.8] });
  const ok = Math.abs(movido.cy - base.cy - 20) < 1.5 && Math.abs(movido.cx - base.cx - 5) < 1.5 &&
    Math.abs(girado.eje - base.eje - 30) < 4 && Math.abs(girado.cy - base.cy) < 1.5 &&
    Math.abs(grande.prop / base.prop - 1.3 / 0.8) < 0.15 &&
    [movido, girado, grande].every(p => Math.abs(p.mx - 4) < 0.05 && p.cerrado);
  prueba('Mover, girar y agrandar elementos', ok,
    `movido ${n1(movido.cy - base.cy)} mm a los dedos y ${n1(movido.cx - base.cx)} a interno · girado ${n1(girado.eje - base.eje)}° · ` +
    `largo/ancho ×${n2(grande.prop / base.prop)} (pedido ×${n2(1.3 / 0.8)}) · altura ${n2(grande.mx)} mm`);
}

// 9. Escaneo del Podoscan (ejemplo en escaneos/): lado, largo y arco.
{
  const E = await import('../motor/escaneo.js'), texto = []; let bien = true, hay = false;
  for (const [archivo, lado] of [['Podoscan3D_IZ.stl', 'izq'], ['Podoscan3D_DC.stl', 'der']]) {
    const r = await fetch('../escaneos/' + archivo); if (!r.ok) continue; hay = true;
    const t = E.orientar(E.leerSTL(await r.arrayBuffer())), m = E.medirEscaneo(t);
    const ok = E.ladoPorNombre(archivo) === lado && m.internoHaciaMasX === (lado === 'izq') && m.largo > 240 && m.largo < 300 && m.arcoPos > 0.3 && m.arcoPos < 0.55;
    bien = bien && ok;
    texto.push(`${archivo}: ${n1(m.largo)} × ${n1(m.anchoAntepie)} mm, arco a ${Math.round(m.arcoPos * 100)} %`);
  }
  prueba('Escaneo del pie', bien, hay ? texto.join(' · ') : 'sin escaneo de ejemplo en escaneos/ (no se probó)');
}

// Los nombres de las muestras de ejemplo van en escaneos/ejemplos.json, que no se sube a GitHub: llevan el nombre del paciente.
const EJEMPLOS = await fetch('../escaneos/ejemplos.json').then(r => r.ok ? r.json() : null).catch(() => null) ?? { muestras: [], pdf: 'sin-ejemplo' };
// 10. Muestra 2D (ejemplos en escaneos/): contorno, medidas y pie.
{
  const M = await import('../motor/muestra.js'), texto = []; let bien = true, hay = false;
  for (const [archivo, lado, largo] of EJEMPLOS.muestras) {
    const r = await fetch('../escaneos/' + archivo); if (!r.ok) continue; hay = true;
    const buf = await r.arrayBuffer(), ppmm = M.escalaPNG(buf, archivo), bmp = await createImageBitmap(new Blob([buf]));
    const cv = new OffscreenCanvas(bmp.width, bmp.height), c = cv.getContext('2d'); c.drawImage(bmp, 0, 0);
    const a = M.analizarMuestra(c.getImageData(0, 0, bmp.width, bmp.height), ppmm);
    const ok = a.lado === lado && Math.abs(a.largo - largo) < 3 && a.ancho > 70 && a.ancho < 110;
    bien = bien && ok;
    texto.push(`${archivo.split('_')[0]}: ${n1(a.largo)} × ${n1(a.ancho)} mm, pie ${a.lado}`);
    muestrasProbadas.push({ archivo, a });
  }
  prueba('Muestra 2D', bien, hay ? texto.join(' · ') : 'sin muestras de ejemplo en escaneos/ (no se probó)');
}

// 11. Plantilla con la forma de la muestra: el borde sigue el contorno (a menos de 1 mm), mide lo mismo, la copa
// queda en su altura y el sólido es cerrado.
{
  const { hormaConContorno, generar: gen, solido: sol, revisarSolido: rev, medidas: med } = await import('../motor/plantilla.js');
  const M = await import('../motor/muestra.js'), texto = []; let bien = true;
  for (const { archivo, a } of muestrasProbadas) {
    const puntos = M.contornoParaReceta(a.contorno), h2 = hormaConContorno(horma, puntos);
    const g = gen(h2, { largo: h2.largo, ancho: h2.ancho, antepie: 1.5, copa: 10, lado: 'izq', acabado });
    const r = rev(sol(g)), m = med(g);
    // distancia de cada punto del contorno de la muestra al borde de la plantilla (mismo centrado que el motor)
    let x0 = Infinity, x1 = -Infinity; for (const [x] of puntos) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    const borde = []; for (let i = 0; i < g.ns; i++) borde.push([g.x[i * g.nr], g.y[i * g.nr]]);
    let peor = 0;
    for (const [x, y] of puntos) {
      const px = x - (x0 + x1) / 2; let d = Infinity;
      for (const [bx, by] of borde) d = Math.min(d, Math.hypot(bx - px, by - y));
      peor = Math.max(peor, d);
    }
    // borde prolijo: no cambia el largo ni el ancho en más de 1 mm
    const pr = M.contornoProlijo(a.contorno, 'prolijo'); let py0 = Infinity, py1 = -Infinity, px0 = Infinity, px1 = -Infinity;
    for (const [x, y] of pr) { px0 = Math.min(px0, x); px1 = Math.max(px1, x); py0 = Math.min(py0, y); py1 = Math.max(py1, y); }
    const okP = Math.abs(py1 - py0 - a.largo) < 1 && Math.abs(px1 - px0 - (x1 - x0)) < 1;
    const ok = r.cerrado && r.aristasMalas === 0 && Math.abs(m.largo - a.largo) < 1 && peor < 1.5 && Math.abs(m.copa - 10) < 0.3 && okP;
    bien = bien && ok;
    texto.push(`${archivo.split('_')[0]}: borde a ${n1(peor)} mm como mucho, largo ${n1(m.largo)} mm, copa ${n1(m.copa)} mm; prolijo ${n1(py1 - py0)} × ${n1(px1 - px0)} mm`);
  }
  prueba('Forma de la muestra', bien && muestrasProbadas.length > 0, muestrasProbadas.length ? texto.join(' · ') : 'sin muestras de ejemplo (no se probó)');
}

// 12. Muestra en PDF (tal como sale del escáner Epson): se lee la imagen y su resolución sin convertirla, y da las
// mismas medidas que el PNG convertido con muestra_a_png.ps1.
{
  const { imagenDePDF } = await import('../motor/pdf.js'), M = await import('../motor/muestra.js');
  const base = '../escaneos/' + EJEMPLOS.pdf;
  const rp = await fetch(encodeURI(base + '.pdf')), rn = await fetch(encodeURI(base + '_200dpi.png'));
  if (rp.ok && rn.ok) {
    const leer = async (bmp, ppmm) => { const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); c.drawImage(bmp, 0, 0); return M.analizarMuestra(c.getImageData(0, 0, bmp.width, bmp.height), ppmm); };
    const r = await imagenDePDF(await rp.arrayBuffer()), a = await leer(r.bmp, r.ppmm);
    const bufP = await rn.arrayBuffer(), b = await leer(await createImageBitmap(new Blob([bufP])), M.escalaPNG(bufP, '_200dpi'));
    const ok = Math.abs(a.largo - b.largo) < 1 && Math.abs(a.ancho - b.ancho) < 1 && a.lado === b.lado && Math.round(r.ppmm * 25.4) === 200;
    prueba('Muestra en PDF', ok, `PDF ${Math.round(r.ppmm * 25.4)} dpi: ${n1(a.largo)} × ${n1(a.ancho)} mm · PNG: ${n1(b.largo)} × ${n1(b.ancho)} mm`);
  } else prueba('Muestra en PDF', true, 'sin la muestra de ejemplo en escaneos/muestras (no se probó)');
}

// 13. Contacto total en el arco: con un "pie" que en el arco queda 4 mm más alto que la plantilla, la cara de arriba
// sube hasta tocarlo (al 100 %) o la mitad (al 50 %), sin tocar copa ni antepié, y el sólido sigue cerrado.
{
  const p0 = { largo: 250, antepie: 1.5, copa: 10, acabado, lado: 'izq' }, g0 = generar(horma, p0);
  // planta del pie de prueba: la plantilla + 4 mm en el arco (35 % a 50 % del largo), solo donde hay plantilla
  const ref = new Map(); for (let q = 0; q < g0.z.length; q++) ref.set(Math.round(g0.x[q]) + ',' + Math.round(g0.y[q]), g0.z[q]);
  const altura = (x, y) => { const z = ref.get(Math.round(x) + ',' + Math.round(y)); if (z == null) return null; const u = y / 250; return z + (u > 0.3 && u < 0.55 ? 4 : 0); };
  const res = [];
  for (const pct of [1, 0.5]) {
    const g = generar(horma, { ...p0, contacto: { altura, pct } });
    let sube = 0, n = 0, copaIgual = true;
    for (let q = 0; q < g.z.length; q++) {
      const u = g.y[q] / 250, d = g.z[q] - g0.z[q];
      if (u > 0.4 && u < 0.45) { sube += d; n++; }
      if (u < 0.12 || u > 0.75) copaIgual = copaIgual && Math.abs(d) < 0.01;
    }
    const r = revisarSolido(solido(g));
    res.push({ pct, sube: sube / n, ok: Math.abs(sube / n - 4 * pct) < 0.8 && copaIgual && r.cerrado && r.aristasMalas === 0 });
  }
  prueba('Contacto total en el arco', res.every(r => r.ok), res.map(r => `${r.pct * 100} %: sube ${n1(r.sube)} mm en el arco`).join(' · ') + '; copa y antepié sin cambios, sólido cerrado');
}

// 14. Altura del borde (Editar línea de corte en la vista de costado): +5 mm en el borde interno al 38 % del largo
// (campana de 60 mm). El borde interno sube 5 mm ahí, el externo no cambia y el sólido sigue cerrado. En el pie
// derecho igual (el interno es el espejo).
{
  const N = 201, interno = Array.from({ length: N }, (_, j) => { const t = Math.abs(j / (N - 1) - 0.38) / (30 / 250); return t < 1 ? 5 * 0.5 * (1 + Math.cos(Math.PI * t)) : 0; });
  const res = [];
  for (const lado of ['izq', 'der']) {
    const p0 = { largo: 250, antepie: 1.5, copa: 10, acabado, lado }, g0 = generar(horma, p0), g = generar(horma, { ...p0, alturaBorde: { interno } });
    // en el borde (anillo 0) cerca del 38 %: el punto más interno y el más externo
    let qi = null, qe = null; const s = lado === 'izq' ? 1 : -1;
    for (let i = 0; i < g.ns; i++) { const q = i * g.nr; if (Math.abs(g.y[q] / 250 - 0.38) < 0.01) { if (qi === null || s * g.x[q] > s * g.x[qi]) qi = q; if (qe === null || s * g.x[q] < s * g.x[qe]) qe = q; } }
    const r = revisarSolido(solido(g)), sube = g.z[qi] - g0.z[qi], ext = g.z[qe] - g0.z[qe];
    res.push({ lado, sube, ext, ok: Math.abs(sube - 5) < 0.3 && Math.abs(ext) < 0.01 && r.cerrado && r.aristasMalas === 0 });
  }
  prueba('Altura del borde editada', res.every(r => r.ok), res.map(r => `${r.lado}: interno +${n1(r.sube)} mm, externo ${n1(r.ext)} mm`).join(' · ') + '; sólido cerrado');
}

// 15. Caja de un elemento (forma editada con los puntos del cuadro): con todos los puntos corridos 10 mm hacia los
// dedos, la oliva queda igual pero 10 mm más adelante; con la caja sin mover, igual que sin caja.
{
  const { prepararElemento } = await import('../motor/plantilla.js');
  const oliva = (await leer('../biblioteca/elementos.json')).elementos.find(e => e.id === 'oliva');
  const p0 = { largo: 250, antepie: 1.5, copa: 10, acabado, lado: 'izq' };
  const caja = d => ({ u0: 0.4, u1: 0.8, v0: 0.2, v1: 0.85, nf: 5, nc: 5, d: Array.from({ length: 25 }, () => d) });
  const cima = def => {
    const g = generar(horma, { ...p0, elementos: [{ forma: prepararElemento(def), altura: 4 }] }), ap = g.aportes[0];
    let sw = 0, sy = 0, mx = 0; for (let q = 0; q < ap.length; q++) { sw += ap[q]; sy += ap[q] * g.y[q]; mx = Math.max(mx, ap[q]); }
    return { y: sy / sw, alto: mx };
  };
  const a = cima(oliva), b = cima({ ...oliva, caja: caja([0, 0]) }), c = cima({ ...oliva, caja: caja([10 / 250, 0]) });
  // caja de costado: todo el perfil al 150 % → la oliva queda 1,5 veces más alta
  const e = cima({ ...oliva, perfil: { u0: 0.4, u1: 0.8, f: [1.5, 1.5, 1.5, 1.5, 1.5] } });
  const ok = Math.abs(a.y - b.y) < 0.05 && Math.abs(c.y - a.y - 10) < 0.8 && Math.abs(c.alto - a.alto) < 0.1 && Math.abs(e.alto - 1.5 * a.alto) < 0.15;
  prueba('Caja de un elemento', ok, `sin mover: ${n1(b.y - a.y)} mm; corrida 10 mm: se movió ${n1(c.y - a.y)} mm, alto ${n1(a.alto)} → ${n1(c.alto)} mm; perfil al 150 %: alto ${n1(e.alto)} mm`);
}

// 16. Horma Crocs (biblioteca de hormas, 2026-11-16): copa recta (borde externo a 10 mm ± 0,6 del 3 % al 38 %,
// pedido de Ernesto), lado interno como la captura de LutraCAD (sube del talón a 20,8 mm al 39 % y baja hasta el
// 65 %; error < 1,2 mm), ancho de la captura de arriba y sólido cerrado.
{
  // desde el 2026-11-17 la Crocs se arma desde las capturas (base_crocs); el lado interno contra la captura está en la 19
  const m = bib.hormas.find(x => x.id === 'crocs'), b = bib.hormas.find(x => x.id === m.base);
  const h = prepararHorma(await leer('../biblioteca/' + b.archivo), b.ref, { ...b.op, copaLado: m.copaLado });
  const g = generar(h, { largo: 288, antepie: 1.5, copa: 10, arco: 20.8, canto: 1.2, acabado, lado: 'izq', arcoPos: m.valores.arcoPos }), md = medidas(g);
  // tramos de ~2,9 mm; el borde externo = puntos del contorno con x < 0 (pie izquierdo centrado)
  const N = 100, sil = new Array(N + 1).fill(0), ext = new Array(N + 1).fill(null), xmin = new Array(N + 1).fill(Infinity);
  for (let q = 0; q < g.x.length; q++) { const k = Math.round(g.y[q] / 288 * N); if (k >= 0 && k <= N) sil[k] = Math.max(sil[k], g.z[q]); }
  for (let i = 0; i < g.ns; i++) { const q = i * g.nr, k = Math.round(g.y[q] / 288 * N); if (k >= 0 && k <= N && g.x[q] < 0 && g.x[q] < xmin[k]) { xmin[k] = g.x[q]; ext[k] = g.z[q]; } }
  let dif = Math.abs(md.arco - 20.8), recta = 0;
  for (let k = Math.round(0.03 * N); k <= 0.38 * N; k++) if (ext[k] != null) recta = Math.max(recta, Math.abs(ext[k] - 10));
  // sin escalón en la punta del talón (borde de los primeros 6 mm parejo) y sin pliegues más fuertes que la guía
  // pliegue de arriba fuera del primer 2 % del talón (como la prueba 19: en la punta del talón los anillos del canto
  // están a décimas de mm y una diferencia de centésimas da ángulos que no se ven); el de abajo, como siempre
  const { lisura: lis } = await import('../motor/plantilla.js'), L = lis(g);
  { const { ns, nr, x, y } = g, fuera = z => { const nor = (a, b, c) => { const ux = x[b]-x[a], uy = y[b]-y[a], uz = z[b]-z[a], vx = x[c]-x[a], vy = y[c]-y[a], vz = z[c]-z[a]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx], l = Math.hypot(...n) || 1; return n.map(v => v / l); };
      let mx = 0; for (let i = 0; i < ns; i++) for (let k = 0; k < nr - 3; k++) { const j = (i + 1) % ns, a = i*nr+k; if (y[a] < 0.02 * 288 || Math.hypot(x[a+1]-x[a], y[a+1]-y[a]) < 0.15) continue;
        const n1 = nor(a, j*nr+k, j*nr+k+1), n2 = nor(a+1, j*nr+k+1, j*nr+k+2); mx = Math.max(mx, Math.acos(Math.min(1, Math.abs(n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]))) * 180 / Math.PI); }
      return mx; };
    L.pliegueArriba = fuera(g.z); L.pliegueAbajo = fuera(g.zb); }
  let t0 = Infinity, t1 = -Infinity;
  for (let i = 0; i < g.ns; i++) { const q = i * g.nr; if (g.y[q] < 6) { t0 = Math.min(t0, g.z[q]); t1 = Math.max(t1, g.z[q]); } }
  // abajo: el máximo está en el canto del acabado de resina (anillo 1, lado interno, mitad del largo): 25° con la base
  // EasyCAD, 28° con la Guía, 30,7° con la Crocs (antepié más ancho); no es arruga de la horma
  const rev = revisarSolido(solido(g)), ok = dif < 0.2 && recta < 0.6 && t1 - t0 < 1 && L.pliegueArriba < 9 && L.pliegueAbajo < 33 && Math.abs(md.copa - 10) < 0.15 && Math.abs(md.anchoAntepie / 288 - 0.366) < 0.01 && Math.abs(md.antepie - 1.5) < 0.05 && rev.cerrado;
  prueba('Horma Crocs', ok, `copa recta: borde externo a 10 mm ± ${n1(recta)} hasta el 38 %; arco ${n1(md.arco)} mm al ${Math.round(md.arcoDesdeTalon * 100)} %; ancho antepié ${n1(md.anchoAntepie)} mm (${n2(md.anchoAntepie / 288)} del largo); talón parejo ± ${n1(t1 - t0)} mm; pliegues ${n1(L.pliegueArriba)}° arriba, ${n1(L.pliegueAbajo)}° abajo; sólido ${rev.cerrado ? 'cerrado' : 'con fallas'}`);
}

// 17. Ancho del talón propio (2026-11-16): con escalaTalon 0,9 el talón queda 10 % más angosto, el antepié y el largo
// no cambian, la copa sigue en su valor y el sólido queda cerrado y liso.
{
  const { lisura: lis } = await import('../motor/plantilla.js');
  const p0 = { largo: 260, antepie: 1.5, copa: 10, canto: 1.2, acabado, lado: 'izq' };
  const a = medidas(generar(horma, p0)), g = generar(horma, { ...p0, escalaTalon: 0.9 }), b = medidas(g), L = lis(g);
  const ok = Math.abs(b.anchoTalon / a.anchoTalon - 0.9) < 0.015 && Math.abs(b.anchoAntepie - a.anchoAntepie) < 0.3 &&
    Math.abs(b.largo - a.largo) < 0.05 && Math.abs(b.copa - 10) < 0.2 && revisarSolido(solido(g)).cerrado && L.pliegueArriba < 9;
  prueba('Ancho del talón', ok, `talón ${n1(a.anchoTalon)} → ${n1(b.anchoTalon)} mm; antepié ${n1(a.anchoAntepie)} → ${n1(b.anchoAntepie)} mm; copa ${n2(b.copa)}; pliegue ${n1(L.pliegueArriba)}°`);
}

// 18. Descargas (2026-11-16): con espesor suficiente (antepié 3,5 mm) la descarga hunde su profundidad; con la
// plantilla fina (2 mm) pidiendo 4 mm nunca deja menos de 1 mm sobre la cara de abajo; la cara de abajo no cambia,
// sin pliegues y sólido cerrado.
{
  const { prepararElemento, lisura: lis } = await import('../motor/plantilla.js');
  const els = (await leer('../biblioteca/elementos.json')).elementos;
  const grueso = { largo: 260, antepie: 3.5, copa: 14, canto: 1.2, acabado, lado: 'izq' }, fino = { ...grueso, antepie: 2 };
  const res = {};
  for (const [id, alto, p0] of [['descarga_talon', 2, grueso], ['descarga_1mtt', 1.5, grueso], ['descarga_1mtt', 4, fino]]) {
    const sin = generar(horma, p0);
    const g = generar(horma, { ...p0, elementos: [{ forma: prepararElemento(els.find(e => e.id === id)), altura: alto }] });
    let hondo = 0, minEsp = Infinity, abajo = 0;
    for (let q = 0; q < g.z.length; q++) { hondo = Math.max(hondo, sin.z[q] - g.z[q]); if (g.he[q] < -0.01) minEsp = Math.min(minEsp, g.z[q] - g.zb[q]); abajo = Math.max(abajo, Math.abs(g.zb[q] - sin.zb[q])); }
    res[id + ' ' + alto] = { hondo, minEsp, abajo, L: lis(g), cerrado: revisarSolido(solido(g)).cerrado };
  }
  const t = res['descarga_talon 2'], m = res['descarga_1mtt 1.5'], m4 = res['descarga_1mtt 4'];
  const ok = Math.abs(t.hondo - 2) < 0.15 && Math.abs(m.hondo - 1.5) < 0.15 && m4.minEsp >= 0.99 && Object.values(res).every(r => r.abajo < 1e-6 && r.cerrado && r.L.pliegueArriba < 12);
  prueba('Descargas', ok, `con espesor 3,5: talón hunde ${n2(t.hondo)} de 2 mm, 1.er MTT ${n2(m.hondo)} de 1,5 mm; espesor 2 pidiendo 4 mm: queda ${n2(m4.minEsp)} mm de espesor mínimo; cara de abajo sin cambio; pliegues ${Object.values(res).map(r => n1(r.L.pliegueArriba)).join(' / ')}°`);
}

// 19. Hormas sacadas de las capturas de LutraCAD (2026-11-17): Guía de tallas (estándar) y Chimpunes (delgado).
// Lado interno (silueta) y borde externo comparados con lo medido en las capturas, cada 5 % del largo (error < 1 mm);
// talón parejo, sin pliegues fuera de la punta del talón y sólido cerrado.
{
  // Hormas armadas desde capturas (2026-11-17, herramientas/horma_de_capturas.js): con sus alturas propias, el lado
  // interno y el borde externo se comparan con lo medido en los costados de la captura, del 5 % al 90 % del largo
  const HC = await import('../herramientas/horma_de_capturas.js');
  const casos = {
    chimpunes: { interno: ['chimpunes_costado_interno.png', false], externo: ['chimpunes_costado_externo.png', true], copaHasta: 0.42 },
    crocs: { interno: ['crocs_costado.png', false], externo: ['crocs_costado2.png', true], copaHasta: 0.4 },
  };
  const pliegueFuera = g => {   // mayor ángulo entre caras vecinas de arriba, fuera del primer 2 % (punta del talón)
    const { ns, nr, x, y, z } = g, L = Math.max(...y); let mx = 0;
    const nor = (a, b, c) => { const ux = x[b]-x[a], uy = y[b]-y[a], uz = z[b]-z[a], vx = x[c]-x[a], vy = y[c]-y[a], vz = z[c]-z[a]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; const l = Math.hypot(...n) || 1; return n.map(v => v / l); };
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr - 2; k++) { const j = (i + 1) % ns, a = i*nr+k; if (y[a] < 0.02 * L) continue;
      const n1 = nor(a, j*nr+k, j*nr+k+1), n2 = nor(i*nr+k+1, j*nr+k+1, j*nr+k+2); mx = Math.max(mx, Math.acos(Math.min(1, Math.abs(n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]))) * 180 / Math.PI); }
    return mx;
  };
  const texto = []; let bien = true;
  for (const [id, c] of Object.entries(casos)) {
    const m = bib.hormas.find(x => x.id === id), b = bib.hormas.find(x => x.id === m.base);
    const ev = HC.evaluar(await leer('../biblioteca/' + b.archivo), { ...b.op, copaLado: m.copaLado }, 288), { g, sil, ext } = ev;
    const pI = await HC.perfilCostado('../biblioteca/hormas/referencias/' + c.interno[0], 288, c.interno[1]);
    const pE = await HC.perfilCostado('../biblioteca/hormas/referencias/' + c.externo[0], 288, c.externo[1]);
    // borde externo de la captura: recto a la altura de la copa hasta `copaHasta` (la línea blanca se pierde bajo la loma)
    // y desde ahí solo baja (en el antepié la línea blanca se confunde con la plantilla y la lectura cruda salta)
    const copaCap = pE.bordeExt(0.25), Eb = HC.gauss(HC.muestrear(pE.bordeExt, 100), 0.008);
    for (let k = 0; k <= 100; k++) Eb[k] = k / 100 < c.copaHasta ? copaCap : Math.min(Eb[k], Eb[k - 1], copaCap);
    let eM = 0, eE = 0;
    for (let k = 5; k <= 90; k++) { const t = k / 100; eM = Math.max(eM, Math.abs(sil[k] - pI.silueta(t)));
      if (t > 0.08) eE = Math.max(eE, Math.abs(ext[k] - Eb[k])); }
    // talón sin escalón: mayor salto de altura entre puntos vecinos del borde en los primeros 6 mm (el borde puede
    // subir parejo del lado externo al interno, como en la Guía con el arco C1: 13,4 → 14,6 mm)
    let t0 = 0, t1 = 0; for (let i = 0; i < g.ns; i++) { const q = i * g.nr, r = ((i + 1) % g.ns) * g.nr; if (g.y[q] < 6 && g.y[r] < 6) t1 = Math.max(t1, Math.abs(g.z[r] - g.z[q])); }
    const pf = pliegueFuera(g), md = medidas(g), cerrado = revisarSolido(solido(g)).cerrado;
    const ok = eM < 0.6 && eE < 0.6 && t1 - t0 < 0.3 && pf < 9 && Math.abs(md.copa - ev.ref.copa) < 0.2 && cerrado;
    bien = bien && ok;
    texto.push(`${m.nombre}: interno ±${n2(eM)} mm, borde externo ±${n2(eE)} mm, talón ±${n1(t1 - t0)}, pliegue ${n1(pf)}°, copa ${n1(md.copa)}, arco al ${Math.round(md.arcoDesdeTalon * 100)} %${cerrado ? '' : ', sólido abierto'}`);
  }
  // Guía de tallas (2026-11-17): copia del STL de referencia de Ernesto. Toda la cara de arriba comparada con el STL
  // (a 268 mm con copa 13, espesor 2 y arco 20,1, como el STL), sin los 3 anillos del canto.
  {
    const m = bib.hormas.find(x => x.id === 'guia_tallas'), b = bib.hormas.find(x => x.id === m.base);
    const h = prepararHorma(await leer('../biblioteca/' + b.archivo), b.ref, b.op);
    // la horma tal cual (formaArco 'horma'): el STL de referencia tiene el arco de LutraCAD, no la loma pareja (2026-12-04)
    const g = generar(h, { largo: 268, canto: 1.2, lado: 'izq', copa: 13, antepie: 2, arco: 20.1, arcoPos: m.valores.arcoPos, formaArco: 'horma' });
    const buf = await (await fetch('../biblioteca/hormas/referencias/guia_de_talla_L_optimizada_v2.stl')).arrayBuffer(), dv = new DataView(buf), nt = dv.getUint32(80, true);
    const R = 0.5, X0 = -146, Y0 = -1, NX = 186, NY = 542, Hm = new Float32Array(NX * NY).fill(-1);
    for (let t = 0; t < nt; t++) {
      const o = 84 + t * 50 + 12, v = []; for (let k = 0; k < 9; k++) v.push(dv.getFloat32(o + k * 4, true));
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = v, ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nz = ux * vy - uy * vx; if (nz / (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz) || 1) < 0.15) continue;
      for (let j = Math.max(0, Math.floor((Math.min(ay, by, cy) - Y0) / R)); j <= Math.min(NY - 1, Math.ceil((Math.max(ay, by, cy) - Y0) / R)); j++)
        for (let i = Math.max(0, Math.floor((Math.min(ax, bx, cx) - X0) / R)); i <= Math.min(NX - 1, Math.ceil((Math.max(ax, bx, cx) - X0) / R)); i++) {
          const wx = X0 + i * R - ax, wy = Y0 + j * R - ay, s = (wx * vy - wy * vx) / nz, r = (ux * wy - uy * wx) / nz;
          if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue; const z = az + s * uz + r * vz; if (z > Hm[j * NX + i]) Hm[j * NX + i] = z;
        }
    }
    // corrimiento en X: centro de la fila a 80 mm del talón en el STL y en la plantilla
    let ox = 0; { const a = [], c = []; for (let q = 0; q < g.x.length; q++) if (Math.abs(g.y[q] - 80) < 1) a.push(g.x[q]);
      for (let t = 0; t < nt; t++) { const o = 84 + t * 50 + 12; if (Math.abs(dv.getFloat32(o + 4, true) - 79.7) < 1) c.push(dv.getFloat32(o, true)); }
      ox = (Math.min(...c) + Math.max(...c)) / 2 - (Math.min(...a) + Math.max(...a)) / 2; }
    const errs = [];
    for (let i = 0; i < g.ns; i++) for (let k = 3; k < g.nr; k++) {
      const q = i * g.nr + k, ii = Math.round((g.x[q] + ox - X0) / R), jj = Math.round((g.y[q] - 0.335 - Y0) / R);
      if (ii < 0 || jj < 0 || ii >= NX || jj >= NY || Hm[jj * NX + ii] < 0) continue; errs.push(Math.abs(g.z[q] - Hm[jj * NX + ii]));
    }
    errs.sort((a, b) => a - b);
    const media = errs.reduce((s, e) => s + e, 0) / errs.length, p95 = errs[Math.floor(errs.length * 0.95)];
    const pf = pliegueFuera(g), md = medidas(g), cerrado = revisarSolido(solido(g)).cerrado;
    const ok = media < 0.12 && p95 < 0.35 && pf < 9 && Math.abs(md.copa - 13) < 0.2 && cerrado;
    bien = bien && ok;
    texto.unshift(`Guía de tallas (STL de Ernesto): diferencia media ${n2(media)} mm, 95 % < ${n2(p95)} mm, pliegue ${n1(pf)}°, copa ${n1(md.copa)}, arco al ${Math.round(md.arcoDesdeTalon * 100)} %${cerrado ? '' : ', sólido abierto'}`);
  }
  prueba('Hormas de las capturas', bien, texto.join(' · '));
}

// 20. G-code de la fresadora de EVA (Sensor Medica VX1R / EdingCNC, 2026-11-17): mismo formato que los trabajos de la
// máquina (encabezado, G28 M5 % al final), izquierda en Y positivo y derecha en Y negativo con el arco hacia el centro,
// entra en el bloque de 350 × 260, la bola de 10 mm nunca baja de la superficie y avisa si el bloque no alcanza.
{
  const { gcodeEVA } = await import('../motor/fresado.js');
  const m = bib.hormas.find(x => x.id === 'guia_tallas'), b = bib.hormas.find(x => x.id === m.base);
  const h = prepararHorma(await leer('../biblioteca/' + b.archivo), b.ref, b.op), p = { largo: 290, antepie: 2, copa: 14, arco: 20, canto: 1.2, arcoPos: 0.4 };
  const gi = generar(h, { ...p, lado: 'izq' }), gd = generar(h, { ...p, lado: 'der' }), r = gcodeEVA(gi, gd, { nombre: 'prueba', bloque: { alto: 26 } });
  const L = r.texto.trim().split('\n'), cab = L.slice(1, 9).join(' ') === '% G90 G28 S24000 M03 G64 F14400 G01 Z55.00', pie = L.slice(-4).join(' ') === 'G01 Z55.00 G28 M5 %';
  let x = 0, y = 0, z = 0, X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity, zMin = Infinity, arcoI = [-1], arcoD = [-1], pts = [];
  for (const l of L) { const a = l.match(/X(-?[\d.]+)/), c = l.match(/Y(-?[\d.]+)/), d = l.match(/Z(-?[\d.]+)/); if (a) x = +a[1]; if (c) y = +c[1]; if (d) z = +d[1];
    if (!l.startsWith('G01') || z >= 50) continue; X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); zMin = Math.min(zMin, z);
    if (z > 1.5) { pts.push([x, y, z]); if (x > -110) { if (y > 0 && z > arcoI[0]) arcoI = [z, y]; if (y < 0 && z > arcoD[0]) arcoD = [z, y]; } } }
  // la bola (centro en z + 5) no entra en la plantilla: se miran 400 puntos contra la superficie del pie izquierdo
  const Lg = Math.max(...gi.y); let xmax = -Infinity; for (const v of gi.x) xmax = Math.max(xmax, v);
  let pen = 0; const izqPts = pts.filter(q => q[1] > 0);
  for (let s = 0; s < 400; s++) { const [px, py, pz] = izqPts[Math.floor(s * izqPts.length / 400)];
    for (let q = 0; q < gi.x.length; q += 3) { const sx = gi.y[q] - Lg / 2, sy = 7 + xmax - gi.x[q], dd = Math.hypot(sx - px, sy - py); if (dd > 5) continue;
      pen = Math.max(pen, gi.z[q] - (pz + 5 - Math.sqrt(25 - dd * dd))); } }
  const bajo = gcodeEVA(gi, gd, { bloque: { alto: 15 } }).avisos.length > 0;
  const ok = cab && pie && !r.avisos.length && X0 >= -175 && X1 <= 175 && Y0 >= -130 && Y1 <= 130 && zMin >= 0.99 && Math.abs(arcoI[0] - 20) < 0.5 &&
    arcoI[1] > 0 && arcoI[1] < 35 && arcoD[1] < 0 && arcoD[1] > -35 && pen < 0.15 && bajo;
  prueba('G-code fresadora EVA', ok, `${r.lineas} líneas; X ${n1(X0)} a ${n1(X1)}, Y ${n1(Y0)} a ${n1(Y1)} (bloque ±175 × ±130); Z mín ${n2(zMin)}; arco izq ${n1(arcoI[0])} mm en Y ${n1(arcoI[1])}, der en Y ${n1(arcoD[1])}; la bola entra ${n2(Math.max(pen, 0))} mm; avisa bloque bajo: ${bajo ? 'sí' : 'no'}`);
  // Mesa de trabajo (2026-11-19, Inicio → Máquinas): la de fábrica da el mismo G-code de siempre; giro, dejar de más
  // arriba, contorno apagado y corte más afuera cambian lo que corresponde
  const { opcionesGcode, MESAS_FABRICA } = await import('../app/maquinas.js');
  // la mesa como LutraCAD, por su id (auditoría 2026-12-21: desde que la de Aspire va primera, estas pruebas tomaban la otra)
  const LUTRA = MESAS_FABRICA.find(x => x.id === 'vx1r');
  // 2026-12-04: los avances salen de la mesa (de fábrica, acabado 6600); con 6000 da el G-code de siempre
  const fab = gcodeEVA(gi, gd, { ...opcionesGcode({ ...LUTRA, fAcabado: 6000 }, 26), nombre: 'prueba' });
  const zMax = t => Math.max(...t.split('\n').filter(l => /^G01 X.* Z/.test(l)).map(l => +l.match(/Z(-?[\d.]+)/)[1]));
  const otra = gcodeEVA(gi, gd, { ...opcionesGcode({ ...LUTRA, husillo: 18000, sobreespesor: 0.5, contorno: false }, 26), nombre: 'prueba' });
  const afuera = gcodeEVA(gi, gd, { ...opcionesGcode({ ...LUTRA, margenContorno: 3 }, 26), nombre: 'prueba' });
  const minX = t => Math.min(...t.split('\n').filter(l => /^G01 X/.test(l)).map(l => +l.match(/X(-?[\d.]+)/)[1]));
  const okMesa = fab.texto === r.texto && otra.texto.includes('S18000') && Math.abs(zMax(otra.texto) - zMax(r.texto) - 0.5) < 0.02 &&
    !otra.texto.includes('G01 Z15.00') && r.texto.includes('G01 Z15.00') && minX(afuera.texto) < minX(r.texto) - 2.5 &&
    // seguridad (auditoría 2026-11-19): altura segura de 30 mm con un bloque de 26 → no se genera
    gcodeEVA(gi, gd, { ...opcionesGcode({ ...LUTRA, zSeguro: 30 }, 26) }).avisos.some(a => /altura segura/.test(a));
  // 2026-11-21 (Ernesto: en el pie derecho la fresa mordió el arco): también ENTRE los puntos la bola no entra, en los
  // dos pies, y el contorno baja fuera de la plantilla, en la punta de los dedos, no junto al arco
  const { revisarTrayecto } = await import('../motor/fresado.js');
  // 2026-11-27 (Ernesto: lo configura un técnico): inicio y final propios, pausa, G00, decimales, cero corrido,
  // desbaste y entrada del contorno. El desbaste y el cero corrido no hacen que la bola entre en la plantilla.
  {
    // cero como en LutraCAD: lado X− y lado Y− del bloque (la esquina) y arriba; contorno con su velocidad y su G-code
    const mesa = { ...LUTRA, inicio: '(({nombre}))\n%\nG90 G17 G21\nM03 S{S}\nM08', final: 'M09\nM5\nM30\n%', espera: 3, trasladarG00: true, decimales: 3,
      ceroModoX: 'menos', ceroModoY: 'menos', ceroModoZ: 'arriba', desbasteTipo: 'niveles', desbaste: 8, desbastePaso: 0.5, desbasteSobre: 0, entradaContorno: 6, antesContorno: '(CONTORNO)\nM00', despuesContorno: '(FIN CONTORNO)',
      fEntrada: 1500, fAcabado: 6000, fContorno: 1200 };
    const op = { ...opcionesGcode(mesa, 26), nombre: 'tecnico' }, t = gcodeEVA(gi, gd, op), T = t.texto.trim().split('\n');
    const iC = T.indexOf('(CONTORNO)'), contF = T.slice(iC).filter(l => /^F\d/.test(l) && l !== 'F14400' && l !== 'F900');
    const okContorno = iC > 0 && T[iC + 1] === 'M00' && T[iC - 1] === 'G00 Z29.000' && contF.length > 0 && contF.every(l => l === 'F1200') && T.indexOf('(FIN CONTORNO)') === T.length - 5;
    const okIni = okContorno && T.slice(0, 6).join('|') === '((tecnico))|%|G90 G17 G21|M03 S24000|M08|G04 P3' && T.slice(-4).join('|') === 'M09|M5|M30|%';
    const okG0 = T[7] === 'G00 Z29.000' && T.some(l => /^G00 X[\d.]+ Y[\d.]+$/.test(l)) && !T.some(l => /^G01 Z55/.test(l));
    // con el cero en la esquina del bloque (175, 130) y arriba (−26): todo queda en X 0…350, Y 0…260, Z −26…+29
    const rango = k => { let a = Infinity, b = -Infinity; for (const l of T) { if (!/^G0[01]/.test(l)) continue; const m = l.match(new RegExp(k + '(-?[\\d.]+)')); if (m) { a = Math.min(a, +m[1]); b = Math.max(b, +m[1]); } } return [a, b]; };
    const [x0, x1] = rango('X'), [y0, y1] = rango('Y'), [z0, z1] = rango('Z');
    const okCero = x0 > 0 && x1 < 350 && y0 > 0 && y1 < 260 && z0 > -26 && z1 <= 29.0001;
    const okDec = T.filter(l => /^G01 X/.test(l)).every(l => /X-?\d+\.\d{3}\b/.test(l));
    const sinDesb = gcodeEVA(gi, gd, { ...op, desbasteTipo: 'ninguno' }), rev = revisarTrayecto(gi, gd, t.texto, { ...op, hasta: t.inicioContorno });
    const okDesb = t.lineas > sinDesb.lineas * 1.2 && t.minutos > sinDesb.minutos && Math.max(rev.izq.mm, rev.der.mm) < 0.06;
    const okTec = okIni && okG0 && okCero && okDec && okDesb;
    prueba('Mesa de trabajo: ajustes del técnico', okTec, `contorno con F1200 y su G-code antes y después: ${okContorno ? 'sí' : 'no'}; inicio y final propios con pausa: ${okIni ? 'sí' : 'no'}; traslados en G00: ${okG0 ? 'sí' : 'no'}; cero corrido a la esquina y arriba: ${okCero ? 'sí' : 'no'}; 3 decimales: ${okDec ? 'sí' : 'no'}; desbaste de 8 mm: ${t.lineas} líneas (sin desbaste ${sinDesb.lineas}), ≈${Math.round(t.minutos)} min (sin desbaste ${Math.round(sinDesb.minutos)}), la bola entra ${n2(Math.max(rev.izq.mm, rev.der.mm, 0))} mm`);
  }
  // 2026-12-03 (Ernesto: que la configuración dé un G-code como el de Aspire, "prueba (3).nc": 12 min en la VX1R): la mesa
  // "estilo Aspire" hace desbaste paralelo solo en la mitad del talón, acabado offset, contorno desde la piel de 2 mm en
  // vueltas de 9,5 con entrada y salida en arco (G2/G3) por el talón, formato compacto (G0/G1 modales, F en la línea),
  // aproximación a 1,5 mm sobre el bloque, vuelve a X0 Y0 y M30. La bola no entra, el tiempo en la máquina queda cerca de
  // los 12 min de Aspire y con menos líneas que la mesa de LutraCAD. Una mesa guardada antes (dos Z del contorno y
  // desbaste de una sola cifra) sigue igual.
  {
    const { migrarMesa } = await import('../app/maquinas.js');
    const asp = MESAS_FABRICA.find(x => x.id === 'vx1r_aspire'), opA = { ...opcionesGcode(asp, 30), nombre: 'aspire' };
    const a = gcodeEVA(gi, gd, opA), A = a.texto.trim().split('\n'), revA = revisarTrayecto(gi, gd, a.texto, { ...opA, hasta: a.inicioContorno });
    const zDe = l => +(l.match(/Z(-?[\d.]+)/)?.[1] ?? NaN);
    // vueltas del contorno: la Z de cada bajada a F254
    const vueltas = A.filter(l => /F254$/.test(l)).map(zDe);
    const okForm = A[0] === '(aspire)' && A[3] === 'S24000M3' && A[4] === 'G0Z50.000' && A.slice(-3).join('|') === 'X0.000Y0.000|M5|M30' && !A.some(l => /^F\d/.test(l)) && A.some(l => /^G1Z[\d.]+F5000$/.test(l));
    // 2026-12-04 (Ernesto): piel de 2 mm, vueltas de 14 → Z 16 y Z 2 en cada pie
    const okCont = vueltas.length === 4 && vueltas.slice(0, 2).join('/') === '16/2' && A.filter(l => /^G[23]X/.test(l)).length >= 12 && A.some(l => /^G0Z31\.500$/.test(l));
    // desbaste solo en la mitad del talón: lo que va a F1800 antes del acabado queda en X < 0
    let xD = -Infinity, f = 0, x = 0, g = 0; for (const l of A.slice(0, a.inicioContorno)) { const G = l.match(/^G(\d)/); if (G) g = +G[1]; const F = l.match(/F(\d+)/); if (F) f = +F[1]; const X = l.match(/X(-?[\d.]+)/); if (X) x = +X[1]; if (f === 5000) break; if (g === 1 && f === 1800 && X && x > xD) xD = x; }
    const vieja = migrarMesa({ id: 'x', zContorno1: 15, zContorno2: 1, desbaste: 4 }), okMig = vieja.piel === 1 && vieja.pasadaContorno === 14 && vieja.desbasteTipo === 'niveles';
    const ok = !a.avisos.length && okForm && okCont && xD < 0.01 && Math.max(revA.izq.mm, revA.der.mm) < 0.06 && a.lineas < fab.lineas * 0.6 && a.minutosReales < 16 && okMig;
    prueba('Mesa estilo Aspire (offset, contorno en arco, compacto)', ok, `${a.lineas} líneas (mesa LutraCAD ${fab.lineas}), ≈${n1(a.minutosReales)} min en la máquina (LutraCAD ≈${n1(fab.minutosReales)}); formato compacto con X0 Y0 y M30: ${okForm ? 'sí' : 'no'}; contorno a Z ${vueltas.slice(0, 2).join(' / ')} con arcos: ${okCont ? 'sí' : 'no'}; desbaste hasta X ${n1(xD)}; la bola entra ${n2(Math.max(revA.izq.mm, revA.der.mm, 0))} mm; mesa vieja migrada: ${okMig ? 'sí' : 'no'}`);
  }
  const tray = revisarTrayecto(gi, gd, r.texto, { hasta: r.inicioContorno });
  const Lc = r.texto.split('\n').slice(r.inicioContorno), bajadas = [];
  Lc.forEach((l, i) => { if (/^G01 Z(1|15)\.00$/.test(l)) { const p = Lc.slice(0, i).reverse().find(q => /X/.test(q)); bajadas.push(+p.match(/X(-?[\d.]+)/)[1]); } });
  const okTray = tray.izq.mm < 0.2 && tray.der.mm < 0.2 && bajadas.length === 4 && bajadas.every(x => x > X1 - 1);
  prueba('G-code: sin mordidas entre puntos', okTray, `la bola entra ${n2(tray.izq.mm)} mm (izq) y ${n2(tray.der.mm)} mm (der) revisando cada 0,2 mm; el contorno baja en X ${bajadas.map(n1).join(' / ')} (punta de los dedos, X máx ${n1(X1)})`);
  // 2026-11-21 (Ernesto: 40 min contra 15-20 de LutraCAD): F1800 solo al entrar (≈3,5 mm por plantilla) y en el contorno;
  // el relieve a F6000 (punto medio, LutraCAD 14400). Con material: Dynamic S50 a F5400, Relax S20 a F6600.
  // Tiempo teórico (sin aceleraciones) por lo menos 2,5 veces menor que todo a F1800.
  const minutos = t => { let x = 0, y = 0, z = 0, f = 1, s = 0; for (const l of t.split('\n')) { const a = l.match(/X(-?[\d.]+)/), b = l.match(/Y(-?[\d.]+)/), c = l.match(/Z(-?[\d.]+)/), g = l.match(/^F([\d.]+)/);
    if (g) { f = +g[1]; continue; } if (!l.startsWith('G01')) continue; const nx = a ? +a[1] : x, ny = b ? +b[1] : y, nz = c ? +c[1] : z; s += Math.hypot(nx - x, ny - y, nz - z) / f; x = nx; y = ny; z = nz; } return s; };
  const lento = gcodeEVA(gi, gd, { bloque: { alto: 26 }, velocidades: { relieve: 1800 } });
  // filas distintas (Y) cortadas a F1800 en el relieve (los puntos intermedios no cuentan como filas)
  const filasLentas = new Set(r.texto.split('\n').slice(0, r.inicioContorno).reduce((a, l) => { if (/^F/.test(l)) a.f = l; else if (a.f === 'F1800' && /Y/.test(l) && /Z/.test(l)) a.y.push(Math.round(+l.match(/Y(-?[\d.]+)/)[1] * 2)); return a; }, { f: '', y: [] }).y).size;
  const { MATERIALES_FABRICA } = await import('../app/maquinas.js'), mat = id => MATERIALES_FABRICA.find(x => x.id === id);
  // 2026-12-04 (Ernesto): los avances del material están en beta y no se usan: el acabado sale de la mesa (de fábrica
  // 6600) aunque se elija Dynamic S50 (5400); con la mesa en 5400 sí cambia
  const dyn = gcodeEVA(gi, gd, { ...opcionesGcode(LUTRA, 26, mat('dynamic')) }).texto, rel = gcodeEVA(gi, gd, { ...opcionesGcode(LUTRA, 26, mat('relax')) }).texto;
  const mesa54 = gcodeEVA(gi, gd, { ...opcionesGcode({ ...LUTRA, fAcabado: 5400 }, 26, mat('relax')) }).texto;
  const okVel = (r.texto.match(/^F6000$/gm) || []).length === 2 && minutos(lento.texto) > 2.5 * minutos(r.texto) && dyn === rel && /^F6600$/m.test(rel) && !/^F5400$/m.test(dyn) &&
    /^F5400$/m.test(mesa54) && minutos(mesa54) > minutos(r.texto) && minutos(rel) < minutos(r.texto) && filasLentas >= 10 && filasLentas <= 20 && fab.texto === r.texto;
  prueba('G-code: relieve más rápido y avances de la mesa (material en beta)', okVel, `tiempo teórico ${n1(minutos(r.texto))} min a F6000 (todo a F1800 serían ${n1(minutos(lento.texto))}); mesa de fábrica F6600 ${n1(minutos(rel))} min, igual con Relax o Dynamic: ${dyn === rel ? 'sí' : 'no'}; mesa en F5400 ${n1(minutos(mesa54))} min; ${filasLentas} filas a F1800 al entrar`);
  // Módulo Fresado (beta, Ernesto 2026-11-23): varias plantillas en un taco, un solo G-code. Un par de 200 mm acostado
  // (talón en X negativo) y un pie de 150 mm atravesado (girado 90°) en lo que sobra. La bola no entra en ninguna,
  // todo queda dentro del taco con 5 mm de margen desde el corte, y avisa si se juntan, se salen o el taco no alcanza.
  {
    const { gcodeTaco, revisarTaco } = await import('../motor/fresado.js');
    const p2 = { largo: 200, antepie: 2, copa: 12, arco: 16, canto: 1.2, arcoPos: 0.4 };
    const a = generar(h, { ...p2, lado: 'izq' }), b = generar(h, { ...p2, lado: 'der' }), c = generar(h, { ...p2, largo: 150, lado: 'izq' });
    const anchoDe = g => Math.max(...g.x) - Math.min(...g.x), wa = anchoDe(a);
    const piezas = [{ g: a, x: -58, y: wa / 2 + 7, giro: 0, nombre: 'A izq' }, { g: b, x: -58, y: -(wa / 2 + 7), giro: 0, nombre: 'A der' },
      { g: c, x: 110, y: 0, giro: 90, nombre: 'B izq' }];
    const t = gcodeTaco(piezas, { nombre: 'taco', bloque: { alto: 26 } }), pen = revisarTaco(piezas, t.texto, { hasta: t.inicioContorno });
    let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity, zz = Infinity, x = 0, y = 0, z = 0;
    for (const l of t.texto.split('\n')) { const u = l.match(/X(-?[\d.]+)/), v = l.match(/Y(-?[\d.]+)/), w = l.match(/Z(-?[\d.]+)/); if (u) x = +u[1]; if (v) y = +v[1]; if (w) z = +w[1];
      if (!l.startsWith('G01') || z >= 50) continue; X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); zz = Math.min(zz, z); }
    const junto = gcodeTaco([...piezas.slice(0, 2), { ...piezas[2], x: 45 }], { bloque: { alto: 26 } }).avisos.some(s => /muy juntas/.test(s));
    const afuera = gcodeTaco([...piezas.slice(0, 2), { ...piezas[2], x: 150 }], { bloque: { alto: 26 } }).avisos.some(s => /se sale del taco/.test(s));
    // preformado: alto 26 del lado del talón (X negativo), baja a la mitad y queda en 8 mm
    const sm = (e0, e1, v) => { v = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return v * v * (3 - 2 * v); };
    const altoEn = X => 26 - 18 * sm(0.4, 0.62, (X + 175) / 350);
    const bajo = gcodeTaco(piezas, { bloque: { alto: 26 }, altoEn }).avisos.some(s => /B izq: el taco no alcanza/.test(s));
    const ok = !t.avisos.length && Math.max(...pen) < 0.2 && X0 >= -175 + 10 - 0.01 && X1 <= 175 - 10 && Y0 >= -130 + 10 && Y1 <= 130 - 10 && zz >= 0.99 && junto && afuera && bajo &&
      t.texto.startsWith('((taco))') && t.minutos > 5;
    prueba('Fresado: varias plantillas en un taco', ok, `${t.lineas} líneas, ≈${n1(t.minutos)} min teóricos; la bola entra ${pen.map(n2).join(' / ')} mm; X ${n1(X0)} a ${n1(X1)}, Y ${n1(Y0)} a ${n1(Y1)}; avisa juntas: ${junto ? 'sí' : 'no'}, afuera: ${afuera ? 'sí' : 'no'}, preformado bajo: ${bajo ? 'sí' : 'no'}${t.avisos.length ? '; avisos: ' + t.avisos.join(' ') : ''}`);
  }
  // Impresora de cinta PodoTec3D (BETA, Ernesto 2026-11-23): mismo inicio y final que el perfil de ideaMaker; todo
  // dentro de la máquina; la cinta solo avanza; E = ancho × espesor × largo ÷ área del filamento (× flujo); la punta
  // sale primero, el lado interno del pie derecho en X menor (como la referencia) y el del izquierdo en X mayor; el
  // alto sobre el plano (Y) llega a ≈ 2 × el alto de la plantilla (sen 30°).
  {
    const { gcodeCinta } = await import('../motor/cinta.js');
    const pr = { largo: 240, antepie: 3, copa: 18, arco: 18, acabado, canto: 1.2 };
    const gi2 = generar(horma, { ...pr, lado: 'izq' }), gd2 = generar(horma, { ...pr, lado: 'der' });
    const r = gcodeCinta([{ g: gd2, nombre: 'der' }, { g: gi2, nombre: 'izq' }]), L = r.texto.split('\n');
    const inicioOk = ['M221 T0 S70.00', 'M104 T0 S255.00', 'M109 T0 S255.00', 'M190 S30.00', 'M204 P250.00', 'G28 X Y ; Home X and Y axis', 'G1 Z5 E5 F100 ; Move belt and Extruder 20mm material', 'G92 Z0.000 E0.000 ; Reset Z and E axes to zero']
      .every(s => L.includes(s)) && L.includes('M107 ; Fan Off') && L.includes('M84 ; Disable motors');
    let x = 0, y = 0, z = 0, e = 0, zOk = true, X0 = 1e9, X1 = -1e9, Y0 = 1e9, Y1 = -1e9, esp = 0.45, ancho = 0.8, flujo = 1, peorE = 0, cap = null, pieza = '';
    const capas = [];
    for (const l of L) {
      if (l.startsWith(';LAYER:')) { cap = { yMax: 0, xEnY: 0, pieza: '' }; capas.push(cap); }
      if (l.startsWith(';HEIGHT-BELT:')) esp = +l.slice(13); if (l.startsWith(';WIDTH:')) ancho = +l.slice(7); if (l.startsWith(';FLOW:')) flujo = +l.slice(6) / 100;
      if (l.startsWith(';PRINTING:')) pieza = l.slice(11);
      const a = l.match(/X(-?[\d.]+)/), b = l.match(/Y(-?[\d.]+)/), c = l.match(/ Z(-?[\d.]+)/), d = l.match(/E(-?[\d.]+)/);
      const nx = a ? +a[1] : x, ny = b ? +b[1] : y;
      if (l.startsWith(';end of Start')) z = 0;   // el inicio avanza 5 mm y vuelve Z a 0 (G92)
      if (c && /^G[01] /.test(l) && l.includes(';LAYER') === false && !l.includes('Move belt')) { if (+c[1] < z - 1e-6) zOk = false; z = +c[1]; }
      if (/^G1 .*X.*E/.test(l)) {
        const esperado = e + (ancho * esp * Math.hypot(nx - x, ny - y) * flujo) / (Math.PI * 0.875 ** 2);
        peorE = Math.max(peorE, Math.abs(esperado - +d[1]));
        X0 = Math.min(X0, nx); X1 = Math.max(X1, nx); Y0 = Math.min(Y0, ny); Y1 = Math.max(Y1, ny);
        if (cap && ny > cap.yMax) { cap.yMax = ny; cap.xEnY = nx; cap.pieza = pieza; }
      }
      if (d) e = +d[1]; x = nx; y = ny;
    }
    // lado interno: en el arco (45–60 % de cada plantilla) el punto más alto
    const lado = nombre => { const cs = capas.filter(k => k.pieza === nombre), n = cs.length; const m = cs.slice(Math.floor(n * 0.45), Math.floor(n * 0.6)); return m.reduce((s, k) => s + (k.xEnY < 105 ? 1 : 0), 0) / m.length; };
    const hmax = Math.max(...gd2.z), ladoDer = lado('der'), ladoIzq = lado('izq');
    // prueba chica: solo los primeros 40 mm de cinta, con el mismo inicio y final
    const chica = gcodeCinta([{ g: gd2, nombre: 'der' }], { hastaMm: 40 }), zMaxChica = Math.max(...chica.texto.split('\n').filter(l => /^G0 F\d+ Z/.test(l)).map(l => +l.match(/Z([\d.]+)/)[1]));
    const okChica = zMaxChica <= 40 + 4.2 && chica.numCapas > 20 && chica.numCapas < 50 && chica.texto.includes('M107 ; Fan Off');
    // perfil de fábrica de Máquinas (2026-11-23) = mismo G-code que los valores del motor; peso como ideaMaker (60,8 g por 35,59 m)
    const { CINTAS_FABRICA, opcionesCinta, opcionesConAjustes, ajustesDeCinta } = await import('../app/maquinas.js');
    const sinCab = t => t.split('\n').filter(l => !/^;(Sliced by|Printer Type)/.test(l)).join('\n');
    const conPerfil = gcodeCinta([{ g: gd2, nombre: 'der' }], { ...opcionesCinta(CINTAS_FABRICA[0]), hastaMm: 40 });
    // los ajustes de una impresión (módulo Impresión, 2026-11-24) sin cambiar nada = el perfil tal cual; 60 mm/s = el doble de rápido en todo
    const fabC = CINTAS_FABRICA[0], conAj = opcionesConAjustes(fabC, ajustesDeCinta(fabC)), rapido = opcionesConAjustes(fabC, { ...ajustesDeCinta(fabC), vel: 54 });
    const okAjustes = JSON.stringify(conAj) === JSON.stringify(opcionesCinta(fabC)) && rapido.F.relleno === 3240 && rapido.F.exterior === 2160 && rapido.F.interior === 2340;
    const okPerfil = okAjustes && sinCab(conPerfil.texto) === sinCab(chica.texto) && Math.abs(chica.gramos / (chica.filamento / 1000) - 60.8 / 35.59) < 0.01;
    // paredes y relleno elegibles (2026-11-23): 3 paredes sin relleno → ningún FILL y capas con dos paredes interiores
    const p3 = gcodeCinta([{ g: gd2, nombre: 'der' }], { hastaMm: 120, paredes: 3, densidadRelleno: 0 }).texto;
    const dosInt = p3.split(';LAYER:').filter(c => (c.match(/;TYPE:WALL-INNER/g) || []).length >= 1 && (c.match(/^G0 F6000/gm) || []).length >= 3).length;
    const okParedes = !p3.includes(';TYPE:FILL') && dosInt > 10;
    // relleno giroide y cúbico (2026-11-24): llevan relleno (FILL) y casi el mismo plástico que el concéntrico con igual %
    const conc = gcodeCinta([{ g: gd2, nombre: 'der' }], { hastaMm: 120, tipoRelleno: 'concentrico' }), gramosDe = t => gcodeCinta([{ g: gd2, nombre: 'der' }], { hastaMm: 120, tipoRelleno: t });
    const gir = gramosDe('giroide'), cub = gramosDe('cubico');
    // como ideaMaker (2026-12-29): el relleno va a flujo 60 %
    // las líneas no van más rápido que en ideaMaker y las capas cortas van más lento (2026-12-29: salían delgadas y sin pegar)
    { const F = [...gir.texto.matchAll(/^G1 F(\d+) X/gm)].map(m => +m[1]), lentas = F.filter(v => v >= 600 && v < 1080).length;
      prueba('Velocidad en la impresora de cinta', Math.max(...F) <= 1620 && Math.min(...F) >= 600 && lentas > 0, `líneas de ${Math.min(...F)} a ${Math.max(...F)} mm/min; ${lentas} más lentas por ser de capas cortas`); }
    const flujosR = new Set(gir.texto.split(';TYPE:FILL').slice(1).map(b => b.match(/;FLOW:([\d.]+)/)[1]));
    prueba('Relleno como en ideaMaker', flujosR.size === 1 && flujosR.has('60.0') && gir.gramos < gcodeCinta([{ g: gd2, nombre: 'der' }], { hastaMm: 120, densidadRelleno: 0.4 }).gramos,
      `densidad 20 %, flujo de cada línea ${[...flujosR].join(', ')} %; más densidad = más plástico`);
    const okPatron = [gir, cub].every(x => x.texto.includes(';TYPE:FILL') && Math.abs(x.gramos / conc.gramos - 1) < 0.12);
    const ok = okPatron && okParedes && okPerfil && okChica && inicioOk && zOk && peorE < 0.002 && X0 > 5 && X1 < 205 && Y0 >= 0.3 && Y1 < 180 && Math.abs(Y1 - 2 * hmax) < 3 && ladoDer > 0.7 && ladoIzq < 0.3 && !r.avisos.length;
    prueba('Impresora de cinta (beta)', ok, `${r.numCapas} capas, ≈${n1(r.segundos / 3600)} h, ${n1(r.filamento / 1000)} m de filamento (con flujo 70 %); X ${n1(X0)} a ${n1(X1)}, Y ${n2(Y0)} a ${n1(Y1)} (2 × alto ${n1(2 * hmax)}); E exacto (dif. máx. ${peorE.toFixed(4)}); la cinta solo avanza: ${zOk ? 'sí' : 'no'}; inicio y final del perfil: ${inicioOk ? 'sí' : 'no'}; arco del derecho en X baja en el ${Math.round(ladoDer * 100)} % de las capas, del izquierdo en el ${Math.round((1 - ladoIzq) * 100)} % en X alta; prueba chica: ${chica.numCapas} capas, ≈${Math.round(chica.segundos / 60)} min, cinta hasta ${n1(zMaxChica)} mm, ${n1(chica.gramos)} g; el perfil de Máquinas da el mismo G-code: ${okPerfil ? 'sí' : 'no'}; relleno (120 mm) concéntrico ${n1(conc.gramos)} g, giroide ${n1(gir.gramos)} g, cúbico ${n1(cub.gramos)} g`);
    // costura (Ernesto, 2026-12-29): la pared exterior empieza siempre en el costado del arco (o en el de afuera). En la
    // cinta el interno del derecho está en X menor y el del izquierdo en X mayor
    const enCostado = (g, lado, costura, mayor) => {
      let n = 0, bien = 0;
      for (const c of gcodeCinta([{ g, nombre: lado, lado }], { hastaMm: 160, capas: true, costura }).capas) for (const q of c.recorridos) if (q.costura) {
        const X = q.pts.map(p => p[0]), a = Math.min(...X), b = Math.max(...X); if (b - a < 20) continue;
        const u = (q.pts[0][0] - a) / (b - a); n++; if ((mayor ? u : 1 - u) > 0.9) bien++;
      }
      return n > 50 ? bien / n : 0;
    };
    const cD = enCostado(gd2, 'der', 'arco', false), cI = enCostado(gi2, 'izq', 'arco', true), cA = enCostado(gd2, 'der', 'afuera', true);
    prueba('Costura en la impresora de cinta', cD > 0.98 && cI > 0.98 && cA > 0.98, `en el costado elegido: derecho ${Math.round(cD * 100)} %, izquierdo ${Math.round(cI * 100)} %, de afuera ${Math.round(cA * 100)} % de las vueltas`);
  }
  prueba('Mesa de trabajo del G-code', okMesa, `la de fábrica da el mismo G-code: ${fab.texto === r.texto ? 'sí' : 'no'}; giro 18000: ${otra.texto.includes('S18000') ? 'sí' : 'no'}; dejar 0,5 mm arriba: +${n2(zMax(otra.texto) - zMax(r.texto))} mm; sin contorno: ${!otra.texto.includes('G01 Z15.00') ? 'sí' : 'no'}; corte 3 mm más afuera: ${n1(minX(r.texto) - minX(afuera.texto))} mm`);
}

// 22. Copa y arco por capas (Ernesto, 2026-11-19): con cada horma, en delgado (copa 10) y estándar (copa 14), la copa
// y el arco quedan en lo pedido y la bajada del arco (del 40 % al 65 %) es la misma: el arco no se vuelve meseta al
// subir la copa. Con copa 10 el arco puede bajar a 12 (antes no bajaba de copa + 6).
{
  const { hormaConContorno } = await import('../motor/plantilla.js');
  const hormaDe = async id => {
    const m = bib.hormas.find(x => x.id === id), b = m.base ? bib.hormas.find(x => x.id === m.base) : m;
    let h = prepararHorma(await leer('../biblioteca/' + b.archivo), b.ref, { ...b.op, relieve: m.relieve, copaLado: m.copaLado });
    if (m.contorno) { const pts = (await leer('../biblioteca/' + m.contorno)).puntos; if (pts?.length > 20) h = hormaConContorno(h, pts); }
    return h;
  };
  const sil = g => { const N = 20, s = new Array(N + 1).fill(0), L = Math.max(...g.y);
    for (let q = 0; q < g.z.length; q++) { const k = Math.round(g.y[q] / L * N); s[k] = Math.max(s[k], g.z[q]); } return s; };
  const texto = []; let bien = true;
  for (const id of ['guia_tallas', 'chimpunes', 'crocs']) {
    const h = await hormaDe(id), p = { largo: 258, arco: 20, arcoPos: 0.35, lado: 'izq' };
    const d = generar(h, { ...p, copa: 10, antepie: 1.5 }), e = generar(h, { ...p, copa: 14, antepie: 2 }), b = generar(h, { ...p, copa: 10, antepie: 1.5, arco: 12 });
    const md = medidas(d), me = medidas(e), mb = medidas(b), sd = sil(d), se = sil(e);
    let dif = 0; for (let k = 8; k <= 13; k++) dif = Math.max(dif, Math.abs(se[k] - sd[k]));
    const ok = Math.abs(md.copa - 10) < 0.2 && Math.abs(me.copa - 14) < 0.2 && Math.abs(md.arco - 20) < 0.2 && Math.abs(me.arco - 20) < 0.2 &&
      Math.abs(mb.arco - 12) < 0.3 && dif < 1.2;
    bien = bien && ok;
    texto.push(`${id}: copa ${n1(md.copa)}/${n1(me.copa)}, arco ${n1(md.arco)}/${n1(me.arco)}, bajada del arco ±${n1(dif)} mm, arco 12 → ${n1(mb.arco)}`);
  }
  prueba('Copa y arco por capas', bien, texto.join(' · '));
}

// 23. Alza (Ernesto, 2026-11-19): 5 mm de talón sube la cara de arriba 5 mm hasta el 30 % y nada desde el 60 %;
// completa sube 5 mm en todo el largo. En EVA (base plana) la cara de abajo no cambia; en resina la base curva sigue
// al alza y el borde queda con el mismo canto fino (sin pared recta del alto del alza). Sólido cerrado y sin pliegues nuevos.
{
  const texto = []; let bien = true, L = 250;
  // espesor del borde (anillo 0) en el talón y el arco (5 % al 50 %), donde la base de resina sube: el mayor. En el
  // antepié la base de resina es plana, así que el alza completa ahí es espesor (como en EVA).
  const cantoMax = g => { let m = 0; for (let i = 0; i < g.ns; i++) { const q = i * g.nr, t = g.y[q] / L; if (t > 0.05 && t < 0.5) m = Math.max(m, g.z[q] - g.zb[q]); } return m; };
  for (const [nombre, base] of [['EVA', {}], ['resina', { acabado }]]) {
    const p0 = { largo: L, antepie: 1.5, copa: 10, lado: 'izq', ...base }, g0 = generar(horma, p0);
    for (const tipo of ['talon', 'completa']) {
      const g = generar(horma, { ...p0, alza: 5, alzaTipo: tipo });
      let enTalon = [Infinity, -Infinity], adelante = [Infinity, -Infinity], abajo = 0;
      for (let q = 0; q < g.z.length; q++) {
        const t = g.y[q] / L, d = g.z[q] - g0.z[q]; abajo = Math.max(abajo, Math.abs(g.zb[q] - g0.zb[q]));
        if (t > 0.03 && t < 0.28) enTalon = [Math.min(enTalon[0], d), Math.max(enTalon[1], d)];
        if (t > 0.62 && t < 0.97) adelante = [Math.min(adelante[0], d), Math.max(adelante[1], d)];
      }
      const esperadoAdelante = tipo === 'completa' ? 5 : 0, rev = revisarSolido(solido(g)), l = lisura(g), l0 = lisura(g0);
      const c0 = cantoMax(g0), c1 = cantoMax(g);
      const baseOk = nombre === 'EVA' ? abajo < 1e-6 : c1 < c0 + 0.3;
      const ok = Math.abs(enTalon[0] - 5) < 0.01 && Math.abs(enTalon[1] - 5) < 0.01 && Math.abs(adelante[0] - esperadoAdelante) < 0.01 &&
        Math.abs(adelante[1] - esperadoAdelante) < 0.01 && baseOk && rev.cerrado && l.pliegueArriba <= l0.pliegueArriba + 1;
      bien = bien && ok;
      texto.push(`${nombre} ${tipo === 'talon' ? 'de talón' : 'completa'}: talón +${n1(enTalon[0])}, antepié +${n1(adelante[1])} mm, ${nombre === 'EVA' ? `abajo ${n2(abajo)} mm` : `borde ${n1(c1)} mm (sin alza ${n1(c0)})`}, pliegue ${n1(l.pliegueArriba)}°, ${rev.cerrado ? 'cerrado' : 'abierto'}`);
    }
  }
  prueba('Alza', bien, texto.join(' · '));
}

// 24. Margen para pulir (Ernesto, 2026-11-19): 5 mm en la punta. El largo crece 5 mm; hasta el 75 % del largo nada se
// mueve; el relieve y el ancho del antepié no cambian; sólido cerrado y sin pliegues nuevos. EVA y resina.
{
  const texto = []; let bien = true, L = 250;
  for (const [nombre, base] of [['EVA', {}], ['resina', { acabado }]]) {
    const p0 = { largo: L, antepie: 1.5, copa: 10, arco: 20, lado: 'izq', ...base }, g0 = generar(horma, p0), g = generar(horma, { ...p0, margenPunta: 5, margenLados: 3 });
    let quieto = 0, dz = 0;
    for (let q = 0; q < g.y.length; q++) {
      if (g0.y[q] / L < 0.35) quieto = Math.max(quieto, Math.abs(g.y[q] - g0.y[q]), Math.abs(g.x[q] - g0.x[q]));
      dz = Math.max(dz, Math.abs(g.z[q] - g0.z[q]), Math.abs(g.zb[q] - g0.zb[q]));
    }
    // ancho del borde a la altura del 70 % (filas de anillo 0 cerca de ese largo, sin margen en largo ahí: t < 0.75)
    const anchoEn = (gg, t0) => { let a = Infinity, b = -Infinity; for (let i = 0; i < gg.ns; i++) { const q = i * gg.nr; if (Math.abs(gg.y[q] / L - t0) < 0.01) { a = Math.min(a, gg.x[q]); b = Math.max(b, gg.x[q]); } } return b - a; };
    const a0 = anchoEn(g0, 0.7), a1 = anchoEn(g, 0.7);
    const m0 = medidas(g0), m1 = medidas(g), rev = revisarSolido(solido(g)), l = lisura(g), l0 = lisura(g0);
    const ok = Math.abs(m1.largo - m0.largo - 5) < 0.05 && quieto < 1e-4 && dz < 1e-6 && Math.abs(a1 - a0 - 6) < 0.3 &&
      rev.cerrado && l.pliegueArriba <= l0.pliegueArriba + 1 && l.quiebreContorno <= l0.quiebreContorno + 1;
    // retropié 3 y costados 3: banda pareja de 3 mm por lado en todo el largo (sin angostarse en el arco, 2026-11-19)
    const gT = generar(horma, { ...p0, margenPunta: 5, margenLados: 3, margenTalon: 3 }), mT = medidas(gT), lT = lisura(gT), revT = revisarSolido(solido(gT));
    const enG0 = gg => ({ ...gg, y: gg.y.map((v, q) => g0.y[q]) });
    const crece = [0.15, 0.3, 0.45, 0.6, 0.7].map(t => anchoEn(enG0(gT), t) - anchoEn(g0, t));
    const okT = Math.abs(mT.largo - m0.largo - 8) < 0.05 && crece.every(c => Math.abs(c - 6) < 0.3) && revT.cerrado &&
      lT.pliegueArriba <= l0.pliegueArriba + 1 && lT.quiebreContorno <= l0.quiebreContorno + 1;
    bien = bien && ok && okT;
    texto.push(`${nombre} con retropié 3: largo ${n1(mT.largo)} mm, el ancho crece al 15/30/45/60/70 %: ${crece.map(n1).join(' / ')} mm, quiebre ${n1(lT.quiebreContorno)}°, ${revT.cerrado ? 'cerrado' : 'abierto'}`);
    texto.push(`${nombre}: largo ${n1(m0.largo)} → ${n1(m1.largo)} mm, ancho al 70 % ${n1(a0)} → ${n1(a1)} mm, antes del 35 % se mueve ${n2(quieto)} mm, alturas ${n2(dz)} mm, quiebre ${n1(l.quiebreContorno)}° (sin margen ${n1(l0.quiebreContorno)}), ${rev.cerrado ? 'cerrado' : 'abierto'}`);
  }
  prueba('Margen para pulir', bien, texto.join(' · '));
}

// Zonas dibujadas (Ernesto, 2026-11-22): relleno (prótesis de dedos) sube su altura adentro y no toca nada a 1 mm
// afuera; descarga hueca baja hasta el piso (cara de abajo + 1 mm) y no más; la cara de abajo no cambia y el sólido
// queda cerrado. EVA y resina; también una zona que se sale de la plantilla (hasta el borde).
{
  const texto = []; let bien = true, L = 260;
  for (const [nombre, base] of [['EVA', {}], ['resina', { acabado }]]) {
    // con zonas la malla lleva 80 anillos: la de comparación, igual
    const p0 = { largo: L, antepie: 2, copa: 12, arco: 18, lado: 'izq', ...base }, g0 = generar(horma, { ...p0, anillos: 80 });
    // cuadrado en el antepié (75–90 % del largo), a lo ancho del lado interno; el relleno pasa el borde
    let xMax = -Infinity; for (let q = 0; q < g0.x.length; q++) if (Math.abs(g0.y[q] / L - 0.82) < 0.02) xMax = Math.max(xMax, g0.x[q]);
    const cuad = [[xMax - 30, 0.75 * L], [xMax + 10, 0.75 * L], [xMax + 10, 0.9 * L], [xMax - 30, 0.9 * L]];
    const desc = [[xMax - 40, 0.62 * L], [xMax - 20, 0.62 * L], [xMax - 20, 0.7 * L], [xMax - 40, 0.7 * L]];
    const g = generar(horma, { ...p0, zonas: [{ tipo: 'relleno', puntos: cuad, altura: 15, borde: 5 }, { tipo: 'descarga', puntos: desc, altura: 4, borde: 3 }] });
    let subeMin = Infinity, subeMax = 0, afuera = 0, pisoMin = Infinity, bajaMax = 0, abajo = 0;
    for (let q = 0; q < g.z.length; q++) {
      const dR = g.distZonas[0][q], dD = g.distZonas[1][q], dz = g.z[q] - g0.z[q];
      abajo = Math.max(abajo, Math.abs(g.zb[q] - g0.zb[q]));
      if (dR > 6) { subeMin = Math.min(subeMin, dz); subeMax = Math.max(subeMax, dz); }
      if (dR < -1 && dD < -1) afuera = Math.max(afuera, Math.abs(dz));
      if (dD > 4) { pisoMin = Math.min(pisoMin, g.z[q] - g.zb[q]); bajaMax = Math.max(bajaMax, -dz); }
    }
    const rev = revisarSolido(solido(g));
    const ok = Math.abs(subeMin - 15) < 0.01 && Math.abs(subeMax - 15) < 0.01 && afuera < 1e-6 && abajo < 1e-6 && pisoMin > 0.99 && bajaMax <= 4 + 1e-6 && rev.cerrado;
    bien = bien && ok;
    // fondo plano en el arco (2026-11-22): adentro queda a la altura del punto más alto menos 1,5 mm, y lo más bajo no se toca
    const arco = [[xMax - 35, 0.3 * L], [xMax - 5, 0.3 * L], [xMax - 5, 0.5 * L], [xMax - 35, 0.5 * L]];
    const gP = generar(horma, { ...p0, zonas: [{ tipo: 'descarga', fondo: 'plano', puntos: arco, altura: 1.5, borde: 3 }] });
    let zTope = -Infinity; for (let q = 0; q < gP.z.length; q++) if (gP.distZonas[0][q] > 0) zTope = Math.max(zTope, g0.z[q]);
    let errPlano = 0, nPlano = 0;
    for (let q = 0; q < gP.z.length; q++) if (gP.distZonas[0][q] > 4) {
      const esperado = Math.max(Math.min(g0.z[q], zTope - 1.5), g0.zb[q] + 1); errPlano = Math.max(errPlano, Math.abs(gP.z[q] - esperado)); nPlano++;
    }
    const okP = nPlano > 50 && errPlano < 0.3 && revisarSolido(solido(gP)).cerrado;
    bien = bien && okP;
    texto.push(`${nombre} fondo plano en el arco: tope ${n2(zTope)} mm → fondo ${n2(zTope - 1.5)} mm, error ${n2(errPlano)} mm en ${nPlano} puntos`);
    texto.push(`${nombre}: relleno sube ${n2(subeMin)}–${n2(subeMax)} mm (15), afuera cambia ${n2(afuera)} mm, descarga baja hasta ${n2(bajaMax)} mm y deja ${n2(pisoMin)} mm de piso, cara de abajo ${n2(abajo)} mm, ${rev.cerrado ? 'cerrado' : 'abierto'}`);
  }
  prueba('Zonas dibujadas: relleno y descarga hueca', bien, texto.join(' · '));
}

// 26. Mover ápice (2026-11-19, Ernesto: el arco entero, también su comienzo): con 10 mm la cima y la mitad de la subida
// (del lado del talón) se corren ~10 mm hacia los dedos; la copa del talón (antes del 12 %) no cambia; sólido cerrado y
// sin pliegues nuevos. 2026-12-05 (Ernesto: "siento que se deforma el arco"; con negativo "el degradado debería
// retroceder también"): la loma se corre entera con su forma, también la bajada (+10 y −10 mm); el antepié cambia solo
// esos mm más adelante (o más atrás) de donde terminaba el arco.
{
  const L = 250, p0 = { largo: L, antepie: 1.5, copa: 10, arco: 20, lado: 'izq', acabado };
  const g0 = generar(horma, p0), g = generar(horma, { ...p0, moverApice: 10 });
  // perfil: lo más alto de la cara de arriba en cada mm del largo
  const perfil = gg => { const s = new Array(L + 1).fill(0); for (let q = 0; q < gg.y.length; q++) { const k = Math.round(gg.y[q]); if (k >= 0 && k <= L) s[k] = Math.max(s[k], gg.z[q]); } return s; };
  const lugares = s => {
    let ap = Math.round(0.25 * L); for (let k = ap; k <= 0.55 * L; k++) if (s[k] > s[ap]) ap = k;
    let mn = ap; for (let k = Math.round(0.12 * L); k < ap; k++) if (s[k] < s[mn]) mn = k;
    const mitad = (s[mn] + s[ap]) / 2; let k = ap; while (k > mn && s[k] > mitad) k--;
    // mitad de la bajada (hacia el antepié, al 80 %)
    const fin = s[Math.round(0.8 * L)], mb = (fin + s[ap]) / 2; let kb = ap; while (kb < 0.8 * L && s[kb] > mb) kb++;
    return { ap, sube: k, baja: kb };
  };
  const s0 = perfil(g0), s1 = perfil(g), a = lugares(s0), b = lugares(s1);
  const gN = generar(horma, { ...p0, moverApice: -10 }), sN = perfil(gN), c = lugares(sN);
  let fuera = 0; for (let k = 0; k <= L; k++) if (k < 0.1 * L || k > 0.72 * L + 10) fuera = Math.max(fuera, Math.abs(s1[k] - s0[k]), Math.abs(sN[k] - s0[k]));
  const rev = revisarSolido(solido(g)), l = lisura(g), l0 = lisura(g0), lN = lisura(gN);
  const dA = b.ap - a.ap, dS = b.sube - a.sube, dB = b.baja - a.baja, nA = c.ap - a.ap, nB = c.baja - a.baja;
  const bien = Math.abs(dA - 10) <= 2 && Math.abs(dS - 10) <= 2 && Math.abs(dB - 10) <= 2 && Math.abs(nA + 10) <= 2 && Math.abs(nB + 10) <= 2
    && fuera < 0.05 && rev.cerrado && l.pliegueArriba <= l0.pliegueArriba + 1 && lN.pliegueArriba <= l0.pliegueArriba + 1;
  prueba('Mover ápice: corre todo el arco', bien, `+10: cima ${a.ap} → ${b.ap} mm (${dA}), mitad de la subida ${dS}, de la bajada ${dB} · −10: cima ${nA}, bajada ${nB} · copa y antepié lejos cambian ${n2(fuera)} mm, ${rev.cerrado ? 'cerrado' : 'abierto'}, pliegues ${n1(l.pliegueArriba)} / ${n1(lN.pliegueArriba)} (antes ${n1(l0.pliegueArriba)})`);
}

// 26b. Mover ápice con contacto total (2026-12-11, reportes R-20261210-1641 y -1643: "en el izquierdo
// sale bien, en el derecho sale mal"). Con un pie cuyo arco queda 4 mm más alto que la plantilla, el contacto lo copia;
// al mover el ápice ±15 mm la cima con contacto se corre casi lo mismo que sin contacto (a 4 mm o menos), en los dos
// pies. Antes el contacto dejaba el arco donde estaba el del pie: −15 corría la cima solo 6 mm y +15, 1 mm.
{
  const L = 250, p0 = { largo: L, antepie: 1.5, copa: 10, arco: 20, acabado };
  const perfil = gg => { const s = new Array(L + 1).fill(0); for (let q = 0; q < gg.y.length; q++) { const k = Math.round(gg.y[q]); if (k >= 0 && k <= L) s[k] = Math.max(s[k], gg.z[q]); } return s; };
  const cima = s => { let ap = Math.round(0.25 * L); for (let k = ap; k <= 0.55 * L; k++) if (s[k] > s[ap]) ap = k; return ap; };
  const texto = []; let bien = true;
  for (const lado of ['izq', 'der']) {
    const s0 = perfil(generar(horma, { ...p0, lado })), c0 = cima(s0);
    // planta del pie de prueba: el borde de la plantilla sin mover el ápice + una loma de 4 mm en su cima
    const pie = (x, y) => { const k = Math.round(y); if (k < 0 || k > L) return null; return s0[k] + 4 * Math.exp(-(((y - c0) / 30) ** 2)); };
    // como lo pide la pantalla con "Natural (alisada)"
    const contacto = { altura: pie, pct: 1, interno: lado === 'izq' ? 1 : -1, largoPie: L, sx: 5, sy: 15, desde: 0.24, transicion: 0.1, hasta: 0.66, alisar: 25, alisarAncho: 6, extender: true, soloSubir: true };
    for (const ap of [-15, 15]) {
      const sin = cima(perfil(generar(horma, { ...p0, lado, moverApice: ap }))) - c0;
      const g = generar(horma, { ...p0, lado, moverApice: ap, contacto }), s = perfil(g), con = cima(s) - c0, sube = s[cima(s)] - s0[c0];
      const rev = revisarSolido(solido(g)), ok = Math.abs(con - sin) <= 4 && sube > 3 && rev.cerrado;
      bien = bien && ok;
      texto.push(`${lado} ${ap > 0 ? '+' : ''}${ap}: cima ${con > 0 ? '+' : ''}${con} mm con contacto (sin contacto ${sin > 0 ? '+' : ''}${sin}), sube ${n1(sube)} mm${rev.cerrado ? '' : ', ABIERTO'}`);
    }
  }
  prueba('Mover ápice con contacto total: el arco del pie se corre con la cima', bien, texto.join(' · '));
}

// 27. Subir la copa no corre el arco (2026-11-19, Ernesto con Chimpunes: "cuando aumento la copa el arco se va para
// atrás"). En todas las hormas de la biblioteca (las nuevas entran solas), con copa 10, 14 y 18 la cima del arco queda
// a menos de 3 mm. Regla de Ernesto: el arco solo se mueve con Mover ápice, la línea de corte o la altura del arco.
{
  const L = 244, texto = []; let bien = true;
  const perfil = gg => { const s = new Array(L + 1).fill(0); for (let q = 0; q < gg.y.length; q++) { const k = Math.round(gg.y[q]); if (k >= 0 && k <= L) s[k] = Math.max(s[k], gg.z[q]); } return s; };
  for (const m of bib.hormas.filter(x => !x.oculta)) {
    const b = m.base ? bib.hormas.find(x => x.id === m.base) : m; if (!b?.archivo) continue;
    const h = prepararHorma(await leer('../biblioteca/' + b.archivo), b.ref, { ...b.op, copaLado: m.copaLado, relieve: m.relieve });
    const cimas = [10, 14, 18].map(copa => { const s = perfil(generar(h, { largo: L, antepie: 1.5, copa, arco: 20, lado: 'izq' })); let ap = 40; for (let k = 40; k < 160; k++) if (s[k] > s[ap]) ap = k; return ap; });
    const ok = Math.max(...cimas) - Math.min(...cimas) <= 3; bien = bien && ok;
    texto.push(`${m.nombre}: cima a ${cimas.join(' / ')} mm`);
  }
  prueba('Subir la copa no corre el arco', bien, texto.join(' · ') + ' (copa 10 / 14 / 18)');
}

// 27b. Arco más bajo que la copa (2026-12-21, Ernesto: copa 14 con arco 13 "sale así": el borde interno caía al antepié
// justo después del talón). En todas las hormas, con copa 14 y arco 15 a 9: el arco medido es el pedido, la copa no
// cambia, y del talón a la cima el borde interno nunca baja del arco pedido ni de la copa si el arco es más alto (sin pozo) ni cae de golpe.
{
  const L = 183, texto = []; let bien = true;
  for (const m of bib.hormas.filter(x => !x.oculta)) {
    const b = m.base ? bib.hormas.find(x => x.id === m.base) : m; if (!b?.archivo) continue;
    const h = prepararHorma(await leer('../biblioteca/' + b.archivo), b.ref, { ...b.op, copaLado: m.copaLado, relieve: m.relieve });
    let pozo = 0, caida = 0, error = 0, copaMal = 0;
    for (const lado of ['izq', 'der']) for (const arco of [15, 14, 13, 11, 9]) {
      const g = generar(h, { largo: L, antepie: 2, copa: 14, arco, arcoPos: m.valores?.arcoPos, lado }), d = medidas(g), s = lado === 'der' ? -1 : 1;
      const borde = new Array(L + 1).fill(-1);
      for (let q = 0; q < g.x.length; q++) { const k = Math.round(g.y[q]); if (g.x[q] * s > 12 && k >= 0 && k <= L) borde[k] = Math.max(borde[k], g.z[q]); }
      const hasta = Math.round(d.arcoDesdeTalon * L);
      for (let k = 20; k < hasta; k++) { pozo = Math.max(pozo, Math.min(arco, 14) - borde[k]); caida = Math.max(caida, borde[k] - borde[k + 1]); }
      error = Math.max(error, Math.abs(d.arco - arco)); copaMal = Math.max(copaMal, Math.abs(d.copa - 14));
    }
    bien = bien && pozo < 0.3 && caida < 0.6 && error < 0.2 && copaMal < 0.3;
    texto.push(`${m.nombre}: pozo ${pozo.toFixed(2)}, caída por mm ${caida.toFixed(2)}, arco ±${error.toFixed(2)}, copa ±${copaMal.toFixed(2)}`);
  }
  prueba('Arco más bajo que la copa: baja parejo, sin caer', bien, texto.join(' · '));
}

// 27c. Borde subido a mano en una 3/4 (2026-12-21, Ernesto: "cuando quiero elevar un poco de ese lado del arco no se
// eleva"): lo pedido con Editar línea de corte de costado sale tal cual, también dentro del frente delgado.
{
  const L = 183, N = 201, tc = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9 }, texto = []; let bien = true;
  for (const [n, ac] of [['EVA', undefined], ['resina', acabado]]) for (const [Y, dz] of [[60, 2], [106, 1.1], [106, 3], [95, -2]]) {
    const interno = Array.from({ length: N }, (_, j) => { const t = Math.abs((j / (N - 1)) * L - Y) / 15; return t < 1 ? dz * 0.5 * (1 + Math.cos(Math.PI * t)) : 0; });
    const q = { largo: L, antepie: 2, copa: 9, arco: 13, canto: 1.2, lado: 'izq', tresCuartos: tc, acabado: ac };
    const a = generar(horma, q), g = generar(horma, { ...q, alturaBorde: { interno } }); let m = 0;
    for (let i = 0; i < g.ns; i++) { const k = i * g.nr, d = g.z[k] - a.z[k]; if (g.x[k] > 5 && Math.abs(d) > Math.abs(m)) m = d; }
    const ok = Math.abs(m - dz) < 0.15 && revisarSolido(solido(g)).cerrado; bien = bien && ok;
    texto.push(`${n} a ${Y} mm: pide ${dz}, sale ${m.toFixed(2)}`);
  }
  prueba('3/4: el borde subido a mano queda como se dibujó', bien, texto.join(' · '));
}

// 28. El arco siempre es una loma pareja (REGLA de Ernesto, 2026-12-04: "siempre se mantenga esa forma curva", antes
// en Chimpunes y Crocs subía desde el talón casi recto y bajaba curvo). En todas las hormas de la biblioteca y en una
// muestra, con arco 16, 24 y 30: de la cima hacia cada lado el borde solo baja (sin escalones) y es una curva redonda:
// donde cruza el 85, 70, 50, 30 y 15 % de lo que baja ese lado queda a menos de 2 mm de donde lo cruzaría una curva
// coseno (una rampa recta se aparta); y la cima queda en el mismo lugar y con el mismo alto que copiando la horma (el
// arco solo se mueve con Mover ápice, la línea de corte o la altura). La loma va del 12 % del largo (después de la copa
// del talón) al 65 % (antes del antepié): se mide cada lado hasta ahí.
{
  const { hormaConContorno } = await import('../motor/plantilla.js');
  const L = 244, texto = []; let bien = true;
  // borde interno (pie izquierdo: x > 0), justo dentro del canto
  const perfil = gg => {
    const s = new Array(L + 1).fill(null);
    for (let i = 0; i < gg.ns; i++) { const q = i * gg.nr + 1, k = Math.round(gg.y[q]); if (gg.x[q] > 0 && k >= 0 && k <= L) s[k] = Math.max(s[k] ?? -1, gg.z[q]); }
    for (let k = 1; k <= L; k++) if (s[k] == null) s[k] = s[k - 1];
    for (let k = L - 1; k >= 0; k--) if (s[k] == null) s[k] = s[k + 1];
    return s;
  };
  const cima = s => { let ap = 40; for (let k = 40; k < 160; k++) if (s[k] > s[ap]) ap = k; return ap; };
  // un lado de la loma, de la cima (a) hacia paso = ±1: si sube algo antes de bajar al 15 % (escalón), cuánto se aparta
  // de una curva coseno (mm) y dónde cruza la mitad (mm desde la cima)
  const NIV = [0.85, 0.7, 0.5, 0.3, 0.15], ac = h => Math.acos(2 * h - 1);
  const lado = (s, a, paso) => {
    const base = s[Math.round((paso < 0 ? 0.12 : 0.65) * L)];
    const x = {}; let sube = 0;
    for (let k = a + paso, i = 0; k > 0 && k < L && i < NIV.length; k += paso) {
      sube = Math.max(sube, s[k] - s[k - paso]);
      while (i < NIV.length && (s[k] - base) / (s[a] - base) <= NIV[i]) x[NIV[i++]] = Math.abs(k - a);
    }
    if (NIV.some(h => x[h] == null)) return { sube, dev: 99, mitad: 0 };
    const w = x[0.15] - x[0.85];
    const dev = Math.max(...NIV.map(h => Math.abs(x[h] - x[0.85] - w * (ac(h) - ac(0.85)) / (ac(0.15) - ac(0.85)))));
    return { sube, dev, mitad: x[0.5] };
  };
  const casos = [];
  for (const m of bib.hormas.filter(x => !x.oculta)) {
    const b = m.base ? bib.hormas.find(x => x.id === m.base) : m; if (!b?.archivo) continue;
    casos.push([m.nombre, prepararHorma(await leer('../biblioteca/' + b.archivo), b.ref, { ...b.op, copaLado: m.copaLado, relieve: m.relieve })]);
  }
  // muestra sintética: el contorno de la primera horma, 10 % más ancho, con el relieve de la última
  { const h0 = casos[0][1], pts = []; for (let i = 0; i < h0.cont.n; i += 8) pts.push([h0.cont.x[i] * 1.1, h0.cont.y[i]]);
    casos.push(['muestra (' + casos.at(-1)[0] + ')', hormaConContorno(casos.at(-1)[1], pts)]); }
  for (const [nombre, h] of casos) {
    const r = [];
    for (const arco of [16, 24, 30]) {
      const p = { largo: L, antepie: 1.5, copa: 10, arco, lado: 'izq' };
      const s = perfil(generar(h, p)), s0 = perfil(generar(h, { ...p, formaArco: 'horma' })), a = cima(s), a0 = cima(s0);
      const at = lado(s, a, -1), ad = lado(s, a, 1), viejo = Math.max(lado(s0, a0, -1).dev, lado(s0, a0, 1).dev);
      const ok = Math.abs(a - a0) <= 3 && Math.abs(s[a] - s0[a0]) < 0.3 && Math.max(at.sube, ad.sube) < 0.05 && Math.max(at.dev, ad.dev) < 2;
      bien = bien && ok;
      r.push(`${arco}: curva a ${n1(Math.max(at.dev, ad.dev))} (antes ${n1(viejo)}) mm${ok ? '' : ` [cima ${a} vs ${a0}, alto ${n1(s[a])} vs ${n1(s0[a0])}]`}`);
    }
    texto.push(`${nombre} ${r.join(', ')}`);
  }
  // largo del arco: 1,25 abre la bajada y 0,8 la cierra, sin mover la cima
  { const h = casos[0][1], p = { largo: L, antepie: 1.5, copa: 10, arco: 24, lado: 'izq' };
    const n = k => { const s = perfil(generar(h, { ...p, largoArco: k })); return [cima(s), lado(s, cima(s), 1).mitad]; };
    const [c1, n1_] = n(1), [cA, nA] = n(1.25), [cC, nC] = n(0.8), ok = nA > n1_ && nC < n1_ && Math.abs(cA - c1) <= 2 && Math.abs(cC - c1) <= 2;
    bien = bien && ok; texto.push(`largo del arco 0,8 / 1 / 1,25: la bajada cruza la mitad a ${nC} / ${n1_} / ${nA} mm de la cima`); }
  prueba('El arco es una loma pareja en todas las hormas', bien, texto.join(' · '));

  // 29. Con la cuña interna de retropié el arco sigue siendo una loma pareja (Ernesto, 2026-12-05: "cuando se pone ese
  // tipo de cuña interna siempre pasa ese detalle": la subida quedaba con escalón y ondas). La cuña sube el talón y se
  // apaga a medida que sube el arco: del 12 % a la cima el borde no baja y es una curva coseno (< 2 mm, como la 28), y
  // la cima queda en el mismo lugar y con el mismo alto que sin la cuña.
  const { prepararElemento } = await import('../motor/plantilla.js');
  const cunaInt = (await leer('../biblioteca/elementos.json')).elementos.find(e => e.id === 'cuna_int_retropie');
  const elementos = [{ forma: prepararElemento(cunaInt), altura: cunaInt.altura }], texto2 = []; let bien2 = true;
  for (const [nombre, h] of casos) {
    const r = [];
    for (const arco of [20, 26]) {
      const p = { largo: L, antepie: 1.5, copa: 10, arco, lado: 'izq' };
      const s0 = perfil(generar(h, p)), s = perfil(generar(h, { ...p, elementos })), a = cima(s), a0 = cima(s0), at = lado(s, a, -1);
      const ok = Math.abs(a - a0) <= 3 && Math.abs(s[a] - s0[a0]) < 0.3 && at.sube < 0.05 && at.dev < 2;
      bien2 = bien2 && ok;
      r.push(`${arco}: curva a ${n1(at.dev)} mm, talón ${n1(s[Math.round(0.12 * L)])}${ok ? '' : ` [cima ${a} vs ${a0}, alto ${n1(s[a])} vs ${n1(s0[a0])}, escalón ${n1(at.sube)}]`}`);
    }
    texto2.push(`${nombre} ${r.join(', ')}`);
  }
  prueba('La cuña interna de retropié no deja escalón en el arco', bien2, texto2.join(' · ') + ' (copa 10)');
}

// 25. Caja del elemento en el diseño (Ernesto, 2026-11-19): con conUV el motor dice de qué (u, v) del elemento viene cada
// punto de la malla (para dibujar y arrastrar la caja). Corrido 10 mm hacia los dedos, u = (y − 10) / largo; pedir los
// (u, v) no cambia la plantilla; sin conUV no se guardan.
{
  const { prepararElemento } = await import('../motor/plantilla.js');
  const oliva = (await leer('../biblioteca/elementos.json')).elementos.find(e => e.id === 'oliva');
  const p0 = { largo: 250, antepie: 1.5, copa: 10, acabado, lado: 'izq' }, forma = prepararElemento(oliva);
  const g0 = generar(horma, { ...p0, elementos: [{ forma, altura: 4, mover: [10, 0] }] });
  const g = generar(horma, { ...p0, elementos: [{ forma, altura: 4, mover: [10, 0], conUV: true }] }), uv = g.uvs[0];
  let du = 0, dz = 0;
  for (let q = 0; q < g.y.length; q++) {
    dz = Math.max(dz, Math.abs(g.z[q] - g0.z[q]));
    if (uv && g.y[q] > 25 && g.y[q] < 225) du = Math.max(du, Math.abs(uv[2 * q] - (g.y[q] - 10) / 250));
  }
  const bien = !!uv && g0.uvs[0] === null && du < 2e-3 && dz < 1e-9;
  prueba('Caja del elemento: (u, v) de la malla', bien, `u vs (y − 10) / largo: ${n2(du * 250)} mm, alturas ${n2(dz)} mm, sin conUV ${g0.uvs[0] === null ? 'no guarda' : 'guarda'}`);
}

// 6. Guardar los STL del pedido en la carpeta salida.
for (const lado of ['izq', 'der']) {
  const nombre = `prueba_resina_240_${lado}.stl`;
  const r = await fetch('../salida/' + nombre, { method: 'PUT', body: aSTL(pies[lado].tri, nombre) });
  prueba(`Guardar ${nombre}`, r.status === 204, r.status === 204 ? 'guardado en la carpeta salida' : 'el servidor respondió ' + r.status);
}

// Muestra como silueta rellena (2026-12-02): una plantilla de zapato escaneada toda negra, con letras blancas
// adentro, se lee como muestra y mide lo que mide la plantilla de donde se dibujó.
{
  const { analizarMuestra } = await import('../motor/muestra.js');
  const largo = 270, g = generar(horma, { largo, antepie: 1.5, copa: 10, lado: 'izq' }), ppmm = 200 / 25.4;
  const cv = document.createElement('canvas'); cv.width = Math.round(150 * ppmm); cv.height = Math.round((largo + 30) * ppmm);
  const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#111'; c.beginPath();
  for (let i = 0; i < g.ns; i++) { const q = i * g.nr; c.lineTo(cv.width / 2 + g.x[q] * ppmm, cv.height - (15 + g.y[q]) * ppmm); }
  c.closePath(); c.fill();
  c.save(); c.translate(cv.width / 2, cv.height - 60 * ppmm); c.rotate(-Math.PI / 2); c.fillStyle = '#eee'; c.font = `${Math.round(6 * ppmm)}px sans-serif`;
  c.fillText('Marca Prueba', -20 * ppmm, 2 * ppmm); c.restore();
  let r = null, error = '';
  try { r = analizarMuestra(c.getImageData(0, 0, cv.width, cv.height), ppmm); } catch (e) { error = e.message; }
  const ok = r && r.tinta === 'relleno' && Math.abs(r.largo - largo) < 3 && r.lado === 'izq';
  prueba('Muestra como silueta rellena', !!ok, r ? `largo ${n1(r.largo)} mm (dibujada de ${largo}), ancho ${n1(r.ancho)} mm, pie ${r.lado}, tipo ${r.tinta}` : 'no se leyó: ' + error);
}

// La muestra es exacta (2026-12-07, Ernesto: "debe ser exacta la muestra"; el borde que vale es el de AFUERA de la
// línea): el contorno de cada horma dibujado a 200 dpi con trazos de lápiz, lapicero azul y lápiz tenue, girado. El
// largo y el ancho del antepié (60–80 %, en el eje del pie) del contorno leído y del borde prolijo quedan a menos de
// 0,3 mm de la línea por fuera.
{
  const M = await import('../motor/muestra.js'), texto = []; let bien = true, peor = 0;
  const ppmm = 200 / 25.4, W = Math.round(210 * ppmm), H = Math.round(320 * ppmm);
  for (const m of bib.hormas.filter(x => x.archivo && x.id !== 'base_easycad')) {
    let h; try { h = prepararHorma(await leer('../biblioteca/' + m.archivo), m.ref, m.op ?? {}); } catch { continue; }
    const k = 290 / h.largo, pol = []; for (let i = 0; i < h.cont.n; i += 4) pol.push([h.cont.x[i] * k, h.cont.y[i] * k]);
    // eje del pie como lo toma la lectura (PCA del área), con los dedos arriba
    const dentro = (x, y) => { let c = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) { const [xi, yi] = pol[i], [xj, yj] = pol[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    const P = []; for (let y = -5; y < 300; y += 0.7) for (let x = -70; x < 70; x += 0.7) if (dentro(x, y)) P.push([x, y]);
    let mx = 0, my = 0; for (const [x, y] of P) { mx += x; my += y; } mx /= P.length; my /= P.length;
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of P) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
    const g = Math.PI / 2 - 0.5 * Math.atan2(2 * sxy, sxx - syy);
    let Q = pol.map(([x, y]) => { const a = x - mx, b = y - my; return [a * Math.cos(g) - b * Math.sin(g), a * Math.sin(g) + b * Math.cos(g)]; });
    const medir = C => { let a = Infinity, b = -Infinity; for (const [, y] of C) { a = Math.min(a, y); b = Math.max(b, y); }
      const an = (f0, f1) => { let l = Infinity, u = -Infinity; for (const [x, y] of C) { const f = (y - a) / (b - a); if (f >= f0 && f <= f1) { l = Math.min(l, x); u = Math.max(u, x); } } return u - l; };
      return { largo: b - a, ancho: an(0.6, 0.8), anchoAtras: an(0.1, 0.3) }; };
    const v = medir(Q); if (v.anchoAtras > v.ancho) Q = Q.map(([x, y]) => [-x, -y]);
    const verdad = medir(Q);
    for (const [gr, color, giro] of [[0.6, '#999', 30], [0.6, '#2a4fd0', -10], [0.4, '#c0c0c0', 5]]) {
      const cv = new OffscreenCanvas(W, H), c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
      c.translate(W / 2, H / 2); c.rotate(giro * Math.PI / 180); c.scale(ppmm, -ppmm); c.translate(0, -145);
      c.beginPath(); pol.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.lineWidth = gr; c.strokeStyle = color; c.stroke();
      const a = M.analizarMuestra(c.getImageData(0, 0, W, H), ppmm);
      for (const C of [a.contorno, M.contornoProlijo(a.contorno, 'prolijo')]) {
        const r = medir(C), e = Math.max(Math.abs(r.largo - verdad.largo - gr), Math.abs(r.ancho - verdad.ancho - gr));
        peor = Math.max(peor, e); if (e >= 0.3) bien = false;
      }
    }
    texto.push(`${m.id.replace('base_', '')} ${n1(verdad.largo)} × ${n1(verdad.ancho)}`);
  }
  prueba('La muestra es exacta (borde de afuera de la línea)', bien && texto.length > 0, `${texto.join(' · ')}; mayor diferencia ${peor.toFixed(2)} mm (tolerancia 0,3)`);
}

// Propuesta del arco desde el escaneo (2026-12-01): un "pie" que es la misma horma con otro alto de arco y el ápice
// corrido; partiendo de los valores de fábrica, la búsqueda tiene que encontrar ese alto y ese ápice. En varias hormas
// y en los dos pies.
{
  const { proponerArco } = await import('../motor/arcoEscaneo.js');
  const casos = [{ alto: 20, apice: 6 }, { alto: 13, apice: -8 }], texto = []; let bien = true;
  const lista = bib.hormas.filter(m => m.archivo).slice(0, 4);
  const t0 = performance.now(); let evals = 0;
  for (const [i, m] of lista.entries()) {
    let h; try { h = prepararHorma(await leer('../biblioteca/' + m.archivo), m.ref); } catch { continue; }
    const caso = casos[i % casos.length], lado = i % 2 ? 'der' : 'izq';
    const p0 = { largo: 250, antepie: 1.5, copa: 10, lado, arcoPos: 0.35, lados: 120, anillos: 20 };
    // planta del "pie": la plantilla con el arco buscado, en una grilla de 1,5 mm (promedio de los puntos de cada celda)
    const gp = generar(h, { ...p0, lados: 220, anillos: 40, arco: caso.alto, moverApice: caso.apice });
    const paso = 1.5, celdas = new Map();
    for (let q = 0; q < gp.z.length; q++) {
      const k = Math.round(gp.x[q] / paso) + ',' + Math.round(gp.y[q] / paso), c = celdas.get(k) ?? [0, 0];
      c[0] += gp.z[q]; c[1]++; celdas.set(k, c);
    }
    const altura = (x, y) => {
      const i0 = Math.round(x / paso), j0 = Math.round(y / paso); let s = 0, n = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = celdas.get((i0 + a) + ',' + (j0 + b)); if (c) { s += c[0] / c[1]; n++; } }
      return n >= 4 ? s / n : null;
    };
    const r = proponerArco((arco, moverApice) => generar(h, { ...p0, arco, moverApice }), altura,
      { largoPie: 250, interno: lado === 'izq' ? 1 : -1 }, { alto: 15, apice: 0 });
    evals += r.evaluaciones;
    const ok = Math.abs(r.alto - caso.alto) <= 1 && Math.abs(r.apice - caso.apice) <= 3 && r.rms < r.antes.rms;
    bien = bien && ok;
    texto.push(`${m.nombre ?? m.id} (${lado}): busca ${caso.alto}/${caso.apice}, da ${r.alto}/${r.apice} (dif. ${n2(r.antes.rms)} → ${n2(r.rms)} mm)`);
  }
  prueba('Propuesta del arco desde el escaneo', bien && texto.length > 0,
    texto.join(' · ') + ` · ${evals} plantillas en ${Math.round(performance.now() - t0)} ms`);
}

// Plantilla 3/4 (2026-12-10, como el diseño 3/4 de LutraCAD): termina en diagonal antes de los dedos (externo 63 %,
// interno 70 % del largo de la talla) con el frente delgado (30 mm de mezcla hasta 0,9 mm). En resina y en EVA, los
// dos pies: sólido cerrado, cada lado termina donde se pidió, el frente llega a 0,9 mm sin escalón y el talón, la
// copa y el arco quedan iguales que en la plantilla completa. Con una barra metatarsal que pasa la línea, se avisa.
{
  const { prepararElemento } = await import('../motor/plantilla.js');
  const tc = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9 }, L = 250, texto = [];
  let bien = true;
  const casos = [['resina', { largo: L, antepie: 1.5, copa: 10, canto: 1.2, acabado }], ['EVA', { largo: L, antepie: 2, copa: 14, margenPunta: 5 }]];
  for (const [nom, base] of casos) for (const lado of ['izq', 'der']) {
    const g0 = generar(horma, { ...base, lado }), g = generar(horma, { ...base, lado, tresCuartos: tc });
    const m0 = medidas(g0), m = medidas(g), rev = revisarSolido(solido(g)), l = lisura(g);
    // hasta dónde llega cada lado por el borde de la plantilla completa (los puntos del contorno que siguen sobre él)
    const borde0 = []; for (let i = 0; i < g0.ns; i++) borde0.push([g0.x[i * g0.nr], g0.y[i * g0.nr]]);
    let yExt = 0, yInt = 0;
    for (let i = 0; i < g.ns; i++) {
      const q = i * g.nr, X = g.x[q], Y = g.y[q];
      let d = Infinity; for (const [a, b] of borde0) d = Math.min(d, (a - X) ** 2 + (b - Y) ** 2);
      if (d > 0.25 || Y < 0.4 * L) continue;
      const interno = lado === 'der' ? X < 0 : X > 0;
      if (interno) yInt = Math.max(yInt, Y); else yExt = Math.max(yExt, Y);
    }
    const apoyoEVA = nom === 'EVA' ? m.apoyo > 0.999 : true;
    const ok = rev.cerrado && yExt <= tc.externo * L + 0.5 && yInt <= tc.interno * L + 0.5 && yInt > yExt + 10 &&
      Math.abs(m.largo - tc.interno * L) < 6 && Math.abs(m.frente - 0.9) < 0.05 && Math.abs(m.copa - m0.copa) < 0.05 &&
      Math.abs(m.arco - m0.arco) < 0.05 && Math.abs(m.antepie - m0.antepie) < 0.05 && m.canto >= Math.min(m0.canto, 1.19) &&
      l.pliegueArriba < 12 && l.pliegueAbajo < 30 && l.quiebreContorno < 10 && apoyoEVA;
    bien &&= ok;
    texto.push(`${nom} ${lado}: ${ok ? 'bien' : 'MAL'} (largo ${n1(m.largo)} mm, externo hasta ${n1(yExt)} e interno hasta ${n1(yInt)} mm por el borde, ` +
      `frente ${n2(m.frente)} mm, copa ${n2(m.copa)}/${n2(m0.copa)}, arco ${n2(m.arco)}/${n2(m0.arco)}, pliegues ${n1(l.pliegueArriba)}°/${n1(l.pliegueAbajo)}°, quiebre ${n1(l.quiebreContorno)}°, ${rev.cerrado ? 'cerrado' : rev.aristasMalas + ' aristas abiertas'})`);
  }
  const barra = (await leer('../biblioteca/elementos.json')).elementos.find(e => e.id === 'barra_metatarsal');
  const gb = generar(horma, { ...casos[1][1], lado: 'izq', tresCuartos: tc, elementos: [{ forma: prepararElemento(barra), altura: 4 }] }), mb = medidas(gb);
  const okB = gb.cortados.includes(0) && revisarSolido(solido(gb)).cerrado && Math.abs(mb.frente - 0.9) < 0.05;
  bien &&= okB;
  texto.push(`barra metatarsal de 4 mm en EVA: ${gb.cortados.includes(0) ? 'avisa que pasa la línea' : 'NO avisa'}, frente ${n2(mb.frente)} mm`);
  prueba('Plantilla 3/4 (resina y EVA)', bien, texto.join(' · '));
}

// 3/4 en cascarón (2026-12-10, como la 3/4 de LutraCAD): espesor parejo de 2 mm; la cara de abajo sigue a la de arriba
// y debajo del arco queda hueco. Sólido cerrado, mucho menos material, nunca más delgado que el canto, el frente sigue
// llegando a 0,9 mm y la cara de arriba (copa y arco) es la misma que en la 3/4 llena.
{
  const tc = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9 }, tcC = { ...tc, forma: 'cascaron', espesor: 2 }, texto = [];
  let bien = true;
  for (const [nom, base] of [['resina', { largo: 250, antepie: 1.5, copa: 10, canto: 1.2, acabado }], ['EVA', { largo: 250, antepie: 2, copa: 14 }]])
    for (const lado of ['izq', 'der']) {
      const gL = generar(horma, { ...base, lado, tresCuartos: tc }), g = generar(horma, { ...base, lado, tresCuartos: tcC });
      const mL = medidas(gL), m = medidas(g), rev = revisarSolido(solido(g)), vL = volumen(solido(gL)), v = volumen(solido(g));
      let eMin = Infinity, hueco = 0;
      for (let q = 0; q < g.z.length; q++) { if (!(g.bisel?.[q] > 0.02)) eMin = Math.min(eMin, g.z[q] - g.zb[q]); hueco = Math.max(hueco, g.zb[q]); }
      const ok = rev.cerrado && v < 0.7 * vL && eMin >= Math.min(1.2, base.canto ?? 1.2) - 0.02 && hueco > 5 &&
        Math.abs(m.frente - 0.9) < 0.05 && Math.abs(m.copa - mL.copa) < 0.05 && Math.abs(m.arco - mL.arco) < 0.05;
      bien &&= ok;
      texto.push(`${nom} ${lado}: ${ok ? 'bien' : 'MAL'} (${n1(v)} contra ${n1(vL)} cm³ llena, espesor mínimo ${n2(eMin)} mm, hueco hasta ${n1(hueco)} mm, frente ${n2(m.frente)} mm, ${rev.cerrado ? 'cerrado' : rev.aristasMalas + ' aristas abiertas'})`);
    }
  prueba('Plantilla 3/4 en cascarón', bien, texto.join(' · '));
}

// 3/4 con corte redondeado y nervaduras (2026-12-10, como las 3/4 de PA11 de antes). Corte redondeado: el frente se
// abomba hacia adelante (en el medio llega más lejos que el diagonal), sin cambiar copa, arco ni el frente de 0,9 mm.
// Descarga de apófisis (19/12): el borde de afuera baja, hacia el talón sube suave hasta la copa, hacia los dedos no
// vuelve a subir, no toca el lado del arco y el sólido sigue cerrado.
{
  let bien = true; const texto = [];
  for (const [nom, base] of [['resina', { largo: 255, antepie: 1.5, copa: 10, canto: 1.2, acabado }], ['EVA', { largo: 255, antepie: 2, copa: 14 }]])
    for (const lado of ['izq', 'der']) {
      const ext = lado === 'der' ? 1 : -1, cy = 95, g0 = generar(horma, { ...base, lado, anillos: 80 }), f0 = bordeExterno(g0.x, g0.y, g0.z, g0.nr, ext), c = f0(cy);
      const puntos = Array.from({ length: 48 }, (_, i) => [ext * c.x + 22 * Math.cos(i * Math.PI / 24), cy + 20 * Math.sin(i * Math.PI / 24)]), altura = c.alto - c.adentro - 1;
      const g = generar(horma, { ...base, lado, zonas: [{ tipo: 'descarga', apofisis: true, ovalo: { largo: 40, ancho: 44, giro: 0 }, borde: 20, altura, puntos }] }), f = bordeExterno(g.x, g.y, g.z, g.nr, ext);
      let sube = 0, salto = 0, arco = 0;
      for (let y = cy; y < 250; y++) sube = Math.max(sube, f(y + 1).alto - f(y).alto);
      for (let y = 30; y < 250; y++) salto = Math.max(salto, Math.abs(f(y + 1).alto - f(y).alto));
      for (let q = 0; q < g.z.length; q++) if (ext * g.x[q] < f0(g.y[q]).x - 23) arco = Math.max(arco, Math.abs(g.z[q] - g0.z[q]));
      const r = revisarSolido(solido(g)), baja = c.alto - f(cy).alto, talon = Math.abs(f(35).alto - f0(35).alto);
      const ok = r.cerrado && Math.abs(baja - altura) < 0.5 && sube < 0.05 && salto < 1.2 && arco < 0.01 && talon < 0.05; bien &&= ok;
      texto.push(`${nom} ${lado}: ${ok ? 'bien' : 'MAL'} (baja ${n2(baja)} de ${n2(altura)} mm, hacia los dedos sube ${n2(sube)}, pendiente máxima ${n2(salto)}, arco cambia ${n2(arco)}, copa atrás ${n2(talon)}, ${r.cerrado ? 'cerrado' : 'ABIERTO'})`);
    }
  // con hueco (21/12): el óvalo baja más que sin él, sin dejar menos de 1 mm, y afuera del óvalo nada cambia
  {
    const b = { largo: 255, antepie: 2, copa: 14, lado: 'izq' }, puntos = Array.from({ length: 48 }, (_, i) => [-31 + 22 * Math.cos(i * Math.PI / 24), 95 + 20 * Math.sin(i * Math.PI / 24)]);
    const zn = { tipo: 'descarga', apofisis: true, ovalo: { largo: 40, ancho: 44, giro: 0 }, borde: 20, altura: 8, puntos };
    const gA = generar(horma, { ...b, zonas: [zn] }), gB = generar(horma, { ...b, zonas: [{ ...zn, hueco: 1.5 }] }); let hondo = 0, fuera = 0, eMin = 9;
    for (let q = 0; q < gA.z.length; q++) { const c = gA.z[q] - gB.z[q]; if (gA.distZonas[0][q] > 0) { hondo = Math.max(hondo, c); eMin = Math.min(eMin, gB.z[q] - gB.zb[q]); } else fuera = Math.max(fuera, Math.abs(c)); }
    const r = revisarSolido(solido(gB)), ok = r.cerrado && hondo > 1.3 && hondo < 1.55 && fuera < 0.02 && eMin >= 0.99; bien &&= ok;
    texto.push(`hueco de 1,5 mm: ${ok ? 'bien' : 'MAL'} (baja ${n2(hondo)} mm más, afuera ${n2(fuera)}, espesor mínimo ${n2(eMin)} mm, ${r.cerrado ? 'cerrado' : 'ABIERTO'})`);
  }
  prueba('Descarga de apófisis', bien, texto.join(' · '));
}
// Nervaduras (como el STL de PA11, de la mitad del largo hasta el frente y de lado a lado): solo por debajo (la cara
// de arriba es la misma); por la espina el espesor sube y baja varias veces entre 3,2 mm (nervadura) y 1,5 mm (ranura "comida"), nunca menos que el canto ni bajo el piso, y
// el sólido sigue cerrado.
{
  const tc = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9, forma: 'cascaron', espesor: 2 }, texto = [];
  let bien = true;
  const frenteMedio = g => { let xa = Infinity, xb = -Infinity; for (let i = 0; i < g.ns; i++) { const q = i * g.nr; if (g.y[q] > 120) { xa = Math.min(xa, g.x[q]); xb = Math.max(xb, g.x[q]); } }
    const xm = (xa + xb) / 2; let m = 0; for (let i = 0; i < g.ns; i++) { const q = i * g.nr; if (Math.abs(g.x[q] - xm) < 3) m = Math.max(m, g.y[q]); } return m; };
  for (const [nom, base] of [['resina', { largo: 250, antepie: 1.5, copa: 10, canto: 1.2, acabado }], ['EVA', { largo: 250, antepie: 2, copa: 14 }]])
    for (const lado of ['izq', 'der']) {
      const gD = generar(horma, { ...base, lado, tresCuartos: tc }), gR = generar(horma, { ...base, lado, tresCuartos: { ...tc, corte: 'redondeado' } });
      // con nervaduras la malla lleva 110 anillos (si no, adelante salían dentadas): se compara con el cascarón solo de 110
      const gN = generar(horma, { ...base, lado, tresCuartos: { ...tc, nervaduras: true } }), gS = generar(horma, { ...base, lado, anillos: 110, tresCuartos: tc });
      const mD = medidas(gD), mR = medidas(gR), mN = medidas(gN), rR = revisarSolido(solido(gR)), rN = revisarSolido(solido(gN));
      const yD = frenteMedio(gD), yR = frenteMedio(gR);
      const okR = rR.cerrado && yR > yD + 3 && Math.abs(mR.frente - 0.9) < 0.05 && Math.abs(mR.copa - mD.copa) < 0.05 && Math.abs(mR.arco - mD.arco) < 0.05;
      // nervaduras: misma malla que el cascarón solo (mismo corte), así se compara punto a punto
      let dArriba = 0, eMin = Infinity, eMax = 0, bajo0 = false;
      for (let q = 0; q < gN.z.length; q++) {
        dArriba = Math.max(dArriba, Math.abs(gN.z[q] - gS.z[q]));
        const e = gN.z[q] - gN.zb[q]; if (!(gN.bisel?.[q] > 0.02)) eMin = Math.min(eMin, e);
        if (Math.abs(gN.zb[q] - gS.zb[q]) > 1e-4) eMax = Math.max(eMax, e); if (gN.zb[q] < -1e-6) bajo0 = true;
      }
      // a lo largo de la espina (punto más adentro de cada fila): cuántas nervaduras (≥ 2,9 mm) con ranura (≤ 1,7 mm)
      const perfil = []; for (let i = 0; i < gN.ns; i++) { const q = i * gN.nr + gN.nr - 1; perfil.push([gN.y[q], gN.z[q] - gN.zb[q]]); }
      perfil.sort((a, b) => a[0] - b[0]);
      let crestas = 0, ranuras = 0, arriba = false; for (const [, e] of perfil) { if (!arriba && e > 2.9) { crestas++; arriba = true; } else if (arriba && e < 1.7) { ranuras++; arriba = false; } }
      const okN = rN.cerrado && dArriba < 1e-6 && eMax < 3.22 && eMin >= Math.min(1.2, base.canto ?? 1.2) - 0.02 && !bajo0 && crestas >= 5 && ranuras >= 4 && Math.abs(mN.frente - 0.9) < 0.05;
      bien &&= okR && okN;
      texto.push(`${nom} ${lado}: redondeado ${okR ? 'bien' : 'MAL'} (frente en el medio ${n1(yR)} contra ${n1(yD)} mm del diagonal, ${rR.cerrado ? 'cerrado' : rR.aristasMalas + ' aristas abiertas'}), ` +
        `nervaduras ${okN ? 'bien' : 'MAL'} (${crestas} nervaduras y ${ranuras} ranuras por la espina, espesor ${n2(eMin)} a ${n2(eMax)} mm, arriba igual ${dArriba < 1e-6 ? 'sí' : 'NO'}, ${rN.cerrado ? 'cerrado' : rN.aristasMalas + ' aristas abiertas'})`);
    }
  // en curva (30/12): la misma nervadura queda más atrás del lado de afuera, tanto como baja el corte, y los pies en espejo
  {
    const T = { ...tc, nervaduras: true, talonPlano: true }, o = { largo: 250, antepie: 2, copa: 14, arco: 22, canto: 1.2, acabado }, G = generar(horma, { ...o, lado: 'der', tresCuartos: T }), I = generar(horma, { ...o, lado: 'izq', tresCuartos: T });
    // desfase entre la columna de afuera y la de adentro: el que mejor hace coincidir sus olas
    const col = (g, x0) => { const f = []; for (let q = 0; q < g.z.length; q++) if (Math.abs(g.x[q] - x0) < 1 && g.y[q] > 85 && g.y[q] < 135) f.push([g.y[q], g.z[q] - g.zb[q]]); return f; };
    const fase = f => { let c = 0, s = 0; const m = f.reduce((a, v) => a + v[1], 0) / f.length; for (const [y, e] of f) { c += (e - m) * Math.cos(2 * Math.PI * y / 5.5); s += (e - m) * Math.sin(2 * Math.PI * y / 5.5); } return Math.atan2(s, c) / (2 * Math.PI) * 5.5; };
    let xa = Infinity, xb = -Infinity; for (let i = 0; i < I.ns; i++) if (I.y[i * I.nr] > 75) { xa = Math.min(xa, I.x[i * I.nr]); xb = Math.max(xb, I.x[i * I.nr]); }
    const cae = x => 17.5 * (1 - (x - xa) / (xb - xa)) ** 2, debe = cae(5) - cae(20), da = fase(col(I, 20)) - fase(col(I, 5)), dif = Math.abs(((da - debe) % 5.5 + 8.25) % 5.5 - 2.75);
    let espejo = 0; for (let q = 0; q < G.z.length; q++) espejo = Math.max(espejo, Math.abs(G.zb[q] - I.zb[q]));
    const ok = dif < 0.6 && espejo < 0.01 && revisarSolido(solido(G)).cerrado; bien &&= ok;
    texto.push(`en curva: ${ok ? 'bien' : 'MAL'} (de x=5 a x=20 se corre ${n2(debe)} mm, error ${n2(dif)}; pies distintos ${n2(espejo)} mm)`);
  }
  prueba('Plantilla 3/4: corte redondeado y nervaduras', bien, texto.join(' · '));
}

// Texturas de la 3/4 hueca (2026-12-30, motor/texturas.js): sólido cerrado, los pies en espejo, la cara de arriba igual, las
// huecas de verdad agujereadas (gastan menos que sin huecos), con un texto encima no hay huecos ahí, y por la cola sale igual.
{
  const texto = []; let bien = true; const { campoDe } = await import('../motor/dibujoBase.js'), { huecosDe, huecosACola, huecosDeCola } = await import('../motor/texturas.js');
  const W = 40, H = 12, tinta = btoa(String.fromCharCode(255, 240, 255, 240)), svg = [{ campo: campoDe(tinta, W, H), x: 0, y: 105, giro: 0, ancho: 24, forma: 'grabado', prof: 0.5 }];
  for (const textura of ['olas', 'y', 'ranuras', 'yy']) for (const largo of [180, 250]) {
    const tc = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9, forma: 'cascaron', espesor: 2, corte: largo === 180 ? 'diagonal' : 'redondeado', talonPlano: true, nervaduras: true, textura }, o = { largo, antepie: 2, copa: 10, arco: 17, canto: 1.2, acabado };
    const I = generar(horma, { ...o, lado: 'izq', tresCuartos: tc }), D = generar(horma, { ...o, lado: 'der', tresCuartos: tc }), sI = solido(I), sD = solido(D), hueca = textura !== 'olas';
    const lisa = generar(horma, { ...o, lado: 'izq', anillos: I.nr, tresCuartos: { ...tc, nervaduras: false } }); let arriba = 0; for (let q = 0; q < I.z.length; q++) arriba = Math.max(arriba, Math.abs(I.z[q] - lisa.z[q]));
    const vI = volumen(sI), vD = volumen(sD), v0 = volumen(solido({ ...I, huecos: null })), cola = solido({ ns: I.ns, nr: I.nr, x: I.x, y: I.y, z: I.z, zb: I.zb, huecos: huecosDeCola(JSON.parse(JSON.stringify(huecosACola(I) ?? null))) });
    const T = { ...I, svg }, cerrados = [sI, sD, cola, ...(largo === 250 ? [solido(T)] : [])].every(t => revisarSolido(t).cerrado), menos = largo !== 250 || !hueca || huecosDe(T).length < I.huecos.length;
    const ok = cerrados && menos && arriba < 1e-6 && Math.abs(vI - vD) < 0.005 && Math.abs(vI - volumen(cola)) < 0.005 && (hueca ? I.huecos.length > 15 && vI < v0 - 0.3 : !I.huecos);
    bien = bien && ok; texto.push(`${textura} ${largo}: ${ok ? 'bien' : 'MAL'} (${I.huecos?.length ?? 0} huecos, ${n2(vI)} de ${n2(v0)} cm³, pies ${n2(vI - vD)}, arriba cambia ${n2(arriba)}, ${cerrados ? 'cerrados' : 'ABIERTO'}${menos ? '' : ', huecos sobre el texto'})`);
  }
  prueba('Texturas de la 3/4 hueca', bien, texto.join(' · '));
}

// Talón plano de la 3/4 hueca (2026-12-30, como la Motion real): el talón apoya plano, la cara de arriba no cambia, en
// ningún lado queda más fina, del arco hacia adelante sigue igual y el sólido queda cerrado, con y sin nervaduras.
{
  const texto = []; let bien = true;
  for (const [largo, copa, arco] of [[180, 7, 17], [250, 14, 18]]) for (const lado of ['izq', 'der']) for (const nervaduras of [false, true]) {
    const tc = { externo: 0.63, interno: 0.7, mezcla: 30, grosor: 0.9, forma: 'cascaron', espesor: 2, nervaduras }, o = { largo, antepie: 2, copa, arco, canto: 1.2, acabado, lado };
    const a = generar(horma, { ...o, tresCuartos: tc }), b = generar(horma, { ...o, tresCuartos: { ...tc, talonPlano: true } }), rev = revisarSolido(solido(b));
    let arriba = 0, fino = 0, lejos = 0, x0 = Infinity, x1 = -Infinity, alto = 0;
    for (let q = 0; q < a.z.length; q++) {
      arriba = Math.max(arriba, Math.abs(a.z[q] - b.z[q])); if (b.y[q] < 0.22 * largo) fino = Math.max(fino, b.zb[q] - a.zb[q]);
      if (b.y[q] > 0.36 * largo) lejos = Math.max(lejos, Math.abs(a.zb[q] - b.zb[q]));
      if (Math.abs(b.y[q] - 0.16 * largo) < 1.5 && b.zb[q] < 0.05) { x0 = Math.min(x0, b.x[q]); x1 = Math.max(x1, b.x[q]); }
    }
    for (let q = 0; q < b.z.length; q++) if (Math.abs(b.y[q] - 0.16 * largo) < 1.5 && b.x[q] > x0 + 1 && b.x[q] < x1 - 1) alto = Math.max(alto, b.zb[q]);
    const ok = rev.cerrado && arriba < 1e-6 && fino < 1e-4 && lejos < 1e-6 && x1 - x0 > 0.14 * largo && alto < 0.1; bien &&= ok;
    texto.push(`${largo} ${lado}${nervaduras ? ' con nervaduras' : ''}: ${ok ? 'bien' : 'MAL'} (plano ${n1(x1 - x0)} mm de ancho, arriba cambia ${n2(arriba)}, ${rev.cerrado ? 'cerrado' : 'ABIERTO'})`);
  }
  prueba('Talón plano de la 3/4 hueca', bien, texto.join(' · '));
}

// Dibujo SVG en la base (2026-12-21): sólido cerrado, volumen justo y nunca menos de 1 mm encima
{
  const { comprimirTinta, campoDe, piezaDibujo, baseConDibujo } = await import('../motor/dibujoBase.js');
  // un anillo con un punto adentro y una barra, con el borde suave
  const W = 300, H = 120, t = new Uint8Array(W * H), texto = [], e = 42 / W, borde = d => Math.round(255 * Math.min(Math.max(d + 0.5, 0), 1));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = i + 0.5, y = j + 0.5, r = Math.hypot(x - 60, y - 60); t[j * W + i] = borde(Math.max(20 - Math.abs(r - 39.5), 6 - r, Math.min(x - 130, 300 - x, y - 45, 75 - y))); }
  const campo = campoDe(comprimirTinta(t), W, H), area = t.reduce((s, v) => s + v, 0) / 255 * e * e; let bien = true;
  for (const lado of ['izq', 'der']) for (const forma of ['grabado', 'relieve', 'sello', 'colores']) {
    const g = generar(horma, { largo: 255, antepie: 2, copa: 12, arco: 20, canto: 1.2, acabado, lado }), v0 = volumen(solido(g)), arriba = g.z.slice();
    g.svg = [{ campo, x: lado === 'izq' ? 4 : -4, y: 120, giro: 15,   // en el medio: ahí sobra espesor y entra todo
       ancho: 42, forma, prof: 0.5 }];
    const s = solido(g, { dosColores: true }), rev = revisarSolido(s), dv = (volumen(s) - v0) * 1000, p = piezaDibujo(g), sello = 47 * (H * e + 5) - (4 - Math.PI) * 4;
    const debe = 0.5 * (forma === 'relieve' ? area : forma === 'sello' ? area - sello : -area), okP = forma === 'colores' ? revisarSolido(p).cerrado && Math.abs(volumen(p) * 1000 + dv) < 0.5 : p === null;
    const ok = rev.cerrado && Math.abs(dv - debe) < Math.abs(debe) * 0.03 && okP && g.z.every((v, q) => v === arriba[q]);
    bien &&= ok; texto.push(`${lado} ${forma}: ${rev.cerrado ? 'cerrado' : rev.aristasMalas + ' aristas abiertas'}, ${n1(dv)} mm³ (debe ${n1(debe)})${ok ? '' : ' MAL'}`);
  }
  // en el antepié de 2 mm, pedir 3 mm deja 1 mm
  const g = generar(horma, { largo: 255, antepie: 2, copa: 12, canto: 1.2, acabado, lado: 'izq' }); g.svg = [{ campo, x: 0, y: 190, giro: 0, ancho: 42, forma: 'grabado', prof: 3 }];
  const b = baseConDibujo(g); let hondo = 0; for (let q = 0; q < b.x.length; q++) hondo = Math.max(hondo, b.zb[q] - b.zb0[q]);
  bien &&= hondo > 0.9 && hondo < 1.4; texto.push(`3 mm pedidos en antepié de 2: entra ${n2(hondo)} mm`);
  prueba('Dibujo SVG en la base', bien, texto.join(' · '));
}

// ---- Página ----
const sal = document.getElementById('salida');
// Auditoría 2026-12-21
{
  // 3/4 en cascarón con canto grueso: la cara de abajo no puede quedar debajo del piso
  const g = generar(horma, { largo: 235.5, antepie: 2.2, copa: 16, canto: 3, lado: 'izq', tresCuartos: { externo: 0.74, interno: 0.81, mezcla: 8, grosor: 1, forma: 'cascaron', espesor: 2.6, corte: 'redondeado' } });
  let bajo = 0; for (const v of g.zb) bajo = Math.min(bajo, v);
  prueba('Cascarón: la base no baja del piso', bajo >= 0 && revisarSolido(solido(g)).cerrado, `punto más bajo ${n2(bajo)} mm`);
  // plantillas muy juntas en el bloque: el contorno de una entraría en la otra, no se genera
  const { gcodeEVA } = await import('../motor/fresado.js'), i = generar(horma, { largo: 250, antepie: 2, copa: 14, lado: 'izq' }), d = generar(horma, { largo: 250, antepie: 2, copa: 14, lado: 'der' });
  const bien = gcodeEVA(i, d, {}).avisos, juntas = gcodeEVA(i, d, { separacion: 7, margenContorno: 8, bloque: { largo: 500, ancho: 400, alto: 26 } }).avisos;
  prueba('G-code: avisa si las plantillas quedan muy juntas', !bien.length && juntas.length > 0, juntas.join(' · ') || 'sin aviso');
  // dos PC guardan la biblioteca a la vez: queda lo de las dos
  const { juntar } = await import('../app/inicio.js');
  const j = Object.values(juntar([{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }], [{ id: 'a', v: 2 }, { id: 'b', v: 1 }, { id: 'd', v: 1 }], [{ id: 'a', v: 1 }, { id: 'b', v: 5 }, { id: 'c', v: 1 }, { id: 'e', v: 1 }])).map(x => x.id + x.v).join(' ');
  prueba('Biblioteca: se junta lo de dos PC', j === 'a2 b5 d1 e1', j);
}

// Editor de hormas, puntos rojos (2026-12-23): bajar o subir el borde interno no mueve el externo ni la cima
{
  const op = { largo: 260, antepie: 2, copa: 14, arco: 20, lado: 'izq' }, g0 = generar(horma, op), T = g0.cimaArco, F = t => g0.filaHorma[Math.round(t * 100)];
  let ext = 0, cima = 0, mueve = Infinity;
  for (const f of [0.75, 1.2]) {
    const h = prepararHorma(datos, meta.ref, { relieve: { borde: [[0, 1], [F(T), 1], [F(T + 0.1), f], [F(T + 0.2), 1]] } }), g = generar(h, op);
    let a = 0, b = 0, m = 0;
    for (let q = 0; q < g.z.length; q++) { a = Math.max(a, g0.z[q]); b = Math.max(b, g.z[q]); m = Math.max(m, (g.z[q] - g0.z[q]) * Math.sign(f - 1)); if (g.x[q] < -20) ext = Math.max(ext, Math.abs(g.z[q] - g0.z[q])); }
    cima = Math.max(cima, Math.abs(a - b)); mueve = Math.min(mueve, m);
  }
  prueba('Puntos rojos de la horma: solo el lado interno', ext < 0.01 && cima < 0.05 && mueve > 1, `borde externo ${n2(ext)} mm, cima ${n2(cima)} mm, el borde interno se mueve ${n1(mueve)} mm o más`);
}

// Férulas (2026-12-26): con un rostro inventado, las dos formas y las tres cintas salen cerradas, sin tocar la piel, con
// la pared pedida y simétricas. También con el escaneo girado y los ojos marcados al revés.
{
  const fer = await import('../motor/ferula.js'), { rostroEjemplo } = await import('./rostro_ejemplo.js');
  const e = rostroEjemplo(.3), c = Math.cos(.4), s = Math.sin(.4), gira = ([x, y, z]) => [x * c - y * s + 30, x * s + y * c - 12, z + 200];
  const tri = new Float32Array(e.tri.length); for (let i = 0; i < tri.length; i += 3) tri.set(gira([e.tri[i], e.tri[i + 1], e.tri[i + 2]]), i);
  const g = Object.fromEntries(Object.entries(e.guias).map(([k, p]) => [k, gira(p)])); [g.ojoDer, g.ojoIzq] = [g.ojoIzq, g.ojoDer];
  const S = fer.crearSuperficie(fer.enderezar(fer.limpiarEscaneo(tri), g), { holgura: 1, lesion: { p: [0, -4, 10], radio: 12, extra: 3 } }), malas = [], pared = []; let min = 9, les = 9;
  for (const forma of ['abierta', 'cerrada']) for (const cinta of [15, 20, 25]) {
    const d = fer.formaBase(S, forma, { cinta }), M = fer.construir(S, d, false), R = fer.revisar(S, M); min = Math.min(min, R.minima); les = Math.min(les, R.lesion);
    for (let i = 0; i < M.dentro; i += 7) pared.push(Math.hypot(...[0, 1, 2].map(k => M.V[3 * (i + M.dentro) + k] - M.V[3 * i + k])));
    if (!R.cerrada || R.graves.length || !(R.volumen > 10)) malas.push(`${forma} ${cinta}: ${R.graves.join(' ')}`);
  }
  const p0 = Math.min(...pared), p1 = Math.max(...pared);
  prueba('Férula facial: cerrada, no toca la piel y con la pared pedida', !malas.length && min > .3 && les > 3.9 && p0 > 1.98 && p1 < 2.02, malas.join(' · ') || `6 combinaciones; separación mínima ${n2(min)} mm, en la lesión ${n2(les)} mm; pared ${n2(p0)}–${n2(p1)} mm`);
  // la forma de partida se ensancha hasta tapar la lesión, en los dos lados o en uno solo
  const an = [];
  for (const [u, z] of [[48, 0], [48, -8], [0, 60], [40, 62]]) for (const forma of ['abierta', 'cerrada']) for (const simetrica of [true, false]) {
    const q = S.enUZ(u, z).p, l = { p: q, radio: 12, extra: 3 }, a = fer.formaBase(S, forma, { cinta: 15 }); a.simetrica = simetrica;
    const b = fer.ensanchar(S, a, l), R = fer.revisar(S, fer.construir(S, b, false)), c = fer.cobertura(S, b, l);
    if (c < .98 || R.graves.length || !R.cerrada || (simetrica && b.der.some(([u, z], i) => b.izq[i][0] !== -u || b.izq[i][1] !== z))) an.push(`${forma} ${simetrica} u${u} z${z}: ${Math.round(c * 100)} % ${R.graves}`);
  }
  prueba('Férula facial: la forma se ensancha hasta tapar la lesión', !an.length, an.join(' · ') || '4 zonas × 2 formas, simétrica o de un solo lado');
  // biblioteca: cada modelo sale bien, y una forma guardada vuelve igual, también pasada al otro lado
  const bi = [];
  for (const f of Object.keys(fer.FORMAS)) {
    const a = fer.formaPartida(S, f, { cinta: 15 }), F = JSON.parse(JSON.stringify(fer.guardarForma(S, a, f, f)));
    for (const [n, q] of [['modelo', a], ['guardada', fer.formaPartida(S, F, {})]]) { const R = fer.revisar(S, fer.construir(S, q, false)); if (!R.cerrada || R.graves.length || q.der.some((p, i) => Math.hypot(p[0] - a.der[i][0], p[1] - a.der[i][1]) > .1)) bi.push(`${f} ${n} ${R.graves}`); }
    const v = fer.voltear(fer.voltear(a)); if (JSON.stringify([v.der, v.izq]) !== JSON.stringify([a.der, a.izq])) bi.push(f + ' al voltear');
  }
  prueba('Férula facial: biblioteca de formas y formas guardadas', !bi.length, bi.join(' · ') || Object.keys(fer.FORMAS).length + ' modelos');
  // agujeros: el círculo mide lo pedido y todos salen cerrados
  const ag = [];
  for (const [g, n] of [[{ tipo: 'circulo', diam: 6 }, 4], [{ tipo: 'circulo', diam: 12 }, 4], [{ tipo: 'doble' }, 8]]) {
    const q = fer.formaPartida(S, 'abierta', { cinta: 15, agujero: g }), M = fer.construir(S, q), R = fer.revisar(S, M), h = M.bordes.filter(b => b.que === 'ranura');
    let peor = 0; if (g.diam) for (const b of h) { const c = [0, 1, 2].map(i => b.p.reduce((s, p) => s + p[i], 0) / b.p.length); for (const p of b.p) peor = Math.max(peor, Math.abs(2 * Math.hypot(...p.map((v, i) => v - c[i])) - g.diam)); }
    if (!R.cerrada || R.graves.length || h.length !== n || peor > .3) ag.push(`${g.tipo} ${g.diam ?? ''}: ${h.length} agujeros, error ${n2(peor)} ${R.graves}`);
  }
  prueba('Férula facial: agujeros redondos y dobles', !ag.length, ag.join(' · ') || 'círculos de 6 y 12 mm y doble ranura');
  // una ranura encima del borde tiene que impedir exportar
  const d = fer.formaBase(S, 'abierta', { cinta: 20 }); d.ranuras[0].z += 14;
  prueba('Férula facial: avisa si la ranura se sale del borde', fer.revisar(S, fer.construir(S, d, false)).graves.length > 0, 'ranura corrida 14 mm');
}

// Férulas de pierna, pie, antebrazo y mano (2026-12-26): miembros inventados y girados. Cada modelo, con la cinta más ancha,
// una lesión y un agujero de más, sale cerrado y sin tocar la piel; guardado y vuelto a abrir queda igual.
{
  const fer = await import('../motor/ferula.js'), mi = await import('../motor/miembro.js'), ej = await import('./miembros_ejemplo.js'), malas = [], avisos = []; let min = 9, les = 9, n = 0;
  const espejo = ({ tri, guias }) => { const t = Float32Array.from(tri); for (let i = 0; i < t.length; i += 9) for (let k = 0; k < 3; k++) { t[i + k] = tri[i + k] * (k ? 1 : -1); t[i + 3 + k] = tri[i + 6 + k] * (k ? 1 : -1); t[i + 6 + k] = tri[i + 3 + k] * (k ? 1 : -1); } return { tri: t, guias: Object.fromEntries(Object.entries(guias).map(([k, [x, y, z]]) => [k, [-x, y, z]])) }; };
  const pierna = ej.piernaEjemplo(), brazo = ej.brazoEjemplo(), otra = espejo(brazo), lados = [];
  for (const [zona, e, cinta] of [['pierna', pierna, 40], ['pie', pierna, 40], ['antebrazo', brazo, 25], ['mano', brazo, 25], ['mano', otra, 15]]) {
    const o = mi.enderezarMiembro(fer.limpiarEscaneo(e.tri), zona, e.guias);
    for (const f of Object.keys(mi.ZONAS[zona].formas)) {
      const cara = mi.caraDe(zona, f), S0 = mi.crearMiembro(o, { cara }), z = f === 'corta' && zona === 'pierna' ? S0.marcas[0] + 130 : S0.marcas.at(-2) + 26, l = { p: S0.punto(.25, z, S0.rPiel(.25, z)), radio: 12, extra: 3 }, S = mi.crearMiembro(o, { cara, lesion: l }), d = fer.formaPartida(S, f, { cinta });
      const F = JSON.parse(JSON.stringify(fer.guardarForma(S, d, f, f))), v = fer.formaPartida(S, F, {}); if (['der', 'izq'].some(g => v[g].some((p, i) => Math.hypot(p[0] - d[g][i][0], p[1] - d[g][i][1]) > .1))) malas.push(`${zona} ${f}: la forma guardada cambió`);
      const m = fer.lugarAgujero(S, d, {}); if (m) { d.ranuras.push(m); if (d.simetrica) d.ranuras.push({ ...m, u: -m.u }); }
      const R = fer.revisar(S, fer.construir(S, d, false)); n++; min = Math.min(min, R.minima); if (R.lesion !== null) les = Math.min(les, R.lesion); if (zona === 'mano' && f === 'palmar') lados.push(Math.sign(S.pulgar[0]));
      if (!R.cerrada || R.graves.length || R.margen < 4 || (f !== 'talonera' && fer.cobertura(S, d) < .98)) malas.push(`${zona} ${f}: ${R.graves.join(' ')} margen ${n1(R.margen)}, cubre ${n2(fer.cobertura(S, d))}`);
    }
  }
  prueba('Férula de pierna, pie, antebrazo y mano: todos los modelos', !malas.length && min > .3 && les > 3.8 && lados[0] === -lados[1], malas.join(' · ') || `${n} casos, mano derecha e izquierda; separación mínima ${n2(min)} mm, en la lesión ${n2(les)} mm`);
  // puntos mal marcados: se explica con palabras, no se rompe
  const c = fer.limpiarEscaneo(pierna.tri), g = pierna.guias; let bien = 0;
  const casos = [['pierna', { arriba: g.arriba }], ['pierna', { arriba: g.arriba, abajo: g.arriba }], ['pie', { ...g, talon: g.dedos, dedos: g.talon }], ['pie', { ...g, dedos: g.arriba }], ['pierna', { arriba: [900, 900, 900], abajo: g.abajo }]];
  for (const [z, q] of casos) try { mi.crearMiembro(mi.enderezarMiembro(c, z, q), { cara: mi.caraDe(z, Object.keys(mi.ZONAS[z].formas)[0]) }); avisos.push(z + ' ' + Object.keys(q)); } catch (e) { if (/undefined|NaN|null|not a/i.test(e.message)) avisos.push(e.message); else bien++; }
  prueba('Férula de pierna y pie: puntos mal marcados', bien === casos.length, avisos.join(' · ') || casos.length + ' casos con su aviso');
}

sal.innerHTML = '<table><tr><th>Prueba</th><th>Resultado</th><th>Detalle</th></tr>' +
  filas.map(f => `<tr><td>${f.nombre}</td><td class="${f.pasa ? 'ok' : 'mal'}">${f.pasa ? 'Pasa' : 'Falla'}</td><td>${f.detalle}</td></tr>`).join('') +
  '</table><h2>Resina 240 mm: vista superior, izquierdo y derecho</h2>';

// Vista sombreada desde arriba, para mirar la forma.
const lienzo = document.createElement('canvas'); lienzo.width = 1000; lienzo.height = 640; sal.appendChild(lienzo);
const ctx = lienzo.getContext('2d'), esc = 3.6;
const dibujar = (g, ox, oy) => {
  const { ns, nr, x, y, z } = g, luz = [0.55, -0.35, 0.76];
  for (let i = 0; i < ns; i++) for (let k = 0; k < nr - 1; k++) {
    const j = (i + 1) % ns, a = i * nr + k, b = j * nr + k, e = j * nr + k + 1, d = i * nr + k + 1;
    const ux = x[b] - x[a], uy = y[b] - y[a], uz = z[b] - z[a], vx = x[d] - x[a], vy = y[d] - y[a], vz = z[d] - z[a];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const s = Math.max(0, (nx * luz[0] + ny * luz[1] + nz * luz[2]) / l), t = Math.round(40 + 215 * s);
    ctx.fillStyle = ctx.strokeStyle = `rgb(${t},${t},${t})`; ctx.beginPath();
    for (const q of [a, b, e, d]) ctx.lineTo(ox + y[q] * esc, oy + x[q] * esc);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
};
dibujar(pies.izq.g, 60, 170); dibujar(pies.der.g, 60, 480);
ctx.fillStyle = '#c9d3ea'; ctx.font = '13px system-ui';
ctx.fillText('talón', 60, 24); ctx.fillText('dedos', 60 + 240 * esc - 36, 24); ctx.fillText('izquierdo', 930, 175); ctx.fillText('derecho', 930, 485);
// Validación de la indicación contra el diseño (30/12/2026): datos inventados
{
  const { pedidoDeIndicacion, validarIndicacion, ErrorIndicacion } = await import('../motor/validarIndicacion.js');
  const par = { materialId: 'relax', material: 'Relax', plantilla: { largo: 'completa' }, elementos: [
    { id: 'barra_metatarsal', nombre: 'Barra metatarsal', izq: 3, der: 4 }, { id: 'descarga_apofisis', nombre: 'Descarga de apófisis', izq: 2, der: 0 },
    { id: 'cut_out', nombre: 'Cut out', izq: 2, der: 0 }] };
  const pide = pedidoDeIndicacion(par, { eu: '40', soloAviso: ['cut_out'] });
  const bien = { elementos: [{ id: 'barra_metatarsal', izq: 3, der: 4 }], zonas: [{ pie: 'izq', apofisis: true }], material: 'relax', tresCuartos: false, tallaEU: '40' };
  const difs = d => { try { validarIndicacion(pide, d); return []; } catch (e) { return e instanceof ErrorIndicacion ? e.diferencias : ['otro error: ' + e]; } };
  const ok = difs(bien), mal = difs({ ...bien, elementos: [{ id: 'barra_metatarsal', izq: 3, der: 3 }], zonas: [], material: 'eva', tresCuartos: true, tallaEU: '41' }), roto = difs(null);
  prueba('Indicación: el diseño se valida antes de exportar', ok.length === 0 && mal.length === 5 && roto.length > 0 && roto.every(t => t.toLowerCase().startsWith('no se pudo comprobar')),
    `igual: ${ok.length} diferencias; distinto: ${mal.join(' · ')}; dato roto: ${roto.length} avisos`);
}
window.resultados = resultados;
window.listo = true;
