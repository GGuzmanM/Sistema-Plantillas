// Aros de colores para girar el escaneo con el ratón (Ernesto, 2026-12-22, propuesta 1 de pruebas/maqueta_girar.html).
// Tamaño fijo en pantalla (no crecen al acercar la vista) y chicos, para no tapar la plantilla.
// Azul = giro (eje vertical), rojo = punta arriba o abajo (inclX), verde = inclinar a los lados (inclY).
// pose = { C: centro del pie en el visor, giro: giro total a lo largo (rad), inclY (grados) }
const RAD = Math.PI / 180, RADIO = { giro: 54, inclX: 45, inclY: 36 }, N = 72;
export const COLOR_ARO = { giro: '#0b63e5', inclX: '#d6382b', inclY: '#13883b' }, COLOR_FLECHA = { dx: '#d6382b', dy: '#13883b', dz: '#0b63e5' };
function etiqueta(c, act, color, t) {
  c.globalAlpha = 1; c.font = '650 13px system-ui, "Segoe UI", sans-serif'; const w = c.measureText(t).width + 20, x = act.x - w / 2, y = act.y - 48;
  c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, 26, 13); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, act.x, y + 13.5);
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const envolver = a => Math.atan2(Math.sin(a), Math.cos(a));

// giro del pie: p → Rz(giro) · Ry(inclY) · Rx(−inclX) · p, como editarEscaneo y después alinearEscaneo. Por filas
export function matrizPose({ giro, inclX, inclY }) {
  const a = inclX * RAD, b = inclY * RAD, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), c = Math.cos(giro), s = Math.sin(giro);
  return [c * cb, -c * sb * sa - s * ca, c * sb * ca - s * sa, s * cb, -s * sb * sa + c * ca, s * sb * ca + c * sa, -sb, -cb * sa, cb * ca];
}
// giro que lleva de la pose A a la pose B: B · Aᵀ
export function entrePoses(A, B) {
  const a = matrizPose(A), b = matrizPose(B), r = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(b[3 * i] * a[3 * j] + b[3 * i + 1] * a[3 * j + 1] + b[3 * i + 2] * a[3 * j + 2]);
  return r;
}

