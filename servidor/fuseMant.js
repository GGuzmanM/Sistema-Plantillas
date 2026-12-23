// Mantenimiento de la Fuse 1+ y la Fuse Sift (Ernesto, 2026-12-23: "no será demo, se usará eso").
//   - Tareas y tiempos: los oficiales de Formlabs (formlabs.com/support, "Schedule of maintenance" de la Fuse 1 generation y la Sift).
//   - La Fuse lleva su propia cuenta en la pantalla (ícono de la llave), pero la API de Formlabs no la entrega. Aquí se cuentan las
//     horas de impresión que se ven pasar por la red (con PreFormServer abierto) y cada tarea se puede igualar a la pantalla.
//   - La Sift no está en la red: sus horas de uso se anotan a mano.
const TAREAS = [   // clave, equipo, tarea, detalle, cada cuántas horas (null = cada impresión), avisar cuando falten
  ['ir', 'fuse', 'Revisar el sensor infrarrojo', 'Que el lente esté limpio y sin rayas.', null],
  ['optico', 'fuse', 'Limpiar el casete óptico', 'Limpieza normal, con etanol.', null],
  ['ircaja', 'fuse', 'Limpiar la carcasa del sensor infrarrojo', 'Quitar el polvo de alrededor del sensor.', null],
  ['canaletas', 'fuse', 'Aspirar las canaletas de polvo y el recorrido del recubridor', 'Con aspiradora antiestática apta para polvo.', null],
  ['recubridor', 'fuse', 'Revisar el recubridor', 'Limpiarlo si hace falta.', null],
  ['filtros', 'fuse', 'Limpiar los filtros de entrada y de salida', '', 30, 10],
  ['optico100', 'fuse', 'Limpieza completa del casete óptico', '', 100, 20],
  ['recinto', 'fuse', 'Limpiar el recinto de impresión', '', 100, 20],
  ['rodillo', 'fuse', 'Limpiar el rodillo del recubridor', '', 100, 20],
  ['purga', 'fuse', 'Purgar la línea de salida', '', 500, 20],
  ['lente', 'fuse', 'Limpiar el lente de la cámara', '', 500, 20],
  ['fieltro', 'fuse', 'Aspirar el sello de fieltro de la cámara de impresión', '', 500, 20],
  ['ventana', 'fuse', 'Limpiar la ventana superior del láser', '', 1000, 20],
  ['juntaint', 'fuse', 'Cambiar la junta interior de la cámara de impresión', 'Repuesto: "volcano sheet seal".', 1000, 100],
  ['juntaext', 'fuse', 'Cambiar la junta exterior del marco de la cámara', 'Repuesto: "external frame gasket".', 1000, 100],
  ['tornillo', 'fuse', 'Lubricar el tornillo de la cámara de impresión', 'Con el kit de limpieza de Formlabs para ese tornillo.', 1000, 100],
  ['cambiofiltros', 'fuse', 'Cambiar los filtros de entrada y de salida', '', 2400, 100],
  ['malla', 'sift', 'Revisar la malla del tamiz', 'Después de sacar cada lote.', null],
  ['ventlimpiar', 'sift', 'Limpiar el filtro de ventilación', '', 10, 2],
  ['mallalimpiar', 'sift', 'Limpiar la malla del tamiz', '', 20, 4],
  ['ventcambiar', 'sift', 'Cambiar el filtro de ventilación', '', 50, 10],
  ['mallacambiar', 'sift', 'Cambiar la malla del tamiz', '', 200, 20],
];
const falla = (codigo, m) => Object.assign(new Error(m), { codigo });
const DEF = new Map(TAREAS.map(([clave, equipo, tarea, detalle, cada, pronto], orden) => [clave, { clave, equipo, tarea, detalle, cada, pronto: pronto ?? 0, orden }]));

