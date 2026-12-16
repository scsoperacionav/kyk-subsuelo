# Control de Depósitos — descripción funcional

Qué hace la aplicación y cómo está armada. Desde la versión 2.0 es **genérica**:
el mismo código sirve para cualquier empresa, cambiando solo `config/` (ver
`README.md`, `NUEVA-EMPRESA.md` y `PERSONALIZAR.md`). Los nombres que aparecen
acá ("Insumos", "Depósitos", "Sectores"…) son los por defecto: cada empresa
puede renombrarlos en pantalla.

> El **patrón técnico** (no-build, Firebase, GitHub Pages, multi-empresa) está en `ARQUITECTURA.md`.

## 1. Qué es

Aplicación web para que el área de operaciones de una empresa administre:

- **Insumos**: productos consumibles (stock que entra por compra y sale por consumo/uso), con control de cantidades, costo promedio ponderado y movimientos históricos.
- **Ubicaciones**: dónde está guardado físicamente cada artículo (Depósito → Piso → Rack → Fila → Columna), con etiqueta QR y ficha pública.

Es una SPA (single-page app) sin backend propio: todo el estado vive en Firebase (Firestore + Authentication) y el front es HTML/JS plano servido como sitio estático en GitHub Pages.

## 2. Arquitectura (resumen)

- **Sin build step**: React 18 (UMD) + Babel Standalone vía CDN, JSX compilado en el navegador. No hay npm/webpack.
- **Firebase Authentication** (email/password) para login de usuarios del sistema.
- **Firestore** como base de datos en tiempo real.
- **Firestore Security Rules** como capa real de autorización (el archivo `permissions.js` solo oculta/muestra botones en la UI, no es seguridad).
- **GitHub Pages** como hosting estático.
- Detalle técnico completo de este patrón: ver `ARQUITECTURA.md`.

## 3. Estructura de archivos

Ver la sección "Estructura" del `README.md`. Lo propio de cada empresa vive en `config/`.

> **Modo por defecto: solo stock físico** (`controlValores: false`). En ese
> modo no existen precios ni costos: el stock entra por **Ingreso**
> (producto + cantidad + origen) y sale por **Salida** (cantidad + sector que
> recibe + persona). Compras, costo promedio y gasto (4.4 y partes de 4.6)
> solo aplican con `controlValores: true`.

## 4. Módulos de la aplicación

### 4.1 Insumos
- Catálogo de insumos, organizados por **Categorías**.
- Cada insumo tiene cantidad en stock y costo promedio ponderado (se recalcula en cada compra).

### 4.2 Depósitos y Sectores
- **Depósitos**: ubicaciones físicas donde se guarda stock.
- **Sectores**: áreas de consumo/destino del gasto (para reportes de "gasto por sector").

### 4.3 Proveedores
- Catálogo simple de proveedores para asociar a las compras.

### 4.4 Compras
- Registro de **Facturas de Compra**: cabecera + detalle de líneas (cada línea es un insumo, cantidad, costo).
- Al confirmar, se actualiza stock y costo promedio ponderado de cada insumo **dentro de una transacción Firestore** (atomicidad).
- Las facturas son **inmutables** (no se editan ni se borran — regla de Firestore `allow update, delete: if false`). Una corrección se hace con un movimiento de ajuste inverso.

### 4.5 Movimientos (Salidas y entradas manuales)
- **Entradas manuales** (opcional por empresa, `movimientos.entradaManual`): ingreso de stock sin factura, con costo unitario opcional. Cabecera en `entradas` + un movimiento por línea. Se activa sola cuando el módulo Compras está apagado.
- Registro de salidas de stock (consumo), con solicitante, sector destino y detalle de ítems.
- Mismo patrón cabecera + detalle que Compras.
- También inmutables; se pueden **anular** (genera un movimiento inverso, nunca se edita el original). La UI bloquea anular dos veces el mismo movimiento (badge "Anulado").

### 4.6 Reportes
- **Stock actual**: cantidades y costos vigentes por insumo.
- **Historial**: todos los movimientos, con filtros por columna estilo Excel.
- **Gasto por sector**: total consumido por sector, para análisis de costos.

### 4.7 Toma de Inventario / Ajuste de Inventario
- **Toma de Inventario**: planilla imprimible (PDF) para contar stock físico por depósito.
- **Ajuste de Inventario**: carga de los conteos reales; genera automáticamente los movimientos de ajuste (diferencia entre sistema y conteo físico). Incluye:
  - **Conteo completo**: carga de todos los insumos de un depósito.
  - **Ajuste rápido**: corrección puntual de un solo insumo.
- Los ajustes quedan registrados como movimientos inmutables, trazables en el historial.

