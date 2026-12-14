// Muestra 2D (PNG que sale de muestra_a_png.ps1, con regla de 100 mm, o el escaneo de una plantilla): busca el
// contorno cerrado, lo mide y da cómo ponerlo debajo de la plantilla o usarlo como borde. Ejes como la plantilla:
// Y a lo largo (talón → dedos), X a lo ancho (en el pie izquierdo el lado interno hacia +X), en mm.
// Las reglas de lectura, con el caso real que obligó a cada una: motor/REGLAS-MUESTRAS.md (leerlo antes de cambiar).

// Píxeles por mm: del nombre del archivo ("_200dpi") o de la resolución guardada en el PNG (bloque pHYs).
export function escalaPNG(buf, nombre = '') {
  const m = /_(\d{2,4})dpi/i.exec(nombre);
  if (m) return +m[1] / 25.4;
  const dv = new DataView(buf);
  for (let p = 8; p + 12 <= buf.byteLength;) {
    const largo = dv.getUint32(p), tipo = String.fromCharCode(dv.getUint8(p + 4), dv.getUint8(p + 5), dv.getUint8(p + 6), dv.getUint8(p + 7));
    if (tipo === 'pHYs' && dv.getUint8(p + 16) === 1) return dv.getUint32(p + 8) / 1000;   // píxeles por metro → por mm
    if (tipo === 'IDAT' || tipo === 'IEND') break;
    p += 12 + largo;
  }
  return null;
}

