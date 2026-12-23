// Fuse 1+ → En la máquina → Impresión: la máquina con las plantillas del lote dentro (Ernesto, 2026-12-23, propuesta 1). Son las fotos
// de la Fuse que él mandó ("idéntico a la real, y también cuando esté abierto"): cerrada, o abierta si hay un lote que mostrar. Encima va
// lo que informa: su pantalla, hasta dónde llega el cilindro y la cámara ampliada en 3D.
// Solo muestra lo que la Fuse informa, los avisos del servidor y los lotes guardados. El lote se reconoce si se envió desde el
// programa; si alguien imprime desde PreForm salen los números, pero no sus plantillas.
import { HTML_PREF, conectarPref, esc, fecha } from './enMaquina.js';
import { avisosFuse, alCambiarAvisos, leerAvisos, TEXTO_FUSE } from './fuseAvisos.js';
import { unir } from './fuseLotes.js';
import { crearCamara } from './fuseCamara.js';
import { leerSTL } from '../motor/escaneo.js';

const CAPA = 0.11, SACAR = 100, PIEZAS = 50, limpio = g => String(g ?? '').replace(/[{}]/g, '').toLowerCase();
const n0 = v => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const corto = s => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
const ICO = { play: 'M8 5l11 7-11 7z', copo: 'M12 3v18M4 7.5l16 9M20 7.5l-16 9', mano: 'M4 13v6h16v-6M12 3v11M8 10l4 4 4-4', ok: 'M5 12l5 5L20 7', corte: 'M8 8l8 8M16 8l-8 8' };
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[n]}"/></svg>`;
const DE = { empezo: ['', 'play'], siguio: ['', 'play'], termino: ['', 'copo'], sacar: ['calor', 'mano'], lista: ['bien', 'ok'], volvio: ['bien', 'ok'], detenida: ['mal', 'corte'], sinConexion: ['mal', 'corte'] };

// par de plantillas (dibujo de la lista de pacientes)
const PAR = (() => {
  const U = [0, .03, .1, .25, .45, .6, .75, .87, .95, 1], A = [2, 17, 28, 32, 34, 38, 42, 37, 23, 3], M = [2, 17, 28, 29, 25, 35, 46, 43, 31, 8];
  const en = (T, u) => { let i = 1; while (U[i] < u && i < 9) i++; const t = (u - U[i - 1]) / (U[i] - U[i - 1]); return T[i - 1] + (T[i] - T[i - 1]) * (t * t * (3 - 2 * t) * .4 + t * .6); };
  const d = s => { let a = '', b = ''; for (let i = 0; i <= 24; i++) { const u = i / 24, y = (64 - u * 60).toFixed(1); a += `${i ? 'L' : 'M'}${(-en(A, u) * s * .24).toFixed(1)} ${y}`; b = `L${(en(M, u) * s * .24).toFixed(1)} ${y}` + b; } return a + b + 'Z'; };
  return `<path transform="translate(17 0)" d="${d(1)}"/><path transform="translate(45 0)" d="${d(-1)}"/>`;
})();
const pares = lleno => `<svg class="fm-par ${lleno ? 'lleno' : ''}" viewBox="0 0 62 68" aria-hidden="true">${PAR}</svg>`;

const termometro = t => { const h = t == null ? 0 : Math.min(1, t / 200) * 92, c = t == null ? '#d5d9df' : t >= SACAR ? '#d9631e' : t >= PIEZAS ? '#e79a3c' : '#2b8ff2';
  return `<svg class="fm-termo" viewBox="0 0 74 136" aria-hidden="true"><rect x="10" y="4" width="24" height="112" rx="12" fill="#e9edf3"/><circle cx="22" cy="114" r="18" fill="${c}"/><rect x="15" y="${108 - h}" width="14" height="${h + 8}" rx="7" fill="${c}"/>${[SACAR, PIEZAS].map(v => `<path d="M36 ${108 - v / 200 * 92}h7" stroke="#62676e" stroke-width="1.5"/><text x="46" y="${112 - v / 200 * 92}">${v}°</text>`).join('')}</svg>`; };
const reloj = p => `<svg class="fm-reloj" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50"/><circle class="va" cx="60" cy="60" r="50" stroke-dasharray="${p * 314.16} 999" transform="rotate(-90 60 60)"/><text x="60" y="71">${Math.floor(p * 100)} %</text></svg>`;