### 4.7b Préstamos y devoluciones
- **Préstamo**: depósito de salida, sector destino, fecha, días (→ vencimiento), motivo, entregado a, artículos y cantidades. Descuenta stock (movimientos con `operacionTipo: 'prestamo'`).
- **Devolución**: total o parcial, en una o varias veces; vuelve al mismo depósito. El préstamo guarda por línea `cantidad` y `devuelto`, y su `estado` (pendiente / parcial / devuelto) y `abierto`.
- Panel general: préstamos pendientes y vencidos.
- Los movimientos de un préstamo no se anulan sueltos; no cuentan como consumo en los reportes.

### Eliminar operaciones (Admin)
Desde Movimientos el Administrador puede eliminar una operación completa (por código): se borran sus movimientos y comprobantes, se revierte el stock en una transacción y queda registro en `eliminaciones` (pestaña "Eliminados"). Préstamo → arrastra sus devoluciones; devolución → el préstamo vuelve a quedar pendiente por esa cantidad. No se permite si el stock quedaría negativo. Para corregir operaciones reales se recomienda "Anular" (deja rastro en el historial).

### Reposición
Página con los artículos en o por debajo del mínimo (mínimo > 0), agrupados por categoría, con cantidad sugerida editable. Genera solicitudes `REP-xxxxx` (colección `solicitudesReposicion`: detalle con stock al pedir, mínimo y cantidad; estado pendiente / atendida / anulada), imprimibles en A4. "Recibir" abre el Ingreso precargado y marca la solicitud como atendida con el código del ingreso. La solicitud no mueve stock.

### Mi cuenta
Cualquier usuario ve sus datos y cambia su contraseña (confirma la actual con `reauthenticateWithCredential` y luego `updatePassword`). También tiene "Cerrar sesión", accesible en el celular.

### Comprobantes A4
Cada operación (ingreso, salida, préstamo, devolución, ajuste, anulación, compra) genera un comprobante A4 con formato común (`imprimirComprobante` / `imprimirComprobantePorCodigo` en `js/app.js`): código destacado, datos, artículos, firmas y pie con registro/impresión. Se ofrece al guardar y se reimprime desde Movimientos (botón PDF junto al código) o desde cada lista.

### Códigos de operación
Cada operación (ingreso, salida, préstamo, devolución, ajuste, compra, anulación) tiene un código correlativo por tipo (`SAL-00012`), guardado en la cabecera (`codigo`) y en cada movimiento (`operacionCodigo`, `operacionTipo`). Contadores en `contadores/op_<tipo>`.

### 4.8 Ubicaciones (dónde está cada artículo)
- Catálogos de lugares: **Pisos, Racks, Filas, Columnas** (configurables: se pueden renombrar o apagar niveles). El depósito siempre forma parte de la ubicación.
- **Asignar ubicación**: se busca un **artículo ya creado** del catálogo y se elige depósito + niveles; opcionalmente cantidad en ese lugar y una observación. La foto es la del artículo (no se carga acá).
- Un artículo puede estar en varias ubicaciones; el sistema avisa dónde más está y no deja duplicar el mismo lugar.
- Código secuencial por ubicación (`UBI-00001`…) con contador atómico.
- **Etiqueta QR** por ubicación → `ubicacion.html?id=<id>` (pública, sin login): muestra artículo, foto, lugar, cantidad y observación. Plancha de etiquetas en PDF para imprimir y pegar en los estantes, y ficha PDF individual.
- El listado de **Artículos** muestra en una columna dónde está guardado cada uno.
- La colección `ubicaciones` es de **lectura pública** (para el QR), por eso guarda una copia del nombre/miniatura/unidad del artículo, que se refresca al editar el artículo. No debe contener datos sensibles.

### 4.9 Usuarios
- Alta, edición y desactivación de usuarios del sistema.
- Alta de usuario nuevo usa una instancia secundaria de Firebase Auth (`secondaryAuth`) para no cerrar la sesión del Admin que está creando la cuenta.
- Desactivar (no eliminar) es el flujo recomendado para dar de baja a alguien — eliminar requiere borrar también la cuenta de Firebase Authentication por separado (son dos sistemas distintos: el doc en Firestore y la cuenta de Auth).

### 4.10 Configuración
- Datos generales de la empresa (nombre, logo) usados en PDFs y encabezados.

## 5. Roles y permisos

Los roles se definen en `permissions.js` (`ROLES`, `ROLE_LABELS`) y se usan solo para mostrar/ocultar opciones en la UI. La seguridad real está en `firestore.rules`, que valida el rol contra el documento `usuarios/{uid}` en cada operación de lectura/escritura.

Roles existentes: Admin, Supervisor, Encargado (ver `permissions.js` para el detalle exacto de qué puede hacer cada uno — incluye permisos granulares como `gestionarUbicaciones`, `eliminarUbicaciones`, `gestionarCatalogosUbicacion`, `imprimirTomaInventario`, `ajustarInventario`).

Los usuarios además tienen **depósitos asignados**: un Encargado típicamente solo puede operar sobre los depósitos que tiene asignados (`depositosAsignados` en las rules).

## 6. Modelo de datos (colecciones principales de Firestore)

