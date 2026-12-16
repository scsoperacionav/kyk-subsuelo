#!/usr/bin/env node
// tools/nueva-empresa.mjs
// ============================================================================
// Genera la configuración de una empresa nueva dentro de ESTE repositorio:
//
//   config/empresa.config.js   configuración completa (Firebase, país, módulos…)
//   config/manifest.json       PWA de la ficha pública del QR (nombre y colores)
//   config/icon-192.png        copia del ícono genérico (reemplazalo por el logo)
//   config/icon-512.png
//   .firebaserc                alias del proyecto Firebase para publicar reglas
//
// Uso:
//   node tools/nueva-empresa.mjs                    → modo preguntas
//   node tools/nueva-empresa.mjs --desde datos.json → sin preguntas (ver docs/NUEVA-EMPRESA.md)
//   Agregá --forzar para pisar una config existente.
//
// Requiere Node 18 o superior. No instala nada ni toca Firebase: solo escribe archivos.
// ============================================================================

import { createInterface } from 'node:readline/promises';
import { stdin, stdout, argv, exit } from 'node:process';
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_DIR = join(RAIZ, 'config');
const ARCHIVO_CONFIG = join(CONFIG_DIR, 'empresa.config.js');

const PAISES = ['PY', 'AR', 'UY', 'BR', 'CL', 'BO', 'PE', 'CO', 'MX', 'US'];
const MODULOS = [
  ['compras', 'Compras (facturas de compra con costo)'],
  ['proveedores', 'Orígenes (catálogo de dónde vienen los ingresos)'],
  ['sectores', 'Sectores (a quién se entrega cada salida)'],
  ['reportes', 'Reportes (Excel/PDF)'],
  ['tomaInventario', 'Toma de inventario (planilla PDF)'],
  ['ajusteInventario', 'Ajuste de inventario'],
  ['ubicaciones', 'Ubicaciones físicas de artículos (rack/fila/columna) con etiqueta QR'],
  ['prestamos', 'Préstamos y devoluciones (con vencimiento y devolución parcial)'],
  ['reposicion', 'Reposición (artículos bajo el mínimo y solicitudes de reposición)'],
];

const args = argv.slice(2);
const forzar = args.includes('--forzar');
const idxDesde = args.indexOf('--desde');
const archivoDesde = idxDesde >= 0 ? args[idxDesde + 1] : null;

function slug(texto) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'empresa';
}

