# Changelog — Control de Depósitos

Todas las versiones y qué cambió en cada una. El número de versión visible en
el pie del menú lateral de la app corresponde a la última entrada de acá.

## [2.8.1] - 2026-12-16 — Tablas sin barra de desplazamiento
- La página usa **todo el ancho de la pantalla** (antes se cortaba en 1200 px
  y sobraba espacio a la derecha).
- En las tablas, los textos largos (nombres, ubicaciones, motivos, personas)
  **bajan a una segunda línea** en vez de estirar la tabla. Códigos,
  cantidades, fechas, etiquetas y botones siguen en una sola línea.
- **Ubicación en dos renglones**: el depósito arriba y el lugar debajo
  (RACK · FILA · COLUMNA), en Artículos y Ubicaciones. Si un artículo tiene
  varias ubicaciones, van separadas.
- **Artículos**: la columna Subcategoría solo aparece si algún artículo la
  tiene; la unidad va junto al mínimo ("10 unidad").
- **Movimientos**: fecha y hora en dos renglones, espaciado más compacto, y
  los filtros ya no ensanchan las columnas.
- Los botones del encabezado no se parten en dos líneas y, si no entran, bajan
  a otra fila.
- Las celdas con botones (Editar, Eliminar, PDF…) quedan alineadas con la fila
  (antes se desfasaban cuando la fila era alta).
- Resultado: Artículos, Ubicaciones y Reposición entran completas sin barra en
  una notebook (1366 px). Movimientos entra completa desde ~1500 px; en
  pantallas más chicas solo quedan afuera los botones Anular/Eliminar.
- Reglas: sin cambios.

## [2.8.0] - 2026-12-16 — Reposición
- **Panel general**: la tabla "Artículos por debajo del mínimo" tiene **filtro
  por categoría**, una columna Categoría y el botón "Ir a Reposición".
- Nueva página **Reposición** (menú):
  - **Para reponer**: artículos en o por debajo del stock mínimo, **agrupados
    por categoría**, con stock, mínimo, faltante y cantidad **sugerida**.
    Filtros por categoría, depósito y buscador; opción "Incluir próximos al
    mínimo" (alerta amarilla). Se marca por artículo o la categoría entera.
  - Se indica la **cantidad a reponer** de cada uno (por defecto la sugerida)
    y se genera una **Solicitud de reposición** (código `REP-00001`) con
    fecha, a quién se solicita, solicitante y observación.
  - Los artículos que ya están en una solicitud pendiente muestran su código.
  - **Solicitudes**: pendientes / atendidas / anuladas, ver detalle, **imprimir
    en A4** (firmas Solicitó / Autorizó), anular o marcar atendida.
  - **Recibir (cargar ingreso)**: abre el Ingreso con los artículos y cantidades
    de la solicitud ya cargados (editables) y el código REP como documento; al
    guardarlo, la solicitud queda **Atendida** con el código del ingreso.
- Cambio: "por debajo del mínimo" ahora considera solo artículos con **mínimo
  mayor a 0** (antes un artículo con mínimo 0 y stock 0 aparecía como alerta).
- Una solicitud es para un solo depósito (si hay varios, una por cada uno).
- Config: módulo `reposicion`, `reposicion.objetivo` ('alerta' o 'minimo') y
  prefijo `REP` en `codigos`.
- `firestore.rules`: nueva colección `solicitudesReposicion` → **volver a publicar las reglas**.

## [2.7.1] - 2026-12-12 — Cambiar contraseña
- Nueva opción **"Mi cuenta"** en el menú (todos los roles): datos del
  usuario (nombre, email, rol, depósitos asignados) y **cambio de contraseña**.
- Enlace **"Cambiar contraseña"** en el pie del menú, debajo del nombre.
- Pide la contraseña actual (Firebase la exige para confirmar que es la
  persona), la nueva y repetirla; mínimo 6 caracteres. Mensajes claros si la
  actual es incorrecta, si son distintas o si hubo demasiados intentos.
- "Mi cuenta" también tiene **Cerrar sesión**: en el celular el pie del menú
  no se ve, así que antes no había forma de salir desde el teléfono.
- Al crear un usuario, el texto de la contraseña provisoria indica que la
  persona la puede cambiar desde "Mi cuenta".
- Reglas: sin cambios.

