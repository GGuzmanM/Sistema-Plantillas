// Avisos de la Fuse 1+ en cualquier pantalla del programa (Ernesto, 2026-12-23). El servidor los deduce (servidor/fuseAvisos.js);
// aquí se preguntan cada 30 s y salen como los de la impresora de cinta. Los que pasaron con el programa cerrado (hasta 24 h) salen al abrirlo.
import { mostrarAviso, pedirJson } from './enMaquina.js';
import { tokenSesion, puede, cambiosDeSesion } from './sesion.js';

export const TEXTO_FUSE = {   // tono, título, fuerte (con sonido y hasta 1 min en pantalla)
  empezo: ['info', 'Fuse: empezó a imprimir', false], termino: ['bien', 'Fuse: terminó de imprimir', true], detenida: ['mal', 'Fuse: se detuvo', true], siguio: ['bien', 'Fuse: siguió imprimiendo', false],
  sacar: ['bien', 'Fuse: ya se puede sacar la cámara', true], lista: ['bien', 'Fuse: ya se pueden sacar las piezas', true],
  sinConexion: ['ojo', 'Fuse: no se ve desde el programa', true], volvio: ['bien', 'Fuse: volvió la conexión', false],
};
const CLAVE = 'plantillas.fuseAvisoVisto';
let reloj = null, turno = 0, ultimo = null;
const oyentes = new Set();
export const avisosFuse = () => ultimo;
export function alCambiarAvisos(f) { oyentes.add(f); return () => oyentes.delete(f); }
export async function leerAvisos() { const d = await pedirJson('/api/fuse/avisos'); ultimo = d; oyentes.forEach(f => { try { f(d); } catch (e) { console.error(e); } }); return d; }

async function vuelta(mio) {
  try {
    const d = await leerAvisos(); if (mio !== turno) return;
    const max = d.eventos.reduce((m, x) => Math.max(m, x.id), 0), guardado = localStorage.getItem(CLAVE), visto = guardado == null ? max : Math.min(+guardado || 0, max);
    const nuevos = d.eventos.filter(x => x.id > visto && TEXTO_FUSE[x.tipo] && Date.now() - new Date(x.hora) < 864e5).reverse();
    // de los que pasaron hace rato, solo los importantes
    for (const x of nuevos.filter(x => TEXTO_FUSE[x.tipo][2] || Date.now() - new Date(x.hora) < 3 * 60e3).slice(-4)) mostrarAviso({ ...x, trabajo: x.lote }, TEXTO_FUSE, 'fuse');
    localStorage.setItem(CLAVE, String(max));
  } catch { /* el servidor no contesta o todavía no tiene esta parte: se vuelve a preguntar */ }
  if (mio === turno) reloj = setTimeout(() => vuelta(mio), 30e3);
}
const empezar = () => { clearTimeout(reloj); turno++; if (tokenSesion() && puede('impresion', 'ver')) vuelta(turno); else ultimo = null; };
export function vigilarFuse() { cambiosDeSesion(empezar); empezar(); }
