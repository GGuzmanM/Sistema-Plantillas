// Servidor común del programa de plantillas (Ernesto, 2026-12-15): usuarios, roles y permisos.
// Cada PC sigue abriendo el programa en su propio localhost (el navegador solo deja usar la carpeta de OneDrive así);
// el programa le pregunta a este servidor quién entra y qué puede hacer.
//   - Contraseñas cifradas con bcrypt (12 rondas). Sesión con JWT (HS256, 8 h), que se revisa en CADA pedido contra la
//     base: si al usuario se lo da de baja, se le cambia la clave o el rol, su sesión deja de valer en el acto.
//   - 5 intentos fallidos bloquean la cuenta 15 minutos. Solo atiende a la misma PC y a la red de la oficina.
//   - Todo lo de usuarios, roles y permisos lo hace solo el administrador; queda en el registro.
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { leerEnv, crearPool, ACCIONES, RONDAS_BCRYPT, revisarClave, revisarUsuario, ARCHIVO_ENV } from './base.js';

const env = leerEnv();
if (!env.JWT_SECRETO || !env.PGUSER) { console.error(`Falta preparar el servidor: corra "node instalar.js" (no se encontró ${ARCHIVO_ENV}).`); process.exit(1); }
const pool = crearPool(env), PUERTO = +(env.PUERTO || 8770), HORAS = 8, EMISOR = 'plantillas-lima-blue';
const ORIGENES = new Set([8765, 8766, 8768].flatMap(p => [`http://localhost:${p}`, `http://127.0.0.1:${p}`]));
const HASH_FALSO = bcrypt.hashSync('nadie-tiene-esta-clave', RONDAS_BCRYPT);   // misma demora si el usuario no existe

class Falla extends Error { constructor(codigo, msj) { super(msj); this.codigo = codigo; } }
const ipDe = req => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
// la misma PC o la red de la oficina (10.x, 172.16–31.x, 192.168.x)
const ipPermitida = ip => ip === '127.0.0.1' || ip === '::1' || /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
const anotar = (u, accion, detalle, ip) => pool.query('INSERT INTO registro (usuario_id, usuario, accion, detalle, ip) VALUES ($1, $2, $3, $4, $5)',
  [u?.id ?? null, u?.usuario ?? '', accion, String(detalle ?? '').slice(0, 500), ip ?? '']).catch(() => {});

// ---- permisos ----
async function modulos() { return (await pool.query('SELECT clave, nombre FROM modulos ORDER BY orden')).rows; }
// { modulo: { ver, agregar, modificar, eliminar } } + usuarios (solo el administrador)
async function permisosDe(u) {
  const mods = await modulos(), p = {};
  for (const m of mods) p[m.clave] = Object.fromEntries(ACCIONES.map(a => [a, !!u.todo]));
  if (!u.todo) {
    for (const r of (await pool.query('SELECT modulo, accion FROM rol_permisos WHERE rol_id = $1', [u.rol_id])).rows) if (p[r.modulo]) p[r.modulo][r.accion] = true;
    for (const r of (await pool.query('SELECT modulo, accion, permitido FROM usuario_permisos WHERE usuario_id = $1', [u.id])).rows) if (p[r.modulo]) p[r.modulo][r.accion] = r.permitido;
  }
  p.usuarios = Object.fromEntries(ACCIONES.map(a => [a, !!u.todo]));
  return p;
}
const SQL_USUARIO = `SELECT u.*, r.clave AS rol_clave, r.nombre AS rol_nombre, r.todo FROM usuarios u JOIN roles r ON r.id = u.rol_id`;
async function usuarioDelToken(req) {
  const t = String(req.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];
  if (!t) throw new Falla(401, 'Inicie sesión.');
  let d; try { d = jwt.verify(t, env.JWT_SECRETO, { algorithms: ['HS256'], issuer: EMISOR }); } catch { throw new Falla(401, 'La sesión venció. Vuelva a entrar.'); }
  const u = (await pool.query(SQL_USUARIO + ' WHERE u.id = $1', [d.sub])).rows[0];
  if (!u || !u.activo || u.version_token !== d.ver) throw new Falla(401, 'La sesión ya no vale (se cambió la cuenta). Vuelva a entrar.');
  return u;
}
const publico = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol_clave, rolNombre: u.rol_nombre, administrador: !!u.todo,
  activo: u.activo, debeCambiar: u.debe_cambiar, ultimoIngreso: u.ultimo_ingreso, creado: u.creado });
