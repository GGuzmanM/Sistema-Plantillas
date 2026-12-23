// Fuse 1+ → En la máquina → Lotes y Fallas (Ernesto, 2026-12-23).
//   Lotes: enfriando → sacada → limpia → revisada → entregada, con quién y cuándo. Los tres primeros son del lote entero; revisar y
//   entregar, de cada paciente. Se guarda en lote.json (pasos). "Enfriando" se marca solo cuando el servidor vio terminar la impresión.
//   Fallas: Fuse/Fallas/<id>.json y su foto; con la pieza, el material y el lugar que tenía en la cámara, para ver si se repite.
import { esc, n1, fecha } from './enMaquina.js';
import { leerAvisos } from './fuseAvisos.js';

const PASOS = [['enfriando', 'Enfriando'], ['sacada', 'Sacada'], ['limpia', 'Limpia']], PAC = [['revisada', 'Revisada'], ['entregada', 'Entregada']];
export const TIPOS = { deformada: ['Deformada', '#e0a100'], quebrada: ['Quebrada', '#b3261e'], sinterizada: ['Mal sinterizada', '#6b3fa0'], otra: ['Otra', '#5f6368'] };
const pacientesDe = l => [...new Set((l.piezas ?? []).map(p => p.paciente))];
const completo = l => { const p = pacientesDe(l); return p.length > 0 && p.every(x => l.pasos?.pac?.[x]?.entregada); };
// lo que vio el servidor del trabajo de ese lote (se une por el número de trabajo o por el nombre con que se envió)
export const unir = (lotes, trabajos) => lotes.map(l => {
  const t = trabajos.find(x => (l.trabajo && x.trabajo === String(l.trabajo).replace(/[{}]/g, '').toLowerCase()) || (x.lote && x.lote === l.carpeta)); if (!t) return l;
  const pasos = { ...l.pasos }; if (t.fin && !t.detenida && !pasos.enfriando) pasos.enfriando = { fecha: t.fin, quien: 'la Fuse' };
  return { ...l, pasos, trabajoVisto: t };
});

