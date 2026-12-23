// Sesión del usuario (Ernesto, 2026-12-15): antes de usar el programa se entra con usuario y contraseña. Lo valida el
// servidor común (servidor/servidor.js, en la PC del servidor): devuelve un JWT que vence a las 8 horas y los permisos
// de ese usuario por módulo (ver, agregar, modificar, eliminar). Cada 5 minutos se vuelven a pedir: si el
// administrador da de baja la cuenta o le cambia el rol, el programa lo nota solo.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CLAVE_TOKEN = 'plantillas.sesion', CLAVE_SERVIDOR = 'plantillas.servidorUsuarios';
export const NOMBRES_MODULO = { pacientes: 'Pacientes y diseños', biblioteca: 'Biblioteca', maquinas: 'Máquinas', fresado: 'Fresado', impresion: 'Impresión', reportes: 'Reportes', usuarios: 'Usuarios' };
const VERBO = { ver: 'ver', agregar: 'agregar', modificar: 'modificar', eliminar: 'eliminar' };

let sesion = null;          // { token, vence, usuario, permisos }
const alCambiar = new Set();
const guardado = k => { try { return localStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

// dirección del servidor: en la PC del servidor es localhost; las otras PC ponen la IP de esa PC (se elige al entrar)
export const servidorUsuarios = () => guardado(CLAVE_SERVIDOR) || 'http://localhost:8770';

export async function api(ruta, { metodo = 'GET', cuerpo, sinSesion = false } = {}) {
  let r;
  try {
    r = await fetch(servidorUsuarios() + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(sesion && !sinSesion ? { Authorization: 'Bearer ' + sesion.token } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  } catch { throw new Error(`No se pudo conectar con el servidor de usuarios (${servidorUsuarios()}). ¿Está prendida la PC del servidor y abierta su ventana?`); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && !sinSesion && ruta !== '/api/salir') { if (sesion) cerrar(d.error); throw new Error(d.error || 'Vuelva a entrar.'); }
  if (!r.ok) throw new Error(d.error || `El servidor respondió ${r.status}.`);
  return d;
}

export const usuario = () => sesion?.usuario ?? null;
export const tokenSesion = () => sesion?.token ?? null;   // para la conexión en vivo con la impresora (app/enMaquina.js)
export const esAdmin = () => !!sesion?.usuario?.administrador;
export function puede(modulo, accion = 'ver') { return !!sesion?.permisos?.[modulo]?.[accion]; }
// para guardar: sin permiso avisa y corta lo que se estaba haciendo
export function exigir(modulo, accion) {
  if (puede(modulo, accion)) return;
  const m = `Su usuario no tiene permiso para ${VERBO[accion]} en ${NOMBRES_MODULO[modulo] ?? modulo}. Si lo necesita, pídaselo al administrador.`;
  alert(m); throw Object.assign(new Error(m), { sinPermiso: true });
}
export const cambiosDeSesion = f => alCambiar.add(f);
const avisar = () => alCambiar.forEach(f => { try { f(sesion); } catch (e) { console.error(e); } });

// ---- pantalla de entrada ----
let capa = null, esperando = [];
function mostrarEntrada(mensaje = '') {
  capa ??= Object.assign(document.createElement('div'), { id: 'ingreso', className: 'ingreso' });
  if (!capa.isConnected) document.body.append(capa);
  for (const el of document.body.children) if (el !== capa) el.inert = true;
  capa.innerHTML = `<div class="lb ingreso-caja">
      <div class="campo-azul ingreso-lado"><span class="ing-marca">limablue plantillas</span><h1 class="tit">Bienvenido<br><b>de vuelta</b><i></i></h1>
        <p>Entre con su usuario. Lo que puede ver y cambiar depende de su rol.</p></div>
      <form class="ingreso-form" id="formIngreso" autocomplete="on">
        <h2 class="tit">Iniciar <b>sesión</b><i></i></h2>
        <label>Usuario<input id="ingUsuario" name="username" autocomplete="username" required maxlength="40" value="${esc(guardado('plantillas.ultimoUsuario') ?? '')}"></label>
        <label>Contraseña<input id="ingClave" name="password" type="password" autocomplete="current-password" required maxlength="72"></label>
        <p class="ing-error" id="ingError" role="alert">${esc(mensaje)}</p>
        <button class="pil negra" id="ingEntrar">Entrar</button>
        <details class="ing-serv"><summary>Servidor: ${esc(servidorUsuarios())}</summary>
          <label>Dirección del servidor de usuarios<input id="ingServidor" value="${esc(servidorUsuarios())}" placeholder="http://192.168.0.10:8770"></label>
          <p class="nota">En la PC del servidor es http://localhost:8770. En las otras PC, la dirección de esa PC en la red.</p></details>
      </form></div>`;
  const u = capa.querySelector('#ingUsuario'), c = capa.querySelector('#ingClave');
  (u.value ? c : u).focus();
  capa.querySelector('#formIngreso').onsubmit = async ev => {
    ev.preventDefault();
    const b = capa.querySelector('#ingEntrar'), err = capa.querySelector('#ingError'), sv = capa.querySelector('#ingServidor').value.trim().replace(/\/+$/, '');
    if (sv && sv !== servidorUsuarios()) {
      if (!/^https?:\/\/[\w.-]+(:\d+)?$/.test(sv)) { err.textContent = 'La dirección del servidor no es válida (ejemplo: http://192.168.0.10:8770).'; return; }
      guardar(CLAVE_SERVIDOR, sv);
    }
    b.disabled = true; b.textContent = 'Entrando…'; err.textContent = '';
    try {
      const d = await api('/api/ingresar', { metodo: 'POST', cuerpo: { usuario: u.value.trim(), clave: c.value }, sinSesion: true });
      guardar('plantillas.ultimoUsuario', d.usuario.usuario);
      abrir(d);
    } catch (e) { err.textContent = e.message; c.value = ''; c.focus(); b.disabled = false; b.textContent = 'Entrar'; }
  };
}
function ocultarEntrada() { capa?.remove(); for (const el of document.body.children) el.inert = false; }

function abrir(d) {
  sesion = { token: d.token, vence: d.vence, usuario: d.usuario, permisos: d.permisos };
  if (d.usuario.debeCambiar) return pedirCambioClave(true);   // sin guardar la sesión: al recargar vuelve a pedir entrar
  guardar(CLAVE_TOKEN, JSON.stringify(sesion));
  ocultarEntrada(); avisar();
  const e = esperando; esperando = []; e.forEach(f => f(sesion));
}
export function cerrar(mensaje = '') {
  if (sesion) api('/api/salir', { metodo: 'POST' }).catch(() => {});
  sesion = null; guardar(CLAVE_TOKEN, null); avisar(); mostrarEntrada(mensaje);
}

// cambio de contraseña: obligatorio la primera vez (cuenta creada por el administrador) o desde el menú del usuario
export function pedirCambioClave(obligado = false) {
  const v = Object.assign(document.createElement('dialog'), { className: 'lb ventana-clave' });
  v.innerHTML = `<form method="dialog" id="formClave"><h2 class="tit">Cambiar <b>contraseña</b><i></i></h2>
      ${obligado ? '<p class="nota">Es su primer ingreso: elija una contraseña propia que solo usted conozca.</p>' : ''}
      <label>Contraseña actual<input type="password" id="clActual" autocomplete="current-password" required maxlength="72"></label>
      <label>Nueva (mínimo 8 caracteres)<input type="password" id="clNueva" autocomplete="new-password" required minlength="8" maxlength="72"></label>
      <label>Repita la nueva<input type="password" id="clNueva2" autocomplete="new-password" required minlength="8" maxlength="72"></label>
      <p class="ing-error" id="clError" role="alert"></p>
      <div class="fila-b">${obligado ? '' : '<button type="button" class="pil gris" id="clCancelar">Cancelar</button>'}<button class="pil negra" id="clGuardar">Guardar</button></div></form>`;
  document.body.append(v); v.inert = false; v.showModal();
  if (obligado) v.oncancel = e => e.preventDefault();
  v.querySelector('#clCancelar')?.addEventListener('click', () => v.close());
  v.onclose = () => v.remove();
  v.querySelector('#formClave').onsubmit = async ev => {
    ev.preventDefault();
    const $v = s => v.querySelector(s), err = $v('#clError');
    if ($v('#clNueva').value !== $v('#clNueva2').value) { err.textContent = 'Las dos contraseñas nuevas no coinciden.'; return; }
    try {
      await api('/api/cambiar-clave', { metodo: 'POST', cuerpo: { actual: $v('#clActual').value, nueva: $v('#clNueva').value } });
      v.close(); sesion = null; guardar(CLAVE_TOKEN, null);
      mostrarEntrada('Contraseña cambiada. Entre con la nueva.');
    } catch (e) { err.textContent = e.message; }
  };
}

// Espera a que haya sesión (la guardada si todavía vale, o la pantalla de entrada)
export async function exigirSesion() {
  try { const s = JSON.parse(guardado(CLAVE_TOKEN) ?? 'null'); if (s?.token && s.vence > Date.now() + 60e3) sesion = s; } catch { /* nada guardado */ }
  if (sesion) {
    try {
      const d = await api('/api/yo');
      if (d.usuario.debeCambiar) { sesion = null; guardar(CLAVE_TOKEN, null); mostrarEntrada('El administrador le puso una contraseña nueva: entre y cámbiela.'); }
      else { sesion.usuario = d.usuario; sesion.permisos = d.permisos; guardar(CLAVE_TOKEN, JSON.stringify(sesion)); }
    }
    catch (e) { if (sesion) { sesion = null; guardar(CLAVE_TOKEN, null); mostrarEntrada(e.message); } }
  }
  if (!sesion) { if (!capa?.isConnected) mostrarEntrada(); await new Promise(ok => esperando.push(ok)); }
  else avisar();
  return sesion;
}
// cada 5 minutos: permisos al día; si la cuenta se dio de baja o se le cambió la clave, vuelve la pantalla de entrada
setInterval(async () => {
  if (!sesion) return;
  if (sesion.vence < Date.now()) return cerrar('La sesión venció (dura 8 horas). Vuelva a entrar.');
  try { const d = await api('/api/yo'); const antes = JSON.stringify(sesion.permisos); sesion.usuario = d.usuario; sesion.permisos = d.permisos; if (JSON.stringify(d.permisos) !== antes) avisar(); }
  catch { /* sin red un momento: se reintenta */ }
}, 5 * 60e3);