| Colección | Qué guarda | Mutabilidad |
|---|---|---|
| `usuarios` | Perfil de usuario (rol, depósitos asignados, activo/inactivo) | Editable |
| `insumos` | Catálogo de artículos (nombre, categoría, unidad, mínimo, `fotoMini`) | Editable |
| `insumosFoto` | Foto grande de cada artículo (mismo ID), se carga solo al verla | Editable |
| `categorias` | Categorías de insumos | Editable |
| `depositos` | Depósitos/almacenes | Editable |
| `sectores` | Sectores de consumo | Editable |
| `proveedores` | Proveedores | Editable |
| `facturasCompra` | Cabecera de compra + detalle embebido | **Inmutable** |
| `salidas` | Cabecera de salida + detalle embebido | **Inmutable** |
| `ajustesInventario` | Cabecera de ajuste de inventario + detalle | **Inmutable** |
| `entradas` | Cabecera de entrada manual + detalle (si la empresa la usa) | **Inmutable** |
| `movimientos` | Líneas individuales de todo movimiento de stock (compra, salida, ajuste, anulación) | **Inmutable** |
| `contadores` | Contadores atómicos (`movimientos`, `ubicaciones`) para números/códigos secuenciales | Interno |
| `configuracion` | `empresa`: nombre y logo cargados por el Admin — **lectura pública** | Editable (Admin) |
| `prestamos` | Préstamo: depósito, sector, fechas, días, entregado a, detalle con devuelto; estado/abierto | Solo se actualiza lo devuelto |
| `devoluciones` | Devolución (total o parcial) de un préstamo | **Inmutable** (salvo eliminación por Admin) |
| `solicitudesReposicion` | Solicitud de reposición: detalle, a quién, estado e ingreso con que se recibió | Solo cambia el estado |
| `eliminaciones` | Auditoría de operaciones eliminadas (quién, cuándo, motivo, líneas) | Solo se crea |
| `ubicaciones` | Artículo + lugar (depósito/piso/rack/fila/columna), cantidad, observación — **lectura pública** | Editable |
| `pisos`, `racks`, `filas`, `columnas` | Catálogos de lugares para las ubicaciones | Editable |

Patrón **cabecera + detalle**: operaciones agrupadas (Compras, Salidas, Ajustes) generan un documento de cabecera con un array `detalle` embebido, **y además** un documento por cada línea en `movimientos` (para que los reportes de historial puedan filtrar/listar por línea individual sin tener que desanidar arrays).

## 7. Despliegue de una empresa nueva

Ver `NUEVA-EMPRESA.md` (paso a paso y checklist).

## 8. Scripts de mantenimiento (`scripts/`)

Se pegan en la consola del navegador (F12) estando logueado como Admin en la
app **de la empresa correspondiente** — reutilizan los globals ya cargados
(`db`, `auth`, `CONFIG`, `L`, `registrarMovimiento`). No se despliegan con la app.

- `cargar-datos-base.js`: depósitos, sectores, proveedores, categorías y catálogos de ubicación (no duplica).
- `cargar-stock-inicial.js`: insumos + stock existente como entradas iniciales.
- `reset-datos-operativos.js`: vacía catálogos y stock para arrancar de cero (pide escribir el ID de la empresa).
- `reset-insumos-y-stock.js`: borra solo insumos y stock.
- `normalizar-mayusculas.js`: pasa a MAYÚSCULAS los catálogos cargados antes de la 2.7.0 (no toca el historial).

Las colecciones inmutables (`movimientos`, `facturasCompra`, `salidas`, `entradas`, `ajustesInventario`) no se pueden borrar por script ni como Admin — se vacían con "Delete collection" en Firebase Console.

## 9. Versión actual

- `APP_VERSION` en `js/app.js`: **2.8.1** (tablas que se ajustan al ancho de la pantalla). Ver `VERSIONADO.md`.
- Historial completo: `CHANGELOG.md`.

## 10. Aprendizajes y decisiones de diseño clave

(Para el detalle completo del patrón técnico reutilizable, ver `ARQUITECTURA.md`.)

- Todo lo que es un registro transaccional (compra, salida, ajuste) es **inmutable por diseño** — las correcciones son siempre movimientos inversos, nunca ediciones. Esto preserva la trazabilidad contable/de auditoría.
- Los contadores secuenciales (para IDs humanamente legibles) se manejan con transacciones Firestore sobre un documento contador, para evitar colisiones con escrituras concurrentes.
- Cualquier colección de lectura pública (como `ubicaciones` e `insumosFoto`, necesarias para el QR) debe auditarse para que no contenga datos sensibles.
- `config/empresa.config.js` + `js/config-loader.js` son compartidos entre `index.html` (app completa) y `ubicacion.html` (página pública). Cualquier página nueva debe cargar los mismos SDKs y en el mismo orden que la app principal, aunque no vaya a usar login.
- La ficha pública escapa todo lo que viene de Firestore antes de insertarlo en el HTML (cualquiera puede abrirla, y cualquiera con permiso de edición puede escribir el nombre o la descripción de un activo).
