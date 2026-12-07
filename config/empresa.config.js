// config/empresa.config.js — KYK Subsuelo
// Generado por tools/nueva-empresa.mjs el 2026-12-07.
// Ver todas las opciones disponibles en config/empresa.config.ejemplo.js.
// Lo que no esté acá toma el valor por defecto de js/config-loader.js.

window.APP_CONFIG = {
  empresa: {
    "tituloApp": "Control de Stock",
    "id": "kyk-subsuelo",
    "nombre": "KYK Subsuelo",
    "nombreCorto": "KYK Subsuelo"
  },

  // Proyecto de Firebase PROPIO de esta empresa (su base de datos)
  firebase: {
    "apiKey": "AIzaSyCOzWtkkxxt3sRmJ5Ppst4giEvtAS3YU3w",
    "authDomain": "kyk-subsuelo.firebaseapp.com",
    "projectId": "kyk-subsuelo",
    "storageBucket": "kyk-subsuelo.firebasestorage.app",
    "messagingSenderId": "135645414958",
    "appId": "1:135645414958:web:9509dc96ac5ebb431041bf"
  },

  // false = solo stock físico (cantidades). true = además precios, costos y compras.
  controlValores: false,

  regional: {
    "pais": "PY"
  },

  tema: {
    "primario": "#101B33",
    "acento": "#C77D14"
  },

  modulos: {
    "compras": false,
    "proveedores": true,
    "sectores": true,
    "reportes": true,
    "tomaInventario": true,
    "ajusteInventario": true,
    "ubicaciones": true
  },

  textos: {},
};