// Analiza la imagen (ImageData) con `ppmm` píxeles por mm.
// 1) Tinta en celdas de ~0,5 mm: de color (lapicero, aunque sea muy tenue), oscura (lápiz, lapicero negro) o, si
//    es la foto de una plantilla, la zona llena de color. La regla de 100 mm se borra.
// 2) Se cierran los huecos del trazo con un radio que crece de a poco (0,5 a 8 mm) hasta que el trazo encierra
//    una zona del tamaño de un pie. Las notas escritas adentro quedan dentro de la zona; las de afuera, no.
// 3) Se vuelve a achicar lo que se engordó: el borde queda en el trazo.
// Devuelve medidas, el lado del pie, el contorno (como pie izquierdo) y cómo pasar un píxel a mm orientados.
export function analizarMuestra(img, ppmm, op = {}) {
  const { width: W, height: H, data } = img, paso = Math.max(1, Math.round(ppmm / 2)), cel = paso / ppmm;
  const nx = Math.ceil(W / paso), ny = Math.ceil(H / paso);
  // gris = lápiz o lapicero gastado (más claro que la tinta oscura, sin color)
  const color = new Uint8Array(nx * ny), oscuro = new Uint8Array(nx * ny), foto = new Uint8Array(nx * ny), gris = new Uint8Array(nx * ny);
  const media = new Uint8Array(nx * ny);   // luminancia media de la celda (para el borde de la silueta rellena)
  // tenue (2026-12-07, Ernesto: muestra de lapicero casi borrado, ~220 sobre papel blanco 255): lo que es claramente
  // más oscuro que el papel aunque no llegue a gris. Solo se usa si el papel es blanco (en papel gris no aporta).
  const hist = new Uint32Array(256);
  for (let k = 0; k < data.length; k += 4 * 7) hist[Math.round(0.3 * data[k] + 0.59 * data[k + 1] + 0.11 * data[k + 2])]++;
  let papel = 255; for (let v = 121, max = 0; v < 256; v++) if (hist[v] > max) { max = hist[v]; papel = v; }
  const corteTenue = papel - 20, tenue = corteTenue > 215 ? new Uint8Array(nx * ny) : null, fuerte = new Uint8Array(nx * ny);
  let nFoto = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let c = 0, o = 0, gr = 0, te = 0, fu = 0, sSat = 0, n = 0, sLum = 0;
    for (let b = 0; b < paso; b++) for (let a = 0; a < paso; a++) {
      const x = i * paso + a, y = j * paso + b; if (x >= W || y >= H) continue;
      const k = 4 * (y * W + x), r = data[k], g = data[k + 1], bl = data[k + 2];
      const lum = 0.3 * r + 0.59 * g + 0.11 * bl, sat = Math.max(r, g, bl) - Math.min(r, g, bl);
      if (sat > 7 && lum < 248) c = 1; if (lum < 150) o = 1; if (lum < 205) gr = 1; if (lum < corteTenue) te = 1; if (sat > 40 && lum < 200) fu = 1;
      sSat += sat; n++; sLum += lum;
    }
    const s = j * nx + i; color[s] = c; oscuro[s] = o; gris[s] = gr; media[s] = n ? Math.round(sLum / n) : 255;
    if (tenue) { tenue[s] = te; fuerte[s] = fu; }
    if (n && sSat / n > 28) { foto[s] = 1; nFoto++; }
  }
  quitarRegla(oscuro, color, nx, ny, cel, gris, tenue);
  // rayas del escáner (2026-12-07, caso C del registro: una línea oscura a lo ancho de toda la hoja, 1 mm
  // antes del borde de abajo, que se unía con el talón): una fila o columna de celdas con tinta en más del 60 % de la
  // hoja y fina (1,5 mm más allá, de cada lado, ya no la hay) no es trazo de nadie; se borra en todas las máscaras.
  // (Una silueta rellena grande también ocupa más del 60 % de la hoja, pero es gruesa y no se toca.)
  for (const m of [color, oscuro, gris, tenue]) {
    if (!m || nFoto > 0.05 * nx * ny) continue;
    const fila = new Float32Array(ny), col = new Float32Array(nx);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (m[j * nx + i]) { fila[j]++; col[i]++; }
    const d = Math.max(2, Math.round(1.5 / cel)), en = (v, k) => (k >= 0 && k < v.length ? v[k] : 0);
    for (let j = 0; j < ny; j++) if (fila[j] > 0.6 * nx && en(fila, j - d) < 0.3 * nx && en(fila, j + d) < 0.3 * nx) for (let i = 0; i < nx; i++) m[j * nx + i] = 0;
    for (let i = 0; i < nx; i++) if (col[i] > 0.6 * ny && en(col, i - d) < 0.3 * ny && en(col, i + d) < 0.3 * ny) for (let j = 0; j < ny; j++) m[j * nx + i] = 0;
  }
  // tenue sin lapicero de color (caso C del registro: contorno a lápiz y el nombre en lapicero azul pegado a
  // la punta): primero se prueba sin lo que está a menos de 1 mm de tinta de color fuerte; si el contorno mismo es de
  // lapicero, esa versión queda cortada y gana la completa
  let tenueGris = null;
  // (solo lo que es letra: se juntan las letras engordando 1,5 mm y se achica 2 mm; un tramo del contorno repasado
  // con lapicero es una línea fina y desaparece, las palabras quedan; lo que queda se agranda 3 mm para taparlas)
  if (tenue) {
    const texto = dilatar(erosionar(dilatar(fuerte, nx, ny, 3), nx, ny, 4), nx, ny, 6);
    tenueGris = quitarMotas(tenue.map((t, s) => (texto[s] ? 0 : t)), nx, ny, cel);
  }
  // Trama (2026-12-10, plantilla física escaneada en blanco y negro puro, con la tapa del escáner abierta): la
  // plantilla sale como un punteado (gris hecho con puntos), el papel blanco y la sombra de la tapa negra sólida.
  // Con "oscura" se juntaban plantilla y sombra. En una imagen de solo blanco y negro se mide qué parte de cada
  // zona de ~3 mm es negra: la plantilla queda entre el 12 y el 85 %; el papel y la sombra, fuera. Se prueba primero
  // y solo vale si la zona encerrada está llena de punteado (un dibujo a lapicero no lo está).
  let binaria = 0; for (let v = 0; v < 256; v++) if (v < 20 || v > 235) binaria += hist[v];
  binaria /= hist.reduce((x, y) => x + y, 0);
  let trama = null;
  if (binaria > 0.97) {
    const rb = Math.max(1, Math.round(1.5 / cel)), suma = new Float64Array((nx + 1) * (ny + 1));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) suma[(j + 1) * (nx + 1) + i + 1] = (255 - media[j * nx + i]) / 255 + suma[j * (nx + 1) + i + 1] + suma[(j + 1) * (nx + 1) + i] - suma[j * (nx + 1) + i];
    trama = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const i0 = Math.max(0, i - rb), i1 = Math.min(nx, i + rb + 1), j0 = Math.max(0, j - rb), j1 = Math.min(ny, j + rb + 1);
      const d = (suma[j1 * (nx + 1) + i1] - suma[j0 * (nx + 1) + i1] - suma[j1 * (nx + 1) + i0] + suma[j0 * (nx + 1) + i0]) / ((i1 - i0) * (j1 - j0));
      trama[j * nx + i] = d > 0.12 && d < 0.85 ? 1 : 0;
    }
    // (las franjas finas, como el canto de la hoja o el borde de la sombra, se quitan: abrir con 3 mm)
    const ra = Math.max(1, Math.round(3 / cel)); trama = dilatar(erosionar(trama, nx, ny, ra), nx, ny, ra);
  }
  const intentos = nFoto > 0.05 * nx * ny ? [['foto', foto]] : [...(trama ? [['trama', trama]] : []), ['color', color], ['oscura', oscuro], ['gris', gris], ...(tenue ? [['tenue', tenueGris], ['tenue', tenue]] : [])];
  let zona = null, rmm = 0, tipo = '', tintaUsada = null, mejor = null;
  const RADIOS = [0.5, 1, 1.5, 2.5, 4, 6, 8, 10, 12];
  const probar = (radio, nombre, tinta) => {
    const r = Math.max(1, Math.round(radio / cel)), t = dilatar(tinta, nx, ny, r);
    const grande = mayorEncerrada(t, nx, ny);
    if (!grande) return null;
    const area = grande.length * cel * cel;
    let nTinta = 0; for (const c of grande) nTinta += t[c];
    // tamaño de pie (8000 a 60000 mm²) y con interior: no solo el trazo engordado (salvo la foto, toda llena)
    const libre = (grande.length - nTinta) * cel * cel;   // mm² de interior sin tinta
    if (op.depurar) op.depurar.push(`${radio} mm ${nombre}: ${Math.round(area)} mm², libre ${Math.round(libre)} mm²`);
    // silueta rellena (2026-12-02, Ernesto: plantilla de zapato escaneada, toda negra): con el radio más chico la
    // zona ya es casi toda tinta oscura de verdad (no un trazo engordado); el borde es el de la mancha, sin trazo
    let llenoReal = 0; if (nombre === 'oscura' && radio <= 1) for (const c of grande) llenoReal += tinta[c];
    const relleno = nombre === 'oscura' && radio <= 1 && llenoReal > 0.85 * grande.length;
    if (nombre === 'trama') { let lleno = 0; for (const c of grande) lleno += tinta[c]; if (radio > 1.5 || lleno < 0.85 * grande.length) return null; }
    if (!(area > 8000 && area < 60000 && (nombre === 'foto' || nombre === 'trama' || relleno || libre > 2000))) return null;
    return { grande, r, radio, nombre: relleno ? 'relleno' : nombre, tinta, libre };
  };
  for (const radio of RADIOS.filter(r => r >= (op.radioMin ?? 0) && r <= (op.radioMax ?? 12))) {
    for (const [nombre, tinta] of intentos) { mejor = probar(radio, nombre, tinta); if (mejor) break; }
    if (mejor) break;
  }
  if (!mejor) throw new Error('no se encontró el contorno cerrado de la muestra en la imagen');
  // Media muestra (2026-12-10, muestra de bota con el eje y una línea a lo ancho dibujados adentro, y un costado
  // muy tenue que el escáner dejó en puntitos): el primer cierre encerraba solo la mitad, entre la línea del eje y
  // el costado fuerte. Al agrandar el cierre lo normal es que el interior libre baje (se va llenando de trazo); si
  // en vez de eso SUBE más de un 10 %, se juntó otra parte del mismo pie y esa es la buena. Se miran los 3 cierres
  // siguientes con la misma tinta y se queda el de más interior.
  if (mejor.nombre !== 'foto' && mejor.nombre !== 'trama' && mejor.nombre !== 'relleno') {
    const k = RADIOS.indexOf(mejor.radio);
    for (const radio of RADIOS.slice(k + 1, k + 4)) {
      const otro = probar(radio, mejor.nombre, mejor.tinta);
      if (otro && otro.libre > 1.1 * mejor.libre) mejor = otro;
    }
  }
  {
    const z = new Uint8Array(nx * ny); for (const c of mejor.grande) z[c] = 1;
    // se achica lo que se engordó: queda en el borde de afuera del trazo (en los huecos del trazo queda una
    // entrada redonda, que se arregla más abajo)
    zona = erosionar(z, nx, ny, mejor.r); rmm = mejor.radio; tipo = mejor.nombre; tintaUsada = mejor.tinta;
  }
  // (2026-12-02: se probó sumar el gris pegado a la silueta rellena, hasta 6 mm; con una plantilla real tomó también
  // la sombra de los costados: ancho 113 mm en vez de 102. Se quitó.)
  // Silueta rellena: la plantilla es solo lo negro. El escáner deja al costado una sombra gris que baja de a poco
  // hasta el papel (en el arco y el talón, 3 a 4 mm) y que con "tinta oscura" (< 150) se tomaba como plantilla.
  // Se pelan desde afuera las celdas más claras que el negro de la plantilla (hasta 25 mm: en el talón la sombra llega a 15 mm).
  if (tipo === 'relleno') {
    const hist = new Uint32Array(256); for (let s = 0; s < media.length; s++) hist[media[s]]++;
    let papel = 255; for (let v = 121, max = 0; v < 256; v++) if (hist[v] > max) { max = hist[v]; papel = v; }
    const dentro = []; for (let s = 0; s < zona.length; s++) if (zona[s]) dentro.push(media[s]);
    dentro.sort((a, b) => a - b); const negro = dentro[Math.floor(dentro.length * 0.25)] ?? 0;
    // la sombra pegada al borde ya arranca en ~60 (papel ~205, negro ~0): el corte va al 20 % entre negro y papel
    const umbral = negro + 0.2 * (papel - negro);
    if (op.depurar) op.depurar.push(`relleno: negro ${negro}, papel ${papel}, corte ${Math.round(umbral)}`);
    for (let it = 0, max = Math.round(25 / cel); it < max; it++) {
      const quitar = [];
      for (let s = 0; s < zona.length; s++) {
        if (!zona[s] || media[s] < umbral) continue;
        const i = s % nx, j = (s - i) / nx;
        if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || !zona[s - 1] || !zona[s + 1] || !zona[s - nx] || !zona[s + nx]) quitar.push(s);
      }
      if (!quitar.length) break;
      for (const s of quitar) zona[s] = 0;
    }
  }
  // limpieza: primero se quitan puntas finas de 2 mm (manchitas o la cola del trazo que sale del contorno) y
  // después se tapan muescas de hasta 3 mm de radio (no toca curvas grandes como la del arco)
  const rc = Math.max(1, Math.round(3 / cel)), rl = Math.max(1, Math.round(2 / cel));
  zona = dilatar(erosionar(zona, nx, ny, rl), nx, ny, rl);
  zona = erosionar(dilatar(zona, nx, ny, rc), nx, ny, rc);
  // Canto negro de la plantilla en trama (2026-12-10, caso H): el costado levantado de la plantilla sale negro
  // sólido y la trama lo deja afuera; el contorno pasaba por dentro del canto. Se crece hasta 3 mm sobre lo negro
  // que tiene papel blanco a menos de 2,5 mm (el canto, fino); la sombra de la tapa es negra y ancha, y no se toma.
  if (tipo === 'trama') {
    const blanco = new Uint8Array(nx * ny); for (let s = 0; s < blanco.length; s++) blanco[s] = media[s] > 230 ? 1 : 0;
    // (papel de verdad: blanco en 1 mm a la redonda; las partes claras del punteado no llegan)
    const cercaBlanco = dilatar(erosionar(blanco, nx, ny, Math.max(1, Math.round(1 / cel))), nx, ny, Math.round(3.5 / cel));
    for (let it = 0, max = Math.round(3 / cel); it < max; it++) {
      const sumar = [];
      for (let s = 0; s < zona.length; s++) {
        if (zona[s] || media[s] >= 128 || !cercaBlanco[s]) continue;
        const i = s % nx; if ((i > 0 && zona[s - 1]) || (i < nx - 1 && zona[s + 1]) || zona[s - nx] || zona[s + nx]) sumar.push(s);
      }
      if (!sumar.length) break; for (const s of sumar) zona[s] = 1;
    }
  }
  // Plantilla pegada al canto de la hoja (2026-12-10, caso I; Ernesto: "tiene que seguir la silueta de la horma"):
  // al tapar muescas, el espacio de 1-2 mm entre la plantilla y el canto se llenaba (afuera de la imagen no se
  // achica) y el borde hacía lomas hasta el canto. A menos de 5 mm del canto solo queda lo que es plantilla de verdad.
  if (tipo === 'foto' || tipo === 'trama') {
    const b = Math.round(5 / cel);
    for (let s = 0; s < zona.length; s++) {
      // (en trama, el canto negro de la plantilla también es plantilla: cuenta todo lo que no es papel blanco)
      if (!zona[s] || tintaUsada[s] || (tipo === 'trama' && media[s] < 200)) continue;
      const i = s % nx, j = (s - i) / nx;
      if (i < b || j < b || i >= nx - b || j >= ny - b) zona[s] = 0;
    }
  }
  // si quedó algún pedacito suelto (un número de la regla, una nota pegada), se queda solo la mancha más grande
  zona = mayorMancha(zona, nx, ny);
  // Foto (2026-12-10, foto de celular de una hoja sobre la mesa): el "contorno" salía por el borde de la imagen,
  // juntando la hoja, la mesa y la sombra. Una muestra escaneada puede rozar un borde de la hoja (una punta de pie
  // grande llegó a tocar el borde derecho en 13 mm), pero no recorrerlo.
  {
    const m = Math.max(1, Math.round(1 / cel)), lados = [0, 0, 0, 0];
    for (let s = 0; s < zona.length; s++) if (zona[s]) { const i = s % nx, j = (s - i) / nx; if (i < m) lados[0]++; if (j < m) lados[1]++; if (i >= nx - m) lados[2]++; if (j >= ny - m) lados[3]++; }
    const mm = lados.map(v => v * cel);
    if (op.depurar) op.depurar.push('toca el borde (mm): ' + mm.map(v => Math.round(v)).join(', '));
    // (2026-12-10, plantilla de zapato escaneada con el talón a 2-3 mm de la esquina de la hoja: tocaba dos bordes,
    // 26 y 13 mm, y se rechazaba. Las fotos los recorren por cientos de mm. Se rechaza si un lado pasa de 50 mm o
    // si entre todos pasan de 60 mm.)
    if (!op.sinBorde && (mm.some(v => v > 50) || mm.reduce((x, y) => x + y, 0) > 60))
      throw new Error('el contorno recorre el borde de la imagen: parece una foto o la muestra quedó cortada al escanear; pida la muestra escaneada entera (PDF del escáner, 200 dpi)');
  }

  // orientación por el eje largo de la zona (PCA)
  const P = []; for (let s = 0; s < zona.length; s++) if (zona[s]) { const i = s % nx, j = (s - i) / nx; P.push([(i + 0.5) * cel, -(j + 0.5) * cel]); }
  let mx = 0, my = 0; for (const [x, y] of P) { mx += x; my += y; } mx /= P.length; my /= P.length;
  let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of P) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  let g = Math.PI / 2 - 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const girar = (L, ang) => L.map(([x, y]) => { const a = x - mx, b = y - my; return [a * Math.cos(ang) - b * Math.sin(ang), a * Math.sin(ang) + b * Math.cos(ang)]; });
  let Q = girar(P, g);
  const franja = (Q, f0, f1) => {
    let y0 = Infinity, y1 = -Infinity; for (const [, y] of Q) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of Q) { const f = (y - y0) / (y1 - y0); if (f >= f0 && f <= f1) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }
    return [lo, hi];
  };
  const ancho = (Q, f0, f1) => { const [a, b] = franja(Q, f0, f1); return b - a; };
  // los dedos son el extremo más ancho
  if (ancho(Q, 0.1, 0.3) > ancho(Q, 0.6, 0.8)) { g += Math.PI; Q = girar(P, g); }
  let y0 = Infinity, y1 = -Infinity; for (const [, y] of Q) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const centro = f => { const [a, b] = franja(Q, f - 0.03, f + 0.03); return (a + b) / 2; };
  // lado interno: el que más se mete en la parte media (la curva del arco) respecto del antepié
  const [mI, mD] = franja(Q, 0.35, 0.5), [aI, aD] = franja(Q, 0.65, 0.8), cm = centro(0.15);
  const entraIzq = (mI - aI) / Math.max(cm - aI, 1), entraDer = (aD - mD) / Math.max(aD - cm, 1);
  // punta: la parte más adelantada de la muestra queda corrida hacia el dedo gordo (lado interno)
  let sx = 0, n = 0; for (const [x, y] of Q) if ((y - y0) / (y1 - y0) > 0.97) { sx += x; n++; }
  const [pI, pD] = franja(Q, 0.75, 0.9), punta = ((n ? sx / n : 0) - (pI + pD) / 2) / Math.max(pD - pI, 1);
  // las dos pistas juntas (en 13 muestras coinciden siempre que las dos son claras; en botines o muestras rectas
  // el arco casi no se nota y decide la punta). Pie izquierdo: interno hacia +X (derecha).
  const arco = entraDer - entraIzq, voto = arco + 2 * punta;
  const lado = voto > 0 ? 'izq' : 'der', ladoDudoso = Math.abs(voto) < 0.08;

  // contorno: borde de la zona recorrido en orden, orientado (talón en y = 0) y como pie izquierdo
  const espejo = lado === 'der' ? -1 : 1;
  let borde = bordeOrdenado(zona, nx, ny);
  if (tipo !== 'foto' && tipo !== 'trama' && tipo !== 'relleno') borde = puentes(borde, distancia(tintaUsada, nx, ny), nx, 1.5 / cel);
  let contorno = girar(borde.map(([i, j]) => [(i + 0.5) * cel, -(j + 0.5) * cel]), g)
    .map(([x, y]) => [espejo * x, y - y0]);
  // Al centro del trazo (Ernesto, 2026-11-17; antes quedaba en el borde de afuera): se mide el grosor del trazo en la
  // imagen, cruzándolo en muchos puntos del borde, y el contorno se corre medio grosor hacia adentro. En la foto de
  // una plantilla (sin trazo) queda donde está.
  // 2026-12-07 (Ernesto: "debe ser exacta la muestra"; eligió el borde de AFUERA de la línea, que es lo que mide en
  // Acrobat): el contorno queda en el borde de afuera del trazo. La zona se arma en celdas de ~0,5 mm y su borde
  // queda ~0,17 mm por lado más afuera de lo real (medido con muestras sintéticas de las 3 hormas, trazos de 0,3 a
  // 1 mm en lápiz, lapicero azul y negro: +0,3 a +0,45 mm en largo y ancho). Ese sesgo se descuenta.
  // `grosorTrazo` se sigue midiendo (se informa). Antes (17/11 al 07/12) el contorno iba al centro del trazo.
  const grosor = tipo === 'foto' || tipo === 'trama' || tipo === 'relleno' ? 0 : grosorTrazo(img, ppmm, borde, zona, nx, paso, tipo, corteTenue);
  const sesgo = tipo === 'foto' || tipo === 'trama' || tipo === 'relleno' ? 0 : SESGO_CELDA;
  if (sesgo > 0) contorno = correrAdentro(contorno, sesgo);
  // Doble línea en el talón (2026-12-10, Ernesto, muestra con el talón repasado: "hay 2 líneas más notorias, pero
  // solo una es la que vale para que siga teniendo la forma de una plantilla"): el borde toma siempre la línea de
  // más afuera, y en el talón una de las dos hacía esquina. Se busca una segunda línea hacia adentro (hasta 5 mm)
  // en el primer 25 % del largo; con ella se arma el otro talón posible y gana el que más se parece a un talón de
  // plantilla (el que mejor sigue un círculo).
  if (tipo !== 'relleno' && tipo !== 'foto' && tipo !== 'trama') {
    const aImg = (x, y) => { const xo = espejo * x, yo = y + y0, A = xo * Math.cos(g) + yo * Math.sin(g), B = -xo * Math.sin(g) + yo * Math.cos(g); return [(A + mx) * ppmm, -(B + my) * ppmm]; };
    const hayTinta = (px, py) => { const X = Math.round(px), Y = Math.round(py); if (X < 0 || Y < 0 || X >= W || Y >= H) return false; const k = 4 * (Y * W + X), r = data[k], gg = data[k + 1], bl = data[k + 2], lum = 0.3 * r + 0.59 * gg + 0.11 * bl, sat = Math.max(r, gg, bl) - Math.min(r, gg, bl); return lum < papel - 35 || (sat > 25 && lum < papel - 10); };
    contorno = otraLineaEnElTalon(contorno, y1 - y0, aImg, hayTinta, op);
  }
  if (tipo !== 'relleno') contorno = sinPicosHaciaAfuera(contorno);
  if (tipo !== 'relleno') contorno = sinMuescasEnLosExtremos(contorno, y1 - y0);
  // 2026-12-10: el ancho se mide en el contorno final y no en la zona: en una muestra con una marca pegada por fuera
  // de la línea la zona la incluía (89,3 mm) y el contorno ya la había saltado con los puentes (86,9 mm).
  const anchoC = (f0, f1) => { let lo = Infinity, hi = -Infinity; for (const [x, y] of contorno) { const f = y / (y1 - y0); if (f >= f0 && f <= f1) { lo = Math.min(lo, x); hi = Math.max(hi, x); } } return hi - lo; };
  return {
    largo: y1 - y0 - 2 * sesgo, ancho: anchoC(0.6, 0.8), anchoTalon: anchoC(0.08, 0.2), grosorTrazo: grosor,
    lado, ladoDudoso, pistas: { arco, punta }, ppmm, tinta: tipo, cierre: rmm, contorno,
    // de un píxel de la imagen a mm orientados (talón en y = 0); el centro de giro es (mx, my)
    aOrientado: (px, py) => {
      const x = px / ppmm - mx, y = -py / ppmm - my;
      return [x * Math.cos(g) - y * Math.sin(g), x * Math.sin(g) + y * Math.cos(g) - y0];
    },
    centro: f => centro(f), y0,
  };
}

