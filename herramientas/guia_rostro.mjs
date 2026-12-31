// Imágenes de referencia de los puntos guía de Férulas (2026-12-26): el rostro de frente y de costado (guia.json trae
// dónde cae cada punto, en %). Uso, desde la carpeta del programa:
//   node herramientas/guia_rostro.mjs ejemplo app/imagenes/guia-ferula                  (rostro inventado, va a GitHub)
//   node herramientas/guia_rostro.mjs escaneo.stl puntos.json escaneos/ferulas/guia     (rostro real: solo en escaneos/)
import fs from 'fs'; import path from 'path'; import { dibujar } from './dibujo_malla.mjs';
import { limpiarEscaneo, enderezar, tocarMalla } from '../motor/ferula.js'; import { leerSTL } from '../motor/escaneo.js'; import { rostroEjemplo } from '../pruebas/rostro_ejemplo.js';
const a = process.argv.slice(2), sal = a.at(-1), ejemplo = a[0] === 'ejemplo'; let tri, guias;
if (ejemplo) ({ tri, guias } = rostroEjemplo());
else {
  if (!path.resolve(sal).startsWith(path.resolve('escaneos') + path.sep)) throw new Error('Un rostro real solo se guarda dentro de escaneos/ (nunca va a GitHub).');
  const b = fs.readFileSync(a[0]); tri = leerSTL(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); guias = JSON.parse(fs.readFileSync(a[1], 'utf8'));
}
const o = enderezar(limpiarEscaneo(tri), guias), { V, F, N, pts } = o, W = 560, H = 600;
// vista = [mm → derecha de la imagen, mm → fondo, normal hacia la cámara, luz]
const VISTAS = {
  frente: { x: p => -p[0], prof: p => p[1], x0: -112, x1: 112, luz: [.35, .8, .5] },
  lado: { x: p => -p[1], prof: p => -p[0], x0: -30, x1: 194, luz: [-.8, .45, .45] },   // lado izquierdo del paciente; el derecho es esta misma en espejo
};
const Z1 = 112;
const pide = {   // puntos opcionales: se apoyan sobre la piel
  frente: { sienDer: [ejemplo ? 58 : 66, 46], sienIzq: [ejemplo ? -58 : -66, 46], pomuloDer: [47, 3], pomuloIzq: [-47, 3] }, lado: { sien: [-68, 46], pomulo: [-46, 3], oreja: ejemplo ? [-88, 16] : [-116, 16] },
};
fs.mkdirSync(sal, { recursive: true }); const info = {};
for (const [n, v] of Object.entries(VISTAS)) {
  const q = dibujar(path.join(sal, n + '.png'), o, { ...v, y1: Z1 }, W, H); info[n] = {};
  if (n === 'frente') for (const [k, p] of Object.entries(pts)) info[n][k] = q(p); else for (const k of ['nariz', 'entrecejo', 'menton']) info[n][k] = q(pts[k]);
  for (const [k, [c, z]] of Object.entries(pide[n])) { const p = n === 'frente' ? tocarMalla(V, F, { o: [c, 200, z], d: [0, -1, 0] }) : tocarMalla(V, F, { o: [-200, c, z], d: [1, 0, 0] }); if (p) info[n][k] = q(p); }
}
fs.writeFileSync(path.join(sal, 'guia.json'), JSON.stringify(info)); console.log(sal, JSON.stringify(info));