## [2.7.0] - 2026-12-12 — Todo en MAYÚSCULAS
- Todos los campos de texto convierten a **mayúsculas mientras se escribe**,
  y así se guardan (nombres, artículos, origen, entregado a, motivos,
  observaciones, documentos, catálogos, etc.). Respeta acentos y la ñ.
- No se tocan: **email**, **contraseñas** (incluida la provisoria al crear un
  usuario), números y fechas.
- Se puede desactivar por empresa con `formularios.mayusculas: false`.
- Nuevo script `scripts/normalizar-mayusculas.js` para pasar a mayúsculas lo
  ya cargado en los catálogos (artículos, categorías y subcategorías,
  depósitos, sectores, orígenes, pisos/racks/filas/columnas y ubicaciones).
  Avisa si quedan nombres repetidos. El historial de movimientos no se modifica.
- Reglas: sin cambios respecto de 2.5.0.

## [2.6.0] - 2026-12-09 — Comprobantes A4 para todas las operaciones
- Comprobante **A4** imprimible para cada operación, todos con el mismo
  formato: logo y nombre de la empresa, **código** en un recuadro, título,
  datos, tabla de artículos, observación, **firmas** y pie con quién lo
  registró, cuándo se imprimió y número de página.
  - **Ingreso**: origen, documento/remito; firmas "Entregó" / "Recibió (depósito)".
  - **Salida**: sector que recibe, entregado a; firmas "Entregó" / "Recibió".
  - **Préstamo**: sale de, va a, entregado a, días, **vence el**, prestado /
    devuelto / pendiente con totales, compromiso de devolución; dos firmas.
  - **Devolución**: préstamo al que corresponde, lo devuelto y **lo que queda
    pendiente** (o "préstamo completo"); firmas "Devolvió" / "Recibió".
  - **Ajuste**: stock del sistema, contado y diferencia; firmas "Contó" / "Autorizó".
  - **Anulación** y **Compra** (si la empresa usa valores) también.
- Al registrar una operación aparece **"Imprimir comprobante"** en el aviso.
- **Reimpresión**: botón "PDF" junto a cada código en Movimientos, y en las
  listas de ingresos, salidas, préstamos (y sus devoluciones), ajustes y compras.
- Reglas: sin cambios respecto de 2.5.0.

## [2.5.0] - 2026-12-09 — Eliminar operaciones (Administrador)
- Botón **Eliminar** en cada fila de Movimientos (solo rol Administrador).
  Elimina la **operación completa** (todas las líneas con el mismo código) y
  **corrige el stock** a como estaba antes de esa operación.
- También borra lo relacionado: su comprobante (salida, ingreso, compra,
  ajuste), las anulaciones que se le hicieron; en un **préstamo**, sus
  devoluciones; en una **devolución**, lo devuelto se vuelve a sumar como
  pendiente en el préstamo.
- Antes de borrar muestra qué líneas se van y cómo queda el stock, y pide un
  **motivo** obligatorio.
- No deja eliminar un ingreso si parte de ese stock ya se usó (quedaría negativo).
- Movimientos viejos sin código (antes de la 2.4) se eliminan de a uno.
- Nueva pestaña **Eliminados** (Admin): registro de cada eliminación con
  quién, cuándo, motivo, las líneas borradas y el stock corregido.
- "Anular" sigue existiendo y es lo recomendado para operaciones reales
  (deja rastro en el historial); "Eliminar" es para cargas de prueba o errores.
- `firestore.rules`: el Admin puede borrar movimientos y comprobantes; nueva
  colección `eliminaciones` → **volver a publicar las reglas**.

## [2.4.1] - 2026-12-09 — corrección: préstamo a medias si faltan las reglas
- **Problema**: si las reglas de la 2.4.0 no estaban publicadas, al registrar
  un préstamo se descontaba el stock pero el préstamo no se guardaba
  ("Missing or insufficient permissions"). Lo mismo podía pasar con una devolución.
- Ahora el préstamo (y la devolución) se guarda **antes** de mover stock: si
  la base no lo permite, falla sin tocar nada.
- Los movimientos de préstamo que quedaron **huérfanos** (el stock se
  descontó pero el préstamo no existe) muestran el botón **Anular** en
  Movimientos, para devolver ese stock.
- Mensajes de error en castellano: en vez de "Missing or insufficient
  permissions" explica que probablemente faltan publicar las reglas, o que el
  rol/depósito no lo permite.