// mm por lado que el borde de la zona (celdas de ~0,5 mm) queda más afuera del borde real del trazo
const SESGO_CELDA = 0.17;

// Grosor del trazo en mm (mediana): en uno de cada 4 puntos del borde de la zona se cruza el trazo en la imagen, a
// lo largo de la normal y de afuera hacia adentro, y se mide el tramo seguido con tinta (del mismo tipo con que se
// encontró el contorno). Los cruces que no encuentran tinta (huecos del trazo) o muy largos (una nota pegada) no cuentan.
function grosorTrazo(img, ppmm, borde, zona, nx, paso, tipo, corteTenue = 205) {
  const { width: W, height: H, data } = img;
  const esTinta = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const k = 4 * (Math.round(y) * W + Math.round(x)), r = data[k], g = data[k + 1], b = data[k + 2];
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
    return tipo === 'color' ? sat > 7 && lum < 248 : tipo === 'oscura' ? lum < 150 : tipo === 'tenue' ? lum < corteTenue : lum < 205;
  };
  const enZona = (i, j) => { const a = Math.round(i), b = Math.round(j); return a >= 0 && b >= 0 && a < nx && zona[b * nx + a] === 1; };
  const n = borde.length, medidas = [], maxPx = 4 * ppmm;
  for (let k = 0; k < n; k += 4) {
    const [i0, j0] = borde[(k - 3 + n) % n], [i1, j1] = borde[(k + 3) % n], [ic, jc] = borde[k];
    let tx = i1 - i0, ty = j1 - j0; const l = Math.hypot(tx, ty); if (!l) continue; tx /= l; ty /= l;
    let nxv = -ty, nyv = tx;
    if (!enZona(ic + 2 * nxv, jc + 2 * nyv)) { nxv = -nxv; nyv = -nyv; }   // normal hacia adentro de la zona
    // de 2 celdas afuera hacia adentro, medio píxel por paso
    const cx = (ic + 0.5) * paso, cy = (jc + 0.5) * paso;
    let dentro = false, ini = 0, fin = 0, ok = false;
    for (let s = -2 * paso; s <= 2 * paso + maxPx; s += 0.5) {
      const t = esTinta(cx + nxv * s, cy + nyv * s);
      if (t && !dentro) { dentro = true; ini = s; }
      if (!t && dentro) { fin = s; ok = true; break; }
    }
    if (ok && fin - ini >= 0.5 && fin - ini <= maxPx) medidas.push((fin - ini) / ppmm);
  }
  if (medidas.length < 20) return 0;
  medidas.sort((a, b) => a - b);
  return Math.min(medidas[medidas.length >> 1], 3);
}
// Corre un contorno cerrado (puntos en mm) `d` mm hacia adentro, por la normal de cada punto (contornos suaves).
function correrAdentro(P, d) {
  const n = P.length; let area = 0;
  for (let i = 0; i < n; i++) { const [a, b] = P[i], [c, e] = P[(i + 1) % n]; area += a * e - c * b; }
  const s = area > 0 ? 1 : -1;   // antihorario: la izquierda de la marcha es adentro
  return P.map((p, i) => {
    const [x0, y0] = P[(i - 2 + n) % n], [x1, y1] = P[(i + 2) % n];
    let tx = x1 - x0, ty = y1 - y0; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    return [p[0] - s * ty * d, p[1] + s * tx * d];
  });
}

