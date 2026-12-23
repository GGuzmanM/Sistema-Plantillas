// Usuarios y permisos (solo el administrador; Ernesto, 2026-12-15). Tres partes:
//   Usuarios: crear, editar (usuario, nombre, rol, contraseña), dar de baja o reactivar, desbloquear y eliminar; y
//             permisos propios de un usuario (por encima de los de su rol).
//   Roles y permisos: qué puede cada rol en cada módulo (ver, agregar, modificar, eliminar); crear y borrar roles.
//   Registro: quién entró y qué se cambió (los últimos 200).
// Todo lo valida también el servidor: esta pantalla solo arma los pedidos.
import { api, usuario as yo, pedirCambioClave } from './sesion.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ACC = { ver: 'Ver', agregar: 'Agregar', modificar: 'Modificar', eliminar: 'Eliminar' };
const cuando = iso => iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca';
let parte = 'usuarios';

// nuevo: abre de una vez la ventana de usuario nuevo (Inicio → Nuevo diseñador)
export async function pintarUsuarios(cuerpo, { nuevo = false } = {}) {
  if (nuevo) parte = 'usuarios';
  cuerpo.innerHTML = '<div class="lb"><p class="nota" style="padding:40px">Leyendo usuarios…</p></div>';
  let d;
  try { d = await api('/api/admin'); } catch (e) { cuerpo.innerHTML = `<div class="lb"><div class="zona-gris"><p>${esc(e.message)}</p></div></div>`; return; }
  const repintar = () => pintarUsuarios(cuerpo);
  const pest = (id, t) => `<button class="pil ${parte === id ? 'si' : 'gris'}" data-parte="${id}" aria-pressed="${parte === id}">${t}</button>`;
  const matriz = (fila, celda) => `<div class="tabla-ancha"><table class="permisos"><thead><tr><th>Módulo</th>${d.acciones.map(a => `<th>${ACC[a]}</th>`).join('')}</tr></thead>
      <tbody>${d.modulos.map(m => `<tr><th scope="row">${esc(m.nombre)}</th>${d.acciones.map(a => `<td>${celda(m.clave, a)}</td>`).join('')}</tr>`).join('')}${fila ?? ''}</tbody></table></div>`;
  let contenido = '';
  if (parte === 'usuarios') contenido = `<div class="filas">${d.usuarios.map(u => `<div class="pac usu ${u.activo ? '' : 'baja'}">
        <span><strong>${esc(u.nombre || u.usuario)}</strong><br><span class="nota">${esc(u.usuario)}${u.id === yo()?.id ? ' · usted' : ''}</span></span>
        <span class="chips"><span class="chip ${u.administrador ? '' : 'falta'}">${esc(u.rolNombre)}</span>${!u.activo ? '<span class="chip falta">De baja</span>' : ''}${u.bloqueado ? '<span class="chip falta">Bloqueado</span>' : ''}${u.excepciones.length ? `<span class="chip mas">${u.excepciones.length} permiso(s) propio(s)</span>` : ''}${u.debeCambiar ? '<span class="chip mas">debe cambiar su contraseña</span>' : ''}</span>
        <span class="nota">Último ingreso: ${cuando(u.ultimoIngreso)}</span>
        <span class="fin"><button class="pil gris mini" data-editar-u="${u.id}">Editar</button>
          ${u.bloqueado ? `<button class="pil gris mini" data-desbloquear="${u.id}">Desbloquear</button>` : ''}
          ${u.id === yo()?.id ? '' : `<button class="pil gris mini" data-baja="${u.id}">${u.activo ? 'Dar de baja' : 'Reactivar'}</button><button class="pil gris mini peligro" data-quitar-u="${u.id}">Eliminar</button>`}</span></div>`).join('')}</div>
      <p class="nota" style="margin-top:14px">"Dar de baja" corta su sesión al momento y no lo deja entrar, pero guarda la cuenta para reactivarla. "Eliminar" la borra (el registro conserva su nombre).</p>`;
  else if (parte === 'roles') contenido = d.roles.map(r => `<div class="rol-caja" data-rol="${r.id}">
        <div class="bloque-cab"><h2 class="tit ch">${esc(r.nombre)}<i></i></h2><span class="nota">${esc(r.descripcion)} · ${r.usuarios} usuario(s)</span>
          <div class="der">${r.todo ? '<span class="nota">Siempre tiene todos los permisos.</span>' : `<button class="pil negra mini" data-guardar-rol="${r.id}">Guardar permisos</button>${r.sistema ? '' : `<button class="pil gris mini peligro" data-quitar-rol="${r.id}">Eliminar rol</button>`}`}</div></div>
        ${matriz(`<tr><th scope="row">Usuarios y permisos</th>${d.acciones.map(() => `<td><input type="checkbox" disabled ${r.todo ? 'checked' : ''} aria-label="Solo el administrador"></td>`).join('')}</tr>`,
          (m, a) => `<input type="checkbox" data-p="${m}:${a}" ${r.todo || r.permisos.some(p => p.modulo === m && p.accion === a) ? 'checked' : ''} ${r.todo ? 'disabled' : ''} aria-label="${esc(r.nombre)}: ${ACC[a]} ${m}">`)}
      </div>`).join('') + `<div class="rol-caja"><h2 class="tit ch">Nuevo <b>rol</b><i></i></h2><div class="fila-b"><input class="campo-nombre" id="nuevoRol" maxlength="40" placeholder="Nombre del rol" aria-label="Nombre del rol nuevo"><button class="pil negra" id="crearRol">Crear</button></div>
        <p class="nota">Empieza sin permisos; después marque lo que puede hacer y guarde.</p></div>
      <p class="nota">"Eliminar" en Pacientes y diseños: un diseñador solo puede eliminar los diseños que él creó; los de otros, solo el administrador.</p>`;
  cuerpo.innerHTML = `<div class="lb"><div class="bloque primero"><div class="bloque-cab"><h1 class="tit">Usuarios y <b>permisos</b><i></i></h1>
      <div class="der">${pest('usuarios', 'Usuarios')}${pest('roles', 'Roles y permisos')}${pest('registro', 'Registro')}${parte === 'usuarios' ? '<button class="pil negra" id="nuevoUsuario">Nuevo usuario</button>' : ''}</div></div>
      <div id="usuCont">${contenido}</div></div></div>`;
  const $c = s => cuerpo.querySelector(s), all = (s, f) => cuerpo.querySelectorAll(s).forEach(f);
  all('[data-parte]', b => b.onclick = () => { parte = b.dataset.parte; repintar(); });
  const hacer = async (f, ok) => { try { await f(); if (ok) ok(); repintar(); } catch (e) { alert(e.message); } };
  if (parte === 'registro') {
    $c('#usuCont').innerHTML = '<p class="nota">Leyendo…</p>';
    try {
      const r = await api('/api/admin/registro');
      $c('#usuCont').innerHTML = `<div class="tabla-ancha"><table class="proyectos registro"><thead><tr><th>Fecha</th><th>Usuario</th><th>Qué pasó</th><th>Detalle</th><th>PC</th></tr></thead>
        <tbody>${r.map(x => `<tr><td>${cuando(x.fecha)}</td><td>${esc(x.usuario)}</td><td>${esc(x.accion)}</td><td>${esc(x.detalle)}</td><td>${esc(x.ip)}</td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Sin movimientos.</td></tr>'}</tbody></table></div>`;
    } catch (e) { $c('#usuCont').textContent = e.message; }
    return;
  }
  if (parte === 'roles') {
    all('[data-guardar-rol]', b => b.onclick = () => {
      const caja = cuerpo.querySelector(`[data-rol="${b.dataset.guardarRol}"]`);
      const permisos = [...caja.querySelectorAll('[data-p]:checked')].map(x => { const [modulo, accion] = x.dataset.p.split(':'); return { modulo, accion }; });
      hacer(() => api(`/api/admin/roles/${b.dataset.guardarRol}`, { metodo: 'PUT', cuerpo: { permisos } }));
    });
    all('[data-quitar-rol]', b => b.onclick = () => { if (confirm('¿Eliminar este rol?')) hacer(() => api(`/api/admin/roles/${b.dataset.quitarRol}`, { metodo: 'DELETE' })); });
    // marcar agregar, modificar o eliminar marca también ver (sin ver no sirven)
    all('[data-p]', x => x.onchange = () => {
      const [m, a] = x.dataset.p.split(':'), caja = x.closest('.rol-caja');
      if (a !== 'ver' && x.checked) caja.querySelector(`[data-p="${m}:ver"]`).checked = true;
      if (a === 'ver' && !x.checked) caja.querySelectorAll(`[data-p^="${m}:"]`).forEach(y => { y.checked = false; });
    });
    $c('#crearRol').onclick = () => hacer(() => api('/api/admin/roles', { metodo: 'POST', cuerpo: { nombre: $c('#nuevoRol').value } }));
    return;
  }
  $c('#nuevoUsuario').onclick = () => editarUsuario(d, null, repintar);
  if (nuevo) editarUsuario(d, null, repintar);
  all('[data-editar-u]', b => b.onclick = () => editarUsuario(d, d.usuarios.find(u => u.id === +b.dataset.editarU), repintar));
  all('[data-desbloquear]', b => b.onclick = () => hacer(() => api(`/api/admin/usuarios/${b.dataset.desbloquear}`, { metodo: 'PATCH', cuerpo: { desbloquear: true } })));
  all('[data-baja]', b => b.onclick = () => {
    const u = d.usuarios.find(x => x.id === +b.dataset.baja);
    if (u.activo && !confirm(`¿Dar de baja a ${u.nombre || u.usuario}? Su sesión se corta y ya no podrá entrar hasta que lo reactive.`)) return;
    hacer(() => api(`/api/admin/usuarios/${u.id}`, { metodo: 'PATCH', cuerpo: { activo: !u.activo } }));
  });
  all('[data-quitar-u]', b => b.onclick = () => {
    const u = d.usuarios.find(x => x.id === +b.dataset.quitarU);
    if (confirm(`¿Eliminar la cuenta de ${u.nombre || u.usuario}? No se puede deshacer (si solo quiere que no entre, use "Dar de baja").`))
      hacer(() => api(`/api/admin/usuarios/${u.id}`, { metodo: 'DELETE' }));
  });
}