- Reglas: sin cambios respecto de 2.4.0 (hay que tenerlas publicadas).

## [2.4.0] - 2026-12-07 — Préstamos y códigos de operación
- **Préstamos** (Movimientos → "+ Préstamo"): de qué depósito sale, a qué
  sector va, fecha, días de préstamo (calcula el vencimiento), motivo,
  entregado a quién, y los artículos con su cantidad. Descuenta el stock.
- **Devoluciones** (Movimientos → "+ Devolución", o "Devolver" desde la lista):
  se elige el préstamo y se carga cuánto vuelve de cada artículo; admite
  **devolución parcial** (varias devoluciones hasta completar). El stock vuelve
  al mismo depósito. Botón "Devolver todo lo pendiente".
- Pestaña **Préstamos** en Movimientos: pendientes, vencidos, devueltos o
  todos; buscador; detalle con lo prestado/devuelto/pendiente y el historial
  de devoluciones.
- **Panel general**: tarjetas "Préstamos pendientes" y "Préstamos vencidos" y
  tabla de préstamos sin devolver (vencidos, que vencen pronto y vigentes),
  ordenada por vencimiento.
- **Código por operación**: cada ingreso (ING-), salida (SAL-), préstamo
  (PRE-), devolución (DEV-), ajuste (AJU-), compra (COM-) y anulación (ANU-)
  tiene un código correlativo propio que llevan todas sus líneas. En
  Movimientos hay una columna "Operación" con buscador; clic en un código
  filtra la operación completa. El código se muestra al guardar y aparece en
  las listas de salidas, ingresos, ajustes, compras, en los PDF y en el
  historial de Reportes.
- La columna "Tipo" muestra la operación (Ingreso, Salida, Préstamo,
  Devolución, Ajuste…) y se puede filtrar por cada una.
- Los préstamos no cuentan en "Salidas por sector" (no son consumo) y sus
  movimientos no se anulan sueltos: se corrigen con una devolución.
- Config: módulo `prestamos`, sección `prestamos` (días por defecto, aviso de
  vencimiento, persona obligatoria) y `codigos` (prefijos y dígitos).
- `firestore.rules`: nuevas colecciones `prestamos` y `devoluciones` →
  **volver a publicar las reglas**.
- Las operaciones registradas antes de esta versión no tienen código (se ven con "-").

## [2.3.0] - 2026-12-06 — "Activos" pasa a ser "Ubicaciones"
- El módulo **Activos** (bienes sueltos con su propia foto, tipo y estado) se
  reemplaza por **Ubicaciones**: se elige un **artículo ya creado** y se le
  asigna dónde está guardado (Depósito → Piso → Rack → Fila → Columna), con
  cantidad opcional en ese lugar y observación.
- La foto ya no se carga en este módulo: se usa la del artículo.
- Un artículo puede tener varias ubicaciones; se avisa dónde más está y no se
  permite repetir exactamente el mismo lugar.
- Código por ubicación `UBI-00001` y etiqueta QR → nueva página pública
  `ubicacion.html` (artículo, foto, lugar, cantidad). `activo.html` queda
  como redirección para QR viejos.
- Plancha de etiquetas QR (con nombre del artículo y lugar) y ficha PDF.
- **Artículos**: nueva columna con la ubicación de cada uno; al renombrar o
  cambiar la foto de un artículo se actualizan sus ubicaciones.
- Menú: "Ubicaciones" y "Catálogos de ubicación" (sin "Tipos de activo").
- Config: módulo `ubicaciones` y sección `ubicaciones.niveles` (las configs con
  `modulos.activos` / `activos.ubicacion` se siguen leyendo).
- Permisos: `gestionarUbicaciones` (Admin, Supervisor, Encargado en sus
  depósitos), `eliminarUbicaciones` (Admin, Supervisor), `gestionarCatalogosUbicacion`.
- `firestore.rules`: nueva colección `ubicaciones` (lectura pública), fotos de
  artículos con lectura pública (para la ficha del QR); se quitan `activos`,
  `activosCosto` y `tiposActivo` → **volver a publicar las reglas**.

## [2.2.0] - 2026-12-06 — Artículos con foto, "Origen" en lugar de "Proveedor"
- Nombres por defecto: **"Artículo/Artículos"** (antes "Insumo") y
  **"Origen/Orígenes"** (antes "Proveedor"), en menú, formularios, reportes y
  PDFs. Las empresas que usen compras pueden volver a "Proveedor" con
  `textos.proveedor` en su config. (Las colecciones de Firestore no cambian.)