// Contorno prolijo: quita los defectos del trazo (doble línea, una curva que se fue, un pedazo que entra o sale) sin
// cambiar la forma general de la muestra. Se compara el contorno con una versión suavizada; la diferencia (cuánto
// sale o entra en cada punto) se filtra con una mediana: lo que sale o entra en un tramo corto se borra y lo que
// dura (la curva del arco, la punta, el talón) se queda. Niveles: 'fiel' (sin cambios), 'prolijo', 'muy'.
export const NIVELES_BORDE = {
  fiel: null,
  prolijo: { base: 6, ventana: 24, suave: 3, pasadas: 2 },   // mm
  muy: { base: 9, ventana: 40, suave: 5, pasadas: 3 },
};
export function contornoProlijo(contorno, nivel = 'prolijo') {
  const k = NIVELES_BORDE[nivel]; if (!k) return contorno;
  let c = contorno; for (let i = 0; i < k.pasadas; i++) c = pasadaProlija(c, k);
  return sinEncoger(contorno, c);
}
// El suavizado encoge un poco las curvas cerradas, sobre todo la punta y el talón: 0,2 a 0,6 mm en el largo y el
// ancho, medido con muestras sintéticas el 2026-12-07. Se devuelve el largo y el ancho del trazo con una escala muy
// chica en cada eje, centrada. Si el cambio pasara del 1 %, el trazo tenía un defecto grande en un extremo y no se toca.
function sinEncoger(original, c) {
  const caja = P => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1 }; };
  const a = caja(original), b = caja(c);
  const kx = (a.x1 - a.x0) / (b.x1 - b.x0), ky = (a.y1 - a.y0) / (b.y1 - b.y0);
  if (!(Math.abs(kx - 1) < 0.01 && Math.abs(ky - 1) < 0.01)) return c;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, ox = (a.x0 + a.x1) / 2, oy = (a.y0 + a.y1) / 2;
  return c.map(([x, y]) => [ox + (x - cx) * kx, oy + (y - cy) * ky]);
}
function pasadaProlija(contorno, k) {
  const N = 1024, P = repartirCerrado(contorno, N), ds = P.total / N;
  const gauss = (v, sig) => {
    const r = Math.ceil(3 * sig), w = []; for (let q = -r; q <= r; q++) w.push(Math.exp(-0.5 * (q / sig) ** 2));
    const sw = w.reduce((a, b) => a + b, 0);
    return v.map((_, i) => { let s = 0; for (let q = -r; q <= r; q++) s += w[q + r] * v[(i + q + N * 4) % N]; return s / sw; });
  };
  const X = P.pts.map(p => p[0]), Y = P.pts.map(p => p[1]);
  const SX = gauss(X, k.base / ds), SY = gauss(Y, k.base / ds);
  // normal hacia afuera o adentro (el signo da igual: se usa la misma para ir y volver)
  const nor = SX.map((_, i) => { const tx = SX[(i + 1) % N] - SX[(i - 1 + N) % N], ty = SY[(i + 1) % N] - SY[(i - 1 + N) % N], l = Math.hypot(tx, ty) || 1; return [ty / l, -tx / l]; });
  const d = X.map((x, i) => (x - SX[i]) * nor[i][0] + (Y[i] - SY[i]) * nor[i][1]);
  const m = Math.max(1, Math.round(k.ventana / ds / 2)), dm = d.map((_, i) => {
    const v = []; for (let q = -m; q <= m; q++) v.push(d[(i + q + N * 4) % N]); v.sort((a, b) => a - b); return v[m];
  });
  const df = gauss(dm, k.suave / ds);
  return SX.map((x, i) => [x + df[i] * nor[i][0], SY[i] + df[i] * nor[i][1]]);
}
function repartirCerrado(c, n) {
  const m = c.length, ac = [0];
  for (let i = 0; i < m; i++) { const [a, b] = c[i], [e, f] = c[(i + 1) % m]; ac.push(ac[i] + Math.hypot(e - a, f - b)); }
  const total = ac[m], pts = []; let q = 0;
  for (let k = 0; k < n; k++) {
    const s = (total * k) / n; while (q < m - 1 && ac[q + 1] < s) q++;
    const t = ac[q + 1] > ac[q] ? (s - ac[q]) / (ac[q + 1] - ac[q]) : 0, [a, b] = c[q], [e, f] = c[(q + 1) % m];
    pts.push([a + t * (e - a), b + t * (f - b)]);
  }
  return { pts, total };
}