export async function pintarLotes(cuerpo, ctx, P, mat) {
  cuerpo.innerHTML = '<div class="maq-tarjeta"><p class="nota">Leyendo los lotes…</p></div>';
  let lotes, fallas = [], trabajos = [];
  const leer = async () => { [lotes, fallas, trabajos] = await Promise.all([ctx.leerLotes(), ctx.leerFallas().catch(() => []), leerAvisos().then(d => d.trabajos).catch(() => [])]); lotes = unir(lotes, trabajos); };
  try { await leer(); } catch (e) { cuerpo.innerHTML = `<div class="maq-tarjeta"><p class="nota">No se pudieron leer los lotes: ${esc(e.message)}</p></div>`; return; }
  const puedo = P('modificar'), quien = () => ctx.usuario?.() ?? '';
  const chip = (h, txt, dato, activo = true) => `<button type="button" class="fu-paso ${h ? 'hecho' : ''}" ${dato} aria-pressed="${!!h}" ${puedo && activo ? '' : 'disabled'} title="${h ? 'Clic para desmarcar' : 'Clic para marcar'}"><b>${txt}</b><small>${h ? `${fecha(+new Date(h.fecha))}${h.quien ? ' · ' + esc(h.quien) : ''}` : 'pendiente'}</small></button>`;
  const estadoDe = l => {
    const t = l.trabajoVisto, p = l.pasos ?? {};
    if (completo(l)) return ['bien', 'Entregado']; if (t?.detenida && !p.enfriando) return ['mal', 'Se detuvo'];
    if (p.limpia) return ['bien', 'Por revisar y entregar']; if (p.sacada) return ['ojo', 'Por limpiar']; if (p.enfriando) return ['ojo', 'Enfriando'];
    if (t?.inicio && !t.fin) return ['info', 'Imprimiendo']; if (l.estado === 'impreso') return ['ojo', 'Impreso']; if (l.estado === 'enviado') return ['info', 'En la cola de la Fuse']; return ['', 'Guardado'];
  };
  const tarjeta = (l, i) => {
    const [cl, txt] = estadoDe(l), nf = fallas.filter(f => f.carpeta === l.carpeta).length;
    return `<div class="maq-tarjeta fu-lote"><div class="fu-lote-cab"><div><h3>${esc(l.nombre)} <span class="maq-etq ${cl}">${txt}</span></h3>
        <p class="nota">${l.piezas?.length ?? 0} piezas · ${esc(mat(l.material))} · ${Math.round(l.alto ?? 0)} mm de alto · guardado ${fecha(+new Date(l.creado))}${l.guardadoPor ? ' por ' + esc(l.guardadoPor) : ''}${nf ? ` · <b class="fu-mal">${nf} falla${nf > 1 ? 's' : ''}</b>` : ''}</p></div>
        ${puedo ? `<button class="pil gris mini" data-falla="${i}">Anotar falla…</button>` : ''}</div>
      <div class="fu-pasos">${PASOS.map(([k, n]) => chip(l.pasos?.[k], n, `data-paso="${i}|${k}"`)).join('<i aria-hidden="true">→</i>')}</div>
      <div class="tabla-ancha"><table class="maq-tabla fu-pac"><tbody>${pacientesDe(l).map((p, j) => { const n = l.piezas.filter(x => x.paciente === p).length;
        return `<tr><td><b>${esc(p)}</b><div class="nota">${n} pieza${n > 1 ? 's' : ''}</div></td><td><div class="fu-pasos">${PAC.map(([k, t]) => chip(l.pasos?.pac?.[p]?.[k], t, `data-pac="${i}|${j}|${k}"`)).join('<i aria-hidden="true">→</i>')}</div></td></tr>`; }).join('')}</tbody></table></div>
      ${puedo && pacientesDe(l).length > 1 && !completo(l) ? `<div class="fu-todos">${PAC.map(([k, t]) => pacientesDe(l).some(p => !l.pasos?.pac?.[p]?.[k]) ? `<button class="pil gris mini" data-todos="${i}|${k}">Todos: ${t.toLowerCase()}</button>` : '').join('')}</div>` : ''}</div>`;
  };
  const pintar = () => {
    if (!cuerpo.isConnected) return;
    const abiertos = lotes.map((l, i) => [l, i]).filter(([l]) => !completo(l)), listos = lotes.map((l, i) => [l, i]).filter(([l]) => completo(l));
    const cuenta = f => abiertos.filter(([l]) => f(l.pasos ?? {}, l)).length, abierta = cuerpo.querySelector('.fu-listos')?.open;
    cuerpo.innerHTML = `<div class="maq-tarjeta"><div class="maq-numeros">
        <div><strong>${cuenta((p, l) => !p.enfriando && !p.sacada && !p.limpia && l.estado !== 'impreso')}</strong><span>por imprimir</span></div><div><strong>${cuenta((p, l) => !p.sacada && !p.limpia && (p.enfriando || l.estado === 'impreso'))}</strong><span>enfriando</span></div>
        <div><strong>${cuenta(p => p.sacada && !p.limpia)}</strong><span>por limpiar</span></div><div><strong>${cuenta(p => p.limpia)}</strong><span>por revisar y entregar</span></div><div><strong>${listos.length}</strong><span>entregados</span></div></div></div>
      ${abiertos.map(([l, i]) => tarjeta(l, i)).join('') || '<div class="maq-tarjeta"><p class="nota">No hay lotes pendientes. Se guardan o se envían desde Preparar.</p></div>'}
      ${listos.length ? `<details class="fu-listos" ${abierta ? 'open' : ''}><summary>Entregados (${listos.length})</summary>${listos.slice(0, 60).map(([l, i]) => tarjeta(l, i)).join('')}</details>` : ''}`;
    const cambiar = async (l, f) => {   // f(pasos, marca): sobre lo último que haya en la carpeta, por si otra PC marcó algo
      cuerpo.querySelectorAll('button').forEach(b => { b.disabled = true; });
      const m = { fecha: new Date().toISOString(), quien: quien() };
      try { await ctx.marcarLote(l.carpeta, j => { const p = structuredClone({ ...j.pasos, pac: j.pasos?.pac ?? {} }); if (!p.enfriando && l.pasos?.enfriando) p.enfriando = l.pasos.enfriando; f(p, m);
        return { pasos: p, ...((p.enfriando || p.sacada || p.limpia) && j.estado !== 'impreso' ? { estado: 'impreso', impreso: p.enfriando?.fecha ?? m.fecha } : {}) }; }); await leer(); } catch (e) { alert(e.message); }
      pintar();
    };
    const seguro = (h, txt) => !h || confirm(`¿Desmarcar "${txt}"?\nLo marcó ${h.quien || '–'} el ${fecha(+new Date(h.fecha))}.`);
    cuerpo.querySelectorAll('[data-paso]').forEach(b => b.onclick = () => { const [i, k] = b.dataset.paso.split('|'), l = lotes[+i], h = l.pasos?.[k], n = PASOS.findIndex(x => x[0] === k);
      if (h && k === 'enfriando' && h.quien === 'la Fuse') return alert('Lo marcó la Fuse al terminar de imprimir.');
      if (h && Object.keys(l.pasos?.pac ?? {}).length ? !confirm(`¿Desmarcar "${PASOS[n][1]}"?\nTambién se desmarcan las revisiones y entregas de los pacientes de este lote.`) : !seguro(h, PASOS[n][1])) return;
      cambiar(l, (p, m) => { if (h) { for (const [x] of PASOS.slice(n)) delete p[x]; p.pac = {}; } else for (const [x] of PASOS.slice(0, n + 1)) p[x] ??= m; }); });
    const dePac = (p, pac, k, m) => { p.pac[pac] ??= {}; if (k === 'entregada') p.pac[pac].revisada ??= m; p.pac[pac][k] ??= m; for (const [x] of PASOS) p[x] ??= m; };
    cuerpo.querySelectorAll('[data-pac]').forEach(b => b.onclick = () => { const [i, j, k] = b.dataset.pac.split('|'), l = lotes[+i], pac = pacientesDe(l)[+j], h = l.pasos?.pac?.[pac]?.[k];
      if (!seguro(h, `${pac}: ${PAC.find(x => x[0] === k)[1].toLowerCase()}`)) return;
      cambiar(l, (p, m) => { if (!h) return dePac(p, pac, k, m); if (p.pac[pac]) { delete p.pac[pac][k]; if (k === 'revisada') delete p.pac[pac].entregada; } }); });
    cuerpo.querySelectorAll('[data-todos]').forEach(b => b.onclick = () => { const [i, k] = b.dataset.todos.split('|'), l = lotes[+i]; if (confirm(`¿Marcar como ${k} las plantillas de los ${pacientesDe(l).length} pacientes de este lote?`)) cambiar(l, (p, m) => pacientesDe(l).forEach(x => dePac(p, x, k, m))); });
    cuerpo.querySelectorAll('[data-falla]').forEach(b => b.onclick = async () => { if (await pedirFalla(lotes[+b.dataset.falla], ctx, quien())) { try { await leer(); } catch { /* queda lo anterior */ } pintar(); } });
  };
  pintar();
}