- **Foto del artículo**: se puede agregar, cambiar o quitar al crear/editar un
  artículo, y también al dar de alta un artículo nuevo desde un **Ingreso**.
  Se comprime en el navegador; la miniatura viaja con el artículo y la imagen
  grande se guarda aparte (`insumosFoto`) y se carga solo al verla.
- Listado de artículos con miniatura (clic para ampliar) y buscador.
- En Ingreso y Salida, al elegir un artículo existente se ve su miniatura y
  unidad, para no confundir productos parecidos.
- Ingreso: si el mismo artículo nuevo aparece en dos líneas, se crea una sola vez.
- `firestore.rules`: nueva colección `insumosFoto` → **volver a publicar las reglas**.
- Nuevo archivo `VERSION` y guía `docs/VERSIONADO.md`.

## [2.1.0] - 2026-12-06 — solo stock físico por defecto
- Nueva opción `controlValores` (por defecto `false`): el sistema controla
  **solo cantidades**. Desaparecen precios, costos, gastos y el módulo Compras.
  Con `true` vuelve todo lo de valores tal como estaba.
- **Ingreso** de stock (antes "Entrada manual"): depósito, fecha, **origen**
  (del catálogo de proveedores u "Otro" a mano), documento/referencia y
  observación. El origen y el documento quedan guardados en cada movimiento.
- **Salida**: "Sector que recibe" y "Entregado a" (persona); el comprobante
  PDF dice "Entregado a" y "Firma de quien recibe".
- Movimientos e Historial: nueva columna **Origen / Entregado a** (con
  buscador); la columna Gasto solo aparece con control de valores.
- Reportes: **Salidas por sector** (cantidad entregada por sector y producto,
  sin contar salidas anuladas) cuando no hay control de valores.
- Opciones nuevas: `movimientos.origenObligatorioEnIngreso` y
  `movimientos.personaObligatoriaEnSalida`.
- `tools/nueva-empresa.mjs` pregunta si la empresa controla valores y cómo
  llama a los sectores (ej. "Departamento").

## [2.0.0] - 2026-12-06 — versión genérica multi-empresa
- **El proyecto pasa a ser una plantilla reutilizable**: un repo y un proyecto
  de Firebase por empresa, con todo lo propio de cada una en `config/`.
- Nuevo `config/empresa.config.js` (plantilla: `config/empresa.config.ejemplo.js`):
  nombre, colores, país (moneda, formato, identificador fiscal, timbrado),
  módulos habilitados, nombres de las entidades, unidades de medida, estados
  y ubicaciones de activos, prefijo de código, etiquetas de roles.
- Nuevo `js/config-loader.js` (reemplaza a `firebase-config.js`): valores por
  defecto, presets por país, tema de colores, avisos claros si falta config.
- Nueva herramienta `tools/nueva-empresa.mjs` que genera `config/`,
  `manifest.json` e íconos, y `.firebaserc`.
- **Módulos apagables**: compras, proveedores, sectores, reportes, toma y
  ajuste de inventario, activos.
- **Entrada manual de stock** (sin factura, costo opcional), colección
  `entradas`. Se activa sola si la empresa no usa Compras.
- Montos con la moneda de la empresa (antes, guaraníes fijos); fechas con el
  formato del país; colores de marca también en los encabezados de PDF.
- Campo **Timbrado** en la factura de compra (para países que lo usan).
- Sectores/Proveedores: los botones de edición respetan los permisos del rol.
- Compras: aviso previo si un Encargado intenta crear un insumo nuevo (las
  reglas no se lo permiten).
- Ficha pública del QR: los datos se escapan antes de mostrarse.
- Las fechas por defecto de los formularios usan la fecha local (antes UTC:
  después de las 21 h en Paraguay aparecía el día siguiente).
- Scripts de consola genéricos (`cargar-datos-base.js`,
  `cargar-stock-inicial.js`) en lugar de las cargas específicas; el reset pide
  confirmar con el ID de la empresa.
- `firestore.rules`: nueva colección `entradas`.
- Archivos reorganizados en `js/`, `css/`, `config/`, `docs/`.