// Contorno reducido para guardar en la receta: `n` puntos repartidos a lo largo del borde, con 0,1 mm.
export function contornoParaReceta(contorno, n = 360) {
  const m = contorno.length, ac = [0];
  for (let i = 0; i < m; i++) { const [a, b] = contorno[i], [c, d] = contorno[(i + 1) % m]; ac.push(ac[i] + Math.hypot(c - a, d - b)); }
  const total = ac[m], out = [];
  let q = 0;
  for (let k = 0; k < n; k++) {
    const s = (total * k) / n; while (q < m - 1 && ac[q + 1] < s) q++;
    const f = ac[q + 1] > ac[q] ? (s - ac[q]) / (ac[q + 1] - ac[q]) : 0, [a, b] = contorno[q], [c, d] = contorno[(q + 1) % m];
    out.push([Math.round((a + f * (c - a)) * 10) / 10, Math.round((b + f * (d - b)) * 10) / 10]);
  }
  return out;
}

function mayorMancha(m, nx, ny) {
  const visto = new Uint8Array(nx * ny), pila = []; let grande = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || visto[s]) continue;
    const celdas = []; pila.push(s); visto[s] = 1;
    while (pila.length) {
      const c = pila.pop(); celdas.push(c); const i = c % nx, j = (c - i) / nx;
      for (const n of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, j > 0 ? c - nx : -1, j < ny - 1 ? c + nx : -1])
        if (n >= 0 && m[n] && !visto[n]) { visto[n] = 1; pila.push(n); }
    }
    if (celdas.length > grande.length) grande = celdas;
  }
  const out = new Uint8Array(nx * ny); for (const c of grande) out[c] = 1; return out;
}

// La zona más grande que no se alcanza desde el borde de la hoja sin cruzar tinta (interior + trazo).
function mayorEncerrada(t, nx, ny) {
  const fuera = new Uint8Array(nx * ny), pila = [];
  for (let i = 0; i < nx; i++) pila.push(i, (ny - 1) * nx + i);
  for (let j = 0; j < ny; j++) pila.push(j * nx, j * nx + nx - 1);
  while (pila.length) {
    const s = pila.pop(); if (fuera[s] || t[s]) continue; fuera[s] = 1; const i = s % nx, j = (s - i) / nx;
    if (i > 0) pila.push(s - 1); if (i < nx - 1) pila.push(s + 1); if (j > 0) pila.push(s - nx); if (j < ny - 1) pila.push(s + nx);
  }
  const visto = new Uint8Array(nx * ny); let grande = null;
  for (let s = 0; s < nx * ny; s++) {
    if (fuera[s] || visto[s]) continue;
    const celdas = []; pila.push(s); visto[s] = 1;
    while (pila.length) {
      const c = pila.pop(); celdas.push(c); const i = c % nx, j = (c - i) / nx;
      for (const n of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, j > 0 ? c - nx : -1, j < ny - 1 ? c + nx : -1])
        if (n >= 0 && !fuera[n] && !visto[n]) { visto[n] = 1; pila.push(n); }
    }
    if (!grande || celdas.length > grande.length) grande = celdas;
  }
  return grande;
}

// Motas sueltas (polvo del escáner): manchitas de hasta 1 mm sin otra tinta a menos de 2 mm. Con un trazo tenue y
// cortado el cierre las alcanzaba y el contorno hacía un pico hacia la mota (caso C del registro, 2026-12-07).
function quitarMotas(m, nx, ny, cel) {
  const out = m.slice(), visto = new Uint8Array(nx * ny), tam = Math.max(1, Math.round(1 / cel)), lejos = Math.round(2 / cel);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || visto[s]) continue;
    const pila = [s], celdas = []; visto[s] = 1; let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1, grande = false;
    while (pila.length) {
      const c = pila.pop(); celdas.push(c); const i = c % nx, j = (c - i) / nx;
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
      if (i1 - i0 >= tam || j1 - j0 >= tam) grande = true;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const n = jj * nx + ii; if (m[n] && !visto[n]) { visto[n] = 1; pila.push(n); }
      }
    }
    if (grande) continue;
    let sola = true;
    for (let j = Math.max(0, j0 - lejos); j <= Math.min(ny - 1, j1 + lejos) && sola; j++)
      for (let i = Math.max(0, i0 - lejos); i <= Math.min(nx - 1, i1 + lejos); i++)
        if (m[j * nx + i] && (i < i0 || i > i1 || j < j0 || j > j1)) { sola = false; break; }
    if (sola) for (const c of celdas) out[c] = 0;
  }
  return out;
}