export function crearAros(visor) {
  const escala = C => { const d = visor.ejes().der, a = visor.proyectar(C), b = visor.proyectar(C.map((v, i) => v + 10 * d[i])); return a && b ? Math.hypot(b.x - a.x, b.y - a.y) / 10 || 1 : 1; };
  // n = eje; u, v = plano del aro; sg = signo del número que se cambia al dar vuelta alrededor de n
  function aros({ C, giro, inclY }) {
    const b = inclY * RAD, k = 1 / escala(C), x = [Math.cos(giro), Math.sin(giro), 0], y = [-Math.sin(giro), Math.cos(giro), 0], z = [0, 0, 1];
    const mezcla = (p, cp, q, cq) => p.map((v, i) => v * cp + q[i] * cq);
    return { giro: { n: z, u: [1, 0, 0], v: [0, 1, 0], sg: 1, R: RADIO.giro * k },
      inclX: { n: mezcla(x, Math.cos(b), z, -Math.sin(b)), u: y, v: mezcla(z, Math.cos(b), x, Math.sin(b)), sg: -1, R: RADIO.inclX * k },
      inclY: { n: y, u: z, v: x, sg: 1, R: RADIO.inclY * k } };
  }
  const punto = (C, e, a) => C.map((c, i) => c + e.R * (Math.cos(a) * e.u[i] + Math.sin(a) * e.v[i]));
  const atras = (C, e, p, dir) => dot(p.map((v, i) => v - C[i]), dir) < -0.05 * e.R;
  const enPlano = (C, e, x, y) => {
    const { o, d } = visor.rayo(x, y), s = dot(d, e.n); if (Math.abs(s) < 0.22) return null;
    const t = dot(C.map((c, i) => c - o[i]), e.n) / s, q = o.map((v, i) => v + t * d[i] - C[i]); return Math.atan2(dot(q, e.v), dot(q, e.u));
  };
  // aro bajo el ratón: { k, a } o null (los de adelante ganan a los de atrás)
  function tocar(pose, x, y) {
    const T = aros(pose), dir = visor.ejes().dir; let m = null;
    for (const k in T) for (let i = 0; i < 2 * N; i++) {
      const a = (i / N) * Math.PI, p3 = punto(pose.C, T[k], a), p = visor.proyectar(p3); if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y) + (atras(pose.C, T[k], p3, dir) ? 3 : 0); if (d < 9 && (!m || d < m.d)) m = { d, k, a };
    }
    return m;
  }
  // empieza a girar; devuelve (x, y) → grados que cambia el número. El aro queda fijo mientras se arrastra, y alejarse
  // del centro da más precisión
  function empezar(pose, t, x, y) {
    const C = pose.C, e = aros(pose)[t.k]; let ult = enPlano(C, e, x, y), suma = 0, tan = null;
    if (ult == null) { // el aro se ve de canto (una raya): se sigue la raya, como si se tocara el lado que da a la vista
      const dir = visor.ejes().dir, f = Math.atan2(dot(e.v, dir), dot(e.u, dir));
      const q = visor.proyectar(punto(C, e, f - 0.05)), w = visor.proyectar(punto(C, e, f + 0.05)), tx = (w.x - q.x) / 0.1, ty = (w.y - q.y) / 0.1; tan = [tx, ty, Math.max(tx * tx + ty * ty, 1)];
    }
    return (mx, my) => {
      if (tan) suma = ((mx - x) * tan[0] + (my - y) * tan[1]) / tan[2];
      else { const a = enPlano(C, e, mx, my); if (a != null) { suma += envolver(a - ult); ult = a; } }
      return (suma / RAD) * e.sg;
    };
  }
  // act = { k, a, cambio (grados), x, y } mientras se gira; sobre = aro bajo el ratón
  function dibujar(c, pose, sobre, act) {
    const T = aros(pose), dir = visor.ejes().dir, C = pose.C, P = p => visor.proyectar(p);
    const raya = (l, color, ancho, alfa) => { c.globalAlpha = alfa; c.strokeStyle = color; c.lineWidth = ancho; c.beginPath(); for (const t of l) t.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); };
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    for (const k in T) {
      const e = T[k], on = (act?.k ?? sobre) === k, baja = act && !on, del = [], tras = []; let ant = null, era = null;
      for (let i = 0; i <= N; i++) {
        const p3 = punto(C, e, (i / N) * 2 * Math.PI), p = P(p3), at = atras(C, e, p3, dir), l = at ? tras : del; if (!p) { c.restore(); return; }
        if (at !== era) l.push(ant ? [ant, p] : [p]); else l.at(-1).push(p); ant = p; era = at;
      }
      if (act && on) {
        const g = (act.cambio * RAD) / e.sg; c.globalAlpha = 0.28; c.fillStyle = COLOR_ARO[k]; c.beginPath(); const p0 = P(C); c.moveTo(p0.x, p0.y);
        for (let i = 0; i <= 30; i++) { const p = P(punto(C, e, act.a + (g * i) / 30)); c.lineTo(p.x, p.y); } c.closePath(); c.fill();
      }
      raya(tras, COLOR_ARO[k], on ? 3 : 2, baja ? 0.1 : 0.35);
      if (!baja) raya(del, '#fff', on ? 7.5 : 5.5, 0.85);
      raya(del, COLOR_ARO[k], on ? 5 : 3, baja ? 0.25 : 1);
    }
    if (act) {
      const g = Math.round(act.cambio * 2) / 2, t = `${g > 0 ? '+' : g < 0 ? '−' : ''}${String(Math.abs(g)).replace('.', ',')}°${act.derecho ? ' · derecho' : ''}`;
      etiqueta(c, act, COLOR_ARO[act.k], t);
    }
    c.restore();
  }
  // ---- Flechas para mover (Ernesto, 2026-12-22): mismos colores que los aros, según el eje ----
  // dx = a los lados (rojo), dy = adelante y atrás (verde), dz = arriba y abajo (azul). Largo fijo en pantalla
  const EJE = { dx: [1, 0, 0], dy: [0, 1, 0], dz: [0, 0, 1] }, LARGO = 58;
  // cola y punta en pantalla; la que apunta a la vista no se muestra (no se podría arrastrar)
  function lineas(C) {
    const k = 1 / escala(C), dir = visor.ejes().dir, r = {}, o = visor.proyectar(C); if (!o) return r;
    for (const e in EJE) {
      if (Math.abs(dot(EJE[e], dir)) > 0.96) continue;
      const p = visor.proyectar(C.map((v, i) => v + LARGO * k * EJE[e][i])); if (p) r[e] = { o, p, mm: LARGO * k };
    }
    return r;
  }
  const flechas = {
    lineas,
    tocar({ C }, x, y) {
      const T = lineas(C); let m = null;
      for (const k in T) {
        const { o, p } = T[k], vx = p.x - o.x, vy = p.y - o.y, t = Math.max(0.2, Math.min(1.12, ((x - o.x) * vx + (y - o.y) * vy) / (vx * vx + vy * vy || 1)));
        const d = Math.hypot(o.x + t * vx - x, o.y + t * vy - y); if (d < 9 && (!m || d < m.d)) m = { d, k };
      }
      return m;
    },
    // devuelve (x, y) → mm que se corre a lo largo de la flecha
    empezar({ C }, t, x, y) {
      const { o, p, mm } = lineas(C)[t.k], vx = (p.x - o.x) / mm, vy = (p.y - o.y) / mm, l2 = vx * vx + vy * vy || 1;
      return (mx, my) => ((mx - x) * vx + (my - y) * vy) / l2;
    },
    dibujar(c, { C }, sobre, act) {
      const T = lineas(C); c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      for (const k in T) {
        const { o, p } = T[k], on = (act?.k ?? sobre) === k, l = Math.hypot(p.x - o.x, p.y - o.y) || 1, ux = (p.x - o.x) / l, uy = (p.y - o.y) / l, h = on ? 15 : 13, w = on ? 8 : 6.5, bx = p.x - h * ux, by = p.y - h * uy;
        const forma = () => { c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(bx, by); c.stroke(); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(bx - w * uy, by + w * ux); c.lineTo(bx + w * uy, by - w * ux); c.closePath(); c.stroke(); c.fill(); };
        c.globalAlpha = act && !on ? 0.25 : 1;
        if (!(act && !on)) { c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = on ? 7.5 : 6; forma(); }
        c.strokeStyle = c.fillStyle = COLOR_FLECHA[k]; c.lineWidth = on ? 4.5 : 3; forma();
      }
      const o = visor.proyectar(C);
      if (o) { c.globalAlpha = 1; c.fillStyle = '#fff'; c.strokeStyle = '#34404f'; c.lineWidth = 2; c.beginPath(); c.arc(o.x, o.y, 4.5, 0, 7); c.fill(); c.stroke(); }
      if (act) etiqueta(c, act, COLOR_FLECHA[act.k], `${act.cambio > 0 ? '+' : act.cambio < 0 ? '−' : ''}${Math.abs(act.cambio).toFixed(1).replace('.', ',').replace(',0', '')} mm${act.derecho ? ' · en su lugar' : ''}`);
      c.restore();
    },
  };
  return { tocar, empezar, dibujar, aros, punto, flechas };
}