// Medidas en píxeles de cada foto (app/imagenes): la pantalla, el cilindro (la cámara de impresión que se saca) y el hueco del láser.
const PANTALLA = (modo, txt, sub, p) => `<rect width="202" height="128" rx="4" fill="#0b0d11"/><circle cx="20" cy="38" r="8" fill="${{ off: '#8a93a0', enfr: '#ff9a4d', mal: '#ff5a4d', impr: '#62bcff' }[modo] ?? '#4fd08a'}"/><text x="36" y="47" fill="#fff" font-weight="700" font-size="25">${esc(txt)}</text>${sub ? `<text x="14" y="84" fill="#c9d3e0" font-size="22">${esc(sub)}</text>` : ''}${p == null ? '' : `<rect x="14" y="100" width="174" height="9" rx="4.5" fill="#2f3742"/><rect x="14" y="100" width="${174 * p}" height="9" rx="4.5" fill="#62bcff"/>`}`;
const CIL = { x: 458, y: 512, w: 170, h: 332 };   // en la foto abierta
const MAQUINA = `<div class="fm-foto cerrada"><img src="imagenes/fuse-cerrada.png" alt="Fuse 1+ cerrada" draggable="false"><svg viewBox="0 0 798 1142" aria-hidden="true"><g transform="matrix(1.035 -.043 .006 1.09 185 96)" data-fm="pantalla1"></g></svg></div>
  <div class="fm-foto abierta"><img src="imagenes/fuse-abierta.png" alt="Fuse 1+ con la puerta abierta" draggable="false"><svg viewBox="0 0 924 976" aria-hidden="true"><defs><radialGradient id="fmLuz"><stop stop-color="#ff8a2a" stop-opacity=".75"/><stop offset="1" stop-color="#ff8a2a" stop-opacity="0"/></radialGradient></defs><g transform="translate(493 58)" data-fm="pantalla2"></g><g data-fm="cilindro"></g></svg></div>
  <svg class="fm-lineas" viewBox="0 0 1435 976" aria-hidden="true"><path d="M${CIL.x + CIL.w} ${CIL.y}L947 118V912L${CIL.x + CIL.w} ${CIL.y + CIL.h}Z"/></svg>`;

// qué está pasando y qué lote mostrar
export function mirarFuse(m, d, lotes) {
  const fase = d?.fase ?? 'libre', de = t => t && lotes.find(l => (l.trabajo && limpio(l.trabajo) === t.trabajo) || (t.lote && l.carpeta === t.lote));
  const cola = lotes.filter(l => l.estado === 'enviado' && !l.trabajoVisto?.inicio && !Object.keys(l.pasos ?? {}).some(k => k !== 'pac')).sort((a, b) => String(a.enviado).localeCompare(String(b.enviado)));
  if (!m) return { modo: 'off', cola };
  const g = limpio(m.guid), t = d?.trabajos?.find(x => x.trabajo === g), enfria = fase === 'enfriando' || fase === 'tibia';
  if (g && !enfria) return { modo: 'impr', lote: de(t ?? { trabajo: g }), t, cola, parada: ['detenida', 'siguio', 'empezo'].includes(d?.eventos?.[0]?.tipo) && d.eventos[0].tipo === 'detenida' };
  if (enfria) { const u = (d.trabajos ?? []).filter(x => x.fin).sort((a, b) => new Date(b.fin) - new Date(a.fin))[0], lote = de(u); if (!lote?.pasos?.sacada) return { modo: 'enfr', tibia: fase === 'tibia', lote, t: u, cola }; }
  return { modo: 'libre', lote: cola[0], cola };
}