// ventana para crear o editar un usuario
function editarUsuario(d, u, listo) {
  const v = Object.assign(document.createElement('dialog'), { className: 'lb ventana-usuario' });
  const exc = (m, a) => u?.excepciones.find(e => e.modulo === m && e.accion === a)?.permitido;
  const delRol = (rolId, m, a) => { const r = d.roles.find(x => x.id === rolId); return !!r && (r.todo || r.permisos.some(p => p.modulo === m && p.accion === a)); };
  v.innerHTML = `<form method="dialog" id="formUsu"><h2 class="tit">${u ? `Editar <b>${esc(u.nombre || u.usuario)}</b>` : 'Nuevo <b>usuario</b>'}<i></i></h2>
      <div class="usu-campos">
        <label>Usuario (para entrar)<input id="uUsuario" required maxlength="40" pattern="[A-Za-z0-9._\\-]{3,40}" value="${esc(u?.usuario ?? '')}" autocomplete="off"></label>
        <label>Nombre<input id="uNombre" maxlength="80" value="${esc(u?.nombre ?? '')}" autocomplete="off"></label>
        <label>Rol<select id="uRol">${d.roles.map(r => `<option value="${r.id}" ${(u ? u.rolId === r.id : r.clave === 'disenador') ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></label>
        <label>${u ? 'Nueva contraseña (vacío = no cambia)' : 'Contraseña inicial'}<input id="uClave" type="password" minlength="8" maxlength="72" ${u ? '' : 'required'} autocomplete="new-password"></label>
      </div>
      <label class="unir"><input type="checkbox" id="uDebe" checked> Que la cambie al entrar (recomendado: así solo él la conoce)</label>
      <details class="usu-propios" ${u?.excepciones.length ? 'open' : ''}><summary>Permisos propios de este usuario (por encima de su rol)</summary>
        <p class="nota">"Rol" sigue lo que tenga su rol (dice qué da hoy). "Sí" o "No" lo fuerza solo para este usuario.</p>
        <div class="tabla-ancha"><table class="permisos"><thead><tr><th>Módulo</th>${d.acciones.map(a => `<th>${ACC[a]}</th>`).join('')}</tr></thead><tbody>
          ${d.modulos.map(m => `<tr><th scope="row">${esc(m.nombre)}</th>${d.acciones.map(a => `<td><select data-e="${m.clave}:${a}" aria-label="${esc(m.nombre)}: ${ACC[a]}">
            <option value="">Rol</option><option value="si" ${exc(m.clave, a) === true ? 'selected' : ''}>Sí</option><option value="no" ${exc(m.clave, a) === false ? 'selected' : ''}>No</option></select></td>`).join('')}</tr>`).join('')}
        </tbody></table></div></details>
      <p class="ing-error" id="uError" role="alert"></p>
      <div class="fila-b">${u && u.id === yo()?.id ? '<button type="button" class="pil gris" id="uMiClave">Cambiar mi contraseña</button>' : ''}<button type="button" class="pil gris" id="uCancelar">Cancelar</button><button class="pil negra">${u ? 'Guardar' : 'Crear usuario'}</button></div></form>`;
  document.body.append(v); v.showModal(); v.onclose = () => v.remove();
  const $v = s => v.querySelector(s);
  // muestra en cada casilla lo que daría el rol elegido
  const pintarRol = () => v.querySelectorAll('[data-e]').forEach(s => { const [m, a] = s.dataset.e.split(':'); s.options[0].text = `Rol: ${delRol(+$v('#uRol').value, m, a) ? 'sí' : 'no'}`; });
  pintarRol(); $v('#uRol').onchange = pintarRol;
  $v('#uCancelar').onclick = () => v.close();
  $v('#uMiClave')?.addEventListener('click', () => { v.close(); pedirCambioClave(false); });
  $v('#formUsu').onsubmit = async ev => {
    ev.preventDefault();
    const excepciones = [...v.querySelectorAll('[data-e]')].filter(s => s.value).map(s => { const [modulo, accion] = s.dataset.e.split(':'); return { modulo, accion, permitido: s.value === 'si' }; });
    const cuerpo = { usuario: $v('#uUsuario').value.trim(), nombre: $v('#uNombre').value.trim(), rolId: +$v('#uRol').value, debeCambiar: $v('#uDebe').checked, excepciones };
    if ($v('#uClave').value) cuerpo.clave = $v('#uClave').value;
    try {
      if (u) await api(`/api/admin/usuarios/${u.id}`, { metodo: 'PATCH', cuerpo });
      else { const r = await api('/api/admin/usuarios', { metodo: 'POST', cuerpo }); if (excepciones.length) await api(`/api/admin/usuarios/${r.id}`, { metodo: 'PATCH', cuerpo: { excepciones } }); }
      v.close(); listo();
    } catch (e) { $v('#uError').textContent = e.message; }
  };
}
