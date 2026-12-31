import { baseConDibujo } from './dibujoBase.js';
import { TEXTURAS, TEXTURAS_HUECAS, olas, relieveYY, huecosDeTextura, huecosDe, campoHuecos, solidoCalado } from './texturas.js';
// Motor de geometría de plantillas. No tiene pantalla: recibe una horma y los valores del diseño,
// y devuelve la malla, las medidas y el STL. Unidades en mm. Talón en Y = 0, dedos hacia +Y, base en Z = 0.
//
// La malla se arma en anillos: del contorno hacia una línea central (espina). Así el borde sigue una curva suave
// en todo el contorno, incluido el talón y la punta, y la cara de abajo se define por la distancia al borde.

const suave = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// Media gaussiana de una lista. `ciclo` = la lista es cerrada (contorno). Si no, en los extremos se refleja;
// con `pendiente` el reflejo conserva la pendiente del borde en vez de aplanarlo.
function gauss(v, sigma, ciclo, pendiente = false) {
  const n = v.length, r = Math.max(1, Math.ceil(3 * sigma)), w = [], out = new Float64Array(n);
  for (let k = -r; k <= r; k++) w.push(Math.exp(-0.5 * (k / sigma) ** 2));
  const en = j => {
    if (ciclo) return v[((j % n) + n) % n];
    if (j < 0) { const q = Math.min(-j, n - 1); return pendiente ? 2 * v[0] - v[q] : v[q]; }
    if (j >= n) { const q = Math.max(2 * n - 2 - j, 0); return pendiente ? 2 * v[n - 1] - v[q] : v[q]; }
    return v[j];
  };
  for (let i = 0; i < n; i++) {
    let s = 0, sw = 0;
    for (let k = -r; k <= r; k++) { s += w[k + r] * en(i + k); sw += w[k + r]; }
    out[i] = s / sw;
  }
  return out;
}

// Curva por puntos [[t, valor], …] (t creciente) con tangentes monótonas (Fritsch–Carlson): pasa por cada punto
// sin pasarse entre ellos. Fuera de los puntos queda en el valor del extremo. Sin puntos = 1.
export function curvaPuntos(P) {
  if (!P?.length) return () => 1;
  const n = P.length, t = P.map(p => p[0]), v = P.map(p => p[1]);
  if (n === 1) return () => v[0];
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((v[i + 1] - v[i]) / (t[i + 1] - t[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return x => {
    if (x <= t[0]) return v[0];
    if (x >= t[n - 1]) return v[n - 1];
    let i = 0; while (x > t[i + 1]) i++;
    const h = t[i + 1] - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * v[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}

// Reparte una polilínea en n puntos a distancias iguales. `cerrada` = vuelve al primer punto.
function repartir(px, py, n, cerrada) {
  const m = px.length, tramos = cerrada ? m : m - 1, ac = new Float64Array(tramos + 1);
  for (let i = 0; i < tramos; i++) ac[i + 1] = ac[i] + Math.hypot(px[(i + 1) % m] - px[i], py[(i + 1) % m] - py[i]);
  const total = ac[tramos], x = new Float64Array(n), y = new Float64Array(n);
  let q = 0;
  for (let i = 0; i < n; i++) {
    const s = cerrada ? (total * i) / n : (total * i) / (n - 1);
    while (q < tramos - 1 && ac[q + 1] < s) q++;
    const f = ac[q + 1] > ac[q] ? (s - ac[q]) / (ac[q + 1] - ac[q]) : 0, a = q, b = (q + 1) % m;
    x[i] = px[a] + f * (px[b] - px[a]); y[i] = py[a] + f * (py[b] - py[a]);
  }
  return { x, y, total };
}

// Deja lista una horma de la biblioteca. `ref` = alturas nominales con que viene la horma (antepié y copa).
// De la horma salen dos cosas: el contorno (se suaviza como curva cerrada) y el relieve de la cara de arriba
// (se guarda normalizado, de 0 a 1 a lo largo y a lo ancho, y también suavizado).
export function prepararHorma(datos, ref, op = {}) {
  const nvH = datos.columnas, est = datos.estaciones;
  const [xT, yT, zT] = datos.puntaTalon, [xD, yD, zD] = datos.puntaDedos, largo = yD - yT;
  const filas = [{ y: yT, xi: xT, xd: xT, z: new Array(nvH).fill(zT) }, ...est, { y: yD, xi: xD, xd: xD, z: new Array(nvH).fill(zD) }];
  let ancho = 0;
  for (const f of filas) ancho = Math.max(ancho, f.xd - f.xi);

  // --- Contorno suave: talón, lado externo hacia los dedos, punta, lado interno de vuelta ---
  const bx = [xT], by = [yT];
  for (const f of est) { bx.push(f.xi); by.push(f.y); }
  bx.push(xD); by.push(yD);
  for (let i = est.length - 1; i >= 0; i--) { bx.push(est[i].xd); by.push(est[i].y); }
  const { cont, borde } = contornoSuave(bx, by, largo, ancho, op.suaveContorno ?? 3.5);

  // --- Relieve normalizado y suavizado ---
  const NT = 420, NVG = 121, H = [], rec = op.recorteBorde ?? 0.03;
  for (let i = 0; i < NT; i++) {
    const y = yT + (i / (NT - 1)) * largo;
    let p = 0, q = filas.length - 1;
    while (q - p > 1) { const m = (p + q) >> 1; if (filas[m].y <= y) p = m; else q = m; }
    const A = filas[p], B = filas[q], k = B.y > A.y ? (y - A.y) / (B.y - A.y) : 0, fila = new Float64Array(NVG);
    for (let c = 0; c < NVG; c++) {
      // se descarta una franja fina junto a cada borde: ahí la horma trae un labio plano, y sin él la copa
      // empieza a bajar desde el canto mismo, sin escalón
      const u = (rec + (c / (NVG - 1)) * (1 - 2 * rec)) * (nvH - 1), j = Math.min(Math.floor(u), nvH - 2), g = u - j;
      const za = A.z[j] + g * (A.z[j + 1] - A.z[j]), zb = B.z[j] + g * (B.z[j + 1] - B.z[j]);
      fila[c] = za + k * (zb - za);
    }
    H.push(fila);
  }
  const sv = (op.suaveAncho ?? 0.03) * (NVG - 1), st = (op.suaveLargo ?? 0.008) * (NT - 1);
  for (let i = 0; i < NT; i++) H[i] = gauss(H[i], sv, false, true);
  for (let c = 0; c < NVG; c++) {
    const col = new Float64Array(NT);
    for (let i = 0; i < NT; i++) col[i] = H[i][c];
    const s = gauss(col, st, false);
    for (let i = 0; i < NT; i++) H[i][c] = s[i];
  }
  // Relieve propio de otra horma (biblioteca de hormas, 2026-11-16): el relieve sobre el antepié se multiplica por un
  // factor a lo largo. `todo` = en todo el ancho; `interno` = además, solo hacia el lado interno (para la subida del
  // arco). Factores como [[fracción del largo, factor], …], unidos con una curva sin sobresaltos.
  // Ojo: en la punta del talón el ancho es casi cero y el lado interno y el externo se juntan: un factor `interno`
  // distinto de 1 ahí deja un escalón en el borde (pasó con la Crocs, 2026-11-16).
  if (op.relieve) {
    // `externo` (2026-11-17): igual que `interno` pero hacia el lado externo (para el borde de la copa)
    const fT = curvaPuntos(op.relieve.todo), fI = curvaPuntos(op.relieve.interno), fE = curvaPuntos(op.relieve.externo);
    let a0 = Infinity;
    for (const f of H) for (const z of f) a0 = Math.min(a0, z);
    for (let i = 0; i < NT; i++) {
      const t = i / (NT - 1), gT = fT(t), gI = fI(t), gE = fE(t);
      for (let c = 0; c < NVG; c++) {
        const v = c / (NVG - 1);
        const g = gT * (1 + (gI - 1) * suave((v - 0.35) / 0.5)) * (1 + (gE - 1) * suave((0.65 - v) / 0.5));
        H[i][c] = a0 + g * (H[i][c] - a0);
      }
    }
  }
  // alturas reales de la horma ya suavizada: copa = borde del talón (5 % a 20 % del largo), arco = punto más alto
  let suma = 0, n = 0, arco = 0, arcoPos = 0.4, antepie = Infinity;
  for (let i = 0; i < NT; i++) {
    const t = i / (NT - 1);
    // op.copaLado 'externo' (Crocs, Ernesto 2026-11-16): la copa es el borde externo, recto hasta el arco; el lado
    // interno sube desde el talón y no cuenta
    if (t > 0.05 && t < 0.2) { if (op.copaLado === 'externo') { suma += H[i][0]; n++; } else { suma += H[i][0] + H[i][NVG - 1]; n += 2; } }
    for (let c = 0; c < NVG; c++) { if (H[i][c] > arco) { arco = H[i][c]; arcoPos = t; } antepie = Math.min(antepie, H[i][c]); }
  }
  // Capas del relieve (Ernesto, 2026-11-19; como LutraCAD, comparado en sus vistas de costado): al subir la copa de 10 a
  // 14 el arco no cambia, y el arco sube o baja sin mover el talón. Antes las alturas se reescalaban según qué tan
  // alto estaba cada punto, y en una horma delgada puesta en estándar la subida del arco se levantaba con la copa
  // (quedaba una meseta desde el talón). Ahora, sobre el espesor del antepié:
  //   arco = lo que el lado interno sube por encima del lado externo en la misma fila (el lado externo reflejado);
  //   copa = el resto (bordes del talón, lado externo y antepié).
  // Cada capa se escala por su lado (ver alturasPorCapas).
  // La copa del lado interno es el lado externo reflejado, mezclado parejo en el centro del ancho (±15 %): así la
  // capa de la copa queda lisa (sin lomo en el centro) y copa + arco = horma exacta. Donde el interno es más bajo que
  // el externo (talón de la Crocs) la capa del arco queda negativa: es parte de la forma y se escala con ella.
  // (Probado 2026-11-19: apagar la capa del arco en el talón dejaba una loma al 10–15 % al subir la copa.)
  // 2026-11-24 (Ernesto, Chimpunes: "una protuberancia" en el arco): en la Chimpunes (y algo en la Crocs) el arco
  // empieza a subir antes del centro del ancho, y la capa de la copa se quedaba con esa subida en el centro (un lomo
  // en el medio pie, 1,9 mm contra 0,6 a los costados). Al escalar la copa y el arco distinto, el lomo salía como un
  // escalón a media altura de la subida del arco. Ahora la capa de la copa de cada fila no puede subir hacia el centro
  // (forma de cuenco: baja desde cada borde y queda pareja abajo); lo que sobra va a la capa del arco. Copa + arco
  // sigue siendo la horma exacta, y donde la copa ya era un cuenco (la Guía, el talón) no cambia nada.
  // Lo que se pasa al arco se suaviza a lo ancho y a lo largo, para que el recorte no deje un quiebre.
  const RA = H.map(() => new Float64Array(NVG)), CP = H.map(() => new Float64Array(NVG)), D = H.map(() => new Float64Array(NVG));
  const bajaI = new Float64Array(NVG), bajaD = new Float64Array(NVG);
  for (let i = 0; i < NT; i++) {
    const cp = CP[i];
    for (let c = 0; c < NVG; c++) { const s = suave((c / (NVG - 1) - 0.35) / 0.3); cp[c] = (1 - s) * H[i][c] + s * H[i][NVG - 1 - c]; }
    bajaI[0] = cp[0]; for (let c = 1; c < NVG; c++) bajaI[c] = Math.min(bajaI[c - 1], cp[c]);
    bajaD[NVG - 1] = cp[NVG - 1]; for (let c = NVG - 2; c >= 0; c--) bajaD[c] = Math.min(bajaD[c + 1], cp[c]);
    for (let c = 0; c < NVG; c++) D[i][c] = Math.max(cp[c] - Math.max(bajaI[c], bajaD[c]), 0);
    D[i] = gauss(D[i], 0.04 * (NVG - 1), false);
  }
  for (let c = 0; c < NVG; c++) {
    const col = new Float64Array(NT); for (let i = 0; i < NT; i++) col[i] = D[i][c];
    const s = gauss(col, 0.015 * (NT - 1), false); for (let i = 0; i < NT; i++) D[i][c] = s[i];
  }
  for (let i = 0; i < NT; i++) for (let c = 0; c < NVG; c++) RA[i][c] = H[i][c] - (CP[i][c] - D[i][c]);
  // medidas de cada capa: copa (promedio del borde del 5 % al 20 %, como ref.copa) y en la cima del arco
  let cC = 0, cA = 0, iS = 0, jS = 0;
  const vC = [], vA = [], vT = [], vV = [];
  for (let i = 0; i < NT; i++) for (let c = 0; c < NVG; c++) if (H[i][c] > H[iS][jS]) { iS = i; jS = c; }
  for (let i = 0; i < NT; i++) {
    const t = i / (NT - 1); if (!(t > 0.05 && t < 0.2)) continue;
    for (const c of op.copaLado === 'externo' ? [0] : [0, NVG - 1]) {
      cA += RA[i][c]; cC += H[i][c] - antepie - RA[i][c];
      vC.push(H[i][c] - antepie - RA[i][c]); vA.push(RA[i][c]); vT.push(t); vV.push(c / (NVG - 1));
    }
  }
  cC /= n; cA /= n;
  // muestras de la zona del arco (del 10 % al 75 % del largo) para llevar el punto más alto justo al arco pedido
  const mC = [], mA = [], mT = [], mV = [];
  for (let i = Math.round(0.1 * (NT - 1)); i <= 0.75 * (NT - 1); i += 2) for (let c = 0; c < NVG; c += 2) {
    mC.push(H[i][c] - antepie - RA[i][c]); mA.push(RA[i][c]); mT.push(i / (NT - 1)); mV.push(c / (NVG - 1));
  }
  const capas = { copaC: cC, copaA: cA, cimaC: H[iS][jS] - antepie - RA[iS][jS], cimaA: RA[iS][jS], cimaT: iS / (NT - 1),
                  muestras: { c: Float64Array.from(mC), a: Float64Array.from(mA), t: Float64Array.from(mT), v: Float64Array.from(mV) },
                  copaMuestras: { c: Float64Array.from(vC), a: Float64Array.from(vA), t: Float64Array.from(vT), v: Float64Array.from(vV) } };
  // altura de la horma en un punto (x, y) del contorno suave. `yH` (opcional) = fila de la horma de donde se toma
  // el relieve, para correr el arco sin cambiar el contorno
  const leer = (G, x, y, yH) => {
    const [xi, xd] = borde(y), v = xd > xi ? Math.min(Math.max((x - xi) / (xd - xi), 0), 1) : 0.5;
    const qa = Math.min(Math.max(yH / largo, 0), 1) * (NT - 1), i = Math.min(Math.floor(qa), NT - 2), fa = qa - i;
    const qb = v * (NVG - 1), j = Math.min(Math.floor(qb), NVG - 2), fb = qb - j;
    const z0 = G[i][j] + fb * (G[i][j + 1] - G[i][j]), z1 = G[i + 1][j] + fb * (G[i + 1][j + 1] - G[i + 1][j]);
    return z0 + fa * (z1 - z0);
  };
  const altura = (x, y, yH = y) => leer(H, x, y, yH);
  // [capa copa, capa arco] en mm sobre el antepié de la horma, y la fracción del ancho (0 externo, 1 interno)
  const partes = (x, y, yH = y) => {
    const a = leer(RA, x, y, yH), [xi, xd] = borde(y), v = xd > xi ? Math.min(Math.max((x - xi) / (xd - xi), 0), 1) : 0.5;
    return [leer(H, x, y, yH) - antepie - a, a, v];
  };
  return { largo, ancho, cont, borde, altura, partes,
           ref: { antepie, copa: suma / n, copaNominal: ref.copa, antepieNominal: ref.antepie, arco, arcoPos, copaLado: op.copaLado, capas, bordeInterno: op.relieve?.borde?.length ? op.relieve.borde : null } };
}

// Copa y arco por capas (2026-11-19). La capa de la copa se escala para llegar a la copa pedida y la del arco para
// que la cima quede en el arco pedido, conservando su forma. El arco puede quedar más bajo que la copa; lo más bajo
// posible es sin capa de arco (ahí `arcoMin` dice hasta dónde llegó).
// Punto de partida: la horma con su copa aprobada (biblioteca: 10 en Crocs y Chimpunes, 13 en la Guía; Chimpunes y
// Crocs vienen guardadas más bajas, copa 6,6 y 7, y se aprobaron así escaladas). Sobre esa forma:
//  - copa: el cambio de copa es entero en el talón y se apaga hacia adelante. Lado externo: entero hasta el 40 % y
//    nada desde el 70 % (la copa recta de la Crocs llega al 38 %). Lado interno: nada desde el 40 %, antes de la cima.
//  - arco: del lado interno, todo lo que sube del 15 % al 65 % (la capa del arco y la parte de la copa que ya no es
//    talón) se escala junto para llegar al arco pedido. El talón, el lado externo y el antepié no cambian.
// Entre los dos lados se mezcla parejo en el centro del ancho, igual que las capas. Como LutraCAD: al subir la copa de
// 10 a 14 el arco no cambia ni se corre, y al cambiar el arco el talón queda igual.
// (Probado 2026-11-19: escalar la copa pareja en todo el largo bajaba antes el arco de la Guía en estándar, 2,6 mm;
// dejar la parte de la copa del medio pie fuera del arco corría la cima hasta 4 % al bajar la copa.)
const lado = v => suave((v - 0.35) / 0.3);
const antepieF = t => 1 - suave((t - 0.6) / 0.15);   // talon(t) va dentro de alturasPorCapas (depende de la horma)
const apagaExt = t => 1 - suave((t - 0.4) / 0.3);
export function alturasPorCapas(ref, p) {
  // 2026-11-19 (Ernesto, Chimpunes: "cuando aumento la copa el arco se va para atrás"): el cambio de copa del lado
  // interno se apagaba al 40 % del largo, pero en Chimpunes (cima al 35 %) y Crocs (38 %) eso es dentro del arco:
  // subía la parte de atrás de la subida y la cima se corría hasta 40 mm hacia el talón. Ahora se apaga 14 % del largo
  // antes de la cima de la horma (nunca después del 40 %); con copa 10, 14 y 18 la cima queda en su lugar.
  const N = ref.arcoPos ?? 0.4, fin = Math.min(0.40, N - 0.14), ini = Math.min(0.15, fin - 0.12);
  const K = ref.capas, S = K.muestras, V = K.copaMuestras, rc = ref.copa - ref.antepie, Rc = p.copa - p.antepie;
  const Ra = (p.arco ?? p.antepie + (ref.arco - ref.antepie) * (Rc / rc)) - p.antepie;
  const nom = (ref.copaNominal ?? ref.copa) - (ref.antepieNominal ?? ref.antepie);
  const kn = K.copaC > 0 ? Math.max(nom - K.copaA, 0.1) / K.copaC : 1;
  // altura sobre el antepié en un punto (capa copa c, capa arco a, largo t, ancho v):
  // forma aprobada + cambio de copa (kc) + cambio de arco (ka). `talon` = dónde la parte de la copa del medio pie deja
  // de seguir a la copa (kc) y pasa a seguir al arco (ka).
  const resolver = talon => {
    const pesoCopa = (t, v) => { const s = lado(v); return (1 - s) * apagaExt(t) + s * talon(t); };
    const arcoDe = (c, a, t, v) => a + kn * c * (1 - talon(t)) * lado(v) * antepieF(t);
    const val = (c, a, t, v, kc, ka) => kn * c + a + (kc - kn) * c * pesoCopa(t, v) + (ka - 1) * arcoDe(c, a, t, v);
    // kc tal que la copa medida (borde del 5 % al 20 %) quede en la pedida: es lineal en kc
    let cw = 0; for (let s = 0; s < V.c.length; s++) cw += V.c[s] * pesoCopa(V.t[s], V.v[s]); cw /= V.c.length || 1;
    const kcDe = ka => {
      let m = 0; for (let s = 0; s < V.c.length; s++) m += val(V.c[s], V.a[s], V.t[s], V.v[s], kn, ka); m /= V.c.length || 1;
      return cw > 1e-6 ? kn + (Rc - m) / cw : kn;
    };
    const alto = ka => { const kc = kcDe(ka); let m = 0; for (let s = 0; s < S.c.length; s++) m = Math.max(m, val(S.c[s], S.a[s], S.t[s], S.v[s], kc, ka)); return m; };
    // ka: la capa del arco escalada para que el punto más alto de la zona del arco quede en el arco pedido
    let ka = 0, minimo = false;
    if (alto(0) >= Ra) minimo = true;
    else {
      let lo = 0, hi = 2; while (alto(hi) < Ra && hi < 64) hi *= 2;
      for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (alto(mid) < Ra) lo = mid; else hi = mid; }
      ka = (lo + hi) / 2;
    }
    return { val, kc: kcDe(ka), ka, minimo, arco: alto(ka) };
  };
  let r = resolver(t => 1 - suave((t - ini) / (fin - ini)));
  // 2026-11-24 (Ernesto, Guía de tallas delgado con arco cavo: "no se ve natural el arco"): cuando el arco sube más
  // que la copa (ka·kn > kc), la parte de la copa del medio pie subía entre el 14 % y el 26 % y recién después subía
  // la capa del arco: la subida salía en dos escalones (un "hombro" al 30 %). Ahora ese paso se reparte en la misma
  // subida del arco, desde que empieza (un poco antes) hasta la cima de la horma: una sola curva. En la cima y
  // adelante no cambia nada (la cima queda en su lugar y con el alto pedido). Si la copa sube más que el arco se deja
  // como estaba (repartirlo ahí corría la cima hacia el talón). Con kc = ka·kn las dos formas dan lo mismo: no salta.
  if (r.ka * kn > r.kc) {
    // dónde empieza a subir la capa del arco por el lado interno (5 % de lo que sube hasta la cima)
    const NB = 100, am = new Float64Array(NB);
    for (let s = 0; s < S.t.length; s++) if (S.v[s] > 0.8) { const b = Math.min(NB - 1, Math.max(0, Math.floor(S.t[s] * NB))); am[b] = Math.max(am[b], S.a[s]); }
    const bN = Math.min(NB - 1, Math.round(N * NB)); let a0 = Infinity;
    for (let b = Math.round(0.08 * NB); b < bN - 5; b++) if (am[b] > 0) a0 = Math.min(a0, am[b]);
    if (!Number.isFinite(a0)) a0 = 0;
    let s0 = N - 0.2; for (let b = bN; b > 0; b--) if (am[b] - a0 < 0.05 * (am[bN] - a0)) { s0 = b / NB; break; }
    const i2 = Math.min(Math.max(s0 - 0.04, 0.1), N - 0.1);
    r = resolver(t => 1 - suave((t - i2) / (N - i2)));
  }
  // 2026-11-24 (Ernesto: "cuando cambio de tipo de arco, la copa en una parte baja y no es recta"): con el arco bajo
  // para la copa (copa 14 con arco 15 a 21 en la Guía), el borde interno bajaba entre el talón y la subida del arco
  // (hasta 10,6 mm con arco 15) y después subía: un pozo. Se rellena del lado interno: el borde no baja de lo que ya
  // tenía atrás mientras más adelante (hasta la cima de la horma) vuelve a estar igual o más alto. No pasa la copa ni
  // la cima, no toca nada desde la cima hacia adelante y donde no hay pozo no cambia nada.
  const NB = 120, zb = new Float64Array(NB).fill(-Infinity), relleno = new Float64Array(NB);
  for (let s = 0; s < S.t.length; s++) if (S.v[s] > 0.9) {
    const b = Math.min(NB - 1, Math.max(0, Math.round(S.t[s] * (NB - 1)))); zb[b] = Math.max(zb[b], r.val(S.c[s], S.a[s], S.t[s], S.v[s], r.kc, r.ka));
  }
  const bN = Math.min(NB - 1, Math.round(N * (NB - 1)));
  let b0 = 0; while (b0 < bN && !Number.isFinite(zb[b0])) b0++;
  for (let b = b0 + 1; b <= bN; b++) if (!Number.isFinite(zb[b])) zb[b] = zb[b - 1];
  if (b0 < bN) {
    const atras = new Float64Array(NB), adelante = new Float64Array(NB);
    atras[b0] = zb[b0]; for (let b = b0 + 1; b <= bN; b++) atras[b] = Math.max(atras[b - 1], zb[b]);
    adelante[bN] = zb[bN]; for (let b = bN - 1; b >= b0; b--) adelante[b] = Math.max(adelante[b + 1], zb[b]);
    for (let b = b0; b <= bN; b++) relleno[b] = Math.max(0, Math.min(atras[b], adelante[b]) - zb[b]);
  }
  const rl = gauss(relleno, 1, false), hayPozo = rl.some(x => x > 0.05);
  const pozo = t => { const q = Math.min(Math.max(t, 0), 1) * (NB - 1), i = Math.min(Math.floor(q), NB - 2), f = q - i; return rl[i] + f * (rl[i + 1] - rl[i]); };
  const fn = hayPozo ? (c, a, t, v) => p.antepie + r.val(c, a, t, v, r.kc, r.ka) + lado(v) * pozo(t)
    : (c, a, t, v) => p.antepie + r.val(c, a, t, v, r.kc, r.ka);
  fn.arco = p.antepie + r.arco;
  fn.arcoMin = r.minimo ? fn.arco : null;
  return fn;
}

// Horma con el contorno de una muestra: el borde es el de la muestra y el relieve (copa, arco, antepié) es el de
// la horma `h`, repartido en proporción (mismo % del largo y del ancho de cada fila). `puntos` = [[x, y], …] en mm,
// como pie izquierdo (talón en Y = 0, dedos hacia +Y, lado interno hacia +X). `suave` = mm de suavizado del borde
// (solo para quitar el temblor del trazo).
export function hormaConContorno(h, puntos, op = {}) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of puntos) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const largo = y1 - y0, ancho = x1 - x0;
  // empezar en el talón y recorrer primero el lado externo (-X): sentido horario visto desde arriba
  let area = 0;
  for (let i = 0; i < puntos.length; i++) { const [a, b] = puntos[i], [c, d] = puntos[(i + 1) % puntos.length]; area += a * d - c * b; }
  const P = area > 0 ? [...puntos].reverse() : puntos;
  const { cont, borde } = contornoSuave(P.map(p => p[0]), P.map(p => p[1]), largo, ancho, op.suave ?? 1.5);
  const altura = (x, y, yH = y) => {
    const [xi, xd] = borde(y), v = xd > xi ? Math.min(Math.max((x - xi) / (xd - xi), 0), 1) : 0.5;
    const yh = (y / largo) * h.largo, [a, b] = h.borde(yh);
    return h.altura(a + v * (b - a), yh, (yH / largo) * h.largo);
  };
  const partes = (x, y, yH = y) => {
    const [xi, xd] = borde(y), v = xd > xi ? Math.min(Math.max((x - xi) / (xd - xi), 0), 1) : 0.5;
    const yh = (y / largo) * h.largo, [a, b] = h.borde(yh);
    return h.partes(a + v * (b - a), yh, (yH / largo) * h.largo);
  };
  return { largo, ancho, cont, borde, altura, partes, ref: h.ref, base: h, deMuestra: true };
}

// Contorno cerrado suave a partir de una polilínea (talón → lado externo → punta → lado interno). Se reparte en
// puntos iguales, se suaviza `sigmaMM` y se devuelve al largo y ancho pedidos, con el talón en Y = 0 y centrado en X.
// Da el contorno empezando en el talón y una tabla de bordes por altura Y (externo xi, interno xd).
function contornoSuave(bx, by, largo, ancho, sigmaMM) {
  const N = 2048, c0 = repartir(bx, by, N, true), sig = Math.max(sigmaMM, 0.01) / (c0.total / N);
  let cx = gauss(c0.x, sig, true), cy = gauss(c0.y, sig, true);
  // el suavizado encoge un poco la curva: se devuelve al largo y al ancho de la horma, con talón en Y = 0 y centrada
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < N; i++) { x0 = Math.min(x0, cx[i]); x1 = Math.max(x1, cx[i]); y0 = Math.min(y0, cy[i]); y1 = Math.max(y1, cy[i]); }
  for (let i = 0; i < N; i++) { cx[i] = (cx[i] - (x0 + x1) / 2) * (ancho / (x1 - x0)); cy[i] = (cy[i] - y0) * (largo / (y1 - y0)); }
  // empezar en la punta del talón
  let iT = 0; for (let i = 1; i < N; i++) if (cy[i] < cy[iT]) iT = i;
  const rx = new Float64Array(N), ry = new Float64Array(N);
  for (let i = 0; i < N; i++) { rx[i] = cx[(i + iT) % N]; ry[i] = cy[(i + iT) % N]; }
  let iD = 0; for (let i = 1; i < N; i++) if (ry[i] > ry[iD]) iD = i;

  // tabla de bordes por altura Y: externo (xi) e interno (xd)
  const NY = 2400, tabXi = new Float64Array(NY + 1), tabXd = new Float64Array(NY + 1);
  let a = 0, b = N;
  const RX = i => rx[i % N], RY = i => (i === N ? ry[0] : ry[i % N]);
  for (let k = 0; k <= NY; k++) {
    const y = (largo * k) / NY;
    while (a < iD - 1 && ry[a + 1] < y) a++;
    const fa = ry[a + 1] > ry[a] ? Math.min(Math.max((y - ry[a]) / (ry[a + 1] - ry[a]), 0), 1) : 0;
    tabXi[k] = rx[a] + fa * (rx[a + 1] - rx[a]);
    while (b > iD + 1 && RY(b - 1) < y) b--;
    const fb = RY(b - 1) > RY(b) ? Math.min(Math.max((y - RY(b)) / (RY(b - 1) - RY(b)), 0), 1) : 0;
    tabXd[k] = RX(b) + fb * (RX(b - 1) - RX(b));
  }
  const borde = y => {
    const q = Math.min(Math.max(y / largo, 0), 1) * NY, k = Math.min(Math.floor(q), NY - 1), f = q - k;
    return [tabXi[k] + f * (tabXi[k + 1] - tabXi[k]), tabXd[k] + f * (tabXd[k + 1] - tabXd[k])];
  };
  return { cont: { x: rx, y: ry, n: N, iD }, borde };
}

// Convierte una altura de la horma en la altura del diseño. El relieve sobre el antepié se reparte en dos
// tramos: hasta la copa y de la copa al arco, cada uno con su escala, unidos sin quiebre (±2 mm alrededor
// de la copa). Así el antepié, la copa y el arco quedan exactamente en los valores pedidos.
export function curvaAlturas(ref, p) {
  const rc = ref.copa - ref.antepie, ra = ref.arco - ref.antepie;
  const Rc = p.copa - p.antepie;
  const Ra = (p.arco ?? p.antepie + ra * (Rc / rc)) - p.antepie;
  const m = 2, paso = 0.01, n = Math.ceil((ra + 6) / paso) + 1;
  const A = new Float64Array(n), B = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const s = suave(((i - 0.5) * paso - (rc - m)) / (2 * m));
    A[i] = A[i - 1] + (1 - s) * paso;
    B[i] = B[i - 1] + s * paso;
  }
  const en = (T, r) => {
    const q = Math.min(Math.max(r, 0), (n - 1) * paso) / paso, i = Math.min(Math.floor(q), n - 2);
    return T[i] + (q - i) * (T[i + 1] - T[i]);
  };
  const det = en(A, rc) * en(B, ra) - en(A, ra) * en(B, rc);
  const k1 = (Rc * en(B, ra) - Ra * en(B, rc)) / det;
  const k2 = (Ra * en(A, rc) - Rc * en(A, ra)) / det;
  const fn = zh => {
    const r = Math.max(zh - ref.antepie, 0);
    return p.antepie + k1 * en(A, r) + k2 * en(B, r);
  };
  fn.arco = p.antepie + Ra;
  return fn;
}

