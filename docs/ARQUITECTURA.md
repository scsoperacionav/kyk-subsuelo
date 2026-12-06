# Arquitectura de referencia: apps internas sin servidor (Firebase + GitHub Pages)

Este documento describe el esquema técnico de "Control de Depósitos" (versión
genérica multi-empresa), pensado también para poder reaplicarlo en otros
proyectos. No es específico del dominio (stock/insumos) — es la arquitectura de
la "caja", no del contenido.

---

## 1. Filosofía general

**Sin build, sin servidor propio, sin costo fijo.** Todo el sistema son
archivos estáticos (HTML/JS/CSS) que corren 100% en el navegador del usuario
y hablan directo con Firebase. No hay Node/npm/webpack, no hay backend
propio que mantener, no hay servidor que pueda caerse.

Esto trae un trade-off consciente: perdés algunas comodidades de un stack
"moderno" (hot reload, imports de módulos con bundler, tipado, tests
automatizados) a cambio de:
- Cero fricción para desplegar: se edita un archivo, se sube, listo.
- Cero costo de infraestructura mientras el uso sea moderado (capa gratuita
  de Firebase).
- Cualquiera puede abrir el código con un editor de texto y entenderlo,
  sin necesitar instalar nada para poder tocarlo.

Es un esquema que rinde muy bien para **herramientas internas de una
empresa** con decenas/cientos de usuarios concurrentes como mucho — no para
un producto público de alto tráfico.

---

## 2. Las 4 piezas y cómo se relacionan

```
┌─────────────────┐      sirve archivos      ┌──────────────────┐
│  Repositorio en  │ ───────────────────────▶ │   GitHub Pages    │
│     GitHub       │      estáticos            │  (hosting gratis) │
└─────────────────┘                            └────────┬──────────┘
                                                          │
                                                          │ el navegador del
                                                          │ usuario carga el
                                                          │ HTML/JS y desde
                                                          │ ahí habla directo
                                                          │ con Firebase
                                                          ▼
                                                 ┌──────────────────┐
                                                 │     Firebase      │
                                                 │  - Authentication  │
                                                 │  - Firestore (DB)  │
                                                 │  - Security Rules  │
                                                 └──────────────────┘
```

- **GitHub** = donde vive el código fuente y el historial de cambios.
- **GitHub Pages** = el hosting. Toma el contenido del repo (rama principal,
  carpeta raíz) y lo publica en una URL pública, gratis, sin configuración de
  servidor.
- **Firebase Authentication** = quién puede entrar (login con email/contraseña).
- **Firestore** = la base de datos, en tiempo real: cuando un usuario cambia
  algo, se refleja solo en las pantallas de los demás conectados, sin
  refrescar.
- **Firestore Security Rules** = el único lugar donde de verdad se aplican
  los permisos. El código del frontend puede ocultar botones según el rol,
  pero **la seguridad real vive en las reglas**, porque son las que corre
  Firebase del lado del servidor, y no se pueden saltear editando el
  JavaScript del navegador.

No hay Cloud Functions, no hay Firebase Storage, no hay servidor Node
propio. Cuando algo parecía necesitar backend (mandar un email, crear un
usuario sin cerrar la sesión del admin), se resolvió con trucos del lado del
cliente en vez de sumar una pieza nueva de infraestructura — ver sección 6.

---

## 3. Estructura de archivos

```
index.html               → carga todo en orden: librerías CDN, luego los propios
config/empresa.config.js → configuración de LA empresa (Firebase, país, módulos, textos)
js/config-loader.js      → normaliza la config, aplica tema, inicializa Firebase
js/permissions.js        → roles y matriz de permisos (sin dependencias de React)
js/app.js                → toda la app: componentes React, lógica, pantallas
css/styles.css           → sistema de diseño (tokens de color, tipografía, etc.)
firestore.rules          → reglas de seguridad (se publican en el Firebase de cada empresa)
CHANGELOG.md             → historial de versiones (ver sección 8)
```