export function crearMantFuse(pool, fuse) {
  let listas = null;
  const tablas = () => listas ??= (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS fuse_contador (id integer PRIMARY KEY CHECK (id = 1), horas double precision NOT NULL DEFAULT 0, impresiones integer NOT NULL DEFAULT 0,
      sift_horas double precision NOT NULL DEFAULT 0, trabajo text NOT NULL DEFAULT '', imprimiendo boolean NOT NULL DEFAULT false, faltan double precision, visto timestamptz)`);
    await pool.query('INSERT INTO fuse_contador (id) VALUES (1) ON CONFLICT DO NOTHING');
    // "base" = lo que marcaba el contador de esa tarea (horas o impresiones) la última vez; nulo = todavía no se sabe
    await pool.query("CREATE TABLE IF NOT EXISTS fuse_mantenimiento (clave text PRIMARY KEY, base double precision, fecha timestamptz, usuario text NOT NULL DEFAULT '')");
  })().catch(e => { listas = null; throw e; });
  const contador = async () => (await pool.query('SELECT * FROM fuse_contador WHERE id = 1')).rows[0];
  const cuenta = (d, c) => d.cada == null ? c.impresiones : d.equipo === 'sift' ? c.sift_horas : c.horas;

  // una mirada a la impresora: suma lo impreso desde la mirada anterior. Si el servidor o PreForm estuvieron cerrados, y sigue
  // (o ya terminó) el mismo trabajo, cuenta también ese rato, sin pasar de lo que le faltaba.
  async function mirar(ahora = Date.now(), lista = null) {
    await tablas();
    const m = (lista ?? await fuse.impresoras()).find(x => x.conectada); if (!m) return;
    const c = await contador(), si = !!m.guid && (m.capa > 0 || m.faltan > 0), mismo = m.guid === c.trabajo;
    let suma = 0, nuevas = 0;
    if (c.imprimiendo && c.visto) { const h = Math.max(0, ahora - +c.visto) / 3600e3; suma = mismo && si ? Math.min(h, 72) : Math.min(h, c.faltan != null ? c.faltan / 3600 : 1 / 30); }
    if (si && !mismo) nuevas = 1;
    await pool.query('UPDATE fuse_contador SET horas = horas + $1, impresiones = impresiones + $2, trabajo = $3, imprimiendo = $4, faltan = $5, visto = $6 WHERE id = 1',
      [suma, nuevas, si ? m.guid : c.trabajo, si, si ? m.faltan : null, new Date(ahora)]);
  }

  async function leer() {
    await tablas();
    const c = await contador(), f = new Map((await pool.query('SELECT * FROM fuse_mantenimiento')).rows.map(r => [r.clave, r]));
    return { horas: c.horas, impresiones: c.impresiones, siftHoras: c.sift_horas, visto: c.visto, tareas: [...DEF.values()].map(d => {
      const r = f.get(d.clave), van = r?.base == null ? null : Math.max(0, cuenta(d, c) - r.base);
      const estado = van == null ? 'nose' : d.cada == null ? (van >= 1 ? 'toca' : 'bien') : van >= d.cada ? 'toca' : d.cada - van < d.pronto ? 'pronto' : 'bien';
      return { clave: d.clave, equipo: d.equipo, tarea: d.tarea, detalle: d.detalle, cada: d.cada, van, estado, fecha: r?.fecha ?? null, usuario: r?.usuario ?? '' };
    }) };
  }
  const poner = (clave, base, fecha, usuario) => pool.query(`INSERT INTO fuse_mantenimiento (clave, base, fecha, usuario) VALUES ($1, $2, $3, $4)
    ON CONFLICT (clave) DO UPDATE SET base = $2, fecha = coalesce($3, fuse_mantenimiento.fecha), usuario = CASE WHEN $3::timestamptz IS NULL THEN fuse_mantenimiento.usuario ELSE $4 END`, [clave, base, fecha, usuario]);

  // { hechas: [claves] } | { clave, faltan } (igualar a la pantalla) | { uso } (horas de la Sift). Devuelve el texto para el registro.
  async function cambiar(d, usuario) {
    await tablas();
    const c = await contador(), num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    if (Array.isArray(d?.hechas)) {
      const l = [...new Set(d.hechas)].map(k => DEF.get(k)); if (!l.length || l.some(x => !x)) throw falla(400, 'Tarea desconocida.');
      for (const t of l) await poner(t.clave, cuenta(t, c), new Date(), usuario);
      return `mantenimiento hecho: ${l.map(t => t.tarea).join('; ')}`;
    }
    if (d?.clave != null) {
      const t = DEF.get(d.clave), f = num(d.faltan); if (!t || t.cada == null) throw falla(400, 'Tarea desconocida.');
      if (f == null || f < 0 || f > t.cada) throw falla(400, `Ponga las horas que faltan, entre 0 y ${t.cada}.`);
      await poner(t.clave, cuenta(t, c) - (t.cada - f), null, '');
      return `ajustó "${t.tarea}": faltan ${f} h`;
    }
    const h = num(d?.uso); if (h == null || h <= 0 || h > 100) throw falla(400, 'Ponga las horas de uso de la Sift, entre 0 y 100.');
    await pool.query('UPDATE fuse_contador SET sift_horas = sift_horas + $1 WHERE id = 1', [h]);
    return `anotó ${h} h de uso de la Fuse Sift`;
  }

  let reloj = null, mirando = false;
  // cada minuto: una sola pregunta a la Fuse para las horas y para los avisos (servidor/fuseAvisos.js)
  async function vuelta(avisos) {
    let l = null, motivo = 'La Fuse no contesta';
    await fuse.cuidarMotor?.();
    try { l = await fuse.impresoras(); } catch (e) { motivo = e.codigo === 503 ? 'PreFormServer está cerrado en la PC del servidor' : e.message; }
    if (l) await mirar(Date.now(), l);
    await avisos?.mirar(l?.find(x => x.conectada) ?? null, motivo);
  }
  function empezar(avisos) {
    if (reloj) return;
    const una = async () => { if (mirando) return; mirando = true; try { await vuelta(avisos); } catch (e) { console.error(new Date().toISOString(), 'fuse (horas y avisos)', e.message); } finally { mirando = false; } };
    reloj = setInterval(una, 60e3); setTimeout(una, 3000);
    tablas().catch(e => console.error('No se pudieron preparar las tablas de la Fuse:', e.message)); }
  return { leer, cambiar, mirar, empezar };
}