// Acabado de la cara de abajo: proporción lambda(s, d) = altura de abajo / altura de arriba, según la posición en
// el contorno (s = 0 punta del talón, por el lado externo hasta los dedos y de vuelta por el interno, pie izquierdo)
// y la distancia al borde d (fracción del ancho). 0 = base plana; cerca de 1 = la base sube casi hasta arriba.
// Se suaviza a lo largo del contorno y hacia adentro para que la cara de abajo no copie el ruido de la referencia.
export function prepararAcabado(datos, op = {}) {
  const { ns, nd, dMax } = datos, L = datos.lambda.map(f => Float64Array.from(f));
  const sd = op.suaveDistancia ?? 2.5, ss = op.suaveContorno ?? 3;
  for (let i = 0; i < ns; i++) L[i] = gauss(L[i], sd, false);
  for (let k = 0; k < nd; k++) {
    const col = new Float64Array(ns);
    for (let i = 0; i < ns; i++) col[i] = L[i][k];
    const s = gauss(col, ss, true);
    for (let i = 0; i < ns; i++) L[i][k] = s[i];
  }
  const fn = (s, d) => {
    if (d >= dMax) return 0;
    const a = (((s % 1) + 1) % 1) * ns, k = (Math.max(d, 0) / dMax) * (nd - 1);
    const i = Math.floor(a) % ns, i2 = (i + 1) % ns, ta = a - Math.floor(a), j = Math.min(Math.floor(k), nd - 2), tk = k - j;
    const f0 = L[i][j] + tk * (L[i][j + 1] - L[i][j]), f1 = L[i2][j] + tk * (L[i2][j + 1] - L[i2][j]);
    // se apaga del todo antes de dMax para que la base llegue plana sin escalón
    return (f0 + ta * (f1 - f0)) * (1 - suave((d / dMax - 0.8) / 0.2));
  };
  fn.dMax = dMax;
  return fn;
}

// Caja de un elemento (2026-11-14, como el "Editar 2D" de la biblioteca de LutraCAD): cuadro de nf × nc puntos sobre
// el elemento, en (u, v) (u = largo de la plantilla, v = ancho de la fila). c = { u0, u1, v0, v1, nf, nc, d } con
// d[j * nc + k] = [du, dv] cuánto se movió cada punto. El desplazamiento entre puntos se interpola suave (Catmull-Rom
// en las dos direcciones); fuera del cuadro sigue el del borde (así correr todo el cuadro corre el elemento).
export function desplazCajaElemento(c, u, v) {
  const fu = Math.min(Math.max((u - c.u0) / (c.u1 - c.u0), 0), 1) * (c.nf - 1), fv = Math.min(Math.max((v - c.v0) / (c.v1 - c.v0), 0), 1) * (c.nc - 1);
  const cr = t => { const t2 = t * t, t3 = t2 * t; return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]; };
  const j = Math.min(Math.floor(fu), c.nf - 2), k = Math.min(Math.floor(fv), c.nc - 2), wu = cr(fu - j), wv = cr(fv - k);
  let du = 0, dv = 0;
  for (let a = 0; a < 4; a++) {
    const jj = Math.min(Math.max(j - 1 + a, 0), c.nf - 1);
    for (let b = 0; b < 4; b++) {
      const kk = Math.min(Math.max(k - 1 + b, 0), c.nc - 1), w = wu[a] * wv[b], d = c.d[jj * c.nc + kk];
      du += w * d[0]; dv += w * d[1];
    }
  }
  return [du, dv];
}
// Caja de costado de un elemento (2026-11-14, como LutraCAD en la vista de costado): p = { u0, u1, f } con f = alto
// relativo (1 = igual) en puntos parejos a lo largo de [u0, u1]; entre puntos, Catmull-Rom; fuera, el del borde.
// Nunca negativo.
export function factorPerfil(p, u) {
  const n = p.f.length; if (n < 2) return p.f[0] ?? 1;
  const t = Math.min(Math.max((u - p.u0) / (p.u1 - p.u0), 0), 1) * (n - 1), j = Math.min(Math.floor(t), n - 2), s = t - j;
  const F = k => p.f[Math.min(Math.max(k, 0), n - 1)], s2 = s * s, s3 = s2 * s;
  const v = (-0.5 * s3 + s2 - 0.5 * s) * F(j - 1) + (1.5 * s3 - 2.5 * s2 + 1) * F(j) + (-1.5 * s3 + 2 * s2 + 0.5 * s) * F(j + 1) + (0.5 * s3 - 0.5 * s2) * F(j + 2);
  return Math.max(v, 0);
}
// punto de la forma original que la caja lleva a (u, v): se busca q con q + D(q) = (u, v), por aproximaciones
function desdeCaja(c, u, v) {
  let qu = u, qv = v;
  for (let it = 0; it < 12; it++) {
    const [du, dv] = desplazCajaElemento(c, qu, qv), nu = u - du, nv = v - dv;
    // mitad del paso: converge aunque la caja esté bastante deformada
    qu = 0.5 * qu + 0.5 * nu; qv = 0.5 * qv + 0.5 * nv;
  }
  return [qu, qv];
}