**Orden de carga en `index.html` (importa, y bastante):**
1. React + ReactDOM (UMD, vía CDN)
2. Babel Standalone (transforma JSX en el navegador, sin build)
3. Firebase SDK "compat" (permite `<script>` sueltos sin sistema de módulos)
4. Librerías puntuales (SheetJS para Excel, jsPDF para PDF, QRCode.js)
5. `config/empresa.config.js` → deja `window.APP_CONFIG`
6. `js/config-loader.js` → deja `CONFIG`, `auth`, `db`, `L` (textos) y helpers
   (`formatMoneda`, `moduloActivo`…) como globales
7. `js/permissions.js` → deja `ROLES`, `PERMISSIONS` y sus helpers globales
8. `js/app.js` (con `type="text/babel"`) → usa todo lo anterior y monta la app

Como son `<script>` normales (no ES modules), todo lo declarado a nivel
superior queda disponible para los scripts que se cargan después. Esto es lo
que permite pegar un script de carga masiva en la consola del navegador y que
ya tenga `db`, `auth`, `CONFIG` y funciones como `registrarMovimiento`
disponibles sin reescribir nada.

## 4. React sin build: cómo funciona en la práctica

- Se usa React 18 vía CDN (build UMD), no la versión de npm.
- El JSX (`<div>...</div>` dentro del JS) no lo entiende el navegador
  directo — **Babel Standalone** lo transforma al vuelo, en el cliente,
  cada vez que se carga la página. Es más lento que un build precompilado,
  pero para una herramienta interna con uso moderado no se nota.
- Todos los componentes son funciones de React normales (`function
  MiComponente() {...}`), usando Hooks (`useState`, `useEffect`, `useMemo`).
- No hay Context API ni Redux: el estado se pasa por props desde un
  componente raíz (`AppShell`) hacia abajo. Con este tamaño de app alcanza y
  sobra, y es más fácil de seguir sin saltar entre archivos.
- No hay router: la "navegación" es simplemente un `useState` con el nombre
  de la vista activa (`'dashboard'`, `'insumos'`, etc.) y un `if/else` que
  decide qué componente renderizar.

---

## 5. Firestore: cómo se modela la base de datos

Patrones que se repitieron y conviene mantener en el próximo proyecto:

### a) Colecciones "catálogo" (CRUD simple)
Cosas como depósitos, categorías, proveedores: colecciones planas,
`db.collection('x').add({...})`, con reglas que permiten `write` solo a
ciertos roles.

### b) Colecciones "transaccionales" (inmutables)
Cualquier cosa que sea un registro histórico (movimientos de stock,
facturas de compra) **nunca se edita ni se borra** desde la app. Las reglas
de seguridad lo bloquean explícitamente:
```
allow create: if <permiso>;
allow update, delete: if false;
```
Los errores se corrigen con un **registro inverso** (un "ajuste"), nunca
tocando el original. Esto da trazabilidad completa: siempre se puede
reconstruir qué pasó y cuándo, sin agujeros.

### c) Patrón "cabecera + detalle"
Para operaciones que agrupan varias líneas (una factura de compra, una
salida con varios insumos), se guardan dos cosas a la vez:
- Un documento "cabecera" en su propia colección (`facturasCompra`,
  `salidas`) con el resumen y un array `detalle: [...]` embebido.
- Un documento individual por cada línea en la colección transaccional
  general (`movimientos`), para que los reportes/filtros que cruzan todo
  el historial no tengan que desarmar arrays anidados.

Es redundancia intencional: cada vista consulta la forma de los datos que
más le conviene, sin joins (Firestore no los tiene).

### d) Transacciones para consistencia (`db.runTransaction`)
Cualquier operación que lea un valor y dependa de él para escribir otro
(ej: "sumar cantidad al stock actual") se hace dentro de una transacción,
no con lecturas y escrituras sueltas. Si dos personas registran movimientos
del mismo insumo al mismo tiempo, Firestore reintenta la transacción sola
para que no se pisen. Regla de Firestore a respetar: **todas las lecturas
de una transacción van antes que cualquier escritura**.

