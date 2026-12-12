// scripts/normalizar-mayusculas.js
//
// Pasa a MAYÚSCULAS los textos que ya estaban cargados antes de la v2.7.0
// (desde la 2.7.0 todo lo nuevo ya se guarda en mayúsculas).
//
// QUÉ CAMBIA (catálogos, que es lo que se elige en los formularios):
//   artículos (nombre, subcategoría, origen habitual), categorías y
//   subcategorías, depósitos, sectores, orígenes, pisos/racks/filas/columnas,
//   y la copia de nombres dentro de "ubicaciones".
// QUÉ NO CAMBIA: el historial (movimientos, salidas, ingresos, préstamos,
//   devoluciones, ajustes). Las reglas lo protegen a propósito: se queda tal
//   cual se registró. Los usuarios y emails tampoco se tocan.
//
// Si dos registros quedan con el MISMO nombre (ej. "Cocina" y "COCINA"), el
// script los avisa al final para que los unifiques a mano.
//
// CÓMO USARLO:
// 1. Entrá a la app de la empresa como Admin (con la v2.7.0 ya publicada).
// 2. DevTools (F12) → Console. "allow pasting" si lo pide, Enter.
// 3. Pegá TODO este archivo y Enter. Confirmá el cuadro que aparece.

const MAYUS = (v) => (typeof v === "string" ? v.toLocaleUpperCase(CONFIG.regional.locale) : v);

const CAMPOS = {
  insumos: ["nombre", "subcategoria", "proveedor"],
  depositos: ["nombre", "direccion"],
  sectores: ["nombre"],
  proveedores: ["nombre", "direccion"],
  pisos: ["nombre"],
  racks: ["nombre"],
  filas: ["nombre"],
  columnas: ["nombre"],
  ubicaciones: ["articuloNombre", "depositoNombre", "pisoNombre", "rackNombre", "filaNombre", "columnaNombre", "descripcion"],
};

async function normalizarMayusculas() {
  if (!confirm(`Pasar a MAYÚSCULAS los catálogos de ${CONFIG.empresa.nombre} (${CONFIG.firebase.projectId})?\nEl historial de movimientos no se modifica.`)) return;

  const duplicados = [];
  let total = 0;

  for (const [coleccion, campos] of Object.entries(CAMPOS)) {
    const snap = await db.collection(coleccion).get();
    const vistos = {};
    let cambiados = 0;
    for (const d of snap.docs) {
      const data = d.data();
      const cambios = {};
      campos.forEach((c) => {
        if (typeof data[c] === "string" && data[c] !== MAYUS(data[c])) cambios[c] = MAYUS(data[c]);
      });
      const nombre = MAYUS(data.nombre || data.articuloNombre || "");
      if (coleccion !== "ubicaciones" && nombre) {
        if (vistos[nombre]) duplicados.push(`${coleccion}: "${nombre}"`);
        vistos[nombre] = true;
      }
      if (Object.keys(cambios).length) {
        try {
          await d.ref.update(cambios);
          cambiados++;
        } catch (err) {
          console.warn(`- ${coleccion}/${d.id}: no se pudo actualizar (${err.code || err.message})`);
        }
      }
    }
    total += cambiados;
    console.log(`- ${coleccion}: ${cambiados} de ${snap.size} actualizados`);
  }

  // Categorías: nombre + lista de subcategorías
  const cats = await db.collection("categorias").get();
  let catCambiadas = 0;
  for (const d of cats.docs) {
    const c = d.data();
    const nombre = MAYUS(c.nombre || "");
    const subs = [...new Set((c.subcategorias || []).map(MAYUS))];
    if (nombre !== c.nombre || JSON.stringify(subs) !== JSON.stringify(c.subcategorias || [])) {
      await d.ref.update({ nombre, subcategorias: subs });
      catCambiadas++;
    }
  }
  total += catCambiadas;
  console.log(`- categorias: ${catCambiadas} de ${cats.size} actualizadas`);

  console.log(`✅ Listo: ${total} registros pasados a mayúsculas.`);
  if (duplicados.length) {
    console.warn("⚠️ Quedaron nombres repetidos (unificalos a mano):\n" + [...new Set(duplicados)].join("\n"));
  }
}

normalizarMayusculas().catch((err) => console.error("❌ Error:", err));