// Elemento (cuña, barra, oliva): devuelve la forma como fracción de 0 a 1 en cada punto (u, v), con u = 0 punta del
// talón .. 1 punta de los dedos y v = 0 borde externo .. 1 borde interno (pie izquierdo). Todas las transiciones
// son suaves, así el elemento se une con la plantilla sin escalón y no hay que suavizarlo después.
export function prepararElemento(def) {
  const L = def.largo, A = def.ancho;
  // curva en S de segundo orden: además de la pendiente, también la curvatura es cero en los dos extremos,
  // así el elemento nace y termina sin que se note dónde
  const s5 = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
  const lente = (u, a, b, meseta) => {
    const t = (u - a) / (b - a); if (t <= 0 || t >= 1) return 0;
    const r = (1 - meseta) / 2;
    return t < r ? s5(t / r) : t > 1 - r ? s5((1 - t) / r) : 1;
  };
  const rampa = (u, a, p, b) => (u <= a || u >= b ? 0 : u < p ? s5((u - a) / (p - a)) : s5((b - u) / (b - p)));
  // distancia relativa desde el borde donde la cuña es más alta (0 = en el borde, 1 = donde termina)
  const desdeBorde = v => (A.lado === 'interno' ? 1 - v : v) / A.hasta;
  // degradado de cuña: baja parejo (en línea recta) desde el borde y llega a cero sin quiebre; `finSuave` es la
  // parte final (fracción) donde la recta se redondea para llegar a cero
  const degradado = r => {
    if (r >= 1) return 0;
    const t = 1 - Math.max(r, 0), w = A.finSuave ?? 0.3;
    return (t >= w ? t - w / 2 : (t * t) / (2 * w)) / (1 - w / 2);
  };
  // Pieza con contorno propio (oliva): planta en forma de gota, ancha adelante y en punta hacia el talón.
  // t = 0 punta de atrás .. 1 frente; b = distancia al eje dividida por el ancho de la pieza (con signo).
  // Alto = perfil a lo largo (sube en línea casi recta desde atrás hasta el pico y cae redondeado al frente)
  // × perfil a lo ancho (bóveda casi circular). Medidas de la oliva de la biblioteca de LutraCAD (2026-11-11).
  const PZ = def.pieza;
  const kPlanta = PZ ? Math.log(0.5) / Math.log(PZ.anchoMax ?? 0.72) : 1;
  // Barra metatarsal (planta "campana", foto de Ernesto 2026-11-14, pad 7904): placa casi cuadrada con el borde de
  // atrás cóncavo, los costados casi rectos (un poco más angosta atrás) y adelante dos hombros con una cúpula al
  // medio que avanza hacia los dedos. Alto: sube desde atrás hasta `pico` y baja redondeado al frente; a lo ancho,
  // bóveda. Las esquinas las redondea el suavizado.
  const campana = (t, b) => {
    if (t <= 0 || t >= 1) return 0;
    const lado = 1 - (PZ.angosta ?? 0.07) * (1 - t), r = Math.abs(b) / 0.5 / lado;
    if (r >= 1) return 0;
    const hb = PZ.hombro ?? 0.78, tb = (PZ.concavo ?? 0.08) * (1 - r * r);
    const tf = hb + (1 - hb) * Math.exp(-((b / (PZ.cupula ?? 0.2)) ** 2));
    if (t <= tb || t >= tf) return 0;
    const s = (t - tb) / (tf - tb), tp = PZ.pico ?? 0.6;
    const largo = s < tp ? 1 - (1 - s / tp) ** (PZ.cola ?? 1.6) : 1 - ((s - tp) / (1 - tp)) ** (PZ.caida ?? 2.2);
    return largo * (1 - r ** (PZ.boveda ?? 3));
  };
  const pieza = (t, b) => {
    if (PZ.planta === 'campana') return campana(t, b);
    if (t <= 0 || t >= 1) return 0;
    const s = t ** kPlanta, medio = Math.sqrt(s * (1 - s));   // medio ancho, 0,5 en la parte más ancha
    const r = Math.abs(b) / medio; if (r >= 1) return 0;
    const tp = PZ.pico ?? 0.73;
    const largo = t < tp ? 1 - (1 - t / tp) ** (PZ.cola ?? 1.6) : 1 - ((t - tp) / (1 - tp)) ** (PZ.caida ?? 2.2);
    return largo * (1 - r ** (PZ.boveda ?? 3.5));
  };
  // pasa (u, v) a coordenadas de la pieza; `fila` = ancho de la plantilla en ese punto y `x` = posición de 0 a 1
  // medida en mm cuando se conoce la horma (con L y W en mm), o en fracciones si no
  const enPieza = (y, x, Lr, Wr) => {
    const g = ((PZ.giro ?? 0) * Math.PI) / 180, cy = (PZ.frente - PZ.largo / 2) * Lr;
    const dy = y - cy, dx = x, a = dy * Math.cos(g) + dx * Math.sin(g), b = -dy * Math.sin(g) + dx * Math.cos(g);
    return pieza(a / (PZ.largo * Lr) + 0.5, b / (PZ.ancho * Wr));
  };
  const forma = (u, v) => {
    if (PZ) return enPieza(u, v - PZ.centro, 1, 1);
    // Arco lateral (captura de LutraCAD de Ernesto, 2026-11-14): media luna pegada al borde del lado de la cuña.
    // A lo largo va de `desde` a `hasta`; lo que entra hacia el centro crece hasta `ancho.hasta` en el `pico` y se
    // afina a punta en los dos extremos (`punta`: más = más en punta). Alto: lo más alto en el borde y baja parejo
    // hacia adentro (degradado); a lo largo, más alto en el pico (`subida`).
    if (L?.tipo === 'arco') {
      const t = (u - L.desde) / (L.hasta - L.desde); if (t <= 0 || t >= 1) return 0;
      const p = L.pico ?? 0.5, s = t < p ? t / (2 * p) : 0.5 + (t - p) / (2 * (1 - p)), w = Math.sin(Math.PI * s);
      const alcance = A.hasta * w ** (L.punta ?? 0.7), dv = A.lado === 'interno' ? 1 - v : v;
      if (dv >= alcance) return 0;
      return degradado(dv / alcance) * w ** (L.subida ?? 0.5);
    }
    // Barra de borde a borde (28/12/2026, marcada por Ernesto sobre el dibujo): cruza todo el ancho. Adelante tiene la
    // cima al centro (`hasta`) y baja `bajaFrente` hacia los bordes; atrás es una curva suave (`desde`, `bajaAtras`).
    // Alto: sube desde atrás hasta `pico` y cae redondeado al frente, como la otra barra.
    if (L?.tipo === 'banda') {
      const c = Math.cos(Math.PI * Math.min(Math.max(v, 0), 1)) ** 2, ini = L.desde - (L.bajaAtras ?? 0) * (2 * v - 1) ** 2;
      const s = (u - ini) / (L.hasta - (L.bajaFrente ?? 0) * c - ini), tp = L.pico ?? 0.6; if (s <= 0 || s >= 1) return 0;
      return s < tp ? 1 - (1 - s / tp) ** (L.cola ?? 1.6) : 1 - ((s - tp) / (1 - tp)) ** (L.caida ?? 2.2);
    }
    let fa = 0, fl = 0;
    if (A.tipo === 'cuna') fa = A.perfil === 'degradado' ? degradado(desdeBorde(v)) : (() => { const r = desdeBorde(v); return r >= 1 ? 0 : 1 - s5(r); })();
    else if (A.tipo === 'plano') fa = A.borde > 0 ? s5(v / A.borde) * s5((1 - v) / A.borde) : 1;
    else if (A.tipo === 'domo') {
      // más ancha adelante (en el pico) y angosta hacia atrás, como una gota
      const t = Math.min(Math.max((u - L.desde) / (L.pico - L.desde), 0), 1), w = A.medioCola + (A.medio - A.medioCola) * t;
      const d = Math.abs(v - A.centro) / w;
      fa = d >= 1 ? 0 : 1 - s5(d);
    }
    if (fa === 0) return 0;
    if (L.tipo === 'lente') fl = lente(u, L.desde, L.hasta, L.meseta ?? 0.2);
    else if (L.tipo === 'rampa') fl = rampa(u, L.desde, L.pico, L.hasta);
    else if (L.tipo === 'frente') {
      // sube en rampa detrás de una línea curva y sigue pareja hasta la punta de los dedos; la línea empieza
      // más atrás junto al borde de la cuña y se adelanta hacia el centro
      const ini = L.desde + (L.diagonal ?? 0) * Math.min(desdeBorde(v), 1) ** 3;
      fl = u <= ini ? 0 : u >= ini + L.rampa ? 1 : s5((u - ini) / L.rampa);
    }
    else if (L.tipo === 'talon') {
      // pareja desde la punta del talón; el frente baja en rampa y es más largo junto al borde de la cuña
      // Cuña externa (Ernesto, 2026-12-28, línea roja sobre la vista de costado): la cuña se apagaba del 31 al 41 % del
      // largo y la copa seguía bajando hasta el 55 %; eran dos bajadas seguidas y el borde de afuera hacía una hondonada.
      // Junto al borde la cuña baja a la par de la copa (del 27 al 60 %); hacia adentro termina donde antes.
      const r = Math.min(Math.max(desdeBorde(v), 0), 1), par = A.lado === 'externo' && !def.absorbeArco ? 1 - r : 0;
      const fin = L.hasta - (L.diagonal ?? 0) * r + 0.19 * par, ramp = L.rampa + 0.23 * par;
      fl = u >= fin ? 0 : u <= fin - ramp ? 1 : s5((fin - u) / ramp);
    }
    let total = fa * fl;
    // puente: una franja angosta por el mismo borde que lleva la cuña hacia atrás hasta unirse con la copa,
    // para que el borde suba parejo desde la cuña hasta el talón en vez de bajar entre los dos
    const P = def.puente;
    if (P) {
      const r = ((A.lado === 'interno' ? 1 - v : v)) / P.ancho;
      if (r < 1) {
        const fu = u <= P.desde || u >= P.hasta ? 0
          : Math.min(s5((u - P.desde) / P.rampa), s5((P.hasta - u) / (P.salida ?? 0.05)));
        total = Math.max(total, (A.perfil === 'degradado' ? degradado(r) : 1 - s5(r)) * fu);
      }
    }
    return total;
  };
  // Versión difuminada para una horma: la forma se pasa a una grilla, se suaviza con una gaussiana de
  // `suavizado` mm (5 por defecto) y se vuelve a llevar a su altura máxima. El relieve queda orgánico: sin
  // aristas en el contorno del elemento y con la cima redondeada. Se calcula una vez por horma.
  const cache = new WeakMap();
  forma.para = h => {
    if (cache.has(h)) return cache.get(h);
    const NU = 300, NV = 120, sigma = def.suavizado ?? 5, G = [];
    // la pieza se mide en mm de la horma: así no se estira con el ancho de cada fila. Su eje es recto, a la
    // altura del centro de la pieza
    let xEje = 0;
    if (PZ) { const [a, b] = h.borde((PZ.frente - PZ.largo / 2) * h.largo); xEje = a + PZ.centro * (b - a); }
    const valor = (u0, v0) => {
      // caja (forma editada con los puntos del cuadro, como LutraCAD): se busca de qué punto de la forma original
      // viene (u0, v0) y se lee ahí
      const [u, v] = def.caja ? desdeCaja(def.caja, u0, v0) : [u0, v0];
      // perfil de alto (caja de costado): cuánto más alto o bajo es el elemento a lo largo
      const fp = def.perfil ? factorPerfil(def.perfil, u0) : 1;
      if (!PZ) return forma(u, v) * fp;
      const y = u * h.largo, [a, b] = h.borde(Math.min(Math.max(y, 0.1 * h.largo), 0.9 * h.largo));
      return enPieza(y, a + v * (b - a) - xEje, h.largo, h.ancho) * fp;
    };
    let max0 = 0;
    for (let i = 0; i < NU; i++) {
      const fila = new Float64Array(NV);
      for (let j = 0; j < NV; j++) { fila[j] = valor(i / (NU - 1), j / (NV - 1)); max0 = Math.max(max0, fila[j]); }
      G.push(fila);
    }
    // el ancho de la plantilla cambia a lo largo; se usa el del antepié como referencia para pasar mm a celdas
    const su = (sigma / h.largo) * (NU - 1), sv = (sigma / (h.ancho * 0.85)) * (NV - 1);
    for (let i = 0; i < NU; i++) G[i] = gauss(G[i], sv, false);
    for (let j = 0; j < NV; j++) {
      const col = new Float64Array(NU);
      for (let i = 0; i < NU; i++) col[i] = G[i][j];
      const s = gauss(col, su, false);
      for (let i = 0; i < NU; i++) G[i][j] = s[i];
    }
    let max1 = 0, sw = 0, su0 = 0, sv0 = 0;
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const v = G[i][j]; max1 = Math.max(max1, v);
      // centro del elemento (promedio pesado por su altura): ahí se gira y se agranda
      sw += v; su0 += v * i / (NU - 1); sv0 += v * j / (NV - 1);
    }
    const k = max1 > 0 ? max0 / max1 : 0;
    const f = (u, v) => {
      const a = Math.min(Math.max(u, 0), 1) * (NU - 1), b = Math.min(Math.max(v, 0), 1) * (NV - 1);
      const i = Math.min(Math.floor(a), NU - 2), j = Math.min(Math.floor(b), NV - 2), ta = a - i, tb = b - j;
      const f0 = G[i][j] + tb * (G[i][j + 1] - G[i][j]), f1 = G[i + 1][j] + tb * (G[i + 1][j + 1] - G[i + 1][j]);
      return (f0 + ta * (f1 - f0)) * k;
    };
    f.centro = sw > 0 ? [su0 / sw, sv0 / sw] : [0.5, 0.5];
    cache.set(h, f);
    return f;
  };
  // relleno: el elemento no se suma encima de la plantilla; la sube hasta su nivel (espesor del antepié + su
  // altura) solo donde está más baja. Donde la plantilla ya es más alta (copa, arco) no la toca.
  forma.relleno = !!def.relleno;
  // absorbeArco (cuña interna de retropié, 2026-11-25, Ernesto: "siempre el elemento tenía una bajada al llegar al
  // arco"): donde la plantilla ya sube hacia el arco, la cuña no se suma encima de esa subida; la cara de arriba queda
  // en lo más alto entre la plantilla y (lo más bajo que tuvo hacia atrás + la cuña). Así el borde interno pasa del
  // talón al arco subiendo parejo, sin joroba ni bajada
  forma.absorbeArco = !!def.absorbeArco;
  // llenar (cuñas de retropié, Ernesto 2026-11-24, dibujado sobre el corte: "algo así debería llenar la cuña"): en
  // cada corte, del borde de la cuña (con su altura) hasta donde termina, la cara de arriba sigue una curva llena
  // y suave; se rellena lo que está debajo (la curva de la copa entre la pared y el piso del talón)
  // `llenar` puede ser true o { hasta (fracción del ancho donde llega al piso), curva (exponente: 1 = recta, más =
  // más cóncava) }; por defecto llega donde termina la cuña con curva 1,6
  // contorno (2026-11-24, Ernesto: "me refiero a la forma, antes era así"): todo lo que suma la cuña queda dentro de
  // una diagonal limpia, del `contorno.atras` del ancho (en la punta del talón, medido desde el borde de la cuña)
  // hasta el borde en `contorno.largo` del largo, con `contorno.suave` de borde difuminado
  forma.llenar = def.llenar && A?.tipo === 'cuna'
    ? { lado: A.lado, hasta: def.llenar.hasta ?? A.hasta, curva: def.llenar.curva ?? 1.6,
        atras: def.llenar.contorno?.atras ?? 0.6, largo: def.llenar.contorno?.largo ?? 0.42, suave: def.llenar.contorno?.suave ?? 0.4 } : null;
  // pieza con forma propia (oliva): al moverla no se adapta al ancho de la plantilla, se corre entera en mm
  // (Ernesto, 2026-11-13). Las cuñas y la barra sí siguen el borde: para eso están.
  forma.rigida = !!PZ;
  // descarga (Ernesto, 2026-11-16): la misma forma, pero hunde la cara de arriba en vez de subirla; `altura` es la
  // profundidad. Nunca deja la plantilla más fina que p.espesorDescarga (1 mm por defecto) sobre la cara de abajo.
  forma.descarga = !!def.descarga;
  return forma;
}

// Borde de afuera de la plantilla fila por fila (descarga de apófisis, 19/12). ext = 1 si afuera es +X (pie derecho), -1 si
// es -X. Devuelve y => { x: dónde está el borde (ya por ext), alto: altura del borde, adentro: lo más bajo de esa fila }.
export function bordeExterno(x, y, z, nr, ext) {
  const P = 3; let y0 = Infinity, y1 = -Infinity;
  for (const v of y) { if (v < y0) y0 = v; if (v > y1) y1 = v; }
  const n = Math.max(2, Math.ceil((y1 - y0) / P) + 1), X = new Array(n).fill(-Infinity), A = new Array(n).fill(0), B = new Array(n).fill(Infinity);
  for (let q = 0; q < y.length; q++) {
    const i = Math.round((y[q] - y0) / P); if (z[q] < B[i]) B[i] = z[q];
    if (q % nr === 0 && ext * x[q] > X[i]) { X[i] = ext * x[q]; A[i] = z[q]; }
  }
  for (let i = 1; i < n; i++) { if (X[i] === -Infinity) { X[i] = X[i - 1]; A[i] = A[i - 1]; } if (B[i] === Infinity) B[i] = B[i - 1]; }
  const liso = V => V.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) { s += V[k]; c++; } return s / c; });
  const Al = liso(A), Bl = liso(B);
  return Y => {
    const u = Math.min(Math.max((Y - y0) / P, 0), n - 1), i = Math.min(Math.floor(u), n - 2), t = u - i, en = V => V[i] + (V[i + 1] - V[i]) * t;
    return { x: en(X), alto: en(Al), adentro: en(Bl) };
  };
}