// foto más chica (1600 px) para que la carpeta compartida no crezca
async function achicar(f) {
  let b; try { b = await createImageBitmap(f); } catch { throw new Error('Esa foto no se pudo abrir. Use JPG o PNG (las HEIC de iPhone no sirven).'); }
  const e = Math.min(1, 1600 / Math.max(b.width, b.height)), c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * e), height: Math.round(b.height * e) });
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, mal) => c.toBlob(x => (x ? ok(x) : mal(new Error('No se pudo preparar la foto.'))), 'image/jpeg', 0.82));
}
function pedirFalla(l, ctx, quien) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'fu-dialogo'; let hecho = false;
    d.innerHTML = `<form><h3>Anotar una falla</h3><p class="nota">${esc(l.nombre)}</p>
      <label>Pieza<select name="pieza" required><option value="">Elija la pieza…</option>${(l.piezas ?? []).map((p, i) => `<option value="${i}">${esc(p.nombre)}${p.etiqueta ? ` (${esc(p.etiqueta)})` : ''}</option>`).join('')}</select></label>
      <fieldset><legend>Qué pasó</legend>${Object.entries(TIPOS).map(([k, [n]]) => `<label><input type="radio" name="tipo" value="${k}" required> ${n}</label>`).join('')}</fieldset>
      <label>Nota<textarea name="nota" rows="3" maxlength="600" placeholder="Por ejemplo: se dobló la punta"></textarea></label>
      <label>Foto<input type="file" name="foto" accept="image/jpeg,image/png,image/webp"></label><img alt="Foto de la falla" hidden>
      <p class="fu-mal" role="alert"></p><div class="fu-dialogo-bot"><button type="button" class="pil gris">Cancelar</button><button type="submit" class="pil negra">Guardar falla</button></div></form>`;
    (document.getElementById('inicio') ?? document.body).append(d);
    const f = d.querySelector('form'), img = d.querySelector('img'), err = d.querySelector('[role=alert]'); let foto = null, url = null;
    f.elements.foto.onchange = async () => { err.textContent = ''; foto = null; img.hidden = true; const a = f.elements.foto.files[0]; if (!a) return; try { foto = await achicar(a); if (url) URL.revokeObjectURL(url); img.src = url = URL.createObjectURL(foto); img.hidden = false; } catch (e) { err.textContent = e.message; f.elements.foto.value = ''; } };
    d.querySelector('button[type=button]').onclick = () => d.close();
    f.onsubmit = async ev => {
      ev.preventDefault(); const b = f.querySelector('[type=submit]'), p = l.piezas[+f.elements.pieza.value]; b.disabled = true; err.textContent = '';
      try {
        await ctx.guardarFalla({ id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, fecha: new Date().toISOString(), quien, carpeta: l.carpeta, lote: l.nombre, material: l.material, modelo: l.modelo, ajuste: l.ajuste ?? '', impreso: l.impreso ?? null,
          pieza: p.archivo, nombre: p.nombre, paciente: p.paciente, lugar: p.lugar ?? null, tipo: f.elements.tipo.value, nota: f.elements.nota.value.trim(), foto: !!foto }, foto);
        hecho = true; d.close();
      } catch (e) { err.textContent = e.message; b.disabled = false; }
    };
    d.onclose = () => { if (url) URL.revokeObjectURL(url); d.remove(); res(hecho); };
    d.showModal();
  });
}