## [1.5.4] - 2026-09-10
- **Mejora de usabilidad**: el formulario de "Nuevo activo" ahora avisa
  directamente ahí si Pisos, Racks, Filas o Columnas todavía no tienen
  ninguna opción cargada, y te indica que se crean desde "Catálogos de
  Activos" — antes había que saberlo de antemano.

## [1.5.3] - 2026-09-02
- **Corrección**: la ficha pública del QR mostraba el texto de la
  descripción sin ningún título arriba. Se agregó el rótulo "Descripción".

## [1.5.2] - 2026-09-02
- **Corrección importante**: la ficha pública del QR (`activo.html`) no
  cargaba nunca — le faltaba el script de Firebase Authentication, que
  `firebase-config.js` necesita aunque esa página no pida login. Se agrega
  el script faltante, más un manejo de errores más robusto para que, si algo
  similar vuelve a pasar, se vea un aviso claro en vez de quedarse colgado en
  "Cargando..." sin ninguna pista.
- **Corrección**: la foto adjunta a un activo salía estirada/deformada en la
  ficha PDF descargable, porque se forzaba a un rectángulo de tamaño fijo.
  Ahora se calcula el tamaño respetando la proporción real de la imagen.

## [1.5.1] - 2026-07-27
- **Código automático por activo**: cada activo recibe un código secuencial
  (ACT-00001, ACT-00002...) asignado de forma atómica al crearlo, con el
  mismo mecanismo de contador que usa la numeración de movimientos. Visible
  en la tabla, el formulario, el modal de QR, la ficha PDF, la plancha de
  etiquetas y la ficha pública del QR.
- **Foto del activo** (opcional): se puede adjuntar una foto al cargar o
  editar un activo (se redimensiona y comprime en el navegador, igual que el
  logo de la empresa). Aparece como miniatura en la tabla, y completa en el
  modal de QR, la ficha PDF y la ficha pública.
- **Corrección**: al editar un activo, el campo "Costo" ahora sí carga el
  valor guardado anteriormente (antes aparecía vacío porque el costo vive en
  un documento aparte, de lectura restringida).
- Encabezado de versión agregado a `firestore.rules`, para poder confirmar
  de un vistazo si las reglas publicadas en Firebase Console están al día
  con la versión de la app.
- La ficha pública del QR ahora muestra el motivo real del error si algo
  falla al cargar (antes siempre mostraba el mismo mensaje genérico).

## [1.5.0] - 2026-07-27
- **Nuevo módulo "Activos"**: registro de bienes (muebles, sillas, cortinas y
  demás) con ubicación jerárquica (Piso / Depósito / Rack / Fila / Columna,
  todos catálogos dinámicos gestionables desde "Catálogos de Activos"). Cada
  activo puede representar un ítem único o un grupo (con cantidad).
- **QR automático por activo**: se genera en el navegador (sin depender de
  ningún servicio externo) y apunta a una ficha del activo. Se puede
  descargar una ficha individual en PDF (QR + datos + espacio para pegar), o
  seleccionar varios activos e imprimir una plancha de etiquetas QR juntas
  para recortar.
- **Página pública `activo.html`** (sin login): al escanear el QR desde
  cualquier celular se abre la ficha del activo — nombre, tipo, cantidad,
  estado, fecha de ingreso y ubicación. Instalable como PWA para acceso
  rápido del personal. El costo/valor del activo (si se carga) **no** es
  parte de esta página pública — vive en un documento aparte de lectura
  restringida, solo visible logueado en el sistema.
- Permisos nuevos: gestión de Activos (Admin, Supervisor y Encargado en sus
  depósitos), eliminación (solo Admin), y catálogos de tipos/ubicación
  (Admin y Supervisor).

## [1.4.0] - 2026-07-27
- **Nuevo módulo "Toma de Inventario"**: elegís un depósito y descargás un
  PDF con todos sus insumos, stock del sistema, y columnas en blanco para
  anotar la cantidad contada y la diferencia — listo para imprimir y usar en
  el conteo físico. Disponible también para Encargado de Depósito (solo
  lectura/impresión, no modifica nada).