// Genera la malla de la plantilla. p = { largo, ancho?, antepie, copa, arco?, lado: 'izq' | 'der', acabado?, canto?,
// elementos?: [{ forma, altura }], lados?, arcos?, anillos? }. Los elementos suben la cara de arriba; la de abajo
// no cambia. Sin `ancho`, el ancho crece en proporción al largo. La horma es de pie izquierdo;
// 'der' la espeja. Con `acabado` (de prepararAcabado) la cara de abajo sube cerca del borde y deja un canto de al
// menos `canto` mm (1,2 por defecto) de espesor; sin acabado, la base es plana.
export function generar(h, p) {
  // con zonas dibujadas (2026-11-22) la malla lleva más anillos: a lo ancho, en el medio de la plantilla, los anillos
  // quedan a ~1,8 mm y la pared de una descarga angosta salía en escalones (foto de Ernesto)
  const ny = p.lados ?? 300, na = p.arcos ?? 72, nr = p.anillos ?? (['olas', 'yy'].includes(p.tresCuartos?.textura) && p.tresCuartos.nervaduras && p.tresCuartos.forma === 'cascaron' ? 150 : p.zonas?.length ? 80 : p.tresCuartos?.nervaduras && p.tresCuartos?.forma === 'cascaron' ? 110 : 44), canto = p.canto ?? 1.2;
  const sL = p.largo / h.largo, sW = p.ancho ? p.ancho / h.ancho : sL, W = h.ancho * sW;
  const L = h.largo, C = h.cont;
  // por capas si la horma las trae (todas las de la biblioteca); curvaAlturas queda para hormas sin capas
  // Arco pedido más bajo que la copa, o casi igual (2026-12-21, Ernesto: copa 14 con arco 13, "sale así"): la horma se
  // quedaba sin capa de arco y el borde interno caía de la copa al antepié en unos 20 mm. Se parte de la horma con el
  // arco apenas más alto que la copa y formaArco lleva la loma al alto pedido: la misma curva, que ahí baja en vez de
  // subir. La copa, la cima y el largo de la bajada quedan donde siempre.
  let fc = h.partes && h.ref.capas ? alturasPorCapas(h.ref, p) : null, arcoBajo = null;
  if (fc && p.formaArco !== 'horma' && p.arco != null && p.arco < p.copa + 1.2) {
    for (let mas = 1.2; mas <= 7; mas += 0.8) {
      const g = alturasPorCapas(h.ref, { ...p, arco: p.copa + mas });
      if (g.arcoMin == null) { fc = g; arcoBajo = true; break; }
    }
  }
  const f = fc ?? curvaAlturas(h.ref, p);
  const alturaEn = (px, py) => {
    const yH = correrArco(py);
    if (!fc) return f(h.altura(px, py, yH));
    const [c, a, v] = h.partes(px, py, yH); return fc(c, a, yH / L, v);
  };
  // Plantilla 3/4 (Ernesto, 2026-12-10, como el diseño 3/4 de LutraCAD): termina antes de los dedos, detrás de las
  // cabezas de los metatarsianos. p.tresCuartos = { externo, interno } = dónde termina cada lado (fracción del largo de
  // la talla, desde el talón: el corte va en diagonal, más largo del lado interno), mezcla (mm del "frente delgado":
  // en ese tramo la cara de arriba baja en curva hasta `grosor` mm en el corte; 0 = punta cortada en seco). Todo lo
  // demás (talón, copa, arco, elementos) se calcula igual que en la plantilla completa: solo se recorta adelante.
  const lim = (v, a, b, d) => Math.min(Math.max(Number.isFinite(v) ? v : d, a), b);
  const tc = p.tresCuartos ? {
    externo: lim(p.tresCuartos.externo, 0.5, 0.85, 0.63), interno: lim(p.tresCuartos.interno, 0.5, 0.88, 0.7),
    mezcla: lim(p.tresCuartos.mezcla, 0, 50, 30), grosor: lim(p.tresCuartos.grosor, 0.5, 3, 0.9),
    // forma (2026-12-10, Ernesto con la 3/4 de LutraCAD): 'llena' = la de siempre (base plana o curva); 'cascaron' =
    // espesor parejo (`espesor` mm, medido perpendicular a la cara de arriba): la cara de abajo copia la de arriba y
    // debajo del arco y de la copa queda hueco, como el polipropileno o la poliamida
    forma: p.tresCuartos.forma === 'cascaron' ? 'cascaron' : 'llena', espesor: lim(p.tresCuartos.espesor, 1, 6, 2),
    // corte (2026-12-10, con las 3/4 de PA11 que se hacían antes): 'diagonal' = como LutraCAD (esquinas, apenas
    // abombado); 'redondeado' = una curva abombada hacia adelante con esquinas anchas, como las de PA11
    corte: p.tresCuartos.corte === 'redondeado' ? 'redondeado' : 'diagonal',
    // nervaduras (2026-12-10, como las 3/4 de PA11): solo con cascarón. Ranuras por debajo, de lado a lado, cada
    // `paso` mm: el espesor va de `nervadura` a `ranura` mm; la cara de arriba no cambia
    nervaduras: p.tresCuartos.forma === 'cascaron' && !!p.tresCuartos.nervaduras,
    // qué lleva en esa zona (30/12, motor/texturas.js); sin nombre = las nervaduras de siempre
    textura: Object.hasOwn(TEXTURAS, p.tresCuartos.textura) ? p.tresCuartos.textura : 'nervaduras',
    // talón plano (2026-12-30, Ernesto con la Motion real): solo con cascarón; debajo del talón apoya plana en el piso
    talonPlano: p.tresCuartos.forma === 'cascaron' && !!p.tresCuartos.talonPlano,
    paso: lim(p.tresCuartos.paso, 3, 12, 5.5), nervadura: lim(p.tresCuartos.nervadura, 1, 8, 3.2), ranura: lim(p.tresCuartos.ranura, 0.8, 4, 1.5) } : null;
  if (tc) Object.assign(tc, tc.corte === 'redondeado' ? { radioExterno: 22, radioInterno: 16, curva: 0.14 }
    // esquinas como en LutraCAD: la externa bien redondeada, la interna con un radio chico; el corte apenas abombado
    : { radioExterno: 15, radioInterno: 8, curva: 0.03 });
  // la espina va de A (centro del talón) a B (centro de la punta); los lados se cortan en las mismas alturas Y.
  // En la 3/4 la espina termina detrás del corte (antes de donde empieza la esquina redondeada más atrasada).
  const yA = 0.11 * L, centro = y => { const [a, b] = h.borde(y); return (a + b) / 2; };
  const yB = tc ? Math.min(0.9 * L, Math.min(tc.externo, tc.interno) * L - (Math.max(tc.radioExterno, tc.radioInterno) + 8) / sL) : 0.9 * L;
  const ys = Array.from({ length: ny }, (_, j) => yA + ((yB - yA) * j) / (ny - 1));
  const A = [centro(yA), yA], B = [centro(yB), yB];
  // puntos del contorno (cx, cy) con su punto de espina (ex, ey), en orden: lado externo, punta, lado interno, talón
  const cx = [], cy = [], ex = [], ey = [];
  const pone = (x, y, sx, sy) => { cx.push(x); cy.push(y); ex.push(sx); ey.push(sy); };
  const arco = (desde, hasta, ini, fin, S) => {
    const px = [ini[0]], py = [ini[1]];
    for (let i = desde; i !== hasta; i = (i + 1) % C.n) { px.push(C.x[i]); py.push(C.y[i]); }
    px.push(fin[0]); py.push(fin[1]);
    const r = repartir(px, py, na + 2, false);
    for (let i = 1; i <= na; i++) pone(r.x[i], r.y[i], S[0], S[1]);
  };
  // índices del contorno donde cruza yA e yB
  let lA = 0; while (C.y[lA] < yA) lA++;
  let lB = lA; while (C.y[lB] <= yB) lB++;
  let mB = C.iD; while (C.y[mB] > yB) mB++;
  let mA = mB; while (mA < C.n && C.y[mA] >= yA) mA++;
  for (let j = 0; j < ny; j++) pone(h.borde(ys[j])[0], ys[j], centro(ys[j]), ys[j]);
  // corte 3/4 en mm (sin espejar), para el frente delgado: del comienzo de la esquina externa al final de la interna
  let corte = null, nFrente = na;
  if (tc) corte = frente34(); else arco(lB, mB, [h.borde(yB)[0], yB], [h.borde(yB)[1], yB], B);
  for (let j = ny - 1; j >= 0; j--) pone(h.borde(ys[j])[1], ys[j], centro(ys[j]), ys[j]);
  arco(mA % C.n, lA, [h.borde(yA)[1], yA], [h.borde(yA)[0], yA], A);
  const ns = cx.length;
  // Frente de la 3/4: borde externo hasta el corte, el corte en diagonal (apenas abombado hacia adelante) y el borde
  // interno de vuelta; las dos esquinas redondeadas. Se arma en mm y se reparte parejo como la punta de siempre.
  function frente34() {
    const P = [], nS = 30, yE = tc.externo * L, yI = tc.interno * L;
    for (let s = 0; s <= nS; s++) { const yy = yB + ((yE - yB) * s) / nS; P.push([h.borde(yy)[0] * sW, yy * sL]); }
    const cE = P.length - 1, PE = P[cE], PI = [h.borde(yI)[1] * sW, yI * sL];
    const dx = PI[0] - PE[0], dy = PI[1] - PE[1], lc = Math.hypot(dx, dy) || 1, nx = -dy / lc, nyv = dx / lc, sag = tc.curva * lc;
    for (let s = 1; s < 40; s++) { const t = s / 40, b = 4 * t * (1 - t) * sag; P.push([PE[0] + dx * t + nx * b, PE[1] + dy * t + nyv * b]); }
    const cI = P.length;
    for (let s = 0; s <= nS; s++) { const yy = yI + ((yB - yI) * s) / nS; P.push([h.borde(yy)[1] * sW, yy * sL]); }
    // esquina redondeada: desde r mm antes hasta r mm después de la esquina, una curva que toca los dos tramos
    const redondear = (Q, c, r) => {
      const hasta = dir => {
        let acc = 0, i = c;
        for (;;) {
          const j = i + dir; if (j < 0 || j >= Q.length) return [i, Q[i]];
          const l = Math.hypot(Q[j][0] - Q[i][0], Q[j][1] - Q[i][1]);
          if (acc + l >= r) { const f = (r - acc) / (l || 1); return [j, [Q[i][0] + f * (Q[j][0] - Q[i][0]), Q[i][1] + f * (Q[j][1] - Q[i][1])]]; }
          acc += l; i = j;
        }
      };
      const [ia, a] = hasta(-1), [ib, b] = hasta(1), k = Q[c], curva = [];
      for (let s = 0; s <= 16; s++) { const t = s / 16, u = 1 - t; curva.push([u * u * a[0] + 2 * u * t * k[0] + t * t * b[0], u * u * a[1] + 2 * u * t * k[1] + t * t * b[1]]); }
      return { Q: [...Q.slice(0, ia + 1), ...curva, ...Q.slice(ib)], desde: ia + 1, fin: ia + curva.length };
    };
    const rI = redondear(P, cI, tc.radioInterno), rE = redondear(rI.Q, cE, tc.radioExterno);
    const Q = rE.Q, corrido = Q.length - rI.Q.length;
    // el frente de la 3/4 es más largo y tiene dos esquinas: lleva el triple de puntos que la punta de siempre
    const nf = 3 * na, r = repartir(Q.map(q => q[0] / sW), Q.map(q => q[1] / sL), nf + 2, false);
    for (let i = 1; i <= nf; i++) pone(r.x[i], r.y[i], B[0], B[1]);
    nFrente = nf;
    return Q.slice(rE.desde, rI.fin + corrido + 1);
  }
  // posición en el contorno (0 = punta del talón, hacia el lado externo), para el acabado
  const ac = new Float64Array(ns + 1);
  for (let i = 0; i < ns; i++) ac[i + 1] = ac[i] + Math.hypot((cx[(i + 1) % ns] - cx[i]) * sW, (cy[(i + 1) % ns] - cy[i]) * sL);
  let iT = 0; for (let i = 1; i < ns; i++) if (cy[i] < cy[iT]) iT = i;
  let sFrac = i => (((ac[i] - ac[iT]) / ac[ns]) % 1 + 1) % 1;
  // En la 3/4 el acabado (base curva de resina) se lee como en la plantilla completa: cada punto del borde toma la
  // posición del punto más cercano del contorno entero; en el corte (que no está en el contorno entero) se reparte
  // parejo entre las dos esquinas. Si no, con el contorno más corto la base curva quedaba corrida hacia el talón.
  if (tc && p.acabado) {
    const F = [];   // contorno entero, en el mismo orden (externo, punta, interno, talón), en mm
    for (let j = 0; j < ny; j++) { const yy = 0.11 * L + ((0.9 * L - 0.11 * L) * j) / (ny - 1); F.push([h.borde(yy)[0] * sW, yy * sL]); }
    let f1 = lA; while (C.y[f1] <= 0.9 * L) f1++;
    let f2 = C.iD; while (C.y[f2] > 0.9 * L) f2++;
    for (let i = f1; i !== f2; i = (i + 1) % C.n) F.push([C.x[i] * sW, C.y[i] * sL]);
    for (let j = ny - 1; j >= 0; j--) { const yy = 0.11 * L + ((0.9 * L - 0.11 * L) * j) / (ny - 1); F.push([h.borde(yy)[1] * sW, yy * sL]); }
    let f3 = f2; while (f3 < C.n && C.y[f3] >= 0.11 * L) f3++;
    for (let i = f3 % C.n; i !== lA; i = (i + 1) % C.n) F.push([C.x[i] * sW, C.y[i] * sL]);
    const nF = F.length, aF = new Float64Array(nF + 1);
    for (let i = 0; i < nF; i++) aF[i + 1] = aF[i] + Math.hypot(F[(i + 1) % nF][0] - F[i][0], F[(i + 1) % nF][1] - F[i][1]);
    let jT = 0; for (let i = 1; i < nF; i++) if (F[i][1] < F[jT][1]) jT = i;
    const sF = new Float64Array(ns), lejos = new Uint8Array(ns);
    for (let i = 0; i < ns; i++) {
      const X = cx[i] * sW, Y = cy[i] * sL; let best = Infinity, bs = 0;
      for (let j = 0; j < nF; j++) {
        const a = F[j], b = F[(j + 1) % nF], ux = b[0] - a[0], uy = b[1] - a[1], l2 = ux * ux + uy * uy || 1;
        const t = Math.min(Math.max(((X - a[0]) * ux + (Y - a[1]) * uy) / l2, 0), 1), d2 = (X - a[0] - t * ux) ** 2 + (Y - a[1] - t * uy) ** 2;
        if (d2 < best) { best = d2; bs = aF[j] + t * (aF[j + 1] - aF[j]); }
      }
      sF[i] = (((bs - aF[jT]) / aF[nF]) % 1 + 1) % 1; lejos[i] = best > 1;
    }
    // en el corte: parejo entre el último punto sobre el borde externo y el primero sobre el interno
    let i0 = ny; while (i0 < ny + nFrente && !lejos[i0]) i0++;
    let i1 = ny + nFrente - 1; while (i1 > i0 && !lejos[i1]) i1--;
    if (i0 <= i1) {
      const a = i0 - 1, b = i1 + 1, sa = sF[a], sb = sF[b];
      for (let i = i0; i <= i1; i++) sF[i] = sa + ((ac[i] - ac[a]) / (ac[b] - ac[a] || 1)) * (sb - sa);
    }
    sFrac = i => sF[i];
  }

  // Ubicación del arco (p.arcoPos, fracción del largo desde el talón): el relieve de la horma entre el 15 % y el
  // 65 % del largo se estira o se encoge para que su punto más alto quede donde se pide. Fuera de ese tramo
  // (copa del talón y antepié) no cambia. Curva de Hermite monótona: sin quiebres ni pliegues.
  const correrArco = (() => {
    const N = h.ref.arcoPos ?? 0.4;
    const herm = (t, y0, y1, v0, v1, m0, m1) => {
      const d = y1 - y0, u = (t - y0) / d, u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * d * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * d * m1;
    };
    // ubicación pedida (p.arcoPos): la cima va a T; el comienzo (15 %) y el final (65 %) quedan donde estaban
    let T = N, ubicar = t => t, cambia = false;
    if (p.arcoPos != null && Math.abs(p.arcoPos - N) >= 1e-4) {
      cambia = true;
      const a = 0.15, b = 0.65; T = Math.min(Math.max(p.arcoPos, 0.28), 0.52);
      const s1 = (N - a) / (T - a), s2 = (b - N) / (b - T), mT = 2 / (1 / s1 + 1 / s2);
      ubicar = t => (t <= a || t >= b ? t : t < T ? herm(t, a, T, a, N, 1, mT) : herm(t, T, b, N, b, mT, 1));
    }
    // "Mover ápice" como LutraCAD (2026-11-17; 2026-11-19, Ernesto: también el comienzo del arco, "a la par"): el arco
    // entero, desde su comienzo (12 % del largo antes de la cima) hasta la cima, se corre p.moverApice mm hacia los
    // dedos sin cambiar su forma. Atrás, entre la copa del talón (12 %) y el comienzo del arco, se estira o se encoge;
    // adelante, entre la cima y el 65 %, también. La copa y el antepié no cambian. Pendiente 1 en todos los nudos y
    // tramos con pendiente media entre 0,5 y 2: monótona, sin pliegues.
    let correr = t => t, dAp = 0;
    const d0 = (p.moverApice ?? 0) / (p.largo || L);
    if (Math.abs(d0) > 1e-5) {
      cambia = true;
      const a = 0.12, b = 0.65, S = Math.max(T - 0.12, a + 0.02);
      const d = dAp = Math.min(Math.max(d0, -0.5 * (S - a)), Math.min(S - a, 0.6 * (b - T)));
      // de la plantilla nueva (t) a la de antes: nudos (a, a), (S + d, S), (T + d, T), (b, b)
      correr = t => (t <= a || t >= b ? t : t < S + d ? herm(t, a, S + d, a, S, 1, 1) : t <= T + d ? t - d : herm(t, T + d, b, T, b, 1, 1));
    }
    // formaArco usa `correr` y `d` para medir la loma como era antes de mover el ápice y correrla entera
    const fn = cambia ? y => L * ubicar(correr(y / L)) : y => y;
    fn.correr = correr; fn.d = dAp;
    return fn;
  })();
  const espejo = p.lado === 'der';
  // Ancho del talón propio (Ernesto, 2026-11-16): p.escalaTalon agranda o achica a lo ancho solo el talón, alrededor
  // del centro de cada fila; del 22 % al 50 % del largo pasa suave a 1 (el antepié no cambia).
  const kT = p.escalaTalon && Math.abs(p.escalaTalon - 1) > 1e-4 ? p.escalaTalon : 1;
  const anchoX = kT === 1 ? px => px : (px, py) => {
    const c = centro(Math.min(Math.max(py, yA), yB)), w = 1 - suave((py / L - 0.22) / 0.28);
    return c + (px - c) * (1 + (kT - 1) * w);
  };
  const x = new Float32Array(ns * nr), y = new Float32Array(ns * nr), z = new Float32Array(ns * nr), zb = new Float32Array(ns * nr);
  // cada elemento en su versión difuminada para esta horma
  // mover = [adelante, hacia interno] en mm: corre el elemento sobre la plantilla sin cambiar su forma.
  // giro = grados (positivo: el frente del elemento va hacia el lado interno); escala = [largo, ancho] (1 = igual).
  // Giro y escala son alrededor del centro del elemento.
  // (u, v) de cada punto, para el suavizado de las cuñas que llenan (paso 3b); solo si hay alguna
  const uvFila = (p.elementos ?? []).some(e => e.forma?.llenar) ? new Float32Array(ns * nr * 2) : null;
  const he = new Float32Array(ns * nr), elementos = (p.elementos ?? []).map(e => {
    const forma = e.forma.para ? e.forma.para(h) : e.forma, g = ((e.giro ?? 0) * Math.PI) / 180;
    const sl = Math.max(e.escala?.[0] ?? 1, 0.2), sa = Math.max(e.escala?.[1] ?? 1, 0.2), centro = forma.centro ?? [0.5, 0.5];
    const r = { altura: e.altura, relleno: !!e.forma.relleno, absorbe: !!e.forma.absorbeArco, descarga: !!e.forma.descarga, llenar: e.forma.llenar ?? null, forma, du: (e.mover?.[0] ?? 0) / p.largo, dmm: e.mover?.[1] ?? 0,
                transf: g !== 0 || sl !== 1 || sa !== 1, cg: Math.cos(g), sg: Math.sin(g), sl, sa, centro,
                rigida: !!e.forma.rigida, aporte: new Float32Array(ns * nr),
                // forma completa (sin lo que se metió en el arco), para pintarla en el 3D
                dibujo: e.forma.absorbeArco ? new Float32Array(ns * nr) : null,
                // caja del elemento en el diseño (2026-11-19): de qué punto (u, v) del elemento viene cada punto de la malla
                uv: e.conUV ? new Float32Array(ns * nr * 2) : null };
    if (r.rigida) {
      // centro del elemento en su lugar de la biblioteca (mm de esta plantilla) y adonde se corrió
      const [a, b] = h.borde(Math.min(Math.max(centro[0] * L, 0.1 * L), 0.9 * L));
      r.yh0 = centro[0] * p.largo; r.xh0 = (a + centro[1] * (b - a)) * sW;
      r.yc = r.yh0 + (e.mover?.[0] ?? 0); r.xc = r.xh0 + (e.mover?.[1] ?? 0);
    }
    return r;
  });
  // sube de 0 a la diferencia sin quiebre (en ±1 mm alrededor de cero)
  const rampaSuave = (d, k = 1) => (d <= -k ? 0 : d >= k ? d : ((d + k) * (d + k)) / (4 * k));
  // contorno de una cuña que llena: 1 dentro de la diagonal, 0 fuera, con el borde difuminado (dv = distancia
  // relativa desde el borde de la cuña, u = fracción del largo)
  const dentroContorno = (L2, u, dv) => {
    const lim = L2.atras * Math.max(0, 1 - u / L2.largo), t = Math.min(Math.max((dv - lim) / L2.suave + 0.5, 0), 1);
    return 1 - t * t * t * (t * (6 * t - 15) + 10);
  };
  const rk = Array.from({ length: nr }, (_, k) => (k / (nr - 1)) ** 1.7);
  const d0 = (p.radioCanto ?? 2) / W;
  // Margen para pulir a los costados (Ernesto, 2026-11-19): p.margenLados mm de más a cada lado del antepié (interno y
  // externo). Nada hasta el 50 % del largo, entero desde el 65 % hasta la punta. Se abre alrededor del centro de cada
  // fila (el medio no se mueve, el borde sale esos mm); en la punta se usa el ancho de la fila del 90 %.
  // p.margenTalon (2026-11-19): lo mismo en el retropié, a cada costado (entero hasta el 25 %, nada desde el 40 %) y
  // atrás (paso 4). En el talón se usa el ancho de la fila del 10 %.
  const mL = p.margenLados > 0 ? p.margenLados : 0, mT = p.margenTalon > 0 ? p.margenTalon : 0;
  const abreLados = !mL && !mT ? null : (px, py, xa) => {
    // 2026-11-19 (Ernesto: "se ve raro"): antes cada margen se apagaba antes del arco y el borde se angostaba ahí. Ahora
    // es una banda seguida: la del retropié hasta el 35 %, pasa suave a la del antepié entre el 35 % y el 65 %
    const w = suave((py / L - 0.35) / 0.3), m = mT * (1 - w) + mL * w; if (!m) return xa;
    const yc = Math.min(Math.max(py, yA), yB), c = centro(yc), [a, b] = h.borde(Math.min(Math.max(py, 0.1 * L), 0.9 * L)), medio = Math.max((b - a) / 2, 1);
    return c + (xa - c) * (1 + m / (medio * sW));
  };
  // 1) cara de arriba de la horma
  // contorno sin el margen para pulir (anillo k = 0), para pintar el margen en el 3D (Ernesto, 2026-11-22)
  const sinMargen = [];
  for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) {
    const px = cx[i] + rk[k] * (ex[i] - cx[i]), py = cy[i] + rk[k] * (ey[i] - cy[i]), q = i * nr + k;
    let xa = anchoX(px, py);
    if (k === 0) sinMargen.push([(espejo ? -xa : xa) * sW, py * sL]);
    if (abreLados) xa = abreLados(px, py, xa);
    x[q] = (espejo ? -xa : xa) * sW; y[q] = py * sL; z[q] = alturaEn(px, py);
  }
  // 1b) Forma del arco, REGLA de Ernesto (2026-12-04, eligió la "propuesta 2" entre imágenes): en toda horma y muestra
  // el arco es una loma redonda y pareja. Antes copiaba la horma: en Chimpunes y Crocs subía desde el talón casi en
  // línea recta y bajaba curvo ("un lado más alto que otro"). Ahora el borde interno sube desde la copa y baja al
  // antepié con la misma curva (coseno), sin rampa ni pozo. La cima queda donde estaba y con su alto (el arco solo se
  // mueve con Mover ápice, la línea de corte o la altura); cada fila se corrige más hacia el lado interno, sin tocar
  // el lado externo. p.largoArco (1 = como la horma) abre o cierra la loma. p.formaArco = 'horma' = como antes (solo
  // para comparar en las pruebas). Va antes del contacto total, de la línea de corte editada y del arco medial.
  // arcoEn(px, py, z0): lo que formaArco le hace a la altura z0 de la horma en ese punto (null = no cambió nada).
  // Los elementos que miran la subida del arco (cuña interna, absorbeArco) leen la loma nueva con alturaArriba, no
  // la horma cruda (2026-12-05, Ernesto: con la cuña interna el arco salía con escalón y ondas).
  let arcoEn = null;
  const alturaArriba = (px, py) => { const z0 = alturaEn(px, py); return arcoEn ? arcoEn(px, py, z0) : z0; };
  let cimaArco = null;   // dónde quedó la cima de la loma (fracción del largo)
  if (p.formaArco !== 'horma') formaArco();
  // Puntos rojos del editor de hormas (Ernesto, 2026-12-23: "corrígelo"): cuánto sube o baja el borde interno en cada
  // tramo, h.ref.bordeInterno = [[fila de la horma, factor sobre el antepié], …]. Va DESPUÉS de formaArco y solo del
  // lado interno. Antes iba en el relieve de la horma: formaArco volvía a dibujar la loma y el reescalado que lleva la
  // cima a su alto subía el borde externo (hasta 3,7 mm). Se mide en la fila de la horma (correrArco), así acompaña a
  // la cima si se corre. En la cima el factor es 1 y nada pasa del alto de la cima.
  if (h.ref.bordeInterno) {
    const fB = curvaPuntos(h.ref.bordeInterno); let tope = p.antepie;
    for (let q = 0; q < ns * nr; q++) tope = Math.max(tope, z[q]);
    const mover = (px, py, z0) => {
      const [xi, xd] = h.borde(Math.min(Math.max(py, 0.02 * L), 0.98 * L));
      const v = xd > xi ? Math.min(Math.max((px - xi) / (xd - xi), 0), 1) : 0.5;
      // en la punta del talón los dos lados se juntan: ahí no se toca
      const w = suave((v - 0.3) / 0.6) * suave(py / L / 0.08); if (!w || z0 <= p.antepie) return z0;
      const sube = (z0 - p.antepie) * (fB(correrArco(py) / L) - 1) * w, hay = tope - z0;
      if (sube <= 0) return z0 + sube;
      // al subir se acerca al alto de la cima sin pasarlo: desde la mitad de lo que falta, cada vez menos (cortarlo en
      // seco dejaba un pliegue)
      if (hay < 1e-6) return z0;
      const s = sube / hay; return z0 + hay * (s <= 0.5 ? s : 1 - 0.5 * Math.exp(1 - 2 * s));
    };
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) {
      const q = i * nr + k; z[q] = mover(cx[i] + rk[k] * (ex[i] - cx[i]), cy[i] + rk[k] * (ey[i] - cy[i]), z[q]);
    }
    const loma = arcoEn; arcoEn = (px, py, z0) => mover(px, py, loma ? loma(px, py, z0) : z0);
  }
  function formaArco() {
    // bq = posición de cada punto en tramos, con decimales: el ajuste se interpola entre tramos (2026-12-05: redondeado
    // al tramo más cercano dejaba escalones de fila a fila donde el ajuste cambia rápido, p. ej. con Mover ápice −10)
    const NB = 400, M = new Float64Array(NB).fill(-Infinity), vq = new Float32Array(ns * nr), bq = new Float32Array(ns * nr);
    const enTramo = py => Math.min(NB - 1, Math.max(0, (py / L) * (NB - 1)));
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) {
      const px = cx[i] + rk[k] * (ex[i] - cx[i]), py = cy[i] + rk[k] * (ey[i] - cy[i]), q = i * nr + k;
      const [xi, xd] = h.borde(Math.min(Math.max(py, 0.02 * L), 0.98 * L));
      const v = xd > xi ? Math.min(Math.max((px - xi) / (xd - xi), 0), 1) : 0.5, bf = enTramo(py), b = Math.round(bf);
      vq[q] = v; bq[q] = bf; if (v > 0.6) M[b] = Math.max(M[b], z[q]);
    }
    for (let b = 1; b < NB; b++) if (!Number.isFinite(M[b])) M[b] = M[b - 1];
    for (let b = NB - 2; b >= 0; b--) if (!Number.isFinite(M[b])) M[b] = M[b + 1];
    const U = b => b / (NB - 1), B = u => Math.round(u * (NB - 1));
    let bA = B(0.2); for (let b = B(0.2); b <= B(0.6); b++) if (M[b] > M[bA]) bA = b;
    let ua = U(bA), Za = M[bA];
    let Zc = 0, nz = 0; for (let b = B(0.08); b <= B(0.14); b++) { Zc += M[b]; nz++; } Zc /= nz;
    if (arcoBajo != null) {
      // la cima, casi al ras de la copa, se busca con un arco más alto (la misma horma): así no se corre
      const alta = alturasPorCapas(h.ref, { ...p, arco: p.copa + 7 }); let mx = -Infinity;
      for (let b = B(0.2); b <= B(0.6); b++) {
        const py = U(b) * L, [xi, xd] = h.borde(py), yH = correrArco(py);
        for (const v of [0.7, 0.8, 0.9, 0.96]) { const [c, a, w] = h.partes(xi + v * (xd - xi), py, yH), k = alta(c, a, yH / L, w); if (k > mx) { mx = k; bA = b; } }
      }
      ua = arcoBajo = U(bA); Za = Math.max(p.arco, p.antepie);
    }
    // sin arco por encima de la copa no hay campana que dibujar
    else if (Za < Zc + 1) return;
    cimaArco = ua;
    let Zf = Infinity; for (let b = bA; b <= B(0.85); b++) Zf = Math.min(Zf, M[b]);
    // largo de la bajada (2026-12-04, Ernesto: "se ve ajustado"): la curva pasa por la mitad de la altura donde la
    // horma ya pasaba, así la bajada queda tan larga como hoy. p.largoArco (1 = la de la horma) la abre o la cierra.
    let bH = bA; while (bH < B(0.9) && M[bH] - Zf > 0.5 * (M[bA] - Zf)) bH++;
    const kL = Math.min(Math.max(p.largoArco ?? 1, 0.6), 1.6);
    // Mover ápice corre la loma ENTERA, con la misma forma (2026-12-05, Ernesto: "cuando muevo el ápice quisiera que
    // se mueva el arco pero siguiendo la regla de la forma de arco; siento que se deforma"). Antes la bajada no podía
    // pasar del 65 % y con 10 mm se acortaba ~11 mm (más empinada que la subida). Ahora los largos de la subida y de la
    // bajada se miden en la horma sin correr (la cima en ua0 y la mitad de la bajada vuelta atrás con correrArco.correr)
    // y la loma se pone en la cima corrida: el antepié plano empieza los mismos mm más adelante; la copa no cambia.
    const ua0 = ua - (correrArco.d ?? 0), atras = correrArco.correr ?? (t => t);
    // la bajada no pasa del 65 % del largo (sin correr); abriendo el arco, del 75 %; corrida, del 85 %
    const nat = Math.max(2 * (atras(U(bH)) - ua0), 0.12), wf0 = Math.min(nat, 0.65 - ua0);
    const wf = Math.min(kL > 1 ? Math.min(wf0 * kL, 0.75 - ua0) : wf0 * kL, 0.85 - ua);
    const bell = d => (d >= 1 ? 0 : (1 + Math.cos(Math.PI * d)) / 2);
    // la subida usa la misma curva desde el 12 % del largo (antes no: es la copa del talón). Probado 2026-12-04:
    // empezarla en el 18 % dejaba un hombro en Chimpunes y Crocs (la horma ya viene subiendo desde el talón). Por eso
    // medidas() mide la copa del lado interno solo hasta el 12 %. (Se probó también una campana entera medida desde el
    // antepié: dejaba un pozo detrás; Ernesto no la eligió.) Con el ápice hacia el talón la subida se acorta para no
    // meterse en la copa: nunca empieza antes del 12 % (2026-12-05: con −10 mm empezaba al 10,6 % y tomaba la altura
    // de un punto bajo de la copa; hundía el talón con un pliegue de 7°).
    const wr = Math.max(Math.min(Math.min(nat, 0.65 - ua0) * kL, ua0 - 0.12, ua - 0.12), 0.06);
    // Fuera de la loma (las colas de la subida y de la bajada) con Mover ápice el borde también se corre entero
    // (2026-12-05, Ernesto: con valor negativo "debería retroceder con la parte que se eleva, el degradado"): base(b) es
    // el borde como era sin mover el ápice, corrido dAp. Antes quedaba la horma estirada o apretada por correrArco y
    // la cola de la bajada seguía terminando en el mismo lugar. La copa del talón (antes del 12 %) no cambia; si el
    // ápice va hacia los dedos, entre el 12 % y el 12 % + dAp sigue la altura de la copa.
    const dAp = correrArco.d ?? 0, tb = Float64Array.from({ length: NB }, (_, b) => atras(U(b)));
    const M0 = x => {   // borde sin mover el ápice en la fracción x (M en el punto que correrArco lleva a x)
      let lo = 0, hi = NB - 1;
      if (x <= tb[0]) return M[0]; if (x >= tb[hi]) return M[hi];
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tb[m] <= x) lo = m; else hi = m; }
      return M[lo] + ((x - tb[lo]) / (tb[hi] - tb[lo] || 1)) * (M[hi] - M[lo]);
    };
    // (con el ápice hacia el talón el corrimiento entra suave desde el 12 %: de golpe dejaba un escalón en la copa)
    const corrido = u => dAp > 0 ? Math.max(u - dAp, 0.12) : u - dAp * suave((u - 0.12) / Math.max(0.08, -3 * dAp));
    const base = Float64Array.from({ length: NB }, (_, b) => !dAp || U(b) <= 0.12 ? M[b] : M0(Math.min(corrido(U(b)), 1)));
    // cada lado termina en la altura que el borde ya tiene ahí: sin escalón en las puntas
    const Ze = base[Math.min(B(ua + wf), NB - 1)], Zs = base[Math.max(B(ua - wr), 0)];
    const dz = new Float64Array(NB);
    for (let b = 0; b < NB; b++) {
      const u = U(b);
      const T = u >= ua ? (u <= ua + wf ? Ze + (Za - Ze) * bell((u - ua) / wf) : base[b])
        : (u >= ua - wr ? Zs + (Za - Zs) * bell((ua - u) / wr) : base[b]);
      // en las puntas la curva entra suave (en Chimpunes y Crocs el borde ya viene subiendo desde el talón: un cambio
      // seco dejaba un quiebre donde empieza la curva)
      const ent = u < ua ? suave((u - (ua - wr)) / (0.35 * wr)) : suave((ua + wf - u) / (0.35 * wf));
      dz[b] = base[b] - M[b] + (T - base[b]) * ent;
    }
    const dzs = gauss(dz, 3, false), Ms = gauss(M, 3, false);
    // donde baja, cada punto baja en proporción a lo que está sobre el antepié comparado con el borde (2026-12-05: con
    // Mover ápice −10 el centro, más bajo que el borde, bajaba los mismos mm, tocaba el piso y quedaba un pliegue de 7°)
    const entre = (a, f) => { const i = Math.min(Math.floor(f), NB - 2), t = f - i; return a[i] + t * (a[i + 1] - a[i]); };
    const ajustar = (z0, bf, w) => {
      let d = entre(dzs, bf) * w;
      if (d < 0) { const sobre = entre(Ms, bf) - p.antepie; if (sobre > 0.5) d *= Math.min(Math.max((z0 - p.antepie) / sobre, 0), 1); }
      return Math.max(z0 + d, Math.min(z0, p.antepie));
    };
    for (let q = 0; q < ns * nr; q++) {
      const w = suave((vq[q] - 0.3) / 0.6); if (!w) continue;
      z[q] = ajustar(z[q], bq[q], w);
    }
    arcoEn = (px, py, z0) => {
      const [xi, xd] = h.borde(Math.min(Math.max(py, 0.02 * L), 0.98 * L));
      const v = xd > xi ? Math.min(Math.max((px - xi) / (xd - xi), 0), 1) : 0.5, w = suave((v - 0.3) / 0.6);
      if (!w) return z0;
      return ajustar(z0, enTramo(py), w);
    };
  }
  // 2) contacto total en el arco: la cara de arriba copia la planta del pie del escaneo
  // Con Mover ápice la planta del pie se corre igual que la loma (2026-12-11, reportes R-20261210-1641 y -1643 de
  // Ernesto): antes el contacto (soloSubir) rellenaba hasta el arco del pie donde estaba, y en un pie con el arco más
  // alto que la plantilla el ápice casi no se movía (pie der, −15: cima 5 mm atrás en vez de 15, meseta y
  // bajada 20 mm más adelante). corrY lleva cada punto de la plantilla nueva al de antes de mover el ápice.
  if (p.contacto?.altura && p.contacto.pct > 0) {
    const Lc = p.largo || L, corrY = correrArco.d ? yy => Lc * correrArco.correr(yy / Lc) : null;
    aplicarContacto(x, y, z, corrY ? { ...p.contacto, corrY } : p.contacto, p.largo, p.antepie);
  }
  // 2b) altura del borde editada en la vista de costado (Editar línea de corte, como LutraCAD; 2026-11-13).
  // p.alturaBorde = { interno, externo }: mm que sube (o baja) el borde de ese lado, muestreado parejo a lo largo
  // (fracción del largo desde el talón). Sube del todo en el borde y se apaga suave hasta el 40 % del ancho, así la
  // cara de arriba acompaña sin escalón. Nunca baja del espesor del antepié.
  let dzBorde = null;   // lo que subió o bajó cada punto: el frente delgado de la 3/4 no lo rebaja (paso 6)
  if (p.alturaBorde?.interno || p.alturaBorde?.externo) {
    dzBorde = new Float32Array(ns * nr);
    const ab = p.alturaBorde, perf = (arr, u) => {
      if (!arr?.length) return 0;
      const n = arr.length - 1, t = Math.min(Math.max(u, 0), 1) * n, i = Math.min(Math.floor(t), n - 1), fr = t - i;
      return arr[i] + fr * (arr[i + 1] - arr[i]);
    };
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) {
      const px = cx[i] + rk[k] * (ex[i] - cx[i]), py = cy[i] + rk[k] * (ey[i] - cy[i]), q = i * nr + k, u = py / L;
      const [xi, xd] = h.borde(Math.min(Math.max(py, 0.06 * L), 0.94 * L));
      const v = xd > xi ? Math.min(Math.max((px - xi) / (xd - xi), 0), 1) : 0.5;
      // en la horma el lado interno es el de x alta (en el pie derecho se espeja después)
      const dz = perf(ab.interno, u) * suave((v - 0.4) / 0.6) + perf(ab.externo, u) * suave((0.6 - v) / 0.6);
      if (dz) { const z0 = z[q]; z[q] = Math.max(z0 + dz, Math.min(z0, p.antepie)); dzBorde[q] = z[q] - z0; }
    }
  }
  // 2c) "Corrección del arco medial" como LutraCAD (medida en sus vistas de costado, 2026-11-17): suma p.arcoMedial mm
  // en la cima del arco con una campana pareja a lo largo (sigma 12 % del largo: va del ~10 % al ~59 %) y solo hacia el
  // lado interno. No reescala nada: talón, copa y antepié quedan igual. Negativo baja (nunca del espesor del antepié).
  if (p.arcoMedial) {
    const ap = Math.min(Math.max((p.arcoPos ?? h.ref.arcoPos ?? 0.4) + (p.moverApice ?? 0) / (p.largo || L), 0.2), 0.6), sg = 0.12;
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) {
      const px = cx[i] + rk[k] * (ex[i] - cx[i]), py = cy[i] + rk[k] * (ey[i] - cy[i]), q = i * nr + k, u = py / L;
      const [xi, xd] = h.borde(Math.min(Math.max(py, 0.06 * L), 0.94 * L));
      const v = xd > xi ? Math.min(Math.max((px - xi) / (xd - xi), 0), 1) : 0.5;
      const dz = p.arcoMedial * Math.exp(-((u - ap) ** 2) / (2 * sg * sg)) * suave((v - 0.3) / 0.6);
      if (dz) z[q] = Math.max(z[q] + dz, Math.min(z[q], p.antepie));
    }
  }
  // 2d) Alza (Ernesto, 2026-11-19): p.alza mm que sube toda la cara de arriba (talón, copa y arco juntos, sin cambiar
  // su forma). En EVA la base queda plana; en resina la base curva acompaña y el canto sigue fino.
  // p.alzaTipo 'talon' (talonera: entera hasta la cima del arco y baja suave a 0 en el 60 %, antes de las cabezas
  // de los metatarsianos) o 'completa' (pareja del talón a la punta).
  const alza = p.alza > 0 ? p.alza : 0;
  // 2026-12-29: empieza a bajar después de la cima del arco (antes, en el 30 %, la corría de 4 a 9 mm hacia el talón)
  let iniAlza = 0.3;
  if (alza && p.alzaTipo !== 'completa') { let m = 0; for (let q = 0; q < z.length; q++) { const u = cy[Math.floor(q / nr)] + rk[q % nr] * (ey[Math.floor(q / nr)] - cy[Math.floor(q / nr)]); if (u > 0.25 * L && u < 0.45 * L && z[q] > m) { m = z[q]; iniAlza = Math.min(Math.max(u / L + 0.005, 0.3), 0.45); } } }
  const finAlza = Math.max(0.6, iniAlza + 0.2);
  const alzaEn = !alza ? () => 0 : p.alzaTipo === 'completa' ? () => alza : u => alza * (1 - suave((u - iniAlza) / (finAlza - iniAlza)));
  // 3) cara de abajo y elementos
  // subeCuna[q] = cuánto sube la cuña de antepié (relleno) en ese punto; se usa después del bucle (3a2)
  let subeCuna = null;
  for (let i = 0; i < ns; i++) {
    const s = sFrac(i);
    // donde la base sube (copa y arco), en los últimos mm la cara de abajo llega hasta el canto: queda un borde
    // fino y redondeado en vez de una pared vertical alta. Donde la base es plana (antepié) no se toca.
    const peso = p.acabado ? suave(p.acabado(s, 0.004) / 0.3) : 0;
    for (let k = 0; k < nr; k++) {
      const px = cx[i] + rk[k] * (ex[i] - cx[i]), py = cy[i] + rk[k] * (ey[i] - cy[i]), q = i * nr + k;
      // el alza sube la cara de arriba antes de calcular la de abajo: en resina la base curva la sigue hasta el canto
      // fino (2026-11-19: calculada sin el alza quedaba una pared recta del alto del alza con una línea en el borde);
      // en EVA la base sigue plana
      const dzA = alzaEn(py / L);
      if (dzA) z[q] += dzA;
      if (p.acabado && k < nr - 1) {
        const d = Math.hypot((px - cx[i]) * sW, (py - cy[i]) * sL) / W;
        let lam = p.acabado(s, d);
        if (d < d0) lam += peso * (1 - lam) * (1 - d / d0) ** 2;
        // mínimo redondeado entre la base curva y el tope que deja el canto: sin arista donde se cruzan,
        // y nunca más fino que el canto
        const a = lam * z[q], b = z[q] - canto, r = 0.35;
        zb[q] = Math.max(0, -r * Math.log(Math.exp(-(a - b) / r) + 1) + b);
      }
      // elementos: se suman arriba después de calcular la base, así la cara de abajo no cambia
      if (elementos.length) {
        // en las puntas el ancho se va a cero y el lado se vuelve inestable: ahí el lado se mide con el ancho
        // de la fila más cercana que todavía es ancha (10 % del largo desde cada punta)
        const [xi, xd] = h.borde(Math.min(Math.max(py, 0.1 * L), 0.9 * L)), u = py / L;
        const v = xd > xi ? Math.min(Math.max((px - xi) / (xd - xi), 0), 1) : 0.5, anchoFila = Math.max((xd - xi) * sW, 1);
        let suma = 0, relleno = 0, hunde = 0;
        for (const e of elementos) if (e.altura) {
          let uu = u - e.du, vv = v - e.dmm / anchoFila;
          if (e.rigida) {
            // en mm desde el centro corrido, se gira y agranda, y se lee en su lugar de la biblioteca: la forma no
            // cambia aunque la plantilla sea más angosta o más ancha donde se la puso
            let dY = py * sL - e.yc, dX = px * sW - e.xc;
            if (e.transf) { const a = (dY * e.cg + dX * e.sg) / e.sl, b = (-dY * e.sg + dX * e.cg) / e.sa; dY = a; dX = b; }
            uu = (e.yh0 + dY) / p.largo;
            const [hi, hd] = h.borde(Math.min(Math.max(uu * L, 0.1 * L), 0.9 * L));
            vv = hd > hi ? ((e.xh0 + dX) / sW - hi) / (hd - hi) : 0.5;
          } else if (e.transf) {
            // del punto de la plantilla al punto del elemento sin girar ni agrandar (en mm, alrededor del centro)
            const dY = (uu - e.centro[0]) * p.largo, dX = (vv - e.centro[1]) * anchoFila;
            uu = e.centro[0] + (dY * e.cg + dX * e.sg) / e.sl / p.largo;
            vv = e.centro[1] + (-dY * e.sg + dX * e.cg) / e.sa / anchoFila;
          }
          let a = e.altura * e.forma(uu, vv);
          // llenar: del borde de la cuña (cara de arriba sin elementos + la altura de la cuña) hasta donde termina, la
          // cara de arriba sigue una curva llena; lo que la plantilla queda debajo se rellena, con el peso a lo largo
          // de la cuña. 2026-11-24 (Ernesto: "que se vea más natural, no una línea" y, dibujado, hasta dónde llega):
          // antes era una recta; ahora es (1 − t)^curva con el final redondeado hasta quedar horizontal sobre el piso.
          // Las cuñas de retropié usan alcance 0,72 y curva 0,95 (calcado del trazo de Ernesto sobre el corte).
          if (e.llenar && !e.rigida) {
            const L2 = e.llenar, ext = L2.lado !== 'interno', dv = ext ? vv : 1 - vv, t = dv / L2.hasta;
            if (t > 0 && t < 1) {
              const vBorde = ext ? 0.03 : 0.97, vFin = ext ? L2.hasta : 1 - L2.hasta, corr = e.dmm / anchoFila;
              // solo en el talón: entero hasta el 12 % del largo y se apaga parejo hasta el 38 % (más adelante empieza
              // el arco interno); el paso es largo para que no quede un bulto donde termina
              const w = Math.min(Math.max((uu - 0.12) / 0.26, 0), 1), aLo = 1 - w * w * w * (w * (6 * w - 15) + 10);
              const peso = Math.min(1, 1.1 * e.forma(uu, vBorde)) * aLo;
              if (peso > 0.01) {
                const xEn = vp => xi + Math.min(Math.max(vp + corr, 0), 1) * (xd - xi);
                const zA = alturaEn(xEn(vBorde), py) + dzA + e.altura * peso, zB = alturaEn(xEn(vFin), py) + dzA;
                // final redondeado: en el último 45 % la curva se aplana hasta quedar horizontal sobre el piso (con
                // curva cerca de 1 llegaba con pendiente y dejaba un quiebre)
                const tf = Math.max(0, (t - 0.55) / 0.45), fin = 1 - tf * tf * tf * (tf * (6 * tf - 15) + 10);
                const f = (1 - t) ** L2.curva * fin;
                // entra suave (0 mientras la recta va por debajo y sin quiebre al empezar): ni donde la recta cruza la
                // pared ni donde se junta con la cuña queda arista
                const r0 = (d, k) => (d <= 0 ? 0 : d >= k ? d - k / 2 : (d * d) / (2 * k));
                // (6 mm de transición entre el relleno y la capa de la cuña: con menos quedaban pliegues de 14–16°)
                const rel = peso * r0(zB + (zA - zB) * f - z[q], 1.2);
                a += r0(rel - a, 6);
              }
            }
          }
          if (e.llenar && !e.rigida) a *= dentroContorno(e.llenar, uu, e.llenar.lado === 'interno' ? 1 - vv : vv);
          if (e.absorbe) e.dibujo[q] = a;
          if (e.absorbe && a > 0.01) {
            // cuánto subió la plantilla en este punto sobre lo más bajo que tuvo antes (hacia el talón, a la misma
            // fracción del ancho) y cuánto sube en total hasta la cima del arco. 2026-12-05 (Ernesto: con la cuña
            // interna el arco salía con escalón y ondas): la cuña ya no se descuenta entera (quedaba plana hasta que
            // el arco la alcanzaba y ahí un quiebre), se apaga en proporción a lo que subió: la loma empieza en la
            // copa + la cuña y llega a la misma cima con la misma curva, solo más baja de alto. Si el arco sube menos
            // que la cuña queda como antes (lo más alto entre la plantilla y la cuña). Se mide sobre la loma nueva
            // (alturaArriba), no sobre la horma cruda.
            const z0 = alturaArriba(px, py);
            let zMin = z0, zAtras = z0, zTope = z0;
            // (el ancho de cada fila se mide igual que `v`: con la fila del 10 % en la punta del talón)
            const zEn = yy => { const [ai, ad] = h.borde(Math.min(Math.max(yy, 0.1 * L), 0.9 * L)); return alturaArriba(ai + v * (ad - ai), yy); };
            for (let s = 0; s < 18; s++) {
              const yy = 0.1 * L + (py - 0.1 * L) * (s / 18);
              if (yy >= py) break;
              const zz = zEn(yy); zMin = Math.min(zMin, zz); zAtras = Math.max(zAtras, zz);
            }
            for (let s = 1; s <= 18 && py < 0.65 * L; s++) zTope = Math.max(zTope, zEn(py + (0.65 * L - py) * (s / 18)));
            const sube = zAtras - zMin, total = Math.max(zTope - zMin, a);
            a *= Math.max(0, 1 - sube / total);
          }
          e.aporte[q] = a;
          if (e.uv) { e.uv[2 * q] = uu; e.uv[2 * q + 1] = vv; }
          if (e.descarga) hunde += a; else if (e.relleno) relleno += a; else suma += a;
        }
        // la zona de suavizado es como mucho la altura del relleno: así en el antepié plano sube exactamente su
        // altura y en el contorno del elemento arranca en cero, sin escalón. 2026-12-28 (Ernesto: en la impresa se veía
        // una línea donde la loma del costado del mediopié se juntaba con la cuña de antepié): hasta 3 mm de alto en vez
        // de 1, así la unión es una curva larga (~20 mm en vez de ~8) y no un quiebre
        const subeRelleno = relleno > 0 ? rampaSuave(p.antepie + dzA + relleno - z[q], Math.min(3, relleno)) : 0;
        suma += subeRelleno;
        let zt = z[q] + suma;
        // descargas: bajan la cara de arriba; el piso (cara de abajo + espesor mínimo) se toca con un mínimo suave,
        // sin arista. Donde la plantilla ya es más fina que ese piso, no baja.
        if (hunde > 0) {
          const piso = Math.min(zt, zb[q] + (p.espesorDescarga ?? 1)), obj = zt - hunde, r = 0.25;
          zt = obj >= piso + 4 * r ? obj : piso + r * Math.log(1 + Math.exp((obj - piso) / r));
          zt = Math.max(zt, piso);
        }
        he[q] = zt - z[q]; z[q] = zt;
        // en resina (base curva) el elemento que llega al borde subía solo la cara de arriba: el canto fino quedaba
        // como una pared del alto de la cuña con una raya donde terminaba la base (Ernesto, 2026-12-02, cuña interna
        // de retropié). En los últimos 6 mm hacia el borde la cara de abajo sube con el elemento, así el canto sigue
        // fino y redondeado como sin elemento; más adentro la base no cambia y la cuña conserva toda su altura.
        // Las cuñas de antepié (relleno) no: en la impresa la cara de abajo seguía a la cuña hacia el borde y de costado
        // la cuña salía curva, como una loma; van rectas, con la base plana como en EVA (Ernesto, 2026-12-28)
        const subeBorde = he[q] - subeRelleno;
        if (p.acabado && subeRelleno > 0 && k < nr - 1) (subeCuna ??= new Float32Array(ns * nr))[q] = subeRelleno;
        if (p.acabado && k < nr - 1 && subeBorde > 0) {
          // (cx, cy) es el borde y (ex, ey) la espina: rk = 0 en el borde
          const dist = rk[k] * Math.hypot((ex[i] - cx[i]) * sW, (ey[i] - cy[i]) * sL), f = 1 - suave(dist / 6);
          if (f > 0) {
            const a2 = zb[q] + f * subeBorde, b2 = z[q] - canto, r = 0.35;
            zb[q] = Math.max(zb[q], -r * Math.log(Math.exp(-(a2 - b2) / r) + 1) + b2);
          }
        }
        if (uvFila) { uvFila[2 * q] = u; uvFila[2 * q + 1] = v; }
      }
    }
  }
  // 3a2) Unión de la cuña de antepié con la base curva (Ernesto, 2026-12-28, segunda captura). Con la base plana bajo la
  // cuña, en el mediopié la pared del costado pasaba de 1,2 mm (base curva) a 5 mm (cuña) y su borde de abajo subía en
  // diagonal del piso al canto: se veía como una línea. Ahora, mientras la cuña va subiendo, la cara de abajo la acompaña
  // en los últimos 6 mm del borde (el canto sigue fino, como con las demás cuñas); recién donde la cuña llega a su altura
  // la pared crece, de a poco, y en el antepié plano la cuña sigue recta con la base plana. El peso de cada fila sale de
  // cuánto subió ya la cuña en su borde (hasta el 60 % de su altura acompaña entera; al 100 %, nada), suavizado a lo largo del
  // contorno (gaussiana de 15 mm); después del 80 % del largo nunca acompaña (la punta queda recta).
  if (subeCuna) {
    let tope = 0;
    const enBorde = new Float32Array(ns);
    for (let i = 0; i < ns; i++) {
      const largo = Math.hypot((ex[i] - cx[i]) * sW, (ey[i] - cy[i]) * sL);
      for (let k = 0; k < nr - 1 && rk[k] * largo < 6; k++) enBorde[i] = Math.max(enBorde[i], subeCuna[i * nr + k]);
      tope = Math.max(tope, enBorde[i]);
    }
    const PX = i => cx[i] * sW, PY = i => cy[i] * sL, sigma = 15, peso0 = new Float32Array(ns), pesoF = new Float32Array(ns);
    for (let i = 0; i < ns; i++) {
      const avance = tope > 0 ? enBorde[i] / tope : 1;
      peso0[i] = enBorde[i] > 0 ? (1 - suave((avance - 0.6) / 0.4)) * (1 - suave((cy[i] / L - 0.65) / 0.15)) : 0;
    }
    for (let i = 0; i < ns; i++) {
      let suma = peso0[i], w0 = 1;
      for (const paso of [1, -1]) {
        let d = 0;
        for (let n = 1; n < ns / 2; n++) {
          const a = (i + paso * (n - 1) + ns) % ns, b = (i + paso * n + ns) % ns;
          d += Math.hypot(PX(b) - PX(a), PY(b) - PY(a));
          if (d > 3 * sigma) break;
          const w = Math.exp(-(d * d) / (2 * sigma * sigma)); suma += w * peso0[b]; w0 += w;
        }
      }
      pesoF[i] = suma / w0;
    }
    for (let i = 0; i < ns; i++) {
      if (pesoF[i] < 1e-3) continue;
      const largo = Math.hypot((ex[i] - cx[i]) * sW, (ey[i] - cy[i]) * sL);
      for (let k = 0; k < nr - 1; k++) {
        const q = i * nr + k, f = 1 - suave((rk[k] * largo) / 6);
        if (f <= 0) break;
        if (!(subeCuna[q] > 0)) continue;
        const a2 = zb[q] + f * pesoF[i] * subeCuna[q], b2 = z[q] - canto, r = 0.35;
        zb[q] = Math.max(zb[q], -r * Math.log(Math.exp(-(a2 - b2) / r) + 1) + b2);
      }
    }
  }
  // 3b) Cuñas que llenan (2026-11-24, Ernesto: "más orgánico, como en las imágenes", dibujado a lo ancho y a lo
  // largo): después del relleno, del lado de la cuña y en el talón, la cara de arriba se lleva hacia una versión
  // suavizada de sí misma (gaussiana de 6 mm) donde esa versión queda más alta. Así los rincones entre la pared y el
  // piso quedan redondeados en todas las direcciones (también de la pared de atrás del talón hacia el arco), sin
  // levantar el centro del talón ni bajar la pared.
  const llenadores = elementos.filter(e => e.llenar && e.altura && !e.rigida);
  if (llenadores.length && uvFila) {
    const s5 = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));
    const celda = 1.5, sig = 6;   // (probado 9 y 12 mm: más pliegues, 18–23°)
    let gx0 = Infinity, gx1 = -Infinity, gy1 = 0;
    for (let q = 0; q < z.length; q++) if (uvFila[2 * q] < 0.6) { gx0 = Math.min(gx0, x[q]); gx1 = Math.max(gx1, x[q]); gy1 = Math.max(gy1, y[q]); }
    const GX = Math.ceil((gx1 - gx0) / celda) + 1, GY = Math.ceil(gy1 / celda) + 1, S = new Float64Array(GX * GY), N = new Float64Array(GX * GY);
    for (let q = 0; q < z.length; q++) if (uvFila[2 * q] < 0.6) {
      const i = Math.round((x[q] - gx0) / celda), j = Math.round(Math.max(y[q], 0) / celda); if (j >= GY) continue;
      S[j * GX + i] += z[q]; N[j * GX + i]++;
    }
    // gaussiana separable que ignora las celdas vacías (fuera de la plantilla)
    const r = Math.ceil((2.5 * sig) / celda), w = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-0.5 * (((k - r) * celda) / sig) ** 2));
    const G = new Float64Array(GX * GY).fill(NaN); for (let k = 0; k < G.length; k++) if (N[k]) G[k] = S[k] / N[k];
    const pasada = (A, dx, dy) => { const B = new Float64Array(GX * GY).fill(NaN);
      for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { if (isNaN(G[j * GX + i])) continue; let s = 0, n = 0;
        for (let k = -r; k <= r; k++) { const ii = i + k * dx, jj = j + k * dy; if (ii < 0 || jj < 0 || ii >= GX || jj >= GY) continue; const val = A[jj * GX + ii]; if (isNaN(val)) continue; s += w[k + r] * val; n += w[k + r]; }
        B[j * GX + i] = n ? s / n : NaN; }
      return B; };
    const Bz = pasada(pasada(G, 1, 0), 0, 1);
    const leerB = (X, Y) => { const fi = (X - gx0) / celda, fj = Math.max(Y, 0) / celda, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
      let s = 0, n = 0; for (const [di, dj, pw] of [[0, 0, (1 - a) * (1 - b)], [1, 0, a * (1 - b)], [0, 1, (1 - a) * b], [1, 1, a * b]]) { const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= GX || jj >= GY) continue; const val = Bz[jj * GX + ii]; if (isNaN(val)) continue; s += pw * val; n += pw; }
      return n > 0.01 ? s / n : NaN; };
    for (let q = 0; q < z.length; q++) {
      const u = uvFila[2 * q], v = uvFila[2 * q + 1]; if (u >= 0.6) continue;
      let wMax = 0, quien = null;
      for (const e of llenadores) {
        const dv = e.llenar.lado === 'interno' ? 1 - v : v, ws = (1 - s5((dv - 0.5) / 0.3)) * (1 - s5((u - 0.12) / 0.26)) * dentroContorno(e.llenar, u, dv);
        if (ws > wMax) { wMax = ws; quien = e; }
      }
      if (wMax < 1e-3) continue;
      const B = leerB(x[q], y[q]); if (!(B > z[q])) continue;
      const d = B - z[q], add = wMax * (d < 0.5 ? (d * d) : d - 0.25);   // entra suave desde 0
      z[q] += add; he[q] += add; quien.aporte[q] += add;
    }
  }
  // 4) Margen para pulir (Ernesto, 2026-11-19): p.margenPunta mm de más en la punta, para pulir al armar (muestras en
  // EVA o impresas). Solo se alarga la punta: hasta el 75 % del largo nada se mueve (talón, arco, metatarsianos y sus
  // elementos quedan donde estaban); del 75 % al 95 % se estira suave y la punta entera se corre esos mm sin cambiar su
  // forma. El relieve no cambia (la punta es plana).
  // (en la 3/4 no hay punta: no se alarga)
  const mP = p.margenPunta > 0 && !tc ? p.margenPunta : 0;
  if (mP) for (let q = 0; q < y.length; q++) { const t = y[q] / p.largo; if (t > 0.75) y[q] += mP * suave((t - 0.75) / 0.2); }
  // atrás del talón (p.margenTalon): la punta del talón se corre esos mm hacia atrás sin cambiar su forma (queda en
  // Y negativo); del 3 % al 23 % se estira suave y desde ahí nada se mueve
  if (mT) for (let q = 0; q < y.length; q++) { const t = y[q] / p.largo; if (t < 0.23) y[q] -= mT * (1 - suave((t - 0.03) / 0.2)); }
  // 5) Zonas dibujadas a mano (Ernesto, 2026-11-22): p.zonas = [{ tipo: 'relleno' | 'descarga', puntos: [[x, y], …]
  // en mm de esta plantilla (como se ve, después del margen), altura (mm), borde (mm de bajada suave hacia adentro) }].
  // Relleno = prótesis de dedos (sube la cara de arriba); descarga hueca = la hunde, sin pasar del piso (cara de abajo
  // + espesorDescarga). distZonas[k][q] = mm adentro del contorno dibujado (negativo = afuera), para pintarla.
  const distZonas = [];
  // las esquinas del dibujo se redondean un poco (hasta 2,5 mm), así la pared no sale en punta
  const redondear = P => {
    for (let it = 0; it < 3; it++) {
      const R = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length];
        const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
        const ra = Math.min(2.5 / (it + 1), la / 3) / la, rc = Math.min(2.5 / (it + 1), lc / 3) / lc;
        R.push([b[0] + (a[0] - b[0]) * ra, b[1] + (a[1] - b[1]) * ra], [b[0] + (c[0] - b[0]) * rc, b[1] + (c[1] - b[1]) * rc]);
      }
      P = R;
    }
    return P;
  };
  // descargas que se pisan (Ernesto, 16/12): antes se sumaban (3 + 3 = 6 mm en el cruce, con una canaleta donde una
  // entra en la otra); ahora se unen: cada una se mide desde la cara de antes de las descargas (z0) y en cada punto
  // queda la más honda. Se aplican juntas al final. Las prótesis (relleno) siguen sumando como antes.
  const z0 = Float32Array.from(z), meta = new Float32Array(y.length).fill(Infinity);
  for (const zn of p.zonas ?? []) {
    // zn.suave (16/12): el contorno ya viene como curva densa (esquinas curvas): no se le redondean las esquinas
    const P = zn.puntos?.length >= 3 && !zn.suave ? redondear(zn.puntos) : zn.puntos, nP = P?.length ?? 0, dist = new Float32Array(y.length).fill(-99);
    distZonas.push(dist);
    if (nP < 3 || !(zn.altura > 0)) continue;
    if (zn.apofisis && zn.ovalo) {
      // Descarga de apófisis (Ernesto, 19/12): baja el borde de afuera. A lo largo: hacia el talón sube suave hasta la copa
      // en `borde` mm; hacia los dedos la pared no vuelve a subir (queda al nivel de la descarga, o al de la plantilla
      // de al lado si es más alta). De afuera hacia adentro llega hasta ovalo.ancho / 2 mm.
      const ext = p.lado === 'der' ? 1 : -1, cy = P.reduce((s, v) => s + v[1], 0) / nP, medio = zn.ovalo.largo / 2, anc = Math.max(zn.ovalo.ancho / 2, 2);
      const s5 = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10)), sube = Math.max(zn.borde ?? 20, 2);
      // subida a la copa (28/12, Ernesto la dibujó): empieza donde termina el óvalo, sin tramo plano, sube pronto y llega
      // tendida a la copa. La S pareja de antes quedaba plana y después trepaba de golpe
      const desde = 0.85 * medio, sigue = t => { if (t <= 0) return 0; if (t >= 1) return 1; const u = (t * t * 1.12) / (t + 0.12); return 1 - (1 - u) ** 2.2; };
      // los elementos de encima se miden aparte: en la descarga se van, adelante y atrás quedan como estaban
      const el = new Float32Array(y.length); for (const e of elementos) if (e.aporte) for (let q = 0; q < y.length; q++) el[q] += e.aporte[q];
      const base = z0.map((v, q) => v - el[q]), fila = bordeExterno(x, y, base, nr, ext);
      // nunca más hondo que la plantilla de al lado: si se corre a donde la pared es baja no queda un pozo con escalón
      const F = Math.max(fila(cy).alto - zn.altura, fila(cy).adentro + 0.5), K = 0.8;
      for (let q = 0; q < y.length; q++) {
        const f = fila(y[q]), d = f.x - ext * x[q], v = y[q] - cy;
        dist[q] = (1 - Math.hypot(d / anc, v / medio)) * Math.min(anc, medio);
        // zn.hueco (21/12, Ernesto): dentro del óvalo baja esos mm más, con entrada suave desde su contorno; el espesor
        // mínimo (1 mm) lo cuida el piso de las descargas
        const hoyo = zn.hueco > 0 ? zn.hueco * s5((1 - Math.hypot(d / anc, v / medio)) / 0.55) : 0;
        const w = (1 - sigue((-v - desde) / (medio + sube - desde))) * (1 - s5((d / anc - 0.6) / 0.4)); if (w <= 0 && hoyo <= 0) continue;
        const tope = F + s5((v - medio) / 15) * Math.max(f.adentro + 0.5 - F, 0);
        const h = Math.max(K - Math.abs(base[q] - tope), 0) / K, baja = base[q] - (Math.min(base[q], tope) - h * h * K / 4);   // unión sin quiebre
        const quita = w * (baja + el[q] * s5((v + medio + sube) / sube) * (1 - s5((v - medio) / 15))) + hoyo;
        if (quita <= 0.01) continue;
        meta[q] = Math.min(meta[q], z0[q] - quita);
        // en resina la cara de abajo sube con la pared de la copa: baja junto con ella para que el borde pueda bajar,
        // con el mismo espesor que tenía (hasta el del canto)
        zb[q] = Math.max(0, Math.min(zb[q], z0[q] - quita - Math.max(Math.min(z0[q] - zb[q], canto), p.espesorDescarga ?? 1)));
      }
      continue;
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [a, b] of P) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
    const borde = Math.max(zn.borde ?? 4, 0.5), s5 = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));
    for (let q = 0; q < y.length; q++) {
      const X = x[q], Y = y[q];
      if (X < x0 - 3 || X > x1 + 3 || Y < y0 - 3 || Y > y1 + 3) continue;
      let d2 = Infinity, dentro = false;
      for (let i = 0, j = nP - 1; i < nP; j = i++) {
        const [ax, ay] = P[j], [bx, by] = P[i];
        if ((ay > Y) !== (by > Y) && X < ax + ((Y - ay) * (bx - ax)) / (by - ay)) dentro = !dentro;
        const ux = bx - ax, uy = by - ay, l2 = ux * ux + uy * uy || 1;
        const t = Math.min(Math.max(((X - ax) * ux + (Y - ay) * uy) / l2, 0), 1), dx = X - ax - t * ux, dy = Y - ay - t * uy;
        d2 = Math.min(d2, dx * dx + dy * dy);
      }
      dist[q] = dentro ? Math.sqrt(d2) : -Math.sqrt(d2);
    }
    // descarga con fondo plano (Ernesto, 2026-11-22): el fondo queda horizontal, `altura` mm debajo del punto más alto de
    // la zona; lo que ya está más bajo que ese fondo no se toca. Sin esto ("sigue la forma"), cada punto baja `altura`
    // mm desde donde estaba (el fondo copia la forma del arco)
    const plano = zn.tipo === 'descarga' && zn.fondo === 'plano';
    let zFondo = -Infinity;
    if (plano) { for (let q = 0; q < y.length; q++) if (dist[q] > 0) zFondo = Math.max(zFondo, z0[q]); zFondo -= zn.altura; }
    for (let q = 0; q < y.length; q++) {
      const d = dist[q];
      if (d <= 0) continue;
      const w = s5(d / borde), a = plano ? w * Math.max(z0[q] - zFondo, 0) : zn.altura * w;
      if (zn.tipo === 'descarga') { if (a > 0) meta[q] = Math.min(meta[q], z0[q] - a); }
      else { z[q] += a; he[q] += a; }
    }
  }
  for (let q = 0; q < y.length; q++) {
    if (!(meta[q] < z[q])) continue;
    const piso = Math.min(z[q], zb[q] + (p.espesorDescarga ?? 1)), obj = meta[q], r = 0.25;
    let zt = obj >= piso + 4 * r ? obj : piso + r * Math.log(1 + Math.exp((obj - piso) / r));
    zt = Math.max(zt, piso); he[q] += zt - z[q]; z[q] = zt;
  }
  // 5b) Cascarón de la 3/4 (2026-12-10): la cara de abajo queda tc.espesor mm debajo de la de arriba, medido en la
  // normal (en la pared de la copa la caída vertical es mayor que el espesor: se divide por el coseno de la pendiente,
  // con tope de 3 veces). Nunca más baja que la base que ya tenía (en resina, la base curva del canto) ni que el piso.
  // distancia de cada punto al corte de la 3/4 (mm, en planta): para las nervaduras y el frente delgado
  let dC = null;
  if (tc && corte?.length > 1) {
    dC = new Float32Array(y.length); const nC = corte.length;
    for (let q = 0; q < y.length; q++) {
      const X = espejo ? -x[q] : x[q], Y = y[q]; let d2 = Infinity;
      for (let j = 0; j < nC - 1; j++) {
        const a = corte[j], b = corte[j + 1], ux = b[0] - a[0], uy = b[1] - a[1], l2 = ux * ux + uy * uy || 1;
        const t = Math.min(Math.max(((X - a[0]) * ux + (Y - a[1]) * uy) / l2, 0), 1);
        d2 = Math.min(d2, (X - a[0] - t * ux) ** 2 + (Y - a[1] - t * uy) ** 2);
      }
      dC[q] = Math.sqrt(d2);
    }
  }
  if (tc?.forma === 'cascaron') {
    const t = tc.espesor, zt = Float32Array.from(z), n = zt.length;
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) {
      const q = i * nr + k, qa = ((i - 1 + ns) % ns) * nr + k, qb = ((i + 1) % ns) * nr + k;
      const qc = k > 0 ? q - 1 : q, qd = k < nr - 1 ? q + 1 : q;
      // pendiente por mínimos cuadrados con los 4 vecinos (a lo largo del contorno y entre anillos)
      let sxx = 0, sxy = 0, syy = 0, sxz = 0, syz = 0;
      for (const v of [qa, qb, qc, qd]) {
        if (v === q || v < 0 || v >= n) continue;
        const dx = x[v] - x[q], dy = y[v] - y[q], dz = zt[v] - zt[q];
        sxx += dx * dx; sxy += dx * dy; syy += dy * dy; sxz += dx * dz; syz += dy * dz;
      }
      const det = sxx * syy - sxy * sxy;
      let gx = 0, gy = 0;
      if (Math.abs(det) > 1e-9) { gx = (syy * sxz - sxy * syz) / det; gy = (sxx * syz - sxy * sxz) / det; }
      const sec = Math.min(Math.sqrt(1 + gx * gx + gy * gy), 3);
      zb[q] = Math.min(Math.max(zb[q], zt[q] - t * sec, 0), zt[q] - 0.3);
    }
    // la cara de abajo sin escalones de la pendiente (dos pasadas a lo largo del contorno y entre anillos)
    for (let pas = 0; pas < 2; pas++) {
      const zc = Float32Array.from(zb);
      for (let i = 0; i < ns; i++) for (let k = 1; k < nr - 1; k++) {
        const q = i * nr + k, qa = ((i - 1 + ns) % ns) * nr + k, qb = ((i + 1) % ns) * nr + k;
        const m = (2 * zc[q] + zc[qa] + zc[qb] + zc[q - 1] + zc[q + 1]) / 6;
        // el alisado no deja más delgado que el canto, ni la base debajo del piso (auditoría 2026-12-21: donde la plantilla es
        // más fina que el canto, por ejemplo en una descarga, bajaba de 0)
        zb[q] = Math.max(Math.min(Math.max(m, 0), z[q] - Math.min(t, canto)), 0);
      }
    }
    // en la espina y en los abanicos varios puntos de la malla son el mismo: la misma cara de abajo (si no, el sólido
    // queda abierto)
    const grupos = new Map();
    for (let q = 0; q < zb.length; q++) { const c = x[q] + ',' + y[q] + ',' + z[q]; const gq = grupos.get(c); if (gq) gq.push(q); else grupos.set(c, [q]); }
    for (const gq of grupos.values()) if (gq.length > 1) { let m = 0; for (const q of gq) m += zb[q]; m /= gq.length; for (const q of gq) zb[q] = m; }
  }
  // 5b) Talón plano de la 3/4 hueca (Ernesto, 2026-12-30, como la Motion que ya se imprimía): por debajo el talón llega al
  // piso en casi todo el ancho y queda lugar para el texto; hacia el borde sube en curva en ~9 mm hasta el canto de siempre
  // y hacia el arco vuelve al hueco en el 7 % del largo, un poco antes del lado de adentro (en diagonal). La cara de arriba
  // no cambia y nunca queda más delgada. talonW[q] = cuánto es plano (1 = apoya), para que ahí no haya nervaduras.
  let talonW = null;
  if (tc?.talonPlano) {
    const Lt = L * sL, s5 = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (6 * u - 15) + 10));
    talonW = new Float32Array(y.length);
    for (let i = 0; i < ns; i++) for (let k = 1; k < nr; k++) {
      const q = i * nr + k, q0 = i * nr, d = Math.hypot(x[q] - x[q0], y[q] - y[q0]), X = espejo ? -x[q] : x[q];
      const afuera = Math.min(Math.max(0.5 - X / (0.24 * Lt), 0), 1);
      const yf = 1 - s5((y[q] - (0.23 + 0.05 * afuera) * Lt) / (0.07 * Lt));
      if (yf <= 0) continue;
      talonW[q] = yf; zb[q] *= 1 - yf * s5((d - 0.5) / 9);
    }
    const grupos = new Map();   // puntos repetidos de la malla (espina, abanicos): la misma cara de abajo
    for (let q = 0; q < zb.length; q++) { const c = x[q] + ',' + y[q] + ',' + z[q]; const gq = grupos.get(c); if (gq) gq.push(q); else grupos.set(c, [q]); }
    for (const gq of grupos.values()) if (gq.length > 1) { let m = Infinity; for (const q of gq) m = Math.min(m, zb[q]); for (const q of gq) zb[q] = m; }
  }
  // 6) Frente delgado de la 3/4 (como LutraCAD, 2026-12-10): en los últimos tc.mezcla mm antes del corte el espesor
  // (cara de arriba sobre la de abajo) baja con una curva sin quiebre hasta tc.grosor en el corte. Va al final, así
  // baja también lo que llegue al frente (alza, barra, cuña, zonas): no queda escalón bajo el pie. En EVA la base
  // sigue plana; en resina la base curva no cambia. bisel[q] = cuánto se afinó (0 nada, 1 en el corte), para medir.
  // cortados = índices de los elementos que llegan al corte (suben más de 0,3 mm a menos de 3 mm del corte).
  let bisel = null; const cortados = [];
  if (dC) {
    bisel = new Float32Array(y.length);
    elementos.forEach((e, i) => { let m = 0; for (let q = 0; q < y.length; q++) if (dC[q] < 3) m = Math.max(m, Math.abs(e.aporte[q])); if (m > 0.3) cortados.push(i); });
    const M = tc.mezcla, g = tc.grosor, s5 = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));
    if (M > 0) for (let q = 0; q < y.length; q++) {
      if (dC[q] >= M) continue;
      const w = s5(dC[q] / M);
      bisel[q] = 1 - w;
      // en resina la base curva se aplana hacia el corte (si no, la cara de arriba copiaba la subida de la base junto
      // al borde y quedaba un pliegue de 17° a lo largo del costado); en EVA la base ya es plana
      zb[q] *= w;
      // el borde subido o bajado a mano (Editar línea de corte, de costado) queda como se dibujó: se afina la plantilla
      // sin esa edición y se le suma después (2026-12-21, Ernesto: "cuando quiero elevar ese lado del arco no se eleva")
      // (en resina la base curva sigue a la cara de arriba: sin la edición estaría más abajo, en proporción)
      const db = dzBorde ? dzBorde[q] : 0, sin = z[q] - db, e = db ? sin - zb[q] * (sin / z[q]) : z[q] - zb[q];
      if (e <= g) continue;
      const baja = Math.min((e - g) * (1 - w), Math.max(z[q] - zb[q] - g, 0));
      z[q] -= baja; he[q] -= Math.min(Math.max(he[q], 0), baja);
    }
  }
  // 6b) Nervaduras de la 3/4 (como las de PA11 de antes, "153 ... ribs insole"; Ernesto 10/12: de la mitad del largo
  // hasta el frente y de lado a lado): la plantilla va llena hasta `nervadura` mm de espesor (o hasta el piso) y entre
  // nervadura y nervadura está "comida" por debajo hasta `ranura` mm. De lado a lado, cada `paso` mm, con perfil de
  // ola (coseno), como en el STL: 3,2 / 1,5 mm cada 5,5 mm. Desde el 25 % del largo de la talla hasta el corte, y en
  // todo el ancho menos 3–8 mm junto al borde (el canto no cambia). Va después del frente delgado y solo toca la cara
  // de abajo: donde el frente ya dejó la plantilla más delgada que la ranura, no se nota.
  // Las otras texturas (30/12) usan esta misma zona y estos espesores: 'olas' cambia la forma de la línea; las huecas
  // dejan la lista de huecos en g.huecos ('yy' lleva además relieve alrededor de cada uno).
  let nervW = null, huecos = null;   // nervW: cuánto hay de nervadura en cada punto (0 a 1): la zona que ocupan
  if (tc?.nervaduras && dC) {
    nervW = new Float32Array(y.length);
    const P = tc.paso, Tg = Math.max(Math.min(tc.ranura, tc.espesor), Math.min(1.2, canto)), Tc = Math.max(tc.nervadura, tc.espesor);
    // en curva como el corte del frente (Ernesto, 2026-12-30: "deberían ir más curvas, siguiendo la forma de la plantilla"):
    // del lado de adentro van casi rectas y hacia afuera bajan cada vez más, tanto como baja el corte (mínimo 12 mm)
    let xa = Infinity, xb = -Infinity;
    for (let i = 0; i < ns; i++) { const q = i * nr, X = espejo ? -x[q] : x[q]; if (y[q] > 0.3 * L * sL) { xa = Math.min(xa, X); xb = Math.max(xb, X); } }
    const cae = Math.min(Math.max((tc.interno - tc.externo) * L * sL, 12), 30);
    const curva = q => { const u = Math.min(Math.max(((espejo ? -x[q] : x[q]) - xa) / (xb - xa), 0), 1); return cae * (1 - u) ** 2; };
    const y0 = 0.25 * L * sL + cae / 2, s3 = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
    const xm = (xa + xb) / 2, yo = new Float32Array(y.length);
    for (let i = 0; i < ns; i++) for (let k = 1; k < nr; k++) {
      const q = i * nr + k, q0 = i * nr, d = Math.hypot(x[q] - x[q0], y[q] - y[q0]);
      // 16/12 (Ernesto): las nervaduras en todo el ancho y hasta el frente: antes dejaban 3–8 mm sin tocar junto al borde
      // y al corte; ahora ~1–3 mm del borde y 2–6 mm del corte (el canto y el filo siguen igual)
      const yc = y[q] + curva(q) - y0;   // a lo largo de la plantilla, medido sobre la curva
      const w = s3(yc / P) * s3((d - 1) / 2) * s3((dC[q] - 2) / 4) * (1 - (talonW?.[q] ?? 0));   // el filo del corte sigue en su grosor
      if (w > 0) { nervW[q] = w; yo[q] = yc; }
    }
    if (TEXTURAS_HUECAS.includes(tc.textura)) huecos = huecosDeTextura(tc.textura, x, y, nervW, espejo);
    const lejosDe = tc.textura === 'yy' ? campoHuecos(huecos, 4) : null;
    if (!huecos || lejosDe) for (let q = 0; q < y.length; q++) {
      const w = nervW[q]; if (w <= 0) continue;
      const c = lejosDe ? relieveYY(lejosDe(x[q], y[q])) : tc.textura === 'olas' ? olas(espejo ? -x[q] : x[q], y[q], xm, 5) : 0.5 + 0.5 * Math.cos((2 * Math.PI * yo[q]) / P);   // 1 = nervadura, 0 = ranura
      // 16/12 (Ernesto): donde la plantilla va baja (lado externo, apoyado en el piso) la nervadura de 3,2 mm pasaba el
      // piso y se cortaba plana: quedaban franjas planas con ranuras finas. Ahí la nervadura llega justo al piso en su
      // cresta y la ranura se achica en proporción (en el frente delgado nunca más fina que su grosor, 0,9 mm): la ola sigue
      // igual que en el resto, también donde la plantilla es más delgada que la ranura.
      // (fuera del frente delgado la ranura sigue sin bajar del canto)
      const Tq = Math.min(Tc, z[q]), Tr = Math.min(Tg, Math.max(z[q] * Tg / Tc, Tg - (Tg - Math.min(tc.grosor, Tg)) * (bisel?.[q] ?? 0)));
      if (Tq <= Tr) continue;
      const obj = Math.max(z[q] - (Tr + (Tq - Tr) * c), 0);
      zb[q] += w * (obj - zb[q]);
    }
    const grupos = new Map();   // puntos repetidos de la malla (espina, abanicos): la misma cara de abajo
    for (let q = 0; q < zb.length; q++) { const c = x[q] + ',' + y[q] + ',' + z[q]; const gq = grupos.get(c); if (gq) gq.push(q); else grupos.set(c, [q]); }
    for (const gq of grupos.values()) if (gq.length > 1) { let m = 0; for (const q of gq) m += zb[q]; m /= gq.length; for (const q of gq) zb[q] = m; }
  }
  // Borde redondeado en la impresa (Ernesto, 2026-12-28): el canto era una pared recta de ~1,2 mm que de costado se veía
  // como una franja clara. En el último milímetro hacia el borde la cara de arriba baja y la de abajo sube en cuarto de
  // círculo, así se juntan en una curva como el borde de una cuchara. El contorno no cambia y el grosor 1 mm adentro
  // tampoco; en el borde mismo queda una pared mínima (10 % del canto). zAntes y zbAntes guardan la forma de antes,
  // para medir. Sin acabado (EVA) o con p.bordeRedondo === false queda la pared recta de siempre.
  let zAntes = null, zbAntes = null;
  if (p.acabado && p.bordeRedondo !== false) {
    zAntes = z.slice(); zbAntes = zb.slice();
    const RMAX = 1;
    for (let i = 0; i < ns; i++) {
      const q0 = i * nr, t0 = z[q0] - zb[q0];
      if (bisel && bisel[q0] > 0.02) continue;   // el frente delgado de la 3/4 ya termina en filo
      const R = Math.min(RMAX, 0.45 * t0);
      if (!(R > 0.02)) continue;
      for (let k = 0; k < nr - 1; k++) {
        const q = q0 + k, dist = Math.hypot(x[q] - x[q0], y[q] - y[q0]);
        if (dist >= R) break;
        const s = R - dist, baja = Math.min(R - Math.sqrt(R * R - s * s), 0.45 * (z[q] - zb[q]));
        z[q] -= baja; zb[q] += baja;
      }
    }
  }
  // margen[q] (2026-11-22): mm que el punto queda afuera del contorno sin margen (negativo = adentro); null sin margen.
  // El visor pinta el margen para pulir de otro tono donde pasa de 0.
  let margen = null;
  if (mL || mT || mP) {
    margen = new Float32Array(y.length);
    const S = sinMargen, nS = S.length;
    // auditoría 2026-11-24: antes cada punto se medía contra todo el contorno (≈ 15 millones de cuentas: ~1 s por pie y
    // cada cambio en EVA, que trae margen, tardaba ~2 s). Un punto se corre a lo sumo unos mm con el margen, así que
    // solo los que quedan a menos de R del contorno necesitan la cuenta exacta; esos se buscan en una grilla de celdas
    // de R mm con los tramos que la tocan. Los de más adentro quedan en −R (solo se usa dónde pasa por 0).
    const R = 2 * Math.max(mL, mT, mP) + 3, R2 = R * R;
    let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
    for (const [a, b] of S) { gx0 = Math.min(gx0, a); gx1 = Math.max(gx1, a); gy0 = Math.min(gy0, b); gy1 = Math.max(gy1, b); }
    gx0 -= R; gy0 -= R;
    const GX = Math.ceil((gx1 + R - gx0) / R) + 1, GY = Math.ceil((gy1 + R - gy0) / R) + 1, celdas = Array.from({ length: GX * GY }, () => []);
    const filas = Array.from({ length: GY }, () => []);   // tramos de cada franja de Y: para contar cruces solo con esos
    for (let i = 0, j = nS - 1; i < nS; j = i++) {
      const [ax, ay] = S[j], [bx, by] = S[i];
      for (let cy = Math.floor((Math.min(ay, by) - gy0) / R); cy <= Math.floor((Math.max(ay, by) - gy0) / R); cy++) {
        filas[cy].push(j);
        for (let cx = Math.floor((Math.min(ax, bx) - gx0) / R); cx <= Math.floor((Math.max(ax, bx) - gx0) / R); cx++) celdas[cy * GX + cx].push(j);
      }
    }
    const tramo = (j, X, Y) => {
      const [ax, ay] = S[j], [bx, by] = S[(j + 1) % nS], ux = bx - ax, uy = by - ay, l2 = ux * ux + uy * uy || 1;
      const t = Math.min(Math.max(((X - ax) * ux + (Y - ay) * uy) / l2, 0), 1), dx = X - ax - t * ux, dy = Y - ay - t * uy;
      return dx * dx + dy * dy;
    };
    for (let q = 0; q < y.length; q++) {
      const X = x[q], Y = y[q], cx = Math.floor((X - gx0) / R), cy = Math.floor((Y - gy0) / R);
      let d2 = Infinity;
      for (let b = Math.max(cy - 1, 0); b <= Math.min(cy + 1, GY - 1); b++)
        for (let a = Math.max(cx - 1, 0); a <= Math.min(cx + 1, GX - 1); a++) for (const j of celdas[b * GX + a]) d2 = Math.min(d2, tramo(j, X, Y));
      if (d2 > R2) { margen[q] = -R; continue; }   // lejos del borde: adentro
      // cerca del borde: adentro o afuera, contando cruces de una línea horizontal (solo la cruzan tramos de su franja)
      let dentro = false;
      for (const j of filas[cy] ?? []) {
        const [ax, ay] = S[j], [bx, by] = S[(j + 1) % nS];
        if ((ay > Y) !== (by > Y) && X < ax + ((Y - ay) * (bx - ax)) / (by - ay)) dentro = !dentro;
      }
      margen[q] = dentro ? -Math.sqrt(d2) : Math.sqrt(d2);
    }
  }
  // aportes: cuánto sube cada elemento en cada punto (en el orden de p.elementos), para saber cuál se toca con el ratón
  return { ns, nr, x, y, z, zb, zAntes, zbAntes, nervW, huecos, he, rk, cimaArco, filaHorma: Array.from({ length: 101 }, (_, i) => correrArco((i / 100) * L) / L), margen, distZonas, aportes: elementos.map(e => e.aporte), dibujos: elementos.map(e => e.dibujo ?? e.aporte), uvs: elementos.map(e => e.uv), bisel, cortados,
           p: { ...p, arco: f.arco, ...(arcoBajo != null ? { arco: Math.max(p.arco, p.antepie), arcoBajo } : {}), arcoMin: arcoBajo != null ? null : f.arcoMin ?? null, copaLado: h.ref.copaLado, tresCuartos: tc } };
}