### e) Contadores atómicos (numeración secuencial)
Para tener un número de operación legible (no el ID random de Firestore),
se guarda un documento contador (`contadores/movimientos`) que se lee e
incrementa **dentro de la misma transacción** que crea el registro. Así
nunca se repite un número aunque haya carga simultánea.

### f) IDs de documento predecibles cuando conviene
Para relaciones 1-a-1 fáciles de buscar (ej: stock de un insumo en un
depósito puntual), en vez de un ID random se arma el ID como
`${insumoId}_${depositoId}`. Permite hacer `.doc(idArmado).get()` directo
sin tener que hacer una query.

---

## 6. Trucos para no necesitar backend propio

- **Crear usuarios sin cerrar la sesión del Admin**: `createUserWithEmailAndPassword`
  inicia sesión automáticamente con el usuario recién creado. Se resuelve
  inicializando una **segunda instancia de Firebase** (`firebase.initializeApp(config,
  "Secondary")`) solo para ese proceso puntual, y cerrando esa sesión
  secundaria apenas termina — la sesión principal (el Admin) nunca se toca.

- **Guardar una imagen (logo) sin Firebase Storage**: se redimensiona y
  comprime en el navegador con un `<canvas>`, se convierte a base64, y se
  guarda como texto en un documento de Firestore. Evita sumar Storage como
  otra pieza a configurar, mientras el archivo sea chico (un logo, no fotos
  de alta resolución).

- **Cargas masivas de datos (seed scripts)**: en vez de un script de Node
  con Admin SDK (que necesita credenciales de servicio, otro setup), se
  escribe un script JS común que se pega en la consola del navegador
  mientras estás logueado como Admin en la propia app. Como `db`, `auth` y
  hasta funciones internas de la app (`registrarMovimiento`) ya están
  cargadas como variables globales, el script las reutiliza directamente —
  respeta exactamente la misma lógica y las mismas reglas de seguridad que
  usa la interfaz.

- **Sin notificaciones por email**: se evaluó Cloud Functions para esto y
  se descartó a propósito, porque rompía la premisa de "sin backend" y
  metía un plan de pago (Blaze) para algo no crítico. Se resolvió con
  alertas visuales dentro de la propia app en su lugar.

---

## 7. Seguridad: reglas de Firestore

Todo el control de acceso real vive en `firestore.rules`, escrito con
funciones reutilizables al principio del archivo:

```
function isSignedIn() { return request.auth != null; }
function userDoc() { return get(/databases/$(database)/documents/usuarios/$(request.auth.uid)).data; }
function userRole() { return isSignedIn() ? userDoc().rol : null; }
function isAdmin() { return isSignedIn() && userRole() == 'admin'; }
```

Cada colección tiene su propio `match`, con `allow read/create/update/delete`
explícitos — nunca un `allow read, write: if true` de "ya lo ajusto
después". El rol de cada usuario vive en un documento propio
(`usuarios/{uid}`), separado de la cuenta de Authentication — son dos
sistemas relacionados por el UID, pero independientes (ver sección 9).

El archivo `permissions.js` del frontend **espeja** esta misma matriz de
permisos, pero solo para decidir qué botones mostrar/ocultar — es una capa
de UX, no de seguridad. Si un permiso cambia, hay que actualizarlo en los
dos lugares.

---

## 8. Versionado

Sin un sistema de build ni tags de git obligatorio, el versionado se lleva
"a mano" pero de forma consistente:
- Una constante `APP_VERSION` en `app.js`, visible en algún lugar sutil de
  la interfaz (pie del menú).
- Un `CHANGELOG.md` con una entrada por versión, describiendo qué cambió,
  en el mismo commit/entrega que sube el cambio.
- Versionado semántico informal: el último número para fixes chicos, el del
  medio para funcionalidades nuevas.

---

## 9. Cosas para NO repetir dos veces (aprendizajes)