- **Nuevo módulo "Ajuste de Inventario"** (Admin y Supervisor): permite
  corregir el stock del sistema según lo contado. Dos formas de cargarlo:
  - **Conteo completo**: tabla con todos los insumos de un depósito, cargás
    la cantidad contada donde haya diferencia, y el sistema genera todos los
    ajustes juntos.
  - **Ajuste rápido**: corrige un solo insumo puntual sin tener que recontar
    todo el depósito.
  Los ajustes se registran como movimientos tipo "ajuste" (no afectan el
  costo promedio ponderado, no piden sector) y quedan en un historial propio
  con botón "Ver", igual que Compras y Salidas.

## [1.3.2] - 2026-07-27
- **Corrección importante**: el botón "Anular" ya no queda disponible en un
  movimiento que ya fue anulado antes — evita generar dos correcciones sobre
  el mismo movimiento (lo que dejaría el stock mal calculado). Ahora, un
  movimiento ya anulado se ve atenuado en la tabla con una etiqueta
  "Anulado" al lado del tipo.

## [1.3.1] - 2026-07-27
- **Corrección**: las tablas con muchas columnas (Movimientos, Reportes) ya
  no recortan las últimas columnas cuando no entran en el ancho de la
  pantalla — ahora aparece una barra de scroll horizontal en la tabla en vez
  de tapar el contenido.

## [1.3.0] - 2026-07-27
- **Menú lateral colapsable**: nuevo botón (« / ») arriba del menú para
  ocultarlo o desplegarlo. Colapsado, muestra solo la inicial de cada
  sección (con el nombre completo al pasar el mouse). La preferencia se
  recuerda en el navegador, así que queda como lo dejaste la próxima vez
  que entrás.

## [1.2.0] - 2026-07-27
- **Numeración automática de operaciones**: cada movimiento (entrada, salida
  o ajuste) ahora tiene un número secuencial único (columna "N°"), asignado
  de forma atómica junto con la transacción de stock — no se pueden repetir
  ni saltear números aunque dos personas registren al mismo tiempo. Visible
  en el historial de "Movimientos" y en el historial de "Reportes". Las
  anulaciones ahora referencian el número de operación en vez del ID interno
  de Firestore, mucho más legible.
- **Reportes → Stock actual**: los filtros pasaron a estar directamente en el
  encabezado de la tabla (estilo planilla), uno por columna — Insumo (buscar
  por texto), Depósito (desplegable), Cantidad y Mínimo (valor exacto), y
  Alerta (Sí/No). Se pueden combinar varios filtros a la vez.

## [1.1.0] - 2026-07-23
- El campo único "Motivo / Solicitante" del formulario de Salida se separó en
  dos campos independientes: **Motivo** y **Solicitante**. Se reflejan por
  separado en el detalle, el PDF, el historial de movimientos y los reportes.
- El PDF de comprobante de salida ahora usa el campo **Solicitante** (no el
  Motivo) para el nombre impreso junto a la línea de firma.
- Se agregó el número de versión de la app, visible en el pie del menú lateral.

## [1.0.0] - 2026-07-23
Primera versión versionada, con el estado acumulado de todo lo construido
hasta acá:
- Control de stock multi-depósito con roles (Admin, Supervisor, Encargado de
  Depósito, Consulta) y permisos por rol.
- Catálogo de Insumos con categorías y subcategorías.
- Depósitos, Sectores y Proveedores (CRUD dinámico).
- **Compras**: registro de factura de compra (cabecera + detalle en tabla,
  con autocompletar de insumos), genera entradas de stock automáticamente y
  crea insumos nuevos al vuelo si no existen en el catálogo.
- **Salida**: registro de salida múltiple (varios insumos en una sola
  operación) con sector obligatorio, formato tabla con autocompletar.
- Costo promedio ponderado por insumo y depósito, recalculado en cada entrada
  con precio. Las salidas calculan el gasto real usando ese costo.
- Reportes: Stock actual, Historial de movimientos y Gasto por sector,
  exportables a Excel y PDF, con filtros por columna estilo planilla.
- Botón "Ver" con detalle de solo lectura para facturas de compra y salidas
  registradas, y exportación a PDF del comprobante de salida con espacio de
  firma.
- Gestión de usuarios con alta, edición de nombre/rol/depósitos asignados, y
  activar/desactivar.
- Configuración de logo y nombre de empresa (aparece en login, menú y PDF).
- Movimientos inmutables: los errores se corrigen con un movimiento inverso
  (ajuste), nunca se edita ni se borra el original. Solo Admin puede anular.
- Eliminar depósitos: restringido a Admin, y bloqueado si el depósito
  todavía tiene stock cargado.