// Ver la regla en analizarMuestra ("Doble línea en el talón"). aImg pasa de mm orientados a píxeles de la imagen.
function otraLineaEnElTalon(C, largo, aImg, hayTinta, op = {}) {
  const n = C.length; if (n < 40) return C;
  let area = 0; for (let k = 0; k < n; k++) { const [a, b] = C[k], [c, d] = C[(k + 1) % n]; area += a * d - c * b; }
  const sg = area > 0 ? 1 : -1;
  const acum = []; let tot = 0; for (let k = 0; k < n; k++) { acum.push(tot); tot += Math.hypot(C[(k + 1) % n][0] - C[k][0], C[(k + 1) % n][1] - C[k][1]); }
  const normal = (Q, k) => { const q = Q[(k + 3) % n], r = Q[(k - 3 + n) % n]; let tx = q[0] - r[0], ty = q[1] - r[1]; const l = Math.hypot(tx, ty) || 1; return [-sg * ty / l, sg * tx / l]; };   // hacia adentro
  // líneas que cruza la normal hacia adentro, de -1 a 5 mm (el borde de afuera de cada una); la primera es donde está el borde
  const lineas = C.map((P, k) => {
    if (P[1] > 0.25 * largo) return null;
    const [nx, ny] = normal(C, k), corr = []; let en = false;
    for (let s = -1; s <= 5; s += 0.05) { const t = hayTinta(...aImg(P[0] + nx * s, P[1] + ny * s)); if (t && !en) corr.push([s, s]); if (t) corr[corr.length - 1][1] = s; en = t; }
    const prim = corr.findIndex(c => c[1] >= -0.3); if (prim < 0) return null;
    const otras = []; let fin = corr[prim][1];
    for (let q = prim + 1; q < corr.length; q++) { if (corr[q][0] > fin + 0.3 && corr[q][1] - corr[q][0] < 2) otras.push(corr[q][0]); fin = corr[q][1]; }
    return otras.length ? otras : null;
  });
  // dos talones posibles más: el de la línea que sigue hacia adentro y el de la más de adentro
  const armar = (elegir) => {
    const off = new Float64Array(n).fill(NaN); for (let k = 0; k < n; k++) if (lineas[k]) off[k] = elegir(lineas[k]);
    // tramos seguidos (sin saltos de más de 1,2 mm entre vecinos) de al menos 6 mm; lo demás queda como estaba
    const usar = new Uint8Array(n); let ini = -1;
    for (let k = 0; k <= n; k++) {
      const ok = k < n && !isNaN(off[k]) && (ini < 0 || Math.abs(off[k] - off[k - 1]) < 1.2);
      if (ok && ini < 0) ini = k;
      if (!ok && ini >= 0) { if (acum[k - 1] - acum[ini] >= 6) for (let q = ini; q < k; q++) usar[q] = 1; ini = k < n && !isNaN(off[k]) ? k : -1; }
    }
    if (!usar.some(Boolean)) return null;
    // corrimiento parejo (mediana de 7) que entra y sale de a poco en los extremos de cada tramo
    const corr = new Float64Array(n);
    for (let k = 0; k < n; k++) if (usar[k]) { const v = []; for (let q = -3; q <= 3; q++) { const kk = (k + q + n) % n; if (usar[kk]) v.push(off[kk]); } v.sort((a, b) => a - b); corr[k] = v[v.length >> 1]; }
    const suave = new Float64Array(n); const r = Math.max(2, Math.round(3 / (tot / n)));
    for (let k = 0; k < n; k++) { let s = 0; for (let q = -r; q <= r; q++) s += corr[(k + q + n) % n]; suave[k] = s / (2 * r + 1); }
    return C.map((P, k) => { if (!suave[k]) return [...P]; const [nx, ny] = normal(C, k); return [P[0] + nx * suave[k], P[1] + ny * suave[k]]; });
  };
  const candidatos = [['la de más afuera', C], ['la que sigue', armar(v => v[0])], ['la de más adentro', armar(v => v[v.length - 1])]].filter(c => c[1]);
  if (candidatos.length < 2) return C;
  // qué tan parejo es cada talón: el mayor quiebre del borde (suavizado ±2 mm, para que no cuenten los dientecitos del
  // trazo) en el primer 20 % del largo: cambio de dirección entre los 8 mm de antes y los 8 mm de después de cada punto.
  // Una esquina (un repaso que se abrió) da un quiebre grande; un talón redondo de plantilla, uno chico y parejo.
  // Gana otra línea solo si quiebra claramente menos (menos del 80 % y al menos 8° menos) que la de más afuera.
  const quiebre = (Q0) => {
    const rs = Math.max(1, Math.round(2 / (tot / n))), Q = Q0.map((_, k) => { let x = 0, y = 0; for (let q = -rs; q <= rs; q++) { const p = Q0[(k + q + n) % n]; x += p[0]; y += p[1]; } return [x / (2 * rs + 1), y / (2 * rs + 1)]; });
    let max = 0; const d = Math.max(2, Math.round(8 / (tot / n)));
    for (let k = 0; k < n; k++) {
      if (Q[k][1] > 0.2 * largo) continue;
      const a = Q[(k - d + n) % n], b = Q[k], c = Q[(k + d) % n];
      let t = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); if (t > Math.PI) t = 2 * Math.PI - t; max = Math.max(max, t);
    }
    return max * 180 / Math.PI;
  };
  const q = candidatos.map(c => quiebre(c[1]));
  let mejor = 0; for (let k = 1; k < candidatos.length; k++) if (q[k] < 0.8 * q[0] && q[0] - q[k] >= 8 && q[k] < q[mejor]) mejor = k;
  if (op.depurar) { op.depurar.push('talón con varias líneas: ' + candidatos.map((c, k) => `${c[0]} ${q[k].toFixed(0)}°`).join(', ') + ` → ${candidatos[mejor][0]}`); op.talones = candidatos; }
  return candidatos[mejor][1];
}

// Picos y bultos hacia afuera (2026-12-10, Ernesto, muestra de bota con el eje y una línea a lo ancho dibujados: "hay
// que tener más cuidado en estos puntos que deforman la forma"). Donde una línea dibujada cruza el borde (el eje
// que sale por la punta) o una nota toca la línea por fuera (la medida escrita al costado), el contorno se sale en
// un pico o un bulto corto. Se prueba cada tramo corto del borde (6, 10 y 14 mm): se arma la curva suave que
// seguiría el borde entre sus dos extremos, con la dirección que traía; si el borde se sale más de 1,2 mm por fuera
// de esa curva, el tramo se cambia por la curva. Una curva real (punta, talón) en tramos así de cortos la sigue la
// curva suave y no se toca.
export function sinPicosHaciaAfuera(C) {
  let P = C.map(p => [...p]); const n = P.length; if (n < 40) return C;
  let area = 0; for (let k = 0; k < n; k++) { const [a, b] = P[k], [c, d] = P[(k + 1) % n]; area += a * d - c * b; }
  const sg = area > 0 ? 1 : -1;   // con sg el lado de afuera es la derecha del avance si el giro es antihorario
  const acum = [0]; for (let k = 1; k <= n; k++) acum.push(acum[k - 1] + Math.hypot(P[k % n][0] - P[k - 1][0], P[k % n][1] - P[k - 1][1]));
  const total = acum[n], paso = total / n;
  for (const tramo of [6, 10, 14]) {
    const L = Math.max(4, Math.round(tramo / paso));
    for (let a = 0; a < n; a++) {
      const b = (a + L) % n, A = P[a], B = P[b];
      const atras = P[(a - 6 + n) % n], adel = P[(b + 6) % n];
      const cuerda = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const ta = [A[0] - atras[0], A[1] - atras[1]], tb = [adel[0] - B[0], adel[1] - B[1]];
      const la = Math.hypot(...ta) || 1, lb = Math.hypot(...tb) || 1;
      const m0 = [ta[0] / la * cuerda, ta[1] / la * cuerda], m1 = [tb[0] / lb * cuerda, tb[1] / lb * cuerda];
      const curva = []; for (let t = 1; t < L; t++) { const u = t / L, u2 = u * u, u3 = u2 * u; const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2; curva.push([h00 * A[0] + h10 * m0[0] + h01 * B[0] + h11 * m1[0], h00 * A[1] + h10 * m0[1] + h01 * B[1] + h11 * m1[1]]); }
      // cuánto se sale cada punto del tramo por fuera de la curva (distancia a la curva con signo)
      // solo si el borde de los dos lados viene derecho hacia el tramo (en el costado de una muesca no)
      const cosA = (ta[0] * (B[0] - A[0]) + ta[1] * (B[1] - A[1])) / (la * cuerda), cosB = (tb[0] * (B[0] - A[0]) + tb[1] * (B[1] - A[1])) / (lb * cuerda);
      if (cosA < 0.7 || cosB < 0.7) continue;
      let fuera = 0, dentro = 0;
      const Q = [A, ...curva, B];
      for (let t = 1; t < L; t++) {
        const p = P[(a + t) % n]; let mejor = Infinity, sgn = 0;
        for (let q = 0; q + 1 < Q.length; q++) {
          const [x0, y0] = Q[q], [x1, y1] = Q[q + 1], dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
          const u = Math.max(0, Math.min(1, ((p[0] - x0) * dx + (p[1] - y0) * dy) / l2)), cx = x0 + u * dx, cy = y0 + u * dy;
          const d = Math.hypot(p[0] - cx, p[1] - cy); if (d < mejor) { mejor = d; sgn = -sg * Math.sign(dx * (p[1] - y0) - dy * (p[0] - x0)); }
        }
        if (sgn > 0) fuera = Math.max(fuera, mejor); else dentro = Math.max(dentro, mejor);
      }
      if (fuera > 1.2 && dentro < 0.3) for (let t = 1; t < L; t++) P[(a + t) % n] = curva[t - 1];
    }
  }
  return P;
}