- **Borrar un documento de Firestore no borra la cuenta de Authentication**,
  y viceversa. Son dos sistemas separados que se relacionan por el UID. Si
  hay que dar de baja a alguien de verdad, hay que borrar en los dos
  lugares. Para desactivar sin borrar nada, mejor un campo `activo: false`
  en el documento y filtrar por eso en las reglas y en la UI.
- **Las colecciones transaccionales protegidas (`allow delete: if false`)
  no se pueden vaciar ni siquiera como Admin desde un script** — es a
  propósito. Para un reset completo de esas colecciones puntuales, hay que
  hacerlo a mano desde Firebase Console ("Delete collection"), nunca desde
  el cliente.
- **`overflow: hidden` en un contenedor de tabla ancha recorta contenido en
  vez de mostrar scroll** — usar `overflow-x: auto` en cualquier contenedor
  que pueda tener más columnas de las que caben en pantalla.
- **El primer usuario Admin no lo puede crear la propia app** (todavía no
  hay nadie con permiso para crear usuarios) — se crea a mano la primera
  vez: un usuario en Authentication + un documento en `usuarios/{ese uid}`
  con `rol: "admin"`, directo desde Firebase Console.

---

## 10. Checklist para arrancar un proyecto nuevo con este mismo esquema

1. Crear proyecto en Firebase Console → habilitar Authentication
   (Email/Password) → crear base de datos Firestore.
2. Generar `config/` con `node tools/nueva-empresa.mjs` (pega el bloque
   "Config" de Firebase Console, no el de "npm" ni "CDN").
3. Diseñar la matriz de roles/permisos primero, en papel, antes de tocar
   código (qué puede hacer cada rol) — ahorra tener que reestructurar
   reglas después.
4. Escribir `firestore.rules` reflejando esa matriz, colección por
   colección, separando siempre `create`/`update` de `delete` cuando el
   borrado deba ser más restrictivo.
5. Crear a mano el primer usuario Admin (Authentication + documento en
   `usuarios`).
6. Repo en GitHub → activar GitHub Pages (rama principal, carpeta raíz) →
   agregar el dominio de GitHub Pages a los dominios autorizados en
   Firebase Authentication (si no, el login falla en producción aunque
   funcione en local).
7. A partir de ahí, iterar: cada cambio se edita en los archivos, se sube
   al repo, se prueba en la URL pública.

---

## 11. Multi-empresa: una plantilla, muchos repos

La versión 2 separa **motor** y **configuración**:

- **Motor** (igual para todos): `index.html`, `ubicacion.html`, `js/`, `css/`,
  `firestore.rules`, `scripts/`, `tools/`, `docs/`. Vive en el repo plantilla.
- **Configuración** (propia de cada empresa): `config/empresa.config.js`,
  `config/manifest.json`, `config/icon-*.png`, `.firebaserc`. Solo existe en
  el repo de cada empresa; la plantilla no la tiene, así que traer
  actualizaciones (`git pull plantilla main`) nunca la pisa.

Cada empresa tiene **su propio proyecto de Firebase**: aislamiento total de
datos y de usuarios, cuota gratuita independiente, y se puede entregar el
proyecto al cliente si algún día lo pide. No hay un "campo empresaId" en los
documentos ni reglas multi-tenant: no hace falta, porque cada base es de una
sola empresa.

Reglas para que esto siga funcionando:
1. **Nunca** poner datos de una empresa en archivos del motor. Si algo cambia
   entre empresas, va a `CONFIG` (con default en `config-loader.js`) y se
   documenta en `docs/PERSONALIZAR.md` y en `config/empresa.config.ejemplo.js`.
2. Los textos visibles de las entidades se escriben con `L` (`L.s('deposito')`,
   `L.nuevo('insumo')`, `L.todos('sector')`…), no hardcodeados.
3. Las colecciones de Firestore se llaman igual en todas las empresas, aunque
   la empresa les diga distinto en pantalla.
4. Una opción nueva siempre tiene default que reproduce el comportamiento
   anterior, así ningún repo de empresa se rompe al actualizar.
5. Si cambian las reglas, subir `firestore.rules` en el Firebase de **cada**
   empresa (y actualizar el encabezado de versión del archivo).