const soloAdmin = u => { if (!u.todo) throw new Falla(403, 'Solo el administrador puede hacer esto.'); };
async function quedaOtroAdmin(sinId) {
  return (await pool.query('SELECT 1 FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE r.todo AND u.activo AND u.id <> $1', [sinId])).rowCount > 0;
}
const limpiarPermisos = lista => (Array.isArray(lista) ? lista : []).filter(x => x && typeof x.modulo === 'string' && ACCIONES.includes(x.accion));

// ---- intentos de entrada por IP (además del bloqueo por cuenta) ----
const intentosIp = new Map();
function frenarIp(ip) {
  const ahora = Date.now(), l = (intentosIp.get(ip) ?? []).filter(t => ahora - t < 10 * 60e3);
  l.push(ahora); intentosIp.set(ip, l);
  if (l.length > 30) throw new Falla(429, 'Demasiados intentos desde esta PC. Espere unos minutos.');
}

// ---- rutas ----
const R = {
  'POST /api/ingresar': async ({ cuerpo, ip }) => {
    frenarIp(ip);
    const nombre = String(cuerpo.usuario ?? '').trim(), clave = String(cuerpo.clave ?? '');
    const u = (await pool.query(SQL_USUARIO + ' WHERE lower(u.usuario) = lower($1)', [nombre])).rows[0];
    const bien = await bcrypt.compare(clave, u?.clave_hash ?? HASH_FALSO);
    const malo = 'Usuario o contraseña incorrectos.';
    if (!u) { await anotar(null, 'ingreso fallido', `usuario "${nombre.slice(0, 40)}" no existe`, ip); throw new Falla(401, malo); }
    if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) throw new Falla(423, `Cuenta bloqueada por intentos fallidos hasta las ${new Date(u.bloqueado_hasta).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}.`);
    if (!bien) {
      const n = u.intentos + 1, bloquear = n >= 5;
      await pool.query('UPDATE usuarios SET intentos = $2, bloqueado_hasta = $3 WHERE id = $1', [u.id, bloquear ? 0 : n, bloquear ? new Date(Date.now() + 15 * 60e3) : null]);
      await anotar(u, bloquear ? 'cuenta bloqueada' : 'ingreso fallido', `intento ${n}`, ip);
      throw new Falla(401, bloquear ? 'Cuenta bloqueada 15 minutos por 5 intentos fallidos.' : malo);
    }
    if (!u.activo) { await anotar(u, 'ingreso rechazado', 'cuenta dada de baja', ip); throw new Falla(403, 'Esta cuenta está dada de baja. Hable con el administrador.'); }
    await pool.query('UPDATE usuarios SET intentos = 0, bloqueado_hasta = NULL, ultimo_ingreso = now() WHERE id = $1', [u.id]);
    await anotar(u, 'ingreso', '', ip);
    const token = jwt.sign({ sub: u.id, ver: u.version_token, rol: u.rol_clave }, env.JWT_SECRETO, { algorithm: 'HS256', expiresIn: `${HORAS}h`, issuer: EMISOR });
    return { token, vence: Date.now() + HORAS * 3600e3, usuario: publico(u), permisos: await permisosDe(u) };
  },
  'GET /api/yo': async ({ u }) => ({ usuario: publico(u), permisos: await permisosDe(u) }),
  'POST /api/salir': async ({ u, ip }) => { await anotar(u, 'salida', '', ip); return { ok: true }; },
  'POST /api/cambiar-clave': async ({ u, cuerpo, ip }) => {
    if (!(await bcrypt.compare(String(cuerpo.actual ?? ''), u.clave_hash))) throw new Falla(400, 'La contraseña actual no es correcta.');
    const mal = revisarClave(cuerpo.nueva); if (mal) throw new Falla(400, mal);
    if (cuerpo.nueva === cuerpo.actual) throw new Falla(400, 'La nueva contraseña debe ser distinta de la actual.');
    await pool.query('UPDATE usuarios SET clave_hash = $2, debe_cambiar = false, version_token = version_token + 1, modificado = now() WHERE id = $1', [u.id, await bcrypt.hash(cuerpo.nueva, RONDAS_BCRYPT)]);
    await anotar(u, 'cambió su contraseña', '', ip);
    return { ok: true };   // la sesión anterior deja de valer: el programa vuelve a pedir entrar
  },

  // ---- administración (solo el administrador) ----
  'GET /api/admin': async ({ u }) => {
    soloAdmin(u);
    const usuarios = (await pool.query(SQL_USUARIO + ' ORDER BY lower(u.usuario)')).rows;
    const excep = (await pool.query('SELECT usuario_id, modulo, accion, permitido FROM usuario_permisos')).rows;
    const roles = (await pool.query('SELECT id, clave, nombre, descripcion, sistema, todo, (SELECT count(*)::int FROM usuarios x WHERE x.rol_id = roles.id) AS usuarios FROM roles ORDER BY todo DESC, id')).rows;
    const rp = (await pool.query('SELECT rol_id, modulo, accion FROM rol_permisos')).rows;
    return {
      modulos: await modulos(), acciones: ACCIONES,
      roles: roles.map(r => ({ ...r, permisos: rp.filter(p => p.rol_id === r.id).map(({ modulo, accion }) => ({ modulo, accion })) })),
      usuarios: usuarios.map(x => ({ ...publico(x), rolId: x.rol_id, bloqueado: !!(x.bloqueado_hasta && new Date(x.bloqueado_hasta) > new Date()),
        excepciones: excep.filter(e => e.usuario_id === x.id).map(({ modulo, accion, permitido }) => ({ modulo, accion, permitido })) })),
    };
  },
  'GET /api/admin/registro': async ({ u }) => {
    soloAdmin(u);
    return (await pool.query('SELECT fecha, usuario, accion, detalle, ip FROM registro ORDER BY fecha DESC LIMIT 200')).rows;
  },
  'POST /api/admin/usuarios': async ({ u, cuerpo, ip }) => {
    soloAdmin(u);
    const usuario = String(cuerpo.usuario ?? '').trim(), mal = revisarUsuario(usuario) || revisarClave(cuerpo.clave); if (mal) throw new Falla(400, mal);
    const rol = (await pool.query('SELECT id, nombre FROM roles WHERE id = $1', [cuerpo.rolId])).rows[0]; if (!rol) throw new Falla(400, 'Elija un rol.');
    try {
      const { rows: [n] } = await pool.query('INSERT INTO usuarios (usuario, nombre, clave_hash, rol_id, debe_cambiar) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [usuario, String(cuerpo.nombre ?? '').trim().slice(0, 80), await bcrypt.hash(cuerpo.clave, RONDAS_BCRYPT), rol.id, cuerpo.debeCambiar !== false]);
      await anotar(u, 'creó usuario', `${usuario} (${rol.nombre})`, ip);
      return { id: n.id };
    } catch (e) { if (e.code === '23505') throw new Falla(409, `Ya existe el usuario "${usuario}".`); throw e; }
  },
  'PATCH /api/admin/usuarios/:id': async ({ u, cuerpo, ip, id }) => {
    soloAdmin(u);
    const x = (await pool.query(SQL_USUARIO + ' WHERE u.id = $1', [id])).rows[0]; if (!x) throw new Falla(404, 'Ese usuario ya no existe.');
    const sets = [], vals = [id], cambios = []; let cortar = false;
    const poner = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    if (cuerpo.usuario != null && cuerpo.usuario.trim() !== x.usuario) { const m = revisarUsuario(cuerpo.usuario.trim()); if (m) throw new Falla(400, m); poner('usuario', cuerpo.usuario.trim()); cambios.push(`usuario → ${cuerpo.usuario.trim()}`); }
    if (cuerpo.nombre != null) poner('nombre', String(cuerpo.nombre).trim().slice(0, 80));
    if (cuerpo.clave) { const m = revisarClave(cuerpo.clave); if (m) throw new Falla(400, m); poner('clave_hash', await bcrypt.hash(cuerpo.clave, RONDAS_BCRYPT)); poner('debe_cambiar', cuerpo.debeCambiar !== false); poner('intentos', 0); sets.push('bloqueado_hasta = NULL'); cambios.push('contraseña nueva'); cortar = true; }
    if (cuerpo.rolId != null && +cuerpo.rolId !== x.rol_id) {
      const rol = (await pool.query('SELECT id, nombre, todo FROM roles WHERE id = $1', [cuerpo.rolId])).rows[0]; if (!rol) throw new Falla(400, 'Ese rol no existe.');
      if (x.todo && !rol.todo && !(await quedaOtroAdmin(x.id))) throw new Falla(400, 'Es el único administrador: primero haga administrador a otra cuenta.');
      poner('rol_id', rol.id); cambios.push(`rol → ${rol.nombre}`); cortar = true;
    }
    if (cuerpo.activo != null && !!cuerpo.activo !== x.activo) {
      if (!cuerpo.activo && x.id === u.id) throw new Falla(400, 'No puede darse de baja a sí mismo.');
      if (!cuerpo.activo && x.todo && !(await quedaOtroAdmin(x.id))) throw new Falla(400, 'Es el único administrador activo.');
      poner('activo', !!cuerpo.activo); cambios.push(cuerpo.activo ? 'reactivado' : 'dado de baja'); cortar = true;
    }
    if (cuerpo.desbloquear) { poner('intentos', 0); sets.push('bloqueado_hasta = NULL'); cambios.push('desbloqueado'); }
    const cli = await pool.connect();
    try {
      await cli.query('BEGIN');
      if (sets.length) {
        if (cortar) sets.push('version_token = version_token + 1');
        sets.push('modificado = now()');
        try { await cli.query(`UPDATE usuarios SET ${sets.join(', ')} WHERE id = $1`, vals); }
        catch (e) { if (e.code === '23505') throw new Falla(409, `Ya existe el usuario "${cuerpo.usuario}".`); throw e; }
      }
      if (Array.isArray(cuerpo.excepciones)) {
        await cli.query('DELETE FROM usuario_permisos WHERE usuario_id = $1', [id]);
        for (const e of limpiarPermisos(cuerpo.excepciones)) if (typeof e.permitido === 'boolean')
          await cli.query('INSERT INTO usuario_permisos (usuario_id, modulo, accion, permitido) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [id, e.modulo, e.accion, e.permitido]);
        cambios.push('permisos propios');
      }
      await cli.query('COMMIT');
    } catch (e) { await cli.query('ROLLBACK'); throw e; } finally { cli.release(); }
    if (cambios.length) await anotar(u, 'editó usuario', `${x.usuario}: ${cambios.join(', ')}`, ip);
    return { ok: true };
  },
  'DELETE /api/admin/usuarios/:id': async ({ u, ip, id }) => {
    soloAdmin(u);
    const x = (await pool.query(SQL_USUARIO + ' WHERE u.id = $1', [id])).rows[0]; if (!x) throw new Falla(404, 'Ese usuario ya no existe.');
    if (x.id === u.id) throw new Falla(400, 'No puede eliminar su propia cuenta.');
    if (x.todo && !(await quedaOtroAdmin(x.id))) throw new Falla(400, 'Es el único administrador.');
    await pool.query('DELETE FROM usuarios WHERE id = $1', [id]);
    await anotar(u, 'eliminó usuario', x.usuario, ip);
    return { ok: true };
  },
  'POST /api/admin/roles': async ({ u, cuerpo, ip }) => {
    soloAdmin(u);
    const nombre = String(cuerpo.nombre ?? '').trim().slice(0, 40); if (nombre.length < 3) throw new Falla(400, 'Escriba el nombre del rol.');
    const clave = nombre.normalize('NFD').replace(/[^\w]+/g, '_').toLowerCase().replace(/^_|_$/g, '') + '_' + Date.now().toString(36);
    try {
      const { rows: [r] } = await pool.query('INSERT INTO roles (clave, nombre, descripcion) VALUES ($1, $2, $3) RETURNING id', [clave, nombre, String(cuerpo.descripcion ?? '').slice(0, 200)]);
      await anotar(u, 'creó rol', nombre, ip); return { id: r.id };
    } catch (e) { if (e.code === '23505') throw new Falla(409, `Ya existe el rol "${nombre}".`); throw e; }
  },
  'PUT /api/admin/roles/:id': async ({ u, cuerpo, ip, id }) => {
    soloAdmin(u);
    const r = (await pool.query('SELECT * FROM roles WHERE id = $1', [id])).rows[0]; if (!r) throw new Falla(404, 'Ese rol ya no existe.');
    if (r.todo) throw new Falla(400, 'El Administrador tiene siempre todos los permisos.');
    const cli = await pool.connect();
    try {
      await cli.query('BEGIN');
      if (cuerpo.nombre != null || cuerpo.descripcion != null)
        await cli.query('UPDATE roles SET nombre = coalesce($2, nombre), descripcion = coalesce($3, descripcion) WHERE id = $1', [id, cuerpo.nombre?.trim().slice(0, 40) || null, cuerpo.descripcion?.slice(0, 200) ?? null]);
      if (Array.isArray(cuerpo.permisos)) {
        await cli.query('DELETE FROM rol_permisos WHERE rol_id = $1', [id]);
        for (const p of limpiarPermisos(cuerpo.permisos)) await cli.query('INSERT INTO rol_permisos (rol_id, modulo, accion) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, p.modulo, p.accion]);
      }
      await cli.query('COMMIT');
    } catch (e) { await cli.query('ROLLBACK'); if (e.code === '23505') throw new Falla(409, 'Ya hay un rol con ese nombre.'); throw e; } finally { cli.release(); }
    await anotar(u, 'editó rol', r.nombre + (Array.isArray(cuerpo.permisos) ? ': permisos' : ''), ip);
    return { ok: true };
  },
  'DELETE /api/admin/roles/:id': async ({ u, ip, id }) => {
    soloAdmin(u);
    const r = (await pool.query('SELECT r.*, (SELECT count(*)::int FROM usuarios x WHERE x.rol_id = r.id) AS n FROM roles r WHERE id = $1', [id])).rows[0];
    if (!r) throw new Falla(404, 'Ese rol ya no existe.');
    if (r.sistema) throw new Falla(400, 'Los roles que trae el programa no se eliminan (puede cambiar sus permisos).');
    if (r.n) throw new Falla(400, `Hay ${r.n} usuario(s) con este rol: cámbielos de rol primero.`);
    await pool.query('DELETE FROM roles WHERE id = $1', [id]);
    await anotar(u, 'eliminó rol', r.nombre, ip);
    return { ok: true };
  },
};
const RUTAS = Object.entries(R).map(([k, f]) => { const [m, p] = k.split(' '); return { m, re: new RegExp('^' + p.replace(':id', '(\\d+)') + '$'), f, libre: k === 'POST /api/ingresar' }; });

function responder(res, codigo, datos, origen) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (origen) Object.assign(h, { 'Access-Control-Allow-Origin': origen, Vary: 'Origin' });
  res.writeHead(codigo, h); res.end(JSON.stringify(datos));
}
const servidor = http.createServer(async (req, res) => {
  const ip = ipDe(req), origen = req.headers.origin, ok = origen && ORIGENES.has(origen) ? origen : null;
  if (!ipPermitida(ip)) { res.writeHead(403); return res.end(); }
  if (origen && !ok) return responder(res, 403, { error: 'Origen no permitido.' });
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': ok ?? '', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' });
    return res.end();
  }
  const url = new URL(req.url, 'http://x'), ruta = RUTAS.find(r => r.m === req.method && r.re.test(url.pathname));
  if (url.pathname === '/api/estado') return responder(res, 200, { ok: true, servidor: 'plantillas', version: 1 }, ok);
  if (!ruta) return responder(res, 404, { error: 'No existe.' }, ok);
  try {
    let texto = '';
    for await (const c of req) { texto += c; if (texto.length > 64e3) throw new Falla(413, 'Pedido demasiado grande.'); }
    let cuerpo = {}; if (texto) { try { cuerpo = JSON.parse(texto); } catch { throw new Falla(400, 'Pedido mal armado.'); } }
    const u = ruta.libre ? null : await usuarioDelToken(req);
    // cuenta nueva o con contraseña puesta por el administrador: hasta cambiarla solo puede hacer eso
    if (u?.debe_cambiar && !['/api/cambiar-clave', '/api/yo', '/api/salir'].includes(url.pathname)) throw new Falla(403, 'Primero cambie su contraseña.');
    const id = +(url.pathname.match(ruta.re)[1] ?? 0);
    responder(res, 200, await ruta.f({ u, cuerpo, ip, id }), ok);
  } catch (e) {
    if (!(e instanceof Falla)) console.error(new Date().toISOString(), req.method, url.pathname, e);
    responder(res, e.codigo ?? 500, { error: e instanceof Falla ? e.message : 'Error del servidor (ver la ventana del servidor).' }, ok);
  }
});
await pool.query('SELECT 1').catch(e => { console.error('No se pudo conectar a PostgreSQL: ' + e.message); process.exit(1); });
servidor.listen(PUERTO, '0.0.0.0', () => console.log(`Servidor de usuarios y permisos en el puerto ${PUERTO}. Deje esta ventana abierta.`));
