// config/empresa.config.ejemplo.js
// ============================================================================
// PLANTILLA DE CONFIGURACIÓN POR EMPRESA
// ============================================================================
// Cada empresa tiene su propio repositorio y su propio proyecto de Firebase.
// Lo ÚNICO que cambia entre una empresa y otra es la carpeta config/:
//
//   config/empresa.config.js   ← este archivo, copiado y completado
//   config/manifest.json       ← lo genera tools/nueva-empresa.mjs
//   config/icon-192.png        ← (opcional) ícono propio de la empresa
//   config/icon-512.png        ← (opcional)
//
// Forma rápida:   node tools/nueva-empresa.mjs     (te hace las preguntas y
//                                                   genera todo lo de arriba)
// Forma manual:   copiá este archivo como config/empresa.config.js y completalo.
//
// Todo lo que NO completes toma un valor por defecto razonable (ver
// js/config-loader.js). Lo único obligatorio es el bloque "firebase" y
// empresa.nombre.
// ============================================================================

window.APP_CONFIG = {

  // --------------------------------------------------------------------------
  // Identidad de la empresa
  // --------------------------------------------------------------------------
  empresa: {
    id: 'mi-empresa',                // slug corto, sin espacios (se usa en nombres de archivo y localStorage)
    nombre: 'Mi Empresa S.A.',       // nombre que se muestra por defecto (el Admin lo puede pisar desde "Configuración")
    nombreCorto: 'Mi Empresa',       // para el menú lateral y la PWA
    tituloApp: 'Control de Stock',   // título de la pestaña del navegador
  },

  // --------------------------------------------------------------------------
  // Firebase: proyecto PROPIO de esta empresa (una base de datos por empresa).
  // Firebase Console > Configuración del proyecto > Tus apps > Config.
  // --------------------------------------------------------------------------
  firebase: {
    apiKey: 'TU_API_KEY',
    authDomain: 'TU_PROYECTO.firebaseapp.com',
    projectId: 'TU_PROYECTO',
    storageBucket: 'TU_PROYECTO.appspot.com',
    messagingSenderId: 'TU_SENDER_ID',
    appId: 'TU_APP_ID',
  },

  // --------------------------------------------------------------------------
  // Control de valores
  //   false (por defecto) → SOLO STOCK FÍSICO: se controlan cantidades.
  //                          Ingreso = producto + cantidad + origen.
  //                          Salida  = producto + cantidad + a quién / qué sector.
  //                          No hay precios, costos, gastos ni módulo Compras.
  //   true                → además: compras con factura, costo promedio
  //                          ponderado y gasto por sector.
  // --------------------------------------------------------------------------
  controlValores: false,

  // --------------------------------------------------------------------------
  // Regional: país, moneda, formatos.
  // Con poner "pais" alcanza: el resto sale de un preset (PY, AR, UY, BR, CL,
  // BO, PE, CO, MX, US). Cualquier campo que pongas acá pisa al preset.
  // --------------------------------------------------------------------------
  regional: {
    pais: 'PY',
    // locale: 'es-PY',
    // moneda: { codigo: 'PYG', simbolo: 'Gs.', decimales: 0 },
    // identificadorFiscal: 'RUC',     // RUC, CUIT, RUT, CNPJ, NIT...
    // usaTimbrado: true,              // Paraguay: pide el timbrado en la factura de compra
    // placeholderFactura: '001-001-0000001',
  },

  // --------------------------------------------------------------------------
  // Colores de la marca (opcional). Cualquier color CSS válido.
  // --------------------------------------------------------------------------
  tema: {
    primario: '#101B33',   // menú lateral, botones principales, encabezados de PDF
    acento: '#C77D14',     // botones de acción ("+ Nuevo..."), foco
  },

  // --------------------------------------------------------------------------
  // Módulos habilitados. Lo que pongas en false desaparece del menú.
  // --------------------------------------------------------------------------
  modulos: {
    compras: false,           // facturas de compra con precio — solo con controlValores: true
    proveedores: true,        // catálogo de ORÍGENES de los ingresos (obligatorio si compras = true)
    sectores: true,           // a qué sector/departamento se entrega cada salida
    reportes: true,
    tomaInventario: true,
    ajusteInventario: true,
    ubicaciones: true,        // dónde está guardado cada artículo (rack/fila/columna) + etiqueta QR
    prestamos: true,          // préstamos con fecha de vencimiento y devolución (también parcial)
  },

  // --------------------------------------------------------------------------
  // Movimientos
  // --------------------------------------------------------------------------
  movimientos: {
    // Botón "+ Ingreso" en Movimientos (producto + cantidad + origen, sin factura).
    // Si lo dejás sin definir: se activa siempre que Compras esté apagado.
    // entradaManual: true,
    origenObligatorioEnIngreso: false,  // exigir que se indique el origen de cada ingreso
    sectorObligatorioEnSalida: true,    // se ignora si modulos.sectores = false
    personaObligatoriaEnSalida: false,  // exigir el nombre de quien recibe
    permitirStockNegativo: false,
  },

  // --------------------------------------------------------------------------
  // Nombres que usa la empresa para cada cosa (singular, plural, género m/f).
  // Ej: una empresa le dice "Productos" y "Almacenes"; otra "Insumos" y
  // "Depósitos". Solo cambia lo que se MUESTRA, no la base de datos.
  // --------------------------------------------------------------------------
  textos: {
    insumo:    { singular: 'Artículo',  plural: 'Artículos',   genero: 'm' },
    deposito:  { singular: 'Depósito',  plural: 'Depósitos',   genero: 'm' },
    sector:    { singular: 'Sector',    plural: 'Sectores',    genero: 'm' },
    proveedor: { singular: 'Origen',    plural: 'Orígenes',    genero: 'm' },   // de dónde vienen los ingresos
    ubicacion: { singular: 'Ubicación', plural: 'Ubicaciones', genero: 'f' },
    // Ejemplos alternativos:
    // sector:   { singular: 'Departamento', plural: 'Departamentos', genero: 'm' },
    // proveedor:{ singular: 'Proveedor', plural: 'Proveedores', genero: 'm' },  // si usa compras
    // deposito: { singular: 'Almacén', plural: 'Almacenes', genero: 'm' },
    // insumo:   { singular: 'Insumo', plural: 'Insumos', genero: 'm' },
  },

  // --------------------------------------------------------------------------
  // Insumos
  // --------------------------------------------------------------------------
  insumos: {
    unidadesMedida: ['unidad', 'kg', 'g', 'litro', 'ml', 'caja', 'paquete', 'metro'],
    unidadPorDefecto: 'unidad',
    // La alerta "amarilla" se muestra cuando el stock está entre el mínimo y
    // mínimo × este factor.
    factorAlertaMedia: 1.5,
  },

  // --------------------------------------------------------------------------
  // Préstamos (solo si modulos.prestamos = true)
  // --------------------------------------------------------------------------
  prestamos: {
    diasPorDefecto: 7,         // días de préstamo que se proponen
    avisarDiasAntes: 1,        // marca "Vence pronto" con esta anticipación
    personaObligatoria: true,  // exigir "Entregado a"
  },

  // --------------------------------------------------------------------------
  // Códigos de operación: cada ingreso, salida, préstamo, devolución, ajuste,
  // compra o anulación recibe un código correlativo propio (ej. SAL-00012).
  // --------------------------------------------------------------------------
  codigos: {
    digitos: 5,
    prefijos: { ingreso: 'ING', salida: 'SAL', prestamo: 'PRE', devolucion: 'DEV', ajuste: 'AJU', compra: 'COM', anulacion: 'ANU' },
  },

  // --------------------------------------------------------------------------
  // Ubicaciones (solo si modulos.ubicaciones = true)
  // Dónde está guardado físicamente cada artículo, con etiqueta QR.
  // --------------------------------------------------------------------------
  ubicaciones: {
    prefijoCodigo: 'UBI',   // UBI-00001
    digitosCodigo: 5,
    // Niveles debajo del depósito. Podés renombrarlos o apagar los que no uses.
    // (Las colecciones de Firestore siguen llamándose pisos/racks/filas/columnas.)
    niveles: {
      piso:    { habilitado: true, singular: 'Piso',    plural: 'Pisos',    genero: 'm', ejemplo: 'Ej: Planta baja, Piso 1' },
      rack:    { habilitado: true, singular: 'Rack',    plural: 'Racks',    genero: 'm', ejemplo: 'Ej: Rack A' },
      fila:    { habilitado: true, singular: 'Fila',    plural: 'Filas',    genero: 'f', ejemplo: 'Ej: Fila 3' },
      columna: { habilitado: true, singular: 'Columna', plural: 'Columnas', genero: 'f', ejemplo: 'Ej: Columna 2' },
    },
  },

  // --------------------------------------------------------------------------
  // Roles (opcional): solo cambia los NOMBRES que se muestran.
  // Los permisos reales viven en firestore.rules (ver docs/PERSONALIZAR.md).
  // --------------------------------------------------------------------------
  roles: {
    etiquetas: {
      // admin: 'Administrador',
      // supervisor: 'Supervisor',
      // encargado: 'Encargado de Depósito',
      // consulta: 'Consulta',
    },
  },
};