// Contacto total en el arco (como el "Full Contact" de LutraCAD). c = { altura(x, y) → z de la planta del pie o null,
// pct (0 a 1), desde?, hasta? }. En la zona del arco (por defecto del 17 % al 68 % del largo, con transición suave
// de 10 % en cada punta) la cara de arriba se lleva hacia la planta del pie. La diferencia se calcula en una grilla
// de 2 mm y se suaviza (5 mm) para no copiar el ruido del escaneo; donde el escaneo no llega (fuera del pie) la
// diferencia se extiende desde el borde y se apaga de a poco, así las paredes acompañan sin escalón. Nunca baja
// del espesor del antepié.
function aplicarContacto(x, y, z, c, largo, antepie) {
  const n = z.length, a0 = c.desde ?? 0.17, a1 = c.hasta ?? 0.68, tr = c.transicion ?? 0.1;
  // c.largoPie: la zona se mide sobre el largo del PIE (el escaneo va alineado talón con talón). Si se mide sobre la
  // plantilla y esta es más larga que el pie, la zona llega a las cabezas de los metatarsianos y copia el costado
  // del juanete: queda un escalón a lo largo del borde interno del antepié (lo que vio Ernesto el 2026-11-13).
  const base = c.largoPie ?? largo;
  // c.corrY (Mover ápice): el punto de la planta del pie que le toca a cada punto de la plantilla, a lo largo; la zona
  // del arco se corre con él (así se copia la misma parte del pie, solo que más atrás o más adelante)
  const cY = c.corrY ?? (yy => yy);
  const zona = yy => { const u = cY(yy) / base; return suave((u - a0) / tr) * (1 - suave((u - (a1 - tr)) / tr)); };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let q = 0; q < n; q++) { x0 = Math.min(x0, x[q]); x1 = Math.max(x1, x[q]); y0 = Math.min(y0, y[q]); y1 = Math.max(y1, y[q]); }
  const paso = 2, nx = Math.ceil((x1 - x0) / paso) + 1, ny = Math.ceil((y1 - y0) / paso) + 1;
  // peso de cada punto: zona del arco a lo largo y, si c.interno (1 = pie izquierdo, -1 = derecho), solo del lado
  // interno a lo ancho (desde el 30 % del ancho de la fila, del todo desde el 60 %): el lado externo y las paredes
  // de la copa quedan como la horma
  const fx0 = new Float64Array(ny).fill(Infinity), fx1 = new Float64Array(ny).fill(-Infinity);
  for (let q = 0; q < n; q++) { const j = Math.round((y[q] - y0) / paso); fx0[j] = Math.min(fx0[j], x[q]); fx1[j] = Math.max(fx1[j], x[q]); }
  const peso = new Float64Array(n);
  for (let q = 0; q < n; q++) {
    let w = zona(y[q]);
    if (w > 0 && c.interno) {
      const j = Math.round((y[q] - y0) / paso), a = fx0[j], b = fx1[j], v = b > a ? (x[q] - a) / (b - a) : 0.5;
      w *= suave(((c.interno > 0 ? v : 1 - v) - 0.3) / 0.3);
    }
    peso[q] = w;
  }
  const suma = new Float64Array(nx * ny), cuenta = new Float64Array(nx * ny);
  for (let q = 0; q < n; q++) {
    if (zona(y[q]) <= 0) continue;
    const Y = cY(y[q]), zp = c.altura(x[q], Y); if (zp == null) continue;
    // solo la planta del pie: donde el escaneo sube casi vertical (más de 45°) ya es el costado del pie y no se copia;
    // ahí la diferencia se toma de lo de adentro. (Con 25° se perdía el arco de los pies cavos, que es empinado.)
    const ax = c.altura(x[q] + 1.5, Y), bx = c.altura(x[q] - 1.5, Y), ay = c.altura(x[q], Y + 1.5), by = c.altura(x[q], Y - 1.5);
    if (ax == null || bx == null || ay == null || by == null) continue;
    if (Math.hypot(ax - bx, ay - by) / 3 > (c.pendienteMax ?? 1)) continue;
    const s = Math.round((y[q] - y0) / paso) * nx + Math.round((x[q] - x0) / paso);
    // c.soloSubir (Ernesto, 2026-11-12): donde el pie queda más bajo que la horma (pie plano o escaneo cargando peso)
    // no se baja el arco; solo se sube donde el pie es más alto (pie cavo)
    suma[s] += c.soloSubir ? Math.max(zp - z[q], 0) : zp - z[q]; cuenta[s]++;
  }
  const z0 = c.soloSubir ? Float32Array.from(z) : null;
  // promedio por celda, y suavizado gaussiano normalizado (solo con las celdas que tienen dato)
  const val = new Float64Array(nx * ny), hay = new Float64Array(nx * ny);
  for (let s = 0; s < val.length; s++) if (cuenta[s]) { val[s] = suma[s] / cuenta[s]; hay[s] = 1; }
  // suavizado distinto a lo ancho (sx) y a lo largo (sy): a lo largo más fuerte, así el perfil del arco queda como
  // una curva continua (sube desde la copa, meseta, baja al antepié) y no copia las ondas del escaneo
  const nucleo = sigmm => { const sig = sigmm / paso, r = Math.ceil(3 * sig), w = []; for (let k = -r; k <= r; k++) w.push(Math.exp(-0.5 * (k / sig) ** 2)); return { r, w }; };
  const kx = nucleo(c.sx ?? 5), ky = nucleo(c.sy ?? 5);
  const borrar = (v, ancho, alto, paso1, paso2, { r, w }) => {   // gaussiana en una dirección
    const out = new Float64Array(v.length);
    for (let b = 0; b < alto; b++) for (let a = 0; a < ancho; a++) {
      let acc = 0; for (let k = -r; k <= r; k++) { const aa = a + k; if (aa >= 0 && aa < ancho) acc += w[k + r] * v[b * paso2 + aa * paso1]; }
      out[b * paso2 + a * paso1] = acc;
    }
    return out;
  };
  const blur = v => borrar(borrar(v, nx, ny, 1, nx, kx), ny, nx, nx, 1, ky);
  const num = blur(Float64Array.from(val, (v, s) => v * hay[s])), den = blur(hay);
  let denMax = 0; for (const d of den) denMax = Math.max(denMax, d);
  // la diferencia que se extiende afuera del pie se apaga: lejos de los datos queda la horma
  const amplio = blur(blur(hay)); let ampMax = 0; for (const d of amplio) ampMax = Math.max(ampMax, d);
  const en = (arr, xx, yy) => {
    const fi = (xx - x0) / paso, fj = (yy - y0) / paso, i = Math.min(Math.max(Math.floor(fi), 0), nx - 2), j = Math.min(Math.max(Math.floor(fj), 0), ny - 2);
    const tx = Math.min(Math.max(fi - i, 0), 1), ty = Math.min(Math.max(fj - j, 0), 1);
    return (1 - ty) * ((1 - tx) * arr[j * nx + i] + tx * arr[j * nx + i + 1]) + ty * ((1 - tx) * arr[(j + 1) * nx + i] + tx * arr[(j + 1) * nx + i + 1]);
  };
  if (!denMax) return;
  for (let q = 0; q < n; q++) {
    const wz = peso[q]; if (wz <= 0) continue;
    const d = en(den, x[q], y[q]); if (d < 1e-6 * denMax) continue;
    // c.extender: entre el borde del pie y el borde de la plantilla la diferencia sigue igual (no se apaga); si se
    // apaga, en un arco alto el borde vuelve a bajar y queda una cresta
    const delta = en(num, x[q], y[q]) / d, apaga = c.extender ? 1 : suave(en(amplio, x[q], y[q]) / ampMax / 0.35);
    z[q] = Math.max(z[q] + c.pct * wz * apaga * delta, Math.min(z[q], antepie));
  }
  // Arco natural: la superficie ya llevada al pie se alisa a lo largo (c.alisar mm, 0 = no) dentro de la zona del
  // arco. Quita las ondas del escaneo y el quiebre donde termina el pie, y deja una sola curva: sube desde la copa,
  // meseta y baja de a poco al antepié (como el arco de LutraCAD). Es como el borde "prolijo" de la muestra.
  const al = c.alisar ?? 0;
  if (al > 0) {
    const sz = new Float64Array(nx * ny), cz = new Float64Array(nx * ny);
    for (let q = 0; q < n; q++) { const s = Math.round((y[q] - y0) / paso) * nx + Math.round((x[q] - x0) / paso); sz[s] += z[q]; cz[s]++; }
    const hz = Float64Array.from(cz, v => (v ? 1 : 0)), vz = Float64Array.from(sz, (v, s) => (cz[s] ? v / cz[s] : 0));
    // también a lo ancho (6 mm en la pantalla): con poco, junto al borde interno quedaba una arruga a lo largo del arco
    const ka = nucleo(al), kb = nucleo(c.alisarAncho ?? 3);
    const bl = v => borrar(borrar(v, nx, ny, 1, nx, kb), ny, nx, nx, 1, ka);
    const nz = bl(vz), dz = bl(hz);
    for (let q = 0; q < n; q++) {
      const wz = peso[q]; if (wz <= 0) continue;
      const d = en(dz, x[q], y[q]); if (d < 1e-6) continue;
      // máximo suave entre la superficie y su versión alisada: rellena los pozos y el escalón donde termina el pie,
      // sin bajar la cima del arco (alisar sola la achata y el pie deja de tocar)
      const zs = en(nz, x[q], y[q]) / d, e = 0.4, zm = (z[q] + zs + Math.sqrt((z[q] - zs) ** 2 + e * e)) / 2;
      const obj = (c.alisarModo ?? 'relleno') === 'relleno' ? zm : zs;
      // solo subir: el alisado actúa solo donde el pie subió la plantilla (lo que quedó como la horma no se toca)
      const w2 = z0 ? wz * suave((z[q] - z0[q]) / 1.0) : wz;
      z[q] = Math.max(z[q] + w2 * (obj - z[q]), Math.min(z[q], antepie));
    }
  }
  if (z0) for (let q = 0; q < n; q++) if (z[q] < z0[q]) z[q] = z0[q];
}

