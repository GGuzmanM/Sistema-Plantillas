// La maqueta de la ficha → el PDF, con el mismo generador que la ficha real (motor/indicacion.js). 28/12/2026.
// Lleva tipo 'maqueta': el módulo de diseño no lo toma como una indicación, es solo para ver cómo sale.
import { pdfIndicacion } from '../motor/indicacion.js';
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return n > 0 ? n : 0; };
const CUALES = { dm: 'descarga_metatarso', dd: 'descarga_dedos', dt: 'descarga_talon', apo: 'descarga_apofisis', fas: 'descarga_fascitis' };
const fecha = v => (/^\d{4}-\d\d-\d\d$/.test(v) ? v.split('-').reverse().join('/') : v);
export function datosMaqueta(S, EL, PAC, txtCu) {
  const tipo = t => t && (t.t === 'neutro' ? 'neutro' : `${t.t}_${t.g}`), pi = tipo(S.pie.izq), pd = S.pie.dist ? tipo(S.pie.der) : pi;
  const generales = Object.entries(PAC).filter(([k]) => !['patologia', 'motivo', 'nota'].includes(k)).map(([k, n]) => [n, fecha(String(S.pac[k] ?? '').trim())]).filter(([, v]) => v);
  const pares = S.pares.map(p => {
    const dos = v => (num(v) ? [num(v), num(v)] : null), alza = [num(p.alzaI), num(p.alzaD)];
    const elementos = EL.filter(e => S.sel[e.id]).flatMap(e => {
      const s = S.sel[e.id]; if ((e.solo && p.mat !== e.solo) || (e.mm && s.modo !== 'par' && s.pares && !s.pares.includes(p.calzado))) return [];
      const va = q => ['bi', q].includes(s.lado), alto = q => (!va(q) ? 0 : !e.mm ? 1 : num(s.modo === 'par' ? s.porPar[p.calzado] ?? s.mm : s.modo === 'pie' && s.lado === 'bi' ? s[q] : s.mm)), izq = alto('izq'), der = alto('der');
      if (!izq && !der) return [];
      const base = { id: CUALES[e.id] ?? e.id, nombre: e.n, izq, der, altura: Math.max(izq, der), lado: izq && der ? 'bi' : izq ? 'izq' : 'der', ...(e.mm ? {} : { sinMedida: true }), ...(e.rell ? { hueca: s.hueca ? s.hueca === 'Hueca' : null, relleno: s.rell?.toLowerCase() ?? null } : {}) };
      if (!e.cu) return [base];
      // con números distintos en cada pie, un renglón por pie: así cada "Sí" queda al lado de los suyos
      if (s.cuDist && s.lado === 'bi' && String(s.cu.izq) !== String(s.cu.der)) return ['izq', 'der'].map(q => ({ ...base, nombre: `${e.n}: ${txtCu(s.cu[q])}`, izq: +(q === 'izq'), der: +(q === 'der'), lado: q }));
      return [{ ...base, nombre: `${e.n}: ${txtCu(s.cu.izq)}` }];
    });
    return { calzado: p.calzado, material: p.mat, materialId: ['Class', 'Glam'].includes(p.mat) ? 'taller_' + p.mat.toLowerCase() : p.mat, elementos,
      plantilla: { largo: p.largo === '3/4' ? 'tres_cuartos' : 'completa', tipoPie: pi && pd ? [pi, pd] : null, arco: dos(p.arco), copa: p.copa === 'mm' ? dos(p.copaMM) : null, copaNivel: p.copa && p.copa !== 'mm' ? p.copa.toLowerCase() : null, alza: alza[0] || alza[1] ? alza : null } };
  });
  const t = k => String(S.pac[k] ?? '').trim();
  return { tipo: 'maqueta', version: 2, creado: new Date().toISOString(), paciente: t('nombre'), generales, patologia: t('patologia'), motivo: t('motivo'), nota: t('nota'), pares };
}
export const pdfMaqueta = (...x) => new Blob([pdfIndicacion(datosMaqueta(...x))], { type: 'application/pdf' });