// Extrae los campos del bloque "const firebaseConfig = {...}" que copia
// Firebase Console, sin ejecutar el texto pegado.
function parsearFirebase(texto) {
  const campos = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];
  const out = {};
  for (const c of campos) {
    const m = texto.match(new RegExp(`["']?${c}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) out[c] = m[1];
  }
  return out;
}

function esColor(v) {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(String(v || '').trim());
}

async function preguntar() {
  const rl = createInterface({ input: stdin, output: stdout });
  const q = async (texto, porDefecto = '') => {
    const r = (await rl.question(porDefecto ? `${texto} [${porDefecto}]: ` : `${texto}: `)).trim();
    return r || porDefecto;
  };
  const siNo = async (texto, porDefecto = true) => {
    const r = (await q(`${texto} (s/n)`, porDefecto ? 's' : 'n')).toLowerCase();
    return r.startsWith('s') || r.startsWith('y');
  };

  console.log('\n=== Nueva empresa — Control de Stock ===\n');
  const nombre = await q('Nombre de la empresa (ej: Ferretería López S.A.)');
  if (!nombre) { console.log('El nombre es obligatorio.'); exit(1); }
  const nombreCorto = await q('Nombre corto (menú y PWA)', nombre.replace(/\s+(S\.?A\.?|S\.?R\.?L\.?|E\.?I\.?R\.?L\.?)$/i, ''));
  const id = slug(await q('ID / slug (sin espacios)', slug(nombreCorto)));

  let pais = (await q(`País (${PAISES.join(', ')})`, 'PY')).toUpperCase();
  if (!PAISES.includes(pais)) { console.log(`País desconocido, se usa PY.`); pais = 'PY'; }

  let primario = await q('Color primario (menú, botones) en hex', '#101B33');
  if (!esColor(primario)) primario = '#101B33';
  let acento = await q('Color de acento en hex', '#C77D14');
  if (!esColor(acento)) acento = '#C77D14';

  console.log('\nPegá la config de Firebase (Firebase Console → Configuración del proyecto → Tus apps → "Config").');
  console.log('Pegá el bloque completo y después dejá una línea vacía:');
  let bloque = '';
  for (;;) {
    const linea = await rl.question('');
    if (!linea.trim() && bloque.includes('}')) break;
    if (!linea.trim() && !bloque) continue;
    bloque += linea + '\n';
  }
  const firebase = parsearFirebase(bloque);

  console.log('\n¿La empresa controla VALORES (precios, costos, gasto)?');
  console.log('  n = solo stock físico: ingreso (producto + cantidad + origen) y salida (cantidad + a quién).');
  const controlValores = await siNo('  Controla valores', false);

  console.log('\nMódulos (Enter = sí):');
  const modulos = {};
  for (const [clave, etiqueta] of MODULOS) {
    if (clave === 'compras' && !controlValores) { modulos.compras = false; continue; }
    modulos[clave] = await siNo(`  ${etiqueta}`, true);
  }

  console.log('\nNombres que usa la empresa (Enter = dejar el de siempre):');
  const insumo = await q('  ¿Cómo le dicen a lo que se controla? singular', 'Artículo');
  const insumos = await q('  …en plural', insumo === 'Artículo' ? 'Artículos' : `${insumo}s`);
  const deposito = await q('  ¿Y a los lugares donde se guarda? singular', 'Depósito');
  const depositos = await q('  …en plural', deposito === 'Depósito' ? 'Depósitos' : `${deposito}s`);
  const sector = await q('  ¿Y a quienes reciben las salidas? (Sector, Departamento…) singular', 'Sector');
  const sectores = await q('  …en plural', sector === 'Sector' ? 'Sectores' : `${sector}s`);

  rl.close();
  return {
    empresa: { id, nombre, nombreCorto },
    regional: { pais },
    tema: { primario, acento },
    firebase,
    controlValores,
    modulos,
    textos: {
      sector: { singular: sector, plural: sectores, genero: /a$/i.test(sector) ? 'f' : 'm' },
      insumo: { singular: insumo, plural: insumos, genero: /a$/i.test(insumo) ? 'f' : 'm' },
      deposito: { singular: deposito, plural: depositos, genero: /a$/i.test(deposito) ? 'f' : 'm' },
    },
  };
}

function generarConfigJS(d) {
  const bloque = (obj) => JSON.stringify(obj, null, 2).replace(/\n/g, '\n  ');
  return `// config/empresa.config.js — ${d.empresa.nombre}
// Generado por tools/nueva-empresa.mjs el ${new Date().toISOString().slice(0, 10)}.
// Ver todas las opciones disponibles en config/empresa.config.ejemplo.js.
// Lo que no esté acá toma el valor por defecto de js/config-loader.js.

window.APP_CONFIG = {
  empresa: ${bloque({ tituloApp: 'Control de Stock', ...d.empresa })},

  // Proyecto de Firebase PROPIO de esta empresa (su base de datos)
  firebase: ${bloque(d.firebase)},

  // false = solo stock físico (cantidades). true = además precios, costos y compras.
  controlValores: ${d.controlValores === true},

  regional: ${bloque(d.regional || { pais: 'PY' })},

  tema: ${bloque(d.tema || {})},

  modulos: ${bloque(d.modulos || {})},

  textos: ${bloque(d.textos || {})},
${d.movimientos ? `\n  movimientos: ${bloque(d.movimientos)},\n` : ''}${d.insumos ? `\n  insumos: ${bloque(d.insumos)},\n` : ''}${d.ubicaciones ? `\n  ubicaciones: ${bloque(d.ubicaciones)},\n` : ''}${d.roles ? `\n  roles: ${bloque(d.roles)},\n` : ''}};
`;
}

function generarManifest(d) {
  const color = (d.tema && d.tema.primario) || '#101B33';
  return JSON.stringify({
    name: `Fichas — ${d.empresa.nombreCorto || d.empresa.nombre}`,
    short_name: d.empresa.nombreCorto || d.empresa.nombre,
    description: `Etiquetas QR de ubicación de artículos de ${d.empresa.nombre}`,
    start_url: '../ubicacion.html',
    scope: '../',
    display: 'standalone',
    background_color: color,
    theme_color: color,
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }, null, 2) + '\n';
}

async function main() {
  if (existsSync(ARCHIVO_CONFIG) && !forzar) {
    console.log('Ya existe config/empresa.config.js. Usá --forzar si querés regenerarlo.');
    exit(1);
  }

  let datos;
  if (archivoDesde) {
    datos = JSON.parse(readFileSync(archivoDesde, 'utf8'));
    if (!datos.empresa || !datos.empresa.nombre) { console.log('El JSON necesita al menos empresa.nombre.'); exit(1); }
    datos.empresa.id = slug(datos.empresa.id || datos.empresa.nombreCorto || datos.empresa.nombre);
    datos.empresa.nombreCorto = datos.empresa.nombreCorto || datos.empresa.nombre;
  } else {
    datos = await preguntar();
  }

  const faltan = ['apiKey', 'authDomain', 'projectId', 'appId'].filter((k) => !datos.firebase || !datos.firebase[k]);
  if (faltan.length) {
    console.log(`\n⚠️  Faltan datos de Firebase (${faltan.join(', ')}). Se dejan marcadores "TU_..." para completar a mano.`);
    datos.firebase = {
      apiKey: 'TU_API_KEY', authDomain: 'TU_PROYECTO.firebaseapp.com', projectId: 'TU_PROYECTO',
      storageBucket: 'TU_PROYECTO.appspot.com', messagingSenderId: 'TU_SENDER_ID', appId: 'TU_APP_ID',
      ...(datos.firebase || {}),
    };
  }

  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(ARCHIVO_CONFIG, generarConfigJS(datos));
  writeFileSync(join(CONFIG_DIR, 'manifest.json'), generarManifest(datos));
  for (const icono of ['icon-192.png', 'icon-512.png']) {
    const destino = join(CONFIG_DIR, icono);
    if (!existsSync(destino)) copyFileSync(join(RAIZ, 'icons', icono), destino);
  }
  writeFileSync(join(RAIZ, '.firebaserc'), JSON.stringify({ projects: { default: datos.firebase.projectId } }, null, 2) + '\n');

  console.log(`
✅ Listo: ${datos.empresa.nombre} (${datos.empresa.id})

Archivos generados:
  config/empresa.config.js
  config/manifest.json
  config/icon-192.png, config/icon-512.png   ← reemplazalos por el logo de la empresa (mismos nombres)
  .firebaserc                                  ← proyecto Firebase: ${datos.firebase.projectId}

Siguientes pasos (detalle en docs/NUEVA-EMPRESA.md):
  1. Publicar reglas:   firebase deploy --only firestore:rules
  2. Crear el primer Admin a mano (Authentication + documento en "usuarios").
  3. git add . && git commit -m "Config ${datos.empresa.nombreCorto}" && git push
  4. Activar GitHub Pages y autorizar el dominio en Firebase Authentication.
`);
}

main().catch((err) => { console.error(err); exit(1); });