// Medidas de control de una malla generada.
export function medidas(g) {
  // con el borde redondeado se mide la forma de antes de redondear (copa, arco y canto en el borde mismo)
  const { ns, nr, x, y, rk } = g, z = g.zAntes ?? g.z, zb = g.zbAntes ?? g.zb;
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < ns; i++) { y0 = Math.min(y0, y[i * nr]); y1 = Math.max(y1, y[i * nr]); }
  // en la 3/4 las fracciones (copa, anchos) se miden sobre el largo de la talla, como en la plantilla completa; `largo`
  // es lo que mide de verdad (hasta el corte del lado interno). El frente delgado se mide aparte (`frente`): no cuenta
  // para el antepié, el espesor ni el canto.
  const largo = y1 - y0, base = g.p?.tresCuartos && g.p.largo > 0 ? g.p.largo : largo, bis = g.bisel, enBisel = q => bis && bis[q] > 0.02;
  const banda = (a, b) => {
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < ns; i++) { const t = (y[i * nr] - y0) / base; if (t > a && t < b) { mn = Math.min(mn, x[i * nr]); mx = Math.max(mx, x[i * nr]); } }
    return mx - mn;
  };
  let frente = bis ? Infinity : null;
  let arco = 0, arcoY = 0, antepie = Infinity, copaMin = Infinity, copaMax = 0, suma = 0, n = 0, canto = Infinity, espesor = Infinity;
  let apoyo = 0, total = 0;
  // copa medida solo en el borde externo cuando la horma lo pide (Crocs): en el pie izquierdo es el de x baja
  let xc = 0, nc = 0;
  for (let i = 0; i < ns; i++) { const t = (y[i * nr] - y0) / base; if (t > 0.05 && t < 0.2) { xc += x[i * nr]; nc++; } }
  xc /= nc || 1;
  const soloExt = g.p?.copaLado === 'externo', esExt = q => (g.p?.lado === 'der' ? x[q] > xc : x[q] < xc);
  for (let i = 0; i < ns; i++) {
    const t = (y[i * nr] - y0) / base, e0 = z[i * nr] - zb[i * nr];
    // (las descargas pueden bajar el antepié: "antepie" se sigue midiendo como el punto más bajo de arriba)
    if (enBisel(i * nr)) frente = Math.min(frente, e0); else canto = Math.min(canto, e0);
    // lado interno solo hasta el 12 % (2026-12-04): de ahí en adelante es la subida del arco (loma pareja)
    if (t > 0.05 && t < 0.2 && (esExt(i * nr) || (!soloExt && t < 0.12))) { const a = z[i * nr]; suma += a; n++; copaMin = Math.min(copaMin, a); copaMax = Math.max(copaMax, a); }
    for (let k = 0; k < nr; k++) {
      const q = i * nr + k, v = z[q];
      if (v > arco) { arco = v; arcoY = y[q]; }
      if (enBisel(q)) frente = Math.min(frente, v - zb[q]); else { antepie = Math.min(antepie, v); espesor = Math.min(espesor, v - zb[q]); }
      // peso = tramo del rayo que representa el punto, por su largo
      const w = (rk[Math.min(k + 1, nr - 1)] - rk[Math.max(k - 1, 0)]) * Math.hypot(x[i * nr + nr - 1] - x[i * nr], y[i * nr + nr - 1] - y[i * nr]);
      total += w; if (zb[q] < 0.05) apoyo += w;
    }
  }
  // arco más bajo que la copa (2026-12-21): el punto más alto es de la copa; el arco se mide en su cima, lado interno
  if (g.p?.arcoBajo != null) {
    arco = 0; let xm = 0, nm = 0; const cerca = q => Math.abs((y[q] - y0) / base - g.p.arcoBajo) < 0.012;
    for (let i = 0; i < ns; i++) if (cerca(i * nr)) { xm += x[i * nr]; nm++; } xm /= nm || 1;
    for (let q = 0; q < x.length; q++) if (cerca(q) && (g.p.lado === 'der' ? x[q] < xm : x[q] > xm) && z[q] > arco) { arco = z[q]; arcoY = y0 + g.p.arcoBajo * base; }
  }
  return { largo, anchoAntepie: banda(0.55, 0.9), anchoTalon: banda(0.03, 0.25), copa: suma / n, copaMin, copaMax,
           arco, arcoDesdeTalon: (arcoY - y0) / base, antepie, canto, espesor, apoyo: apoyo / total, frente: Number.isFinite(frente) ? frente : null };
}

