// reset-insumos-y-stock.js
//
// BORRA: insumos y stock (todas las cantidades cargadas).
// NO TOCA: depositos, sectores, proveedores, categorias, usuarios, configuracion.
//
// NO borra movimientos / facturasCompra / salidas / entradas / ajustesInventario — esas colecciones están
// protegidas por las reglas de seguridad (ni el Admin las puede borrar desde acá,
// a propósito, para proteger la auditoría). Para borrarlas hay que hacerlo desde
// la consola de Firebase — instrucciones abajo, después del script.
//
// ⚠️ IRREVERSIBLE. No hay forma de deshacerlo.
//
// CÓMO USARLO:
// 1. Logueado como Admin, DevTools (F12) → Console.
// 2. "allow pasting" si lo pide, Enter.
// 3. Pegá TODO este archivo, Enter.
// 4. Te va a pedir escribir "BORRAR TODO" para confirmar.

async function borrarColeccion(nombre) {
  let totalBorrados = 0;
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

async function resetInsumosYStock() {
  const confirmacion = prompt(
    'Esto borra TODOS los insumos y el stock cargado, de forma IRREVERSIBLE.\n' +
    'Depósitos, sectores, proveedores, categorías y usuarios NO se tocan.\n\n' +
    'Escribí exactamente BORRAR TODO para confirmar:'
  );
  if (confirmacion !== 'BORRAR TODO') {
    console.log('Cancelado. No se borró nada.');
    return;
  }

  console.log('Empezando el borrado...');
  const insumosBorrados = await borrarColeccion('insumos');
  console.log(`- insumos: ${insumosBorrados} documentos borrados`);
  const fotosBorradas = await borrarColeccion('insumosFoto');
  console.log(`- insumosFoto: ${fotosBorradas} documentos borrados`);
  const stockBorrado = await borrarColeccion('stock');
  console.log(`- stock: ${stockBorrado} documentos borrados`);

  console.log('✅ Listo. Ahora borrá manualmente "movimientos", "facturasCompra", "salidas", "entradas" y "ajustesInventario" desde Firebase Console del proyecto de esta empresa.');
}

resetInsumosYStock().catch((err) => console.error("❌ Error durante el borrado:", err));
