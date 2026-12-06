// scripts/cargar-datos-base.js
//
// Carga masiva de los catálogos base de una empresa nueva: depósitos, sectores,
// orígenes, categorías (con subcategorías) y, si usa ubicaciones, sus catálogos.
//
// Es seguro correrlo más de una vez: si ya existe algo con el mismo nombre, no
// lo duplica (y a las categorías solo les agrega las subcategorías que falten).
//
// CÓMO USARLO:
// 1. Completá las listas de abajo con los datos de la empresa (lo que no uses, dejalo vacío).
// 2. Entrá a la app de ESA empresa, logueado como Admin.
// 3. DevTools (F12) → Console. "allow pasting" si lo pide, Enter.
// 4. Pegá TODO este archivo y presioná Enter.

const DATOS = {
  depositos: [
    // { nombre: "Depósito Central", direccion: "Av. Principal 123" },
  ],
  sectores: [
    // "Administración", "Cocina", "Limpieza",
  ],
  proveedores: [
    // { nombre: "Distribuidora Ejemplo S.A.", ruc: "80000000-1", telefono: "", email: "", direccion: "" },
  ],
  categorias: {
    // "Limpieza": ["Pisos y superficies", "Higiene"],
    // "Cafetería": ["Insumos de café", "Vasos"],
  },
  // Solo si la empresa usa el módulo de ubicaciones:
  pisos: [ /* "Planta baja", "Piso 1" */ ],
  racks: [ /* "Rack A", "Rack B" */ ],
  filas: [ /* "Fila 1", "Fila 2" */ ],
  columnas: [ /* "Columna 1", "Columna 2" */ ],
};

async function nombresExistentes(coleccion) {
  const snap = await db.collection(coleccion).get();
  const mapa = {};
  snap.docs.forEach((d) => { mapa[String(d.data().nombre || "").trim().toLowerCase()] = { id: d.id, ...d.data() }; });
  return mapa;
}

async function cargarSimple(coleccion, items) {
  if (!items || items.length === 0) return 0;
  const existentes = await nombresExistentes(coleccion);
  let creados = 0;
  for (const item of items) {
    const datos = typeof item === "string" ? { nombre: item } : { ...item };
    datos.nombre = String(datos.nombre || "").trim();
    if (!datos.nombre || existentes[datos.nombre.toLowerCase()]) continue;
    await db.collection(coleccion).add({ activo: true, ...datos });
    existentes[datos.nombre.toLowerCase()] = true;
    creados++;
  }
  console.log(`- ${coleccion}: ${creados} nuevos (${items.length - creados} ya existían o vacíos)`);
  return creados;
}

async function cargarCategorias(categorias) {
  const entradas = Object.entries(categorias || {});
  if (entradas.length === 0) return;
  const existentes = await nombresExistentes("categorias");
  for (const [nombre, subcats] of entradas) {
    const actual = existentes[nombre.trim().toLowerCase()];
    if (actual) {
      const faltantes = subcats.filter((s) => !(actual.subcategorias || []).includes(s));
      if (faltantes.length) {
        await db.collection("categorias").doc(actual.id).update({ subcategorias: [...(actual.subcategorias || []), ...faltantes] });
      }
    } else {
      await db.collection("categorias").add({ nombre: nombre.trim(), subcategorias: subcats });
    }
  }
  console.log(`- categorias: ${entradas.length} procesadas`);
}

async function cargarDatosBase() {
  console.log(`Cargando datos base en: ${CONFIG.empresa.nombre} (${CONFIG.firebase.projectId})`);
  await cargarSimple("depositos", DATOS.depositos.map((d) => ({ direccion: "", ...d })));
  if (moduloActivo("sectores")) await cargarSimple("sectores", DATOS.sectores);
  if (moduloActivo("proveedores")) await cargarSimple("proveedores", DATOS.proveedores.map((p) => ({ ruc: "", telefono: "", email: "", direccion: "", ...p })));
  await cargarCategorias(DATOS.categorias);
  if (moduloActivo("ubicaciones")) {
    for (const col of ["pisos", "racks", "filas", "columnas"]) {
      await cargarSimple(col, DATOS[col]);
    }
  }
  console.log("✅ Datos base cargados. Refrescá la página para verlos.");
}

cargarDatosBase().catch((err) => console.error("❌ Error durante la carga:", err));