export async function pintarFallas(cuerpo, ctx, P, mat) {
  cuerpo.innerHTML = '<div class="maq-tarjeta"><p class="nota">Leyendo las fallas…</p></div>';
  let fallas, lotes; try { [fallas, lotes] = await Promise.all([ctx.leerFallas(), ctx.leerLotes()]); } catch (e) { cuerpo.innerHTML = `<div class="maq-tarjeta"><p class="nota">No se pudieron leer: ${esc(e.message)}</p></div>`; return; }
  if (!cuerpo.isConnected) return;
  const con = lotes.filter(l => l.estado === 'impreso' || fallas.some(f => f.carpeta === l.carpeta)), piezas = con.flatMap(l => (l.piezas ?? []).map(p => ({ ...p, material: l.material, carpeta: l.carpeta })));
  const malas = new Set(fallas.map(f => f.carpeta + '|' + f.pieza)), pct = (a, b) => (b ? `${n1(a / b * 100)} %` : '–');
  // cuántas fallaron de las impresas en cada grupo: así se ve si un material o un lugar falla más, y no solo si se usa más
  const tabla = (tit, grupos) => `<table class="maq-tabla"><thead><tr><th>${tit}</th><th>Impresas</th><th>Con falla</th><th>%</th></tr></thead><tbody>${grupos.map(([n, l]) => { const m = l.filter(p => malas.has(p.carpeta + '|' + p.archivo)).length; return `<tr><td>${esc(n)}</td><td>${l.length}</td><td>${m}</td><td><b>${pct(m, l.length)}</b></td></tr>`; }).join('')}</tbody></table>`;
  const ubic = piezas.filter(p => p.lugar), por = (f, ns) => ns.map(n => [n, ubic.filter(p => f(p.lugar) === n)]);
  const nivel = l => (l.z < 100 ? 'Abajo' : l.z < 200 ? 'Al medio' : 'Arriba'), pared = l => (Math.min(l.x, l.y, 165 - l.x, 165 - l.y) < 35 ? 'Cerca de la pared' : 'Al centro');
  const puntos = fallas.filter(f => f.lugar);
  const mapa = `<svg viewBox="-8 -8 181 181" class="fu-mapa" role="img" aria-label="Fallas vistas desde arriba de la cámara"><rect x="0" y="0" width="165" height="165" rx="16"/><rect class="centro" x="35" y="35" width="95" height="95" rx="4"/>
    ${puntos.map(f => `<circle cx="${f.lugar.x}" cy="${165 - f.lugar.y}" r="4" fill="${TIPOS[f.tipo]?.[1] ?? '#5f6368'}"><title>${esc(f.nombre)} · ${esc(TIPOS[f.tipo]?.[0] ?? '')} · a ${Math.round(f.lugar.z)} mm de altura</title></circle>`).join('')}</svg>`;
  cuerpo.innerHTML = `<div class="maq-tarjeta"><div class="maq-numeros"><div><strong>${fallas.length}</strong><span>fallas anotadas</span></div><div><strong>${pct(piezas.filter(p => malas.has(p.carpeta + '|' + p.archivo)).length, piezas.length)}</strong><span>de las piezas impresas</span></div>
        ${Object.entries(TIPOS).slice(0, 3).map(([k, [n]]) => `<div><strong>${fallas.filter(f => f.tipo === k).length}</strong><span>${n.toLowerCase()}${fallas.filter(f => f.tipo === k).length === 1 ? '' : 's'}</span></div>`).join('')}</div>
      <p class="nota">Las fallas se anotan en Lotes → "Anotar falla…". Con pocas impresiones los porcentajes todavía no dicen mucho.</p></div>
    ${fallas.length ? `<div class="maq-fila"><div class="maq-tarjeta"><h3>¿Se repite por material?</h3>${tabla('Material', [...new Set(piezas.map(p => p.material))].map(k => [mat(k), piezas.filter(p => p.material === k)]))}</div>
      <div class="maq-tarjeta"><h3>¿Se repite por posición?</h3>${ubic.length ? `${tabla('Altura', por(nivel, ['Arriba', 'Al medio', 'Abajo']))}${tabla('Lugar', por(pared, ['Al centro', 'Cerca de la pared']))}` : '<p class="nota">Los lotes guardados antes del 23/12/2026 no tienen la posición de cada pieza.</p>'}</div>
      ${puntos.length ? `<div class="maq-tarjeta"><h3>La cámara desde arriba</h3>${mapa}<p class="fu-leyenda">${Object.values(TIPOS).map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</p></div>` : ''}</div>
      <div class="maq-tarjeta"><h3>Todas las fallas</h3><div class="fu-fallas">${fallas.map((f, i) => `<article>${f.foto ? `<button type="button" class="fu-foto" data-foto="${i}" aria-label="Ver la foto grande"><img alt="Foto de la falla de ${esc(f.nombre)}"></button>` : '<div class="fu-foto nada">Sin foto</div>'}
        <div><b>${esc(f.nombre)}</b> <span class="maq-etq" style="background:${TIPOS[f.tipo]?.[1] ?? '#5f6368'};color:#fff">${esc(TIPOS[f.tipo]?.[0] ?? f.tipo)}</span><p>${esc(f.nota)}</p><p class="nota">${esc(f.lote)}<br>${esc(mat(f.material))}${f.lugar ? ` · ${nivel(f.lugar).toLowerCase()}, ${pared(f.lugar).toLowerCase()}` : ''} · ${fecha(+new Date(f.fecha))}${f.quien ? ' · ' + esc(f.quien) : ''}</p>
        ${P('eliminar') ? `<button class="pil gris mini" data-quitar="${i}">Quitar</button>` : ''}</div></article>`).join('')}</div></div>` : ''}`;
  cuerpo.querySelectorAll('[data-foto]').forEach(async b => { const u = await ctx.fotoFalla(fallas[+b.dataset.foto].id).catch(() => null); if (!u) { b.replaceWith(Object.assign(document.createElement('div'), { className: 'fu-foto nada', textContent: 'La foto no está' })); return; } b.firstElementChild.src = u; b.onclick = () => window.open(u, '_blank'); });
  cuerpo.querySelectorAll('[data-quitar]').forEach(b => b.onclick = async () => { const f = fallas[+b.dataset.quitar]; if (!confirm(`¿Quitar la falla de "${f.nombre}"? Deja de contar en los porcentajes.`)) return; b.disabled = true; try { await ctx.quitarFalla(f); pintarFallas(cuerpo, ctx, P, mat); } catch (e) { alert(e.message); b.disabled = false; } });
}