// Qué tan lisa es la malla: mayor quiebre del contorno (grados) y mayor salto de pendiente entre caras vecinas
// de arriba y de abajo (grados). Sirve para vigilar el acabado con números.
export function lisura(g) {
  // con el borde redondeado se mira la forma de antes de redondear: el último milímetro curvo es a propósito
  const { ns, nr, x, y } = g, z = g.zAntes ?? g.z, zb = g.zbAntes ?? g.zb;
  let quiebre = 0;
  for (let i = 0; i < ns; i++) {
    const a = ((i - 1 + ns) % ns) * nr, b = i * nr, c = ((i + 1) % ns) * nr;
    const ux = x[b] - x[a], uy = y[b] - y[a], vx = x[c] - x[b], vy = y[c] - y[b];
    const l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    if (l > 1e-9) quiebre = Math.max(quiebre, Math.abs(Math.asin(Math.max(-1, Math.min(1, (ux * vy - uy * vx) / l)))));
  }
  const pliegue = h => {
    let m = 0;
    const normal = (a, b, c) => {
      const ux = x[b] - x[a], uy = y[b] - y[a], uz = h[b] - h[a], vx = x[c] - x[a], vy = y[c] - y[a], vz = h[c] - h[a];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
      return l > 1e-9 ? n.map(t => t / l) : null;
    };
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr - 3; k++) {
      // los anillos pegados al canto miden centésimas de mm: ahí una diferencia de 0,1 mm da un ángulo grande
      // que no se ve ni se imprime, así que no se cuentan
      if (Math.hypot(x[i * nr + k + 1] - x[i * nr + k], y[i * nr + k + 1] - y[i * nr + k]) < 0.15) continue;
      const i2 = (i + 1) % ns, n1 = normal(i * nr + k, i2 * nr + k, i2 * nr + k + 1), n2 = normal(i * nr + k + 1, i2 * nr + k + 1, i2 * nr + k + 2);
      if (n1 && n2) m = Math.max(m, Math.acos(Math.min(1, Math.abs(n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]))));
    }
    return (m * 180) / Math.PI;
  };
  return { quiebreContorno: (quiebre * 180) / Math.PI, pliegueArriba: pliegue(z), pliegueAbajo: pliegue(zb) };
}

