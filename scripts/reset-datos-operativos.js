// scripts/reset-datos-operativos.js
//
// Deja la base de UNA empresa lista para arrancar de cero (por ej. después de
// una etapa de prueba).
//
// BORRA: insumos, categorías, depósitos, sectores, proveedores, stock,
//        contadores (la numeración vuelve a empezar en 1) y, si INCLUIR_UBICACIONES
//        es true, también ubicaciones y sus catálogos.
// NO TOCA: "usuarios" (roles, depósitos asignados) ni "configuracion" (logo y
//          nombre). Tampoco las cuentas de Firebase Authentication.
// NO PUEDE BORRAR (a propósito, las reglas lo impiden incluso al Admin):
//          movimientos, facturasCompra, salidas, entradas, ajustesInventario,
//          prestamos, devoluciones.
//          Esas se borran a mano desde Firebase Console → Firestore → "Delete collection".
//
// ⚠️ IRREVERSIBLE. Antes de correrlo, confirmá en el menú lateral / "Configuración"
//    que estás en la app de la EMPRESA CORRECTA (cada empresa tiene su propia base).
//
// CÓMO USARLO:
// 1. Logueado como Admin en la app de la empresa, DevTools (F12) → Console.
// 2. "allow pasting" si lo pide, Enter.
// 3. Pegá TODO este archivo, Enter.
// 4. Te pide escribir el ID de la empresa (CONFIG.empresa.id) para confirmar.

const INCLUIR_UBICACIONES = false; // <-- poné true para borrar también ubicaciones y sus catálogos

const COLECCIONES_A_BORRAR = [
  "insumos", "insumosFoto", "categorias", "depositos", "sectores", "proveedores", "stock", "contadores",
  ...(INCLUIR_UBICACIONES ? ["ubicaciones", "pisos", "racks", "filas", "columnas"] : []),
];

const COLECCIONES_PROTEGIDAS = ["movimientos", "facturasCompra", "salidas", "entradas", "ajustesInventario", "prestamos", "devoluciones", "eliminaciones"];

async function borrarColeccion(nombre) {
  let totalBorrados = 0;
  // Se borra en tandas de 450 (el límite de un batch de Firestore es 500).
  let snap = await db.collection(nombre).limit(450).get();
  while (!snap.empty) {
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    totalBorrados += snap.docs.length;
    snap = await db.collection(nombre).limit(450).get();
  }
  return totalBorrados;
}

async function resetDatosOperativos() {
  const empresa = CONFIG.empresa;
  const confirmacion = prompt(
    `Vas a borrar datos de: ${empresa.nombre} (proyecto Firebase: ${CONFIG.firebase.projectId}).\n\n` +
    `Se borran: ${COLECCIONES_A_BORRAR.join(", ")}.\n` +
    'Usuarios y configuración NO se tocan.\n\n' +
    `Escribí exactamente ${empresa.id} para confirmar:`
  );
  if (confirmacion !== empresa.id) {
    console.log("Cancelado. No se borró nada.");
    return;
  }

  console.log("Empezando el borrado...");
  for (const nombre of COLECCIONES_A_BORRAR) {
    try {
      const cantidad = await borrarColeccion(nombre);
      console.log(`- ${nombre}: ${cantidad} documentos borrados`);
    } catch (err) {
      console.warn(`- ${nombre}: no se pudo borrar (${err.code || err.message})`);
    }
  }

  console.log("✅ Reset completo.");
  console.log(`ℹ️  Para vaciar el historial (${COLECCIONES_PROTEGIDAS.join(", ")}) usá "Delete collection" en Firebase Console.`);
}

resetDatosOperativos().catch((err) => console.error("❌ Error durante el borrado:", err));