// Muescas en los extremos (2026-12-10, muestra escaneada en blanco y negro con el trazo en puntitos: a un costado del
// talón faltaban ~4 cm de línea y el cierre se metía hacia adentro hasta la fecha escrita cerca). El talón y la punta
// de un pie no tienen muescas: en el primer 30 % y en el último 40 % del largo, cada tramo que se mete más de 3 mm
// por dentro de la envolvente convexa se cambia por una curva suave (Hermite) entre sus dos extremos, siguiendo la
// dirección que traía el borde. (La curva del arco va de una zona a la otra y no se toca; entre los dedos la muesca
// de un trazo real es de 1 a 2 mm.)
function sinMuescasEnLosExtremos(C, largo) {
  const n = C.length; if (n < 20) return C;
  const orden = [...C.keys()].sort((a, b) => C[a][0] - C[b][0] || C[a][1] - C[b][1]);
  const cruz = (o, a, b) => (C[a][0] - C[o][0]) * (C[b][1] - C[o][1]) - (C[a][1] - C[o][1]) * (C[b][0] - C[o][0]);
  const casco = (lista) => { const h = []; for (const p of lista) { while (h.length >= 2 && cruz(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } return h; };
  const abajo = casco(orden), arriba = casco([...orden].reverse());
  const env = [...new Set([...abajo, ...arriba])].sort((a, b) => a - b);
  const out = C.map(p => [...p]);
  for (let q = 0; q < env.length; q++) {
    const a = env[q], b = env[(q + 1) % env.length], largoT = (b - a + n) % n;
    if (largoT < 3 || largoT > n / 3) continue;
    const A = C[a], B = C[b];
    const punta = A[1] > 0.6 * largo && B[1] > 0.6 * largo, talon = A[1] < 0.3 * largo && B[1] < 0.3 * largo;
    if (!punta && !talon) continue;
    const cuerda = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    let hondo = 0; for (let t = 1; t < largoT; t++) { const P = C[(a + t) % n]; hondo = Math.max(hondo, Math.abs((B[0] - A[0]) * (A[1] - P[1]) - (A[0] - P[0]) * (B[1] - A[1])) / cuerda); }
    if (hondo <= 3) continue;
    const atras = C[(a - 6 + n) % n], adel = C[(b + 6) % n];
    const ta = [A[0] - atras[0], A[1] - atras[1]], tb = [adel[0] - B[0], adel[1] - B[1]];
    const la = Math.hypot(...ta) || 1, lb = Math.hypot(...tb) || 1;
    const m0 = [ta[0] / la * cuerda, ta[1] / la * cuerda], m1 = [tb[0] / lb * cuerda, tb[1] / lb * cuerda];
    if (talon && Math.abs(B[1] - A[1]) > 10) {
      // Talón con un costado faltante (2026-12-10, Ernesto: la curva del caso D "no es una forma natural", pidió una
      // forma más común): el talón es parejo de los dos lados. El costado que falta se arma como el espejo del otro
      // costado, respecto de la línea del medio del talón (de la punta del talón al centro, un poco más adelante).
      const enTramo = k => ((k - a + n) % n) <= largoT;
      let kt = -1; for (let k = 0; k < n; k++) if (!enTramo(k) && (kt < 0 || C[k][1] < C[kt][1])) kt = k;
      const cortes = (y) => { const xs = []; for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; if (enTramo(k) || enTramo(k2)) continue; const [x0, y0] = C[k], [x1, y1] = C[k2]; if ((y0 - y) * (y1 - y) <= 0 && y0 !== y1) xs.push(x0 + (y - y0) / (y1 - y0) * (x1 - x0)); } return xs; };
      const alto = Math.max(A[1], B[1]), yRef = alto + 5, enRef = cortes(yRef);
      if (kt >= 0 && enRef.length >= 2) {
        const xTip = C[kt][0], yTip = C[kt][1], xc0 = (Math.min(...enRef) + Math.max(...enRef)) / 2;
        const xc = y => xTip + (xc0 - xTip) * Math.max(0, Math.min(1, (y - yTip) / (yRef - yTip)));
        const Pm = C[(a + (largoT >> 1)) % n], lado = Math.sign(Pm[0] - xc(Pm[1])) || 1;
        const espejo = y => { const xs = cortes(y).filter(x => Math.sign(x - xc(y)) === -lado); if (!xs.length) return null; const xo = lado > 0 ? Math.min(...xs) : Math.max(...xs); return 2 * xc(y) - xo; };
        const eA = espejo(A[1]), eB = espejo(B[1]);
        if (eA != null && eB != null) {
          let ok = true; const nuevos = [];
          for (let t = 1; t < largoT && ok; t++) {
            const u = t / largoT, y = A[1] + (B[1] - A[1]) * u, e = espejo(y);
            if (e == null) { ok = false; break; }
            nuevos.push([e + (1 - u) * (A[0] - eA) + u * (B[0] - eB), y]);
          }
          if (ok) { nuevos.forEach((p, t) => { out[(a + t + 1) % n] = p; }); continue; }
        }
      }
    }
    if (talon) {
      // Talón (2026-12-10, Ernesto: la curva suave del caso D quedaba abultada y torcida, "no es una forma natural";
      // pidió una forma más común): el talón de una plantilla es redondo. Se ajusta un círculo a lo que sí está
      // dibujado del talón (el primer 20 % del largo, sin el tramo que falta) y el tramo sigue ese círculo, pasando
      // de a poco del radio de un extremo al del otro para empalmar justo con la línea.
      let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sz = 0, sxz = 0, syz = 0, m = 0;
      for (let k = 0; k < n; k++) {
        if (((k - a + n) % n) < largoT) continue;
        const [x, y] = C[k]; if (y > 0.2 * largo) continue;
        const z = x * x + y * y; sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; sz += z; sxz += x * z; syz += y * z; m++;
      }
      if (m < 20) continue;
      // x² + y² + D x + E y + F = 0 por mínimos cuadrados
      const M3 = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, m]], v = [-sxz, -syz, -sz];
      const det3 = (Q) => Q[0][0] * (Q[1][1] * Q[2][2] - Q[1][2] * Q[2][1]) - Q[0][1] * (Q[1][0] * Q[2][2] - Q[1][2] * Q[2][0]) + Q[0][2] * (Q[1][0] * Q[2][1] - Q[1][1] * Q[2][0]);
      const d0 = det3(M3); if (!Math.abs(d0)) continue;
      const sol = [0, 1, 2].map(c => det3(M3.map((f, r) => f.map((x, cc) => (cc === c ? v[r] : x)))) / d0);
      const cx = -sol[0] / 2, cy = -sol[1] / 2;
      const angA = Math.atan2(A[1] - cy, A[0] - cx), rA = Math.hypot(A[0] - cx, A[1] - cy), rB = Math.hypot(B[0] - cx, B[1] - cy);
      let dAng = Math.atan2(B[1] - cy, B[0] - cx) - angA;
      // el giro va por el lado del tramo que falta (el punto del medio del tramo original indica el sentido)
      const Pm = C[(a + (largoT >> 1)) % n]; let dm = Math.atan2(Pm[1] - cy, Pm[0] - cx) - angA;
      while (dAng <= -Math.PI) dAng += 2 * Math.PI; while (dAng > Math.PI) dAng -= 2 * Math.PI;
      while (dm <= -Math.PI) dm += 2 * Math.PI; while (dm > Math.PI) dm -= 2 * Math.PI;
      if (Math.sign(dm) !== Math.sign(dAng)) dAng -= Math.sign(dAng) * 2 * Math.PI;
      for (let t = 1; t < largoT; t++) {
        const u = t / largoT, w = u * u * (3 - 2 * u), ang = angA + dAng * u, r = rA + (rB - rA) * w;
        out[(a + t) % n] = [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
      }
      continue;
    }
    for (let t = 1; t < largoT; t++) {
      const u = t / largoT, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      out[(a + t) % n] = [h00 * A[0] + h10 * m0[0] + h01 * B[0] + h11 * m1[0], h00 * A[1] + h10 * m0[1] + h01 * B[1] + h11 * m1[1]];
    }
  }
  return out;
}