// Cierra la malla en un sólido: cara de arriba, cara de abajo y pared alrededor.
// Devuelve los triángulos como números seguidos (9 por triángulo), con la normal hacia afuera.
// dosColores = con los dibujos de dos colores hundidos, para imprimirlos con su otra pieza (piezaDibujo); si no, a ras
export function solido(g, { dosColores = false } = {}) {
  const { ns, nr, x, y, z, zb } = g, tri = [], H = huecosDe(g);
  if (H.length) {   // con huecos de lado a lado (motor/texturas.js)
    let b, A = 0; const borde = Array.from({ length: ns }, (_, i) => i * nr);
    if (g.svg?.length) b = baseConDibujo(g, { plano: !dosColores });
    else { const idx = new Uint32Array(ns * (nr - 1) * 6); let t = 0; for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, c = j * nr + k; idx[t++] = a; idx[t++] = c; idx[t++] = c + 1; idx[t++] = a; idx[t++] = c + 1; idx[t++] = a + 1; } } b = { x, y, zt: z, zb, idx }; }
    for (let i = 0; i < ns; i++) { const j = ((i + 1) % ns) * nr; A += x[i * nr] * y[j] - x[j] * y[i * nr]; }
    return solidoCalado(b, borde, H, A < 0);
  }
  const P = (i, k, arriba) => [x[i * nr + k], y[i * nr + k], arriba ? z[i * nr + k] : zb[i * nr + k]];
  const igual = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  // sentido del contorno: positivo = antihorario visto desde arriba
  let area = 0;
  for (let i = 0; i < ns; i++) { const j = ((i + 1) % ns) * nr; area += x[i * nr] * y[j] - x[j] * y[i * nr]; }
  const cara = (a, b, c) => {
    // en la espina y en los abanicos del talón y la punta varios puntos coinciden: los triángulos sin área no se escriben
    if (igual(a, b) || igual(b, c) || igual(a, c)) return;
    if (area > 0) tri.push(...a, ...b, ...c); else tri.push(...a, ...c, ...b);
  };
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let k = 0; k < nr - 1; k++) {
      cara(P(i, k, 1), P(j, k, 1), P(j, k + 1, 1));
      cara(P(i, k, 1), P(j, k + 1, 1), P(i, k + 1, 1));
      if (g.svg?.length) continue;   // con dibujo en la base, la cara de abajo sale aparte
      cara(P(i, k, 0), P(j, k + 1, 0), P(j, k, 0));
      cara(P(i, k, 0), P(i, k + 1, 0), P(j, k + 1, 0));
    }
    cara(P(i, 0, 1), P(i, 0, 0), P(j, 0, 0));
    cara(P(i, 0, 1), P(j, 0, 0), P(j, 0, 1));
  }
  if (g.svg?.length) {
    const b = baseConDibujo(g, { plano: !dosColores }), Q = q => [b.x[q], b.y[q], b.zb[q]];
    for (let t = 0; t < b.idx.length; t += 3) cara(Q(b.idx[t]), Q(b.idx[t + 2]), Q(b.idx[t + 1]));
  }
  return new Float32Array(tri);
}

// Revisa que el sólido esté cerrado: cada arista debe estar en dos triángulos, una vez en cada sentido.
export function revisarSolido(tri) {
  const id = new Map(), aristas = new Map();
  const vert = k => {
    const s = tri[k] + ',' + tri[k + 1] + ',' + tri[k + 2];
    if (!id.has(s)) id.set(s, id.size);
    return id.get(s);
  };
  for (let t = 0; t < tri.length; t += 9) {
    const v = [vert(t), vert(t + 3), vert(t + 6)];
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], k = a < b ? a + '_' + b : b + '_' + a;
      const r = aristas.get(k) ?? [0, 0];
      r[a < b ? 0 : 1]++;
      aristas.set(k, r);
    }
  }
  let malas = 0;
  for (const r of aristas.values()) if (r[0] !== 1 || r[1] !== 1) malas++;
  return { triangulos: tri.length / 9, vertices: id.size, aristas: aristas.size, aristasMalas: malas, cerrado: malas === 0 };
}

// Volumen del sólido en cm3 (sirve para estimar material).
export function volumen(tri) {
  let v = 0;
  for (let t = 0; t < tri.length; t += 9) {
    v += tri[t] * (tri[t + 4] * tri[t + 8] - tri[t + 5] * tri[t + 7])
       - tri[t + 1] * (tri[t + 3] * tri[t + 8] - tri[t + 5] * tri[t + 6])
       + tri[t + 2] * (tri[t + 3] * tri[t + 7] - tri[t + 4] * tri[t + 6]);
  }
  return v / 6 / 1000;
}

// STL binario listo para el laminador.
export function aSTL(tri, nombre = 'plantilla') {
  const n = tri.length / 9, buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf);
  for (let i = 0; i < Math.min(nombre.length, 79); i++) dv.setUint8(i, nombre.charCodeAt(i) & 0x7f);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const k = t * 9, o = 84 + 50 * t;
    const ax = tri[k + 3] - tri[k], ay = tri[k + 4] - tri[k + 1], az = tri[k + 5] - tri[k + 2];
    const bx = tri[k + 6] - tri[k], by = tri[k + 7] - tri[k + 1], bz = tri[k + 8] - tri[k + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
    for (let j = 0; j < 9; j++) dv.setFloat32(o + 12 + 4 * j, tri[k + j], true);
  }
  return buf;
}
