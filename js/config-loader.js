// js/config-loader.js
// ============================================================================
// Lee config/empresa.config.js (window.APP_CONFIG), le completa los valores
// por defecto, aplica el tema de colores e inicializa Firebase.
//
// Se carga DESPUÉS de los SDKs de Firebase y de config/empresa.config.js, y
// ANTES de permissions.js y app.js. Deja disponibles como globales:
//
//   CONFIG          → configuración ya normalizada (usar esta, no APP_CONFIG)
//   auth, db        → Firebase Auth / Firestore de la empresa
//   secondaryAuth   → instancia secundaria (para crear usuarios sin cerrar sesión)
//   L               → textos configurables (L.s('deposito') → "Depósito", etc.)
//   moduloActivo(id), formatMoneda(n), formatFecha(ts), formatFechaCorta(d),
//   hoyISO(), nivelesUbicacion()
//
// Este archivo es igual para TODAS las empresas: no se edita por empresa.
// ============================================================================

(function () {
  // --------------------------------------------------------------------------
  // Presets por país (se pueden pisar campo por campo desde la config)
  // --------------------------------------------------------------------------
  const PRESETS_PAIS = {
    PY: { locale: 'es-PY', moneda: { codigo: 'PYG', simbolo: 'Gs.', decimales: 0 }, identificadorFiscal: 'RUC', usaTimbrado: true, placeholderFactura: '001-001-0000001' },
    AR: { locale: 'es-AR', moneda: { codigo: 'ARS', simbolo: '$', decimales: 2 }, identificadorFiscal: 'CUIT', usaTimbrado: false, placeholderFactura: '0001-00000001' },
    UY: { locale: 'es-UY', moneda: { codigo: 'UYU', simbolo: '$', decimales: 2 }, identificadorFiscal: 'RUT', usaTimbrado: false, placeholderFactura: 'A-0000001' },
    BR: { locale: 'pt-BR', moneda: { codigo: 'BRL', simbolo: 'R$', decimales: 2 }, identificadorFiscal: 'CNPJ', usaTimbrado: false, placeholderFactura: '000.000.001' },
    CL: { locale: 'es-CL', moneda: { codigo: 'CLP', simbolo: '$', decimales: 0 }, identificadorFiscal: 'RUT', usaTimbrado: false, placeholderFactura: '0000001' },
    BO: { locale: 'es-BO', moneda: { codigo: 'BOB', simbolo: 'Bs.', decimales: 2 }, identificadorFiscal: 'NIT', usaTimbrado: false, placeholderFactura: '0000001' },
    PE: { locale: 'es-PE', moneda: { codigo: 'PEN', simbolo: 'S/', decimales: 2 }, identificadorFiscal: 'RUC', usaTimbrado: false, placeholderFactura: 'F001-00000001' },
    CO: { locale: 'es-CO', moneda: { codigo: 'COP', simbolo: '$', decimales: 0 }, identificadorFiscal: 'NIT', usaTimbrado: false, placeholderFactura: 'FE-0000001' },
    MX: { locale: 'es-MX', moneda: { codigo: 'MXN', simbolo: '$', decimales: 2 }, identificadorFiscal: 'RFC', usaTimbrado: false, placeholderFactura: 'A-0000001' },
    US: { locale: 'en-US', moneda: { codigo: 'USD', simbolo: 'US$', decimales: 2 }, identificadorFiscal: 'Tax ID', usaTimbrado: false, placeholderFactura: 'INV-0001' },
  };

  // --------------------------------------------------------------------------
  // Valores por defecto
  // --------------------------------------------------------------------------
  const DEFAULTS = {
    empresa: { id: 'empresa', nombre: '', nombreCorto: '', tituloApp: 'Control de Stock' },
    firebase: {},
    // false = solo stock físico (cantidades): sin precios, costos ni gastos.
    controlValores: false,
    regional: { pais: 'PY' },
    tema: { primario: '#101B33', acento: '#C77D14' },
    modulos: {
      compras: true, proveedores: true, sectores: true, reportes: true,
      tomaInventario: true, ajusteInventario: true, ubicaciones: true, prestamos: true, reposicion: true,
    },
    movimientos: {
      entradaManual: undefined,
      origenObligatorioEnIngreso: false,
      sectorObligatorioEnSalida: true,
      personaObligatoriaEnSalida: false,
      permitirStockNegativo: false,
    },
    textos: {
      insumo: { singular: 'Artículo', plural: 'Artículos', genero: 'm' },
      deposito: { singular: 'Depósito', plural: 'Depósitos', genero: 'm' },
      sector: { singular: 'Sector', plural: 'Sectores', genero: 'm' },
      proveedor: { singular: 'Origen', plural: 'Orígenes', genero: 'm' },
      ubicacion: { singular: 'Ubicación', plural: 'Ubicaciones', genero: 'f' },
      categoria: { singular: 'Categoría', plural: 'Categorías', genero: 'f' },
    },
    insumos: {
      unidadesMedida: ['unidad', 'kg', 'g', 'litro', 'ml', 'caja', 'paquete', 'metro'],
      unidadPorDefecto: 'unidad',
      factorAlertaMedia: 1.5,
    },
    // Préstamos (salen del depósito y vuelven; admiten devolución parcial)
    prestamos: {
      diasPorDefecto: 7,       // días de préstamo que se proponen al cargar uno
      avisarDiasAntes: 1,      // "Vence pronto" cuando faltan esta cantidad de días o menos
      personaObligatoria: true // exigir "Entregado a"
    },
    // Códigos de operación (SAL-00001…). Cada tipo tiene su propia numeración.
    codigos: {
      digitos: 5,
      prefijos: {
        ingreso: 'ING', salida: 'SAL', prestamo: 'PRE', devolucion: 'DEV',
        ajuste: 'AJU', compra: 'COM', anulacion: 'ANU', reposicion: 'REP',
      },
    },
    // Reposición: cantidad sugerida para reponer
    //   'alerta' → hasta mínimo × factorAlertaMedia (sale de la alerta amarilla)
    //   'minimo' → solo hasta el mínimo
    reposicion: { objetivo: 'alerta' },
    // Ubicaciones físicas de los artículos (Depósito → Piso → Rack → Fila → Columna)
    ubicaciones: {
      prefijoCodigo: 'UBI',
      digitosCodigo: 5,
      niveles: {
        piso: { habilitado: true, singular: 'Piso', plural: 'Pisos', genero: 'm', ejemplo: 'Ej: Planta baja, Piso 1' },
        rack: { habilitado: true, singular: 'Rack', plural: 'Racks', genero: 'm', ejemplo: 'Ej: Rack A' },
        fila: { habilitado: true, singular: 'Fila', plural: 'Filas', genero: 'f', ejemplo: 'Ej: Fila 3' },
        columna: { habilitado: true, singular: 'Columna', plural: 'Columnas', genero: 'f', ejemplo: 'Ej: Columna 2' },
      },
    },
    // Todo lo que se escribe en campos de texto se guarda en MAYÚSCULAS
    // (excepto email, contraseñas, números y fechas).
    formularios: { mayusculas: true },
    roles: { etiquetas: {} },
  };

  function esObjetoPlano(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  // Mezcla profunda: los arrays se reemplazan enteros (no se concatenan).
  function mezclar(base, extra) {
    if (!esObjetoPlano(extra)) return base;
    const out = { ...base };
    Object.keys(extra).forEach((k) => {
      if (extra[k] === undefined) return;
      out[k] = esObjetoPlano(base[k]) && esObjetoPlano(extra[k]) ? mezclar(base[k], extra[k]) : extra[k];
    });
    return out;
  }

  function mostrarErrorConfig(titulo, detalle) {
    const html = `
      <div style="font-family: -apple-system, sans-serif; max-width: 560px; margin: 80px auto; padding: 24px;
                  border: 1px solid #E2E4EA; border-radius: 10px; background: #fff; color: #171B24;">
        <h2 style="margin-top:0; font-size:18px;">${titulo}</h2>
        <div style="font-size:14px; line-height:1.55; color:#4B5563;">${detalle}</div>
      </div>`;
    const pintar = () => {
      const root = document.getElementById('root') || document.getElementById('contenido') || document.body;
      root.innerHTML = html;
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pintar);
    else pintar();
  }

  // --------------------------------------------------------------------------
  // 1. Leer la config de la empresa
  // --------------------------------------------------------------------------
  if (!window.APP_CONFIG) {
    mostrarErrorConfig(
      'Falta la configuración de la empresa',
      'No se encontró <code>config/empresa.config.js</code>.<br><br>' +
      'Si este es el repositorio <b>plantilla</b>, es normal: cada empresa tiene su propio repo con ese archivo.<br>' +
      'Para crearlo corré <code>node tools/nueva-empresa.mjs</code>, o copiá ' +
      '<code>config/empresa.config.ejemplo.js</code> como <code>config/empresa.config.js</code> y completalo.'
    );
    throw new Error('Falta config/empresa.config.js');
  }

  const crudo = window.APP_CONFIG;

  // Compatibilidad con configs de la v2.2 o anteriores, donde el módulo se
  // llamaba "activos" (bienes con QR). Desde la v2.3 es "ubicaciones".
  if (crudo.modulos && crudo.modulos.ubicaciones === undefined && crudo.modulos.activos !== undefined) {
    crudo.modulos.ubicaciones = crudo.modulos.activos;
  }
  if (crudo.activos && crudo.activos.ubicacion && !crudo.ubicaciones) {
    crudo.ubicaciones = { niveles: crudo.activos.ubicacion };
  }
  if (crudo.modulos) delete crudo.modulos.activos;

  const cfg = mezclar(DEFAULTS, crudo);

  // Regional: preset del país + lo que pise la empresa
  const pais = String(cfg.regional.pais || 'PY').toUpperCase();
  const preset = PRESETS_PAIS[pais] || PRESETS_PAIS.PY;
  cfg.regional = mezclar(mezclar(preset, { pais }), crudo.regional || {});

  // Textos: los niveles de ubicación también son "términos" (L.s('rack')…)
  Object.entries(cfg.ubicaciones.niveles).forEach(([clave, def]) => {
    cfg.textos[clave] = { singular: def.singular, plural: def.plural, genero: def.genero || 'm' };
  });

  // Nombres por defecto
  cfg.empresa.nombre = cfg.empresa.nombre || 'Mi Empresa';
  cfg.empresa.nombreCorto = cfg.empresa.nombreCorto || cfg.empresa.nombre;

  // Reglas de coherencia entre módulos
  cfg.controlValores = cfg.controlValores === true;
  if (!cfg.controlValores) {
    // Solo stock físico: Compras (facturas con precio) no aplica; el stock
    // entra por "Ingreso" (producto + cantidad + origen) y no hay costos.
    if (crudo.modulos && crudo.modulos.compras === true) {
      console.warn('[config] modulos.compras requiere controlValores: true. Se desactiva Compras.');
    }
    cfg.modulos.compras = false;
  }
  if (cfg.modulos.compras && !cfg.modulos.proveedores) {
    console.warn('[config] modulos.compras requiere modulos.proveedores: se habilita proveedores automáticamente.');
    cfg.modulos.proveedores = true;
  }
  if (cfg.movimientos.entradaManual === undefined) {
    cfg.movimientos.entradaManual = !cfg.modulos.compras;
  }
  cfg.movimientos.sectorObligatorio = !!(cfg.modulos.sectores && cfg.movimientos.sectorObligatorioEnSalida);

  // Validar Firebase
  const fb = cfg.firebase || {};
  const faltantes = ['apiKey', 'authDomain', 'projectId', 'appId'].filter((k) => !fb[k] || String(fb[k]).startsWith('TU_'));
  if (faltantes.length > 0) {
    mostrarErrorConfig(
      'Configuración de Firebase incompleta',
      `En <code>config/empresa.config.js</code> faltan estos datos del bloque <code>firebase</code>: ` +
      `<b>${faltantes.join(', ')}</b>.<br><br>Copialos desde Firebase Console → Configuración del proyecto → Tus apps → Config.`
    );
    throw new Error('Config de Firebase incompleta');
  }

  // --------------------------------------------------------------------------
  // 2. Tema de colores
  // --------------------------------------------------------------------------
  function hexARgb(hex) {
    const h = String(hex || '').replace('#', '').trim();
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  }
  function mezclarConBlanco(rgb, proporcionBlanco) {
    return rgb.map((c) => Math.round(c + (255 - c) * proporcionBlanco));
  }
  const rgbHex = (rgb) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');

  const rgbPrimario = hexARgb(cfg.tema.primario) || [16, 27, 51];
  const rgbAcento = hexARgb(cfg.tema.acento) || [199, 125, 20];
  cfg.tema.primarioRGB = rgbPrimario;
  cfg.tema.acentoRGB = rgbAcento;

  const raiz = document.documentElement.style;
  raiz.setProperty('--sidebar', cfg.tema.primario);
  raiz.setProperty('--accent', cfg.tema.acento);
  raiz.setProperty('--accent-soft', rgbHex(mezclarConBlanco(rgbAcento, 0.85)));
  raiz.setProperty('--accent-rgb', rgbAcento.join(','));
  raiz.setProperty('--primary-rgb', rgbPrimario.join(','));

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', cfg.tema.primario);
  if (document.title === '' || document.title === 'Control de Stock') {
    document.title = `${cfg.empresa.tituloApp} — ${cfg.empresa.nombreCorto}`;
  }

  // --------------------------------------------------------------------------
  // 3. Firebase (un proyecto por empresa)
  // --------------------------------------------------------------------------
  firebase.initializeApp(cfg.firebase);
  window.db = firebase.firestore();
  window.auth = firebase.auth ? firebase.auth() : null;

  // App secundaria: SOLO para crear usuarios nuevos desde "Usuarios".
  // createUserWithEmailAndPassword() inicia sesión con el usuario creado; si se
  // usara la app principal, el Admin perdería su propia sesión.
  window.secondaryAuth = null;
  if (firebase.auth) {
    const secondaryApp = firebase.initializeApp(cfg.firebase, 'Secondary');
    window.secondaryAuth = secondaryApp.auth();
  }

  // --------------------------------------------------------------------------
  // 4. Helpers globales
  // --------------------------------------------------------------------------
  window.CONFIG = cfg;

  window.moduloActivo = function (id) {
    if (!id) return true;
    return cfg.modulos[id] !== false;
  };

  // Textos configurables. Claves: insumo, deposito, sector, proveedor, ubicacion,
  // categoria, piso, rack, fila, columna.
  function termino(k) {
    return cfg.textos[k] || { singular: k, plural: k + 's', genero: 'm' };
  }
  const fem = (k) => termino(k).genero === 'f';
  window.L = {
    s: (k) => termino(k).singular,                           // Depósito
    p: (k) => termino(k).plural,                             // Depósitos
    sl: (k) => termino(k).singular.toLowerCase(),            // depósito
    pl: (k) => termino(k).plural.toLowerCase(),              // depósitos
    o: (k) => (fem(k) ? 'a' : 'o'),                          // creado/creada
    nuevo: (k) => `${fem(k) ? 'Nueva' : 'Nuevo'} ${termino(k).singular.toLowerCase()}`,
    editar: (k) => `Editar ${termino(k).singular.toLowerCase()}`,
    un: (k) => `${fem(k) ? 'una' : 'un'} ${termino(k).singular.toLowerCase()}`,
    el: (k) => `${fem(k) ? 'la' : 'el'} ${termino(k).singular.toLowerCase()}`,
    los: (k) => `${fem(k) ? 'las' : 'los'} ${termino(k).plural.toLowerCase()}`,
    todos: (k) => `${fem(k) ? 'Todas' : 'Todos'} ${fem(k) ? 'las' : 'los'} ${termino(k).plural.toLowerCase()}`,
    ninguno: (k) => `No hay ${termino(k).plural.toLowerCase()} cargad${fem(k) ? 'a' : 'o'}s todavía.`,
  };

  const decimales = Number(cfg.regional.moneda.decimales) || 0;
  window.formatMoneda = function (numero) {
    const n = Number(numero) || 0;
    const texto = n.toLocaleString(cfg.regional.locale, { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
    return `${cfg.regional.moneda.simbolo} ${texto}`;
  };
  // Paso para inputs de precio según los decimales de la moneda
  cfg.regional.pasoPrecio = decimales > 0 ? String(1 / Math.pow(10, decimales)) : '1';

  window.formatFecha = function (ts) {
    if (!ts) return '-';
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleString(cfg.regional.locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  window.formatFechaCorta = function (d) {
    return (d || new Date()).toLocaleDateString(cfg.regional.locale);
  };
  window.formatFechaHora = function (d) {
    return (d || new Date()).toLocaleString(cfg.regional.locale);
  };
  // Fecha local (no UTC) en formato YYYY-MM-DD, para los <input type="date">
  window.hoyISO = function () {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  window.nivelesUbicacion = function () {
    return Object.entries(cfg.ubicaciones.niveles)
      .filter(([, def]) => def.habilitado !== false)
      .map(([clave, def]) => ({ clave, ...def }));
  };
  // --------------------------------------------------------------------------
  // 5. Mayúsculas en todos los campos de texto (CONFIG.formularios.mayusculas)
  // Se convierte mientras se escribe, ANTES de que React lea el valor, así lo
  // que se guarda ya está en mayúsculas. Se excluyen email, contraseñas,
  // números, fechas, y cualquier campo (o contenedor) con data-sin-mayusculas.
  // Se usa el "setter" nativo para que React detecte el cambio normalmente.
  // --------------------------------------------------------------------------
  if (cfg.formularios && cfg.formularios.mayusculas) {
    const TIPOS_EXCLUIDOS = ['email', 'password', 'url', 'number', 'date', 'datetime-local', 'time', 'month', 'week',
      'file', 'checkbox', 'radio', 'range', 'color', 'hidden'];
    const setterInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const setterTextarea = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    document.addEventListener('input', (e) => {
      const el = e.target;
      if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
      if (el.tagName === 'INPUT' && TIPOS_EXCLUIDOS.includes(String(el.type || 'text').toLowerCase())) return;
      if (el.closest('[data-sin-mayusculas]')) return;
      const valor = el.value;
      const mayus = valor.toLocaleUpperCase(cfg.regional.locale);
      if (valor === mayus) return;
      const ini = el.selectionStart;
      const fin = el.selectionEnd;
      (el.tagName === 'INPUT' ? setterInput : setterTextarea).call(el, mayus);
      try { el.setSelectionRange(ini, fin); } catch (err) { /* algunos tipos no admiten selección */ }
    }, true);
  }

  window.slugArchivo = function (texto) {
    return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9-_]+/g, '_').replace(/^_+|_+$/g, '');
  };
})();