// h = { fuse, estado, material, ponerIP, revisar, irA, preparar, puedeIP, pedir }
export function pintarMaquina(cuerpo, ctx, h) {
  let vivo = true, tReloj = null, tLotes = null, lotes = [], cam = null, cargado = null, sel = null, aviso = '', puerta = null, antes = '';   // puerta: lo que se eligió a mano; vale hasta que cambie lo que hace la Fuse
  cuerpo.innerHTML = `<div class="fm"><div class="fm-g">
    <div class="fm-maq">${MAQUINA}<div class="fm-camara"><canvas tabindex="0" aria-label="Plantillas dentro de la cámara de impresión. Se gira arrastrando o con las flechas."></canvas><div class="fm-sobre" data-fm="sobre"></div></div><button type="button" class="pil gris mini fm-puerta" data-puerta></button></div>
    <div class="fm-lado"><div class="fm-dato" data-fm="estado"></div><div class="fm-dos"><div class="fm-dato" data-fm="cama"></div><div data-fm="polvo"></div></div><div class="fm-lote" data-fm="lote"></div></div>
    <div class="fm-col"><div class="maq-tarjeta fm-avisos"><div class="fm-cab"><h3>Avisos</h3><details class="fm-info"><summary title="Datos de la máquina">Datos de la máquina</summary><div data-fm="info"></div></details></div><div class="fm-lista" data-fm="avisos"></div>${HTML_PREF}</div>
      <div class="maq-tarjeta fm-mant"><div class="fm-cab"><h3>Mantenimiento</h3><button type="button" class="pil gris mini" data-ir="mantenimiento">Ver todo</button></div><div data-fm="mant"><p class="nota">Leyendo…</p></div></div></div></div></div>`;
  const en = k => cuerpo.querySelector(`[data-fm="${k}"]`), poner = (k, html) => { const e = en(k); if (e && e.puesto !== html) { e.puesto = html; e.innerHTML = html; } };
  conectarPref(cuerpo);
  try { cam = crearCamara(cuerpo.querySelector('canvas')); } catch (e) { console.error('cámara de la Fuse', e); }

  async function cargar(lote) {   // las plantillas de verdad: un STL por pieza, ya en su lugar
    const k = lote?.carpeta ?? ''; if (cargado === k || !cam) return; cargado = k; sel = null; cam.vaciar(); aviso = lote ? 'Cargando las plantillas…' : '';
    let faltan = 0;
    for (const p of lote?.piezas ?? []) { try { const b = await ctx.leerPieza(lote.carpeta, p.archivo); if (!vivo || cargado !== k) return; cam.agregar(leerSTL(b), p.paciente); await new Promise(s => setTimeout(s)); } catch { faltan++; } if (!vivo || cargado !== k) return; }
    aviso = faltan ? `${faltan} de ${lote.piezas.length} plantillas no se pudieron leer de la carpeta.` : ''; pintar();
  }

  function pintar() {
    if (!vivo || !cuerpo.isConnected) return;
    const e = h.estado(), m = h.fuse(), d = avisosFuse(), x = mirarFuse(m, d, unir(lotes, d?.trabajos ?? [])), { modo, lote } = x, off = modo === 'off', cama = m?.cama ?? null;
    const total = lote?.alto ? Math.round(lote.alto / CAPA) : null, ini = x.t?.inicio && +new Date(x.t.inicio);
    const pct = modo !== 'impr' ? null : ini && m.faltan ? Math.min(.99, Math.max(0, (Date.now() - ini) / (Date.now() - ini + m.faltan * 1000))) : total && m.capa ? Math.min(.99, m.capa / total) : null;
    const nombre = off ? (!e ? 'Buscando…' : 'Sin conexión') : modo === 'impr' ? (x.parada ? 'Detenida' : m.faltan ? 'Imprimiendo' : 'Con un trabajo') : modo === 'enfr' ? 'Enfriando' : 'Libre';
    cargar(lote);
    cam?.poner({ nivel: modo === 'impr' ? (m.capa ?? 0) * CAPA : modo === 'enfr' ? (lote?.alto ?? 0) + 3 : 0, capa: modo === 'impr', calor: modo === 'enfr', sel });
    const ahora = modo + (lote?.carpeta ?? ''); if (ahora !== antes) { antes = ahora; puerta = null; }
    const abierta = puerta ?? (modo === 'impr' || modo === 'enfr' || !!lote), fm = cuerpo.querySelector('.fm-maq'), bp = cuerpo.querySelector('[data-puerta]');
    fm.classList.toggle('con-puerta', abierta); bp.textContent = abierta ? 'Cerrar la puerta' : 'Abrir la puerta';
    const pant = PANTALLA(x.parada ? 'mal' : modo, nombre, off ? '' : pct != null ? `${Math.floor(pct * 100)} %` : cama == null ? '' : `cama ${n0(cama)} °C`, pct); poner('pantalla1', pant); poner('pantalla2', pant);
    const lleno = Math.min(1, (modo === 'impr' ? (m.capa ?? 0) * CAPA : modo === 'enfr' ? lote?.alto ?? 0 : 0) / 300) * CIL.h;
    poner('cilindro', `${modo === 'impr' && !x.parada && m.capa ? '<ellipse cx="545" cy="410" rx="120" ry="70" fill="url(#fmLuz)"/>' : ''}<rect x="${CIL.x}" y="${CIL.y + CIL.h - lleno}" width="${CIL.w}" height="${lleno}" fill="${modo === 'enfr' ? '#ff7a2a' : '#2b8ff2'}" opacity=".38"/><rect class="borde" x="${CIL.x}" y="${CIL.y}" width="${CIL.w}" height="${CIL.h}" rx="8"/>`);
    poner('cama', `${termometro(cama)}<div><div class="fm-num">${cama == null ? '–' : `${n0(cama)} °C`}</div><b>cama</b>${modo === 'libre' && cama != null && cama < PIEZAS ? '<div class="nota">fría</div>' : ''}</div>`);
    poner('polvo', off ? '' : `<b class="fm-mat">${esc(h.material(m) || 'Material no informado')}</b>${m.credito ? `<div class="nota">crédito de polvo<br>${String(Math.round(m.credito / 100) / 10).replace('.', ',')} kg</div>` : ''}`);
    const boton = (dato, t, c = 'negra') => `<button type="button" class="pil ${c} mini" ${dato}>${t}</button>`;
    poner('estado', off ? `<div><div class="fm-num ${e ? 'mal' : ''}">${nombre}</div><p class="nota">${esc(!e ? 'Preguntando a la Fuse.' : !e.preform ? e.motivo : e.ip ? `No contesta en ${e.ip}. Revise que esté encendida.` : 'Falta poner su IP.')}</p>${e?.preform && h.puedeIP() ? boton('data-ip', e.ip ? 'Cambiar IP' : 'Conectar la Fuse…') : ''}</div>`
      : modo === 'impr' ? `${pct == null ? '' : reloj(pct)}<div>${x.parada ? `<div class="fm-num mal">Detenida</div><p class="nota">${esc(d.eventos[0].motivo)}</p>` : m.faltan ? `<div class="fm-num">${corto(m.faltan)}</div><b>faltan</b><div class="nota">termina ${esc(h.hora(Date.now() + m.faltan * 1000))}</div>` : '<div class="fm-num">Con un trabajo</div><div class="nota">Todavía no informa cuánto falta.</div>'}${m.capa ? `<div class="nota">capa ${n0(m.capa)}${total ? ` de ${n0(total)}` : ''}</div>` : ''}</div>`
      : modo === 'enfr' ? `<div><div class="fm-num calor">${cama == null ? 'Enfriando' : `${n0(Math.max(1, cama - (x.tibia ? PIEZAS : SACAR)))} °C`}</div><b>${cama == null ? '' : `le falta enfriar para sacar ${x.tibia ? 'las piezas' : 'la cámara'}`}</b><p class="nota">${x.tibia ? 'Ya se puede sacar la cámara. Las piezas, a 50 °C, para que no se deformen.' : 'No abrir todavía. La cámara se saca a menos de 100 °C.'}</p></div>`
      : `<div><div class="fm-num bien">Libre</div><b>${x.cola.length ? `${x.cola.length} lote${x.cola.length > 1 ? 's esperan' : ' espera'} en su cola` : 'Sin lotes enviados'}</b><p class="nota">${x.cola.length ? 'Se inicia en la pantalla de la Fuse.' : 'Arme uno y envíelo desde aquí.'}</p>${x.cola.length ? '' : boton('data-preparar', 'Preparar un lote')}</div>`);
    const pac = [...new Set((lote?.piezas ?? []).map(p => p.paciente))];
    poner('lote', lote ? `<b>${modo === 'libre' ? 'Próximo lote' : 'En la cámara'}</b><div class="nota">${lote.piezas.length} piezas · ${Math.round(lote.alto ?? 0)} mm de alto</div><div class="fm-pac">${pac.map((p, i) => { const n = lote.piezas.filter(q => q.paciente === p).length;
      return `<button type="button" data-pac-ver="${i}" aria-pressed="${sel === p}">${pares(modo !== 'libre')}<span><b>${esc(p)}</b><small>${n} pieza${n > 1 ? 's' : ''}</small></span></button>`; }).join('')}</div>` : modo === 'impr' || modo === 'enfr' ? '<p class="nota">Este trabajo no se envió desde el programa: no se sabe qué plantillas tiene.</p>' : '');
    poner('sobre', aviso || (cam ? '' : 'Esta PC no puede mostrar el 3D.'));
    const dato = (t, v) => `<dt>${t}</dt><dd>${esc(v || 'no lo informa')}</dd>`;
    poner('info', m ? `<dl class="al-ficha">${dato('Nombre', m.id)}${dato('IP', m.ip)}${dato('Cilindro', m.cilindro)}${dato('Polvo', m.polvo)}${dato('Firmware', m.firmware)}</dl>${h.puedeIP() ? boton('data-ip', 'Cambiar IP', 'gris') : ''}` : '<p class="nota">Sin conexión con la Fuse.</p>');
    const l = (d?.eventos ?? []).filter(v => TEXTO_FUSE[v.tipo]).slice(0, 10);
    poner('avisos', l.length ? `<ul>${l.map(v => `<li><i class="${DE[v.tipo][0]}">${ico(DE[v.tipo][1])}</i><div title="${esc(v.lote)}"><b>${esc(TEXTO_FUSE[v.tipo][1].replace(/^Fuse: /, '').replace(/^./, c => c.toUpperCase()))}</b><span class="nota">${fecha(+new Date(v.hora))}${v.tipo === 'detenida' && v.motivo ? ' · ' + esc(v.motivo) : ''}</span></div></li>`).join('')}</ul>` : '<p class="nota">Todavía no hay avisos: aparecen con la próxima impresión.</p>');
  }
  cuerpo.querySelector('.fm').onclick = async ev => { const b = ev.target.closest('button, .fm-foto'); if (!b) return;
    if ('puerta' in b.dataset || b.matches('.fm-foto')) { puerta = !cuerpo.querySelector('.fm-maq').classList.contains('con-puerta'); return pintar(); }
    if (b.dataset.pacVer != null) { const p = b.querySelector('b').textContent; sel = sel === p ? null : p; pintar(); cuerpo.querySelector(`[data-pac-ver="${b.dataset.pacVer}"]`)?.focus(); }
    else if (b.dataset.ir) h.irA(b.dataset.ir); else if ('preparar' in b.dataset) h.preparar(); else if ('ip' in b.dataset) { if (await h.ponerIP()) pintar(); } };

  async function mantenimiento() {
    let t; try { t = (await h.pedir('mantenimiento')).tareas; } catch (e) { return poner('mant', `<p class="nota">No se pudo leer: ${esc(e.message)}</p>`); }
    if (!vivo) return;
    const l = t.filter(x => x.equipo === 'fuse' && x.cada && x.van != null).sort((a, b) => (a.cada - a.van) - (b.cada - b.van)).slice(0, 3), C = 163.36;
    poner('mant', l.length ? `<div class="fm-anillos">${l.map(x => { const f = Math.min(1, x.van / x.cada), q = Math.max(0, x.cada - x.van); return `<div class="${x.estado}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26"/><circle class="va" cx="32" cy="32" r="26" stroke-dasharray="${C * f} 999" transform="rotate(-90 32 32)"/><text x="32" y="37">${x.estado === 'toca' ? 'ya' : `${n0(q)} h`}</text></svg>${esc(x.tarea)}</div>`; }).join('')}</div>`
      : '<p class="nota">Falta decirle cuántas horas quedan para cada tarea. Se ponen una vez, con "Ajustar".</p>');
  }
  async function leer() { try { lotes = await ctx.leerLotes(); } catch (e) { console.error('lotes de la Fuse', e); } if (!vivo) return; pintar(); clearTimeout(tLotes); tLotes = setTimeout(leer, 120e3); }
  const seguir = async () => { await h.revisar(); if (!vivo || !cuerpo.isConnected) return; pintar(); tReloj = setTimeout(seguir, 10e3); };
  const soltar = alCambiarAvisos(pintar);
  leerAvisos().catch(() => {}); mantenimiento(); leer(); tReloj = setTimeout(seguir, 1500);
  return () => { vivo = false; clearTimeout(tReloj); clearTimeout(tLotes); soltar(); cam?.soltar(); };
}
