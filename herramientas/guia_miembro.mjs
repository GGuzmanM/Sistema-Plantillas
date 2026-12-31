// Imágenes de referencia de los puntos guía de pierna, pie, antebrazo y mano (2026-12-26). Uso, desde la carpeta del programa:
//   node herramientas/guia_miembro.mjs ejemplo app/imagenes/guia-ferula                          (inventados, las cuatro zonas)
//   node herramientas/guia_miembro.mjs pierna escaneo.stl puntos.json escaneos/ferulas/guia      (real: solo en escaneos/)
import fs from 'fs'; import path from 'path'; import { dibujar } from './dibujo_malla.mjs';
import { limpiarEscaneo } from '../motor/ferula.js'; import { ZONAS, enderezarMiembro } from '../motor/miembro.js'; import { leerSTL } from '../motor/escaneo.js'; import { piernaEjemplo, brazoEjemplo } from '../pruebas/miembros_ejemplo.js';
const a = process.argv.slice(2), sal = a.at(-1), W = 560, H = 600;
function hacer(zona, tri, guias) {
  const o = enderezarMiembro(limpiarEscaneo(tri), zona, guias), c = path.join(sal, zona), lado = zona === 'pie', { V, pts } = o; fs.mkdirSync(c, { recursive: true });
  // de frente (la cara de los puntos) o, en el pie, de costado
  const v = lado ? { x: p => p[1], prof: p => p[0], luz: [.8, .35, .5] } : { x: p => -p[0], prof: p => p[1], luz: [.35, .8, .5] }, P = Object.values(pts), z0 = Math.min(...P.map(p => p[2])) - 70, z1 = Math.max(...P.map(p => p[2])) + 45;
  let x0 = Infinity, x1 = -Infinity; for (let i = 0; i < V.length; i += 3) if (V[i + 2] > z0 && V[i + 2] < z1) { const x = v.x([V[i], V[i + 1]]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const an = Math.max((x1 - x0) * 1.1, (z1 - z0) * W / H), m = (x0 + x1) / 2, q = dibujar(path.join(c, 'vista.png'), o, { ...v, x0: m - an / 2, x1: m + an / 2, y1: (z0 + z1) / 2 + an * H / W / 2 }, W, H);
  const info = Object.fromEntries(Object.entries(pts).map(([k, p]) => { const [x, y] = q(p); return [k, { vista: 'vista', x, y }]; })); fs.writeFileSync(path.join(c, 'guia.json'), JSON.stringify(info)); console.log(c, JSON.stringify(info));
}
if (a[0] === 'ejemplo') for (const z of Object.keys(ZONAS)) { const e = z === 'pierna' || z === 'pie' ? piernaEjemplo() : brazoEjemplo(); hacer(z, e.tri, e.guias); }
else {
  if (!path.resolve(sal).startsWith(path.resolve('escaneos') + path.sep)) throw new Error('Un escaneo real solo se guarda dentro de escaneos/ (nunca va a GitHub).');
  const b = fs.readFileSync(a[1]); hacer(a[0], leerSTL(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), JSON.parse(fs.readFileSync(a[2], 'utf8')));
}