// Huecos del trazo: los puntos del borde que no tienen tinta cerca (a más de `lejos` celdas) son el cierre
// automático, que entra redondo hacia adentro. Cada tramo así se cambia por una curva suave (Hermite) entre los
// puntos con tinta de cada lado, siguiendo la dirección que traía el trazo.
function puentes(borde, dT, nx, lejos) {
  const n = borde.length, con = borde.map(([i, j]) => dT[j * nx + i] <= lejos);
  if (con.every(Boolean) || !con.some(Boolean)) return borde;
  const out = borde.map(p => [...p]);
  let k0 = con.indexOf(true);
  // recorrer desde un punto con tinta, buscando tramos sin tinta
  for (let paso = 0; paso < n;) {
    const k = (k0 + paso) % n;
    if (con[k]) { paso++; continue; }
    let largo = 0; while (largo < n && !con[(k + largo) % n]) largo++;
    const a = (k - 1 + n) % n, b = (k + largo) % n;
    if (largo < n / 4) {
      // dirección del trazo a cada lado (de 6 puntos atrás / adelante)
      const atras = borde[(a - 6 + n) % n], adel = borde[(b + 6) % n], A = borde[a], B = borde[b];
      const cuerda = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const ta = [A[0] - atras[0], A[1] - atras[1]], tb = [adel[0] - B[0], adel[1] - B[1]];
      const la = Math.hypot(...ta) || 1, lb = Math.hypot(...tb) || 1;
      const m0 = [ta[0] / la * cuerda, ta[1] / la * cuerda], m1 = [tb[0] / lb * cuerda, tb[1] / lb * cuerda];
      for (let q = 1; q <= largo; q++) {
        const u = q / (largo + 1), u2 = u * u, u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
        out[(k + q - 1) % n] = [h00 * A[0] + h10 * m0[0] + h01 * B[0] + h11 * m1[0], h00 * A[1] + h10 * m0[1] + h01 * B[1] + h11 * m1[1]];
      }
    }
    paso += largo;
  }
  return out;
}

// Borde de una zona (una sola mancha) recorrido en orden, celda por celda (vecinos de 8). Se queda con la mancha
// más grande por si la zona quedó con algún pedacito suelto.
function bordeOrdenado(zona, nx, ny) {
  const en = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && zona[j * nx + i] === 1;
  let s0 = -1; for (let s = 0; s < zona.length && s0 < 0; s++) if (zona[s]) s0 = s;
  const i0 = s0 % nx, j0 = (s0 - i0) / nx;
  // vecinos en sentido horario empezando por el oeste
  const D = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const out = [[i0, j0]];
  let ci = i0, cj = j0, dir = 0;   // se entró desde el oeste (la celda de la izquierda está vacía)
  for (let pasos = 0; pasos < 4 * nx * ny; pasos++) {
    let hallado = false;
    for (let k = 0; k < 8; k++) {
      const d = (dir + k) % 8, ni = ci + D[d][0], nj = cj + D[d][1];
      if (en(ni, nj)) { ci = ni; cj = nj; dir = (d + 5) % 8; hallado = true; break; }
    }
    if (!hallado || (ci === i0 && cj === j0)) break;
    out.push([ci, cj]);
  }
  return out;
}

// La regla de 100 mm que pone muestra_a_png.ps1: una recta negra de ~100 mm con marcas y números. Se borra lo negro
// de su franja en todas las máscaras, para que no se pegue al contorno (el trazo del lapicero que pase cerca queda).
function quitarRegla(oscuro, color, nx, ny, cel, gris, tenue) {
  const visto = new Uint8Array(nx * ny);
  for (let s = 0; s < nx * ny; s++) {
    if (!oscuro[s] || visto[s]) continue;
    const pila = [s], celdas = []; visto[s] = 1;
    while (pila.length) {
      const c = pila.pop(); celdas.push(c); const i = c % nx, j = (c - i) / nx;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const n = jj * nx + ii; if (oscuro[n] && !visto[n]) { visto[n] = 1; pila.push(n); }
      }
    }
    let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1;
    for (const c of celdas) { const i = c % nx, j = (c - i) / nx; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
    const lx = (i1 - i0 + 1) * cel, ly = (j1 - j0 + 1) * cel, largo = Math.max(lx, ly), corto = Math.min(lx, ly);
    if (!(largo > 95 && largo < 106 && corto < 7)) continue;
    const m = Math.round(12 / cel), mc = Math.round(7 / cel), horiz = lx > ly;
    const a0 = Math.max(0, i0 - (horiz ? m : mc)), a1 = Math.min(nx - 1, i1 + (horiz ? m : mc + Math.round(14 / cel)));
    const b0 = Math.max(0, j0 - (horiz ? mc : m)), b1 = Math.min(ny - 1, j1 + (horiz ? mc : m));
    const borrar = [];
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      let cerca = 0;
      for (let dj = -1; dj <= 1 && !cerca; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && jj >= 0 && ii < nx && jj < ny && oscuro[jj * nx + ii]) { cerca = 1; break; }
      }
      if (cerca) borrar.push(j * nx + i);
    }
    // los números ("0" y "100 mm") tienen bordes de color (letra suavizada): en la máscara de color se borran solo
    // ahí, para no perder el trazo del lapicero que pase cerca de las rayas de la regla
    const mm = v => Math.round(v / cel), cajas = horiz
      ? [[i0 - mm(3), i0 + mm(3), j1 - mm(1), j1 + mm(6)], [i1 - mm(14), i1 + mm(3), j1 - mm(1), j1 + mm(6)]]
      : [[i0 + mm(3), i0 + mm(20), j0 - mm(3), j0 + mm(3)], [i0 + mm(3), i0 + mm(20), j1 - mm(3), j1 + mm(3)]];
    const enCaja = c => { const i = c % nx, j = (c - i) / nx; return cajas.some(([a, b, p, q]) => i >= a && i <= b && j >= p && j <= q); };
    for (const c of borrar) { oscuro[c] = 0; gris[c] = 0; if (tenue) tenue[c] = 0; if (enCaja(c)) color[c] = 0; }
  }
}

// Engordar y achicar con un círculo de radio r celdas (no un cuadrado: así los huecos del trazo se cierran con una
// curva suave y no dejan escalones). Usa la distancia de cada celda a la celda marcada más cercana.
function dilatar(m, nx, ny, r) {
  const d = distancia(m, nx, ny), out = new Uint8Array(nx * ny);
  for (let s = 0; s < out.length; s++) out[s] = d[s] <= r + 0.01 ? 1 : 0;
  return out;
}
function erosionar(m, nx, ny, r) {
  const inv = new Uint8Array(nx * ny); for (let s = 0; s < inv.length; s++) inv[s] = m[s] ? 0 : 1;
  const d = dilatar(inv, nx, ny, r); for (let s = 0; s < d.length; s++) d[s] = d[s] ? 0 : 1; return d;
}
// distancia euclídea exacta (en celdas) a la celda marcada más cercana: dos pasadas de Felzenszwalb
function distancia(m, nx, ny) {
  const INF = 1e12, f = new Float64Array(nx * ny);
  for (let s = 0; s < f.length; s++) f[s] = m[s] ? 0 : INF;
  const N = Math.max(nx, ny), z = new Float64Array(N + 1), v = new Int32Array(N), col = new Float64Array(N), res = new Float64Array(N);
  const pasada = (n) => {
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    const corte = (q, p) => ((col[q] + q * q) - (col[p] + p * p)) / (2 * q - 2 * p);
    for (let q = 1; q < n; q++) {
      let s = corte(q, v[k]);
      while (s <= z[k]) { k--; s = corte(q, v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; res[q] = (q - p) * (q - p) + col[p]; }
  };
  for (let i = 0; i < nx; i++) { for (let j = 0; j < ny; j++) col[j] = f[j * nx + i]; pasada(ny); for (let j = 0; j < ny; j++) f[j * nx + i] = res[j]; }
  for (let j = 0; j < ny; j++) { for (let i = 0; i < nx; i++) col[i] = f[j * nx + i]; pasada(nx); for (let i = 0; i < nx; i++) f[j * nx + i] = res[i]; }
  for (let s = 0; s < f.length; s++) f[s] = Math.sqrt(f[s]);
  return f;
}
