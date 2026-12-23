// Avisos de la Fuse 1+ (Ernesto, 2026-12-23): empezó, terminó, se detuvo, ya se puede sacar. La máquina está en otra sede.
// La Fuse solo informa trabajo, capa, tiempo que falta y temperatura de la cama; de cómo cambian se deduce qué pasó:
//   - terminó: dejó de imprimir cuando ya no le faltaba tiempo; se detuvo: lo dejó antes, o lleva 15 min sin avanzar.
//   - se puede sacar la cámara: menos de 100 °C; se pueden sacar las piezas: menos de 50 °C (recomendación de Formlabs para
//     piezas largas y delgadas paradas, como las plantillas; probada por ellos con Nylon 12).
// fuse_muestras guarda lo que informó durante cada trabajo, para ajustar esto con impresiones reales.
const MIN = 60e3, SACAR = 100, PIEZAS = 50;
export const limpio = g => String(g ?? '').replace(/[{}]/g, '').toLowerCase();
const rato = ms => { const m = Math.round(ms / MIN); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };

export function crearAvisosFuse(pool) {
  let listas = null;
  const tablas = () => listas ??= (async () => {
    await pool.query("CREATE TABLE IF NOT EXISTS fuse_eventos (id serial PRIMARY KEY, hora timestamptz NOT NULL DEFAULT now(), tipo text NOT NULL, trabajo text NOT NULL DEFAULT '', motivo text NOT NULL DEFAULT '')");
    await pool.query(`CREATE TABLE IF NOT EXISTS fuse_trabajos (trabajo text PRIMARY KEY, lote text NOT NULL DEFAULT '', usuario text NOT NULL DEFAULT '', enviado timestamptz, inicio timestamptz, fin timestamptz,
      sacar timestamptz, lista timestamptz, detenida boolean NOT NULL DEFAULT false)`);
    await pool.query('CREATE TABLE IF NOT EXISTS fuse_muestras (hora timestamptz NOT NULL, estado text, trabajo text, capa integer, faltan double precision, cama double precision)');
    await pool.query(`CREATE TABLE IF NOT EXISTS fuse_vigia (id integer PRIMARY KEY CHECK (id = 1), datos jsonb NOT NULL DEFAULT '{}')`);
    await pool.query('INSERT INTO fuse_vigia (id) VALUES (1) ON CONFLICT DO NOTHING');
  })().catch(e => { listas = null; throw e; });

  // m = lo que informa la Fuse (servidor/fuse.js) o null si no contesta; motivo = por qué no contesta
  async function mirar(m, motivo = '', ahora = Date.now()) {
    await tablas();
    const v = { fase: 'libre', trabajo: '', ...(await pool.query('SELECT datos FROM fuse_vigia WHERE id = 1')).rows[0].datos }, antes = JSON.stringify(v), cuando = new Date(ahora);
    const evento = (tipo, texto = '') => pool.query('INSERT INTO fuse_eventos (hora, tipo, trabajo, motivo) VALUES ($1, $2, $3, $4)', [cuando, tipo, v.trabajo, texto]);
    const marca = campo => pool.query(`UPDATE fuse_trabajos SET ${campo} = coalesce(${campo}, $1) WHERE trabajo = $2`, [cuando, v.trabajo]);   // campo: fijo, de aquí abajo
    const guardar = () => { const d = JSON.stringify(v); return d === antes ? null : pool.query('UPDATE fuse_vigia SET datos = $1 WHERE id = 1', [d]); };
    if (!m) {
      if (v.fase === 'imprimiendo' && !v.perdida && ahora - v.visto > 10 * MIN) { v.perdida = true; await evento('sinConexion', motivo); }
      return guardar();
    }
    if (v.perdida) { v.perdida = false; await evento('volvio'); }
    const guid = limpio(m.guid), activo = !!guid && m.faltan > 0;
    if (m.estado !== v.texto || (v.fase !== 'libre' && ahora - (v.muestra ?? 0) >= 10 * MIN)) {
      v.texto = m.estado; v.muestra = ahora;
      await pool.query('INSERT INTO fuse_muestras VALUES ($1, $2, $3, $4, $5, $6)', [cuando, m.estado, guid, m.capa, m.faltan, m.cama]);
    }
    const enfriar = async tipo => {   // dejó de imprimir
      const quedaba = v.faltan * 1000 - (ahora - v.visto), antesDeTiempo = tipo !== 'termino' && quedaba > 10 * MIN;
      await evento(antesDeTiempo ? 'detenida' : 'termino', antesDeTiempo ? `Dejó de imprimir cuando faltaban ${rato(quedaba)}` : 'Se está enfriando');
      await marca('fin'); if (antesDeTiempo) await pool.query('UPDATE fuse_trabajos SET detenida = true WHERE trabajo = $1', [v.trabajo]);
      v.fase = antesDeTiempo && m.cama != null && m.cama < SACAR ? 'libre' : 'enfriando'; v.parada = false; v.cortada = antesDeTiempo;
    };
    if (activo && v.fase !== 'imprimiendo' && (guid !== v.trabajo || v.cortada)) {
      Object.assign(v, { fase: 'imprimiendo', trabajo: guid, capa: m.capa ?? 0, faltan: m.faltan, refFaltan: m.faltan, cambio: ahora, visto: ahora, maxCama: m.cama ?? 0, parada: false, cortada: false, dudas: 0 });
      await pool.query('INSERT INTO fuse_trabajos (trabajo, inicio) VALUES ($1, $2) ON CONFLICT (trabajo) DO UPDATE SET inicio = coalesce(fuse_trabajos.inicio, $2), fin = NULL, detenida = false', [guid, cuando]);
      await evento('empezo', `Faltan ${rato(m.faltan * 1000)}`);
    } else if (v.fase === 'imprimiendo' && activo && guid === v.trabajo) {
      v.dudas = 0; v.maxCama = Math.max(v.maxCama ?? 0, m.cama ?? 0);
      const capa = m.capa ?? 0, avanzo = capa !== v.capa || v.refFaltan - m.faltan >= 60;
      if (capa !== v.capa) v.cambioCapa = ahora;
      if (avanzo) { v.capa = capa; v.refFaltan = m.faltan; v.cambio = ahora; if (v.parada) { v.parada = false; await evento('siguio'); } }
      else if (capa > 0 && !v.parada && ahora - v.cambio >= 15 * MIN) { v.parada = true; await evento('detenida', `Lleva 15 minutos sin avanzar (capa ${capa})`); }
      v.faltan = m.faltan; v.visto = ahora;
      // el tiempo que falta puede incluir el enfriado: la capa ya no cambia y la cama baja
      if (capa > 0 && ahora - (v.cambioCapa ?? v.cambio) >= 10 * MIN && m.cama != null && m.cama < v.maxCama - 15 && !v.parada) await enfriar('termino');
    } else if (v.fase === 'imprimiendo') {   // dos miradas seguidas sin trabajo, por si fue un dato suelto; otro trabajo, enseguida
      if ((v.dudas = (v.dudas ?? 0) + 1) >= 2 || (guid && guid !== v.trabajo)) { await enfriar(); if (activo) { await guardar(); return mirar(m, motivo, ahora); } }
    }
    if (v.fase === 'enfriando' && m.cama != null && m.cama < SACAR) { v.fase = 'tibia'; await evento('sacar', `La cama está a ${Math.round(m.cama)} °C. Para que las plantillas no se deformen, espere a ${PIEZAS} °C antes de sacarlas del polvo`); await marca('sacar'); }
    if (v.fase === 'tibia' && m.cama != null && m.cama < PIEZAS) { v.fase = 'libre'; await evento('lista', `La cama está a ${Math.round(m.cama)} °C`); await marca('lista'); }
    return guardar();
  }

  // el lote que llegó a la Fuse: con esto se sabe de quién es cada aviso
  async function llego(trabajo, lote, usuario) {
    await tablas(); if (!limpio(trabajo)) return;
    await pool.query('INSERT INTO fuse_trabajos (trabajo, lote, usuario, enviado) VALUES ($1, $2, $3, now()) ON CONFLICT (trabajo) DO UPDATE SET lote = $2, usuario = $3, enviado = now()', [limpio(trabajo), String(lote ?? '').slice(0, 200), usuario]);
  }
  async function leer() {
    await tablas();
    const [ev, tr, vi] = await Promise.all([
      pool.query("SELECT e.id, e.hora, e.tipo, e.motivo, coalesce(t.lote, '') AS lote FROM fuse_eventos e LEFT JOIN fuse_trabajos t ON t.trabajo = e.trabajo ORDER BY e.id DESC LIMIT 40"),
      pool.query('SELECT * FROM fuse_trabajos ORDER BY coalesce(inicio, enviado) DESC NULLS LAST LIMIT 200'), pool.query('SELECT datos FROM fuse_vigia WHERE id = 1')]);
    return { eventos: ev.rows, trabajos: tr.rows, fase: vi.rows[0].datos.fase ?? 'libre' };
  }
  return { mirar, llego, leer, tablas };
}
