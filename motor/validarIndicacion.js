// Validación de la indicación del doctor contra el diseño (Ernesto, 30/12/2026).
// Antes de exportar el STL, generar un G-code o mandar el diseño a una cola, se comprueba que lo que pide la ficha
// anagráfica (indicación en PDF) esté en el diseño: cada elemento con su altura en cada pie, las descargas de apófisis y
// de fascitis, el material, plantilla completa o 3/4 y la talla. Si algo no coincide se lanza ErrorIndicacion con la
// lista de diferencias, para avisar al diseñador antes de exportar.
//
// `pedidoDeIndicacion(par, eu)` arma lo que pide el par elegido (se guarda en la orden del diseño al abrir la indicación).
// `validarIndicacion(pide, diseno)` lanza ErrorIndicacion si hay diferencias. Cada comprobación va en su propio
// try/catch: si una falla por un dato roto, las demás se hacen igual y el fallo se avisa como una diferencia más
// (nunca se exporta en silencio un diseño que no se pudo comprobar).

// filas: [{ que, pide, tiene, ir }] para la ventana "Revise antes de exportar" (Ernesto eligió la maqueta B, 30/12).
// ir dice adónde lleva el botón "Ir": { tipo: 'elemento', id } | { tipo: 'zona', zona, pie } | { tipo: 'material' | 'largo' | 'talla' }
// diferencias: las mismas filas en una línea de texto (para la barra de mensajes y para anotar lo aceptado).
export class ErrorIndicacion extends Error {
  constructor(filas) {
    const f = filas.map(x => (typeof x === 'string' ? { que: x, pide: '', tiene: '', ir: null } : x));
    const diferencias = f.map(x => (x.pide || x.tiene ? `${x.que}: pide ${x.pide || "—"}, tiene ${x.tiene || "—"}` : x.que));
    super('el diseño no coincide con la indicación del doctor: ' + diferencias.join('; '));
    this.name = 'ErrorIndicacion';
    this.filas = f;
    this.diferencias = diferencias;
  }
}

const TOL = 0.05;   // mm: lo que no se ve en el diseño
const mm = v => (Number.isFinite(+v) ? Math.round(+v * 10) / 10 : 0);
const f1 = v => String(mm(v)).replace('.', ',');
const ladoTxt = { izq: 'izq.', der: 'der.' };

// lo que pide un par de la indicación (ya limpia con limpiarIndicacion). soloAviso: ids que no se ponen solos (talón,
// metatarso, cut out…): esos los pone el diseñador a mano y no se comprueban aquí.
export function pedidoDeIndicacion(par, { eu = null, soloAviso = [], fascitis = null } = {}) {
  const elementos = [], zonas = [];
  for (const e of par?.elementos ?? []) {
    if (e.id === 'descarga_apofisis') { zonas.push({ tipo: 'apofisis', nombre: e.nombre || 'Descarga de apófisis', izq: mm(e.izq), der: mm(e.der) }); continue; }
    if (fascitis && e.id === fascitis.id) { if (par.materialId === fascitis.soloMaterial) zonas.push({ tipo: 'fascitis', nombre: e.nombre || fascitis.nombre, izq: mm(e.izq), der: mm(e.der) }); continue; }
    if (soloAviso.includes(e.id)) continue;
    elementos.push({ id: e.id, nombre: e.nombre || e.id, izq: mm(e.izq), der: mm(e.der) });
  }
  return { elementos, zonas, materialId: par?.materialId || null, material: par?.material || null,
           largo: par?.plantilla?.largo ?? null, talla: eu || null };
}

// diseno: { elementos: [{ id, izq, der }], zonas: [{ pie, apofisis?, fascitis? }], material, tresCuartos (bool),
//           tallaEU (string o null si la medida sale de la muestra o del escaneo), nombreElemento(id), existeMaterial(id) }
export function validarIndicacion(pide, diseno) {
  if (!pide) return;   // diseño sin indicación (o de antes del 30/12): no hay con qué comparar
  const filas = [], fila = (que, pide, tiene, ir) => filas.push({ que, pide, tiene, ir });
  const comprobar = (que, fn) => {
    try { fn(); }
    catch (e) { fila(`No se pudo comprobar ${que} (${e?.message || e})`, '', '', null); }
  };
  const nombre = (id, def) => { try { return diseno.nombreElemento?.(id) || def || id; } catch { return def || id; } };
  const mmTxt = v => (v > 0 ? f1(v) + ' mm' : 'No lleva');

  comprobar('los elementos', () => {
    if (!Array.isArray(pide.elementos)) throw new Error('la lista de elementos pedidos está dañada');
    const hay = Array.isArray(diseno.elementos) ? diseno.elementos : [];
    for (const p of pide.elementos) {
      comprobar(p.nombre || p.id, () => {
        const n = nombre(p.id, p.nombre), e = hay.find(x => x.id === p.id), ir = { tipo: 'elemento', id: p.id };
        for (const pie of ['izq', 'der']) {
          const quiere = mm(p[pie]), tiene = e ? mm(e[pie]) : 0;
          if (Math.abs(quiere - tiene) <= TOL) continue;
          fila(`${n} · ${ladoTxt[pie]}`, mmTxt(quiere), !e ? 'No está' : mmTxt(tiene), ir);
        }
      });
    }
  });

  comprobar('las descargas', () => {
    const z = Array.isArray(diseno.zonas) ? diseno.zonas : [];
    for (const p of pide.zonas ?? []) {
      for (const pie of ['izq', 'der']) {
        if (!(p[pie] > 0)) continue;
        if (!z.some(q => q.pie === pie && q[p.tipo] === true)) fila(`${p.nombre} · ${ladoTxt[pie]}`, 'Sí', 'No está', { tipo: 'zona', zona: p.tipo, pie });
      }
    }
  });

  comprobar('el material', () => {
    if (!pide.materialId) return;
    const existe = diseno.existeMaterial ? diseno.existeMaterial(pide.materialId) : true;
    if (!existe) return;   // el programa no lo tiene: ya se avisó al abrir la indicación
    if (diseno.material !== pide.materialId) {
      let tiene = diseno.material || 'Sin material'; try { tiene = diseno.nombreMaterial?.(diseno.material) || tiene; } catch { /* queda el id */ }
      fila('Material', pide.material || pide.materialId, tiene, { tipo: 'material' });
    }
  });

  comprobar('el largo de la plantilla', () => {
    if (pide.largo === 'tres_cuartos' && !diseno.tresCuartos) fila('Plantilla', '3/4', 'Completa', { tipo: 'largo' });
    if (pide.largo === 'completa' && diseno.tresCuartos) fila('Plantilla', 'Completa', '3/4', { tipo: 'largo' });
  });

  comprobar('la talla', () => {
    if (!pide.talla || diseno.tallaEU == null) return;   // con muestra o escaneo la medida es la del pie
    const eu = v => 'EU ' + String(v).replace('.', ',');
    if (String(diseno.tallaEU) !== String(pide.talla)) fila('Talla', eu(pide.talla), eu(diseno.tallaEU), { tipo: 'talla' });
  });

  if (filas.length) throw new ErrorIndicacion(filas);
}
