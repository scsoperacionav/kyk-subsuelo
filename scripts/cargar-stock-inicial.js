// scripts/cargar-stock-inicial.js
//
// Carga el stock existente de una empresa (por ejemplo, desde su planilla de
// Excel) como ENTRADAS iniciales. Reutiliza registrarMovimiento() de la app, así
// que respeta exactamente la misma lógica (transacción, costo promedio,
// numeración) y las mismas reglas de seguridad que la interfaz.
//
// QUÉ HACE, por cada línea de PRODUCTOS:
// - Busca el depósito por nombre (si no existe y CREAR_DEPOSITOS = true, lo crea).
// - Busca la categoría por nombre (si no existe la crea, con la subcategoría).
// - Busca el insumo por nombre; si no existe, lo crea con unidad y mínimo.
// - Si cantidad > 0, registra una entrada con motivo MOTIVO.
//
// ⚠️ Si lo corrés dos veces, la cantidad se SUMA dos veces (no reemplaza).
//
// CÓMO USARLO:
// 1. Completá PRODUCTOS (tip: armalo en Excel con una fórmula que genere cada fila).
// 2. Entrá a la app de ESA empresa, logueado como Admin o Supervisor.
// 3. DevTools (F12) → Console. "allow pasting" si lo pide, Enter.
// 4. Pegá TODO este archivo y Enter.

const MOTIVO = "Stock inicial (carga desde planilla existente)";
const CREAR_DEPOSITOS = true;

// [nombre, cantidad, depósito, categoría, subcategoría, unidad, stockMínimo, costoUnitario]
// Solo nombre, cantidad y depósito son obligatorios. costoUnitario: null si no se sabe.
const PRODUCTOS = [
  // ["Detergente 5 litros", 70, "Depósito Central", "Limpieza", "Pisos y superficies", "unidad", 10, 25000],
  // ["Vaso 180 ml x100", 134, "Depósito Central", "Cafetería", "Vasos", "paquete", 20, null],
];

async function cargarStockInicial() {
  if (PRODUCTOS.length === 0) {
    console.error("❌ La lista PRODUCTOS está vacía. Completala antes de correr el script.");
    return;
  }
  if (typeof registrarMovimiento !== "function") {
    console.error("❌ No encuentro registrarMovimiento(). Corré esto desde la consola de la app ya cargada y logueada.");
    return;
  }
  if (!confirm(`Se van a cargar ${PRODUCTOS.length} líneas en ${CONFIG.empresa.nombre} (${CONFIG.firebase.projectId}). ¿Continuar?`)) return;

  const porNombre = async (col) => {
    const snap = await db.collection(col).get();
    const m = {};
    snap.docs.forEach((d) => { m[String(d.data().nombre || "").trim().toLowerCase()] = { id: d.id, ...d.data() }; });
    return m;
  };
  const depositos = await porNombre("depositos");
  const categorias = await porNombre("categorias");
  const insumos = await porNombre("insumos");

  const uSnap = await db.collection("usuarios").doc(auth.currentUser.uid).get();
  const usuario = {
    uid: auth.currentUser.uid,
    email: auth.currentUser.email,
    nombre: uSnap.exists ? uSnap.data().nombre : auth.currentUser.email,
  };

  let insumosCreados = 0, entradas = 0, errores = 0;

  for (const fila of PRODUCTOS) {
    const [nombre, cantidad, depNombre, catNombre, subcat, unidad, minimo, costo] = fila;
    try {
      // Depósito
      const claveDep = String(depNombre || "").trim().toLowerCase();
      let deposito = depositos[claveDep];
      if (!deposito) {
        if (!CREAR_DEPOSITOS) throw new Error(`No existe ${L.sl("deposito")} "${depNombre}"`);
        const ref = await db.collection("depositos").add({ nombre: depNombre.trim(), direccion: "", activo: true });
        deposito = depositos[claveDep] = { id: ref.id, nombre: depNombre.trim() };
      }

      // Categoría
      let categoriaId = "";
      if (catNombre) {
        const claveCat = catNombre.trim().toLowerCase();
        let cat = categorias[claveCat];
        if (!cat) {
          const ref = await db.collection("categorias").add({ nombre: catNombre.trim(), subcategorias: subcat ? [subcat] : [] });
          cat = categorias[claveCat] = { id: ref.id, nombre: catNombre.trim(), subcategorias: subcat ? [subcat] : [] };
        } else if (subcat && !(cat.subcategorias || []).includes(subcat)) {
          cat.subcategorias = [...(cat.subcategorias || []), subcat];
          await db.collection("categorias").doc(cat.id).update({ subcategorias: cat.subcategorias });
        }
        categoriaId = cat.id;
      }

      // Insumo
      const claveIns = String(nombre).trim().toLowerCase();
      let insumo = insumos[claveIns];
      if (!insumo) {
        const datos = {
          nombre: String(nombre).trim(), categoriaId, subcategoria: subcat || "",
          unidadMedida: unidad || CONFIG.insumos.unidadPorDefecto, stockMinimo: Number(minimo) || 0,
          proveedor: "", activo: true,
        };
        const ref = await db.collection("insumos").add(datos);
        insumo = insumos[claveIns] = { id: ref.id, ...datos };
        insumosCreados++;
      }

      if (Number(cantidad) > 0) {
        await registrarMovimiento({
          insumo, deposito, tipo: "entrada", cantidad: Number(cantidad),
          precioUnitario: costo == null ? null : Number(costo),
          motivo: MOTIVO, usuario,
        });
        entradas++;
      }
      console.log(`✔ ${nombre} — ${cantidad} en ${deposito.nombre}`);
    } catch (err) {
      errores++;
      console.error(`✖ ${nombre}: ${err.message || err}`);
    }
  }

  console.log(`✅ Listo: ${insumosCreados} ${L.pl("insumo")} nuevos, ${entradas} entradas de stock, ${errores} errores.`);
}

cargarStockInicial().catch((err) => console.error("❌ Error durante la carga:", err));
