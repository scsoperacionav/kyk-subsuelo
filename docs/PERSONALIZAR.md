# Personalización por empresa — referencia

Todo se configura en `config/empresa.config.js` del repo de cada empresa.
Cualquier opción que no pongas toma el valor por defecto de `js/config-loader.js`.
El archivo `config/empresa.config.ejemplo.js` tiene todas las opciones comentadas.

Para confirmar con qué configuración está corriendo una empresa: entrá como
Admin → **Configuración** → bloque "Configuración técnica (archivo)".

## `empresa`

| Campo | Default | Uso |
|---|---|---|
| `id` | `empresa` | Slug. Se usa en nombres de archivo, `localStorage` y para confirmar el script de reset. |
| `nombre` | — | Nombre en login, PDFs, Excel. El Admin lo puede pisar desde la pantalla Configuración. |
| `nombreCorto` | = nombre | Menú lateral, título de pestaña, PWA. |
| `tituloApp` | `Control de Stock` | Título de la pestaña y de la pantalla de login sin logo. |

## `firebase`
El bloque "Config" de Firebase Console del **proyecto propio de la empresa**.
Obligatorios: `apiKey`, `authDomain`, `projectId`, `appId`.

> Estos datos no son secretos (viajan igual al navegador de cualquier usuario);
> la seguridad la dan `firestore.rules` y Authentication. Igual, conviene
> restringir la API key por dominio en Google Cloud Console → Credenciales.

## `controlValores`

| Valor | Comportamiento |
|---|---|
| `false` (**default**) | **Solo stock físico.** Se controlan cantidades. **Ingreso** = producto + cantidad + origen (+ documento opcional). **Salida** = producto + cantidad + sector/departamento que recibe + persona. No aparecen precios, costos, gastos ni el módulo Compras. El reporte por sector muestra **cantidades entregadas**. |
| `true` | Además: Compras con factura y precio, costo promedio ponderado, gasto por salida y reporte "Gasto por sector". |

Con `false`, el origen del ingreso se elige del catálogo de **Proveedores**
(si el módulo está activo y hay alguno cargado) o se escribe a mano.
Conviene renombrarlo si "proveedor" no encaja, por ejemplo:
`textos.proveedor: { singular: 'Origen', plural: 'Orígenes', genero: 'm' }`.

## `regional`
Con `pais` alcanza; el resto sale de un preset y se puede pisar campo por campo.

| País | locale | Moneda | Decimales | Id. fiscal | Timbrado |
|---|---|---|---|---|---|
| PY | es-PY | Gs. (PYG) | 0 | RUC | sí |
| AR | es-AR | $ (ARS) | 2 | CUIT | no |
| UY | es-UY | $ (UYU) | 2 | RUT | no |
| BR | pt-BR | R$ (BRL) | 2 | CNPJ | no |
| CL | es-CL | $ (CLP) | 0 | RUT | no |
| BO | es-BO | Bs. (BOB) | 2 | NIT | no |
| PE | es-PE | S/ (PEN) | 2 | RUC | no |
| CO | es-CO | $ (COP) | 0 | NIT | no |
| MX | es-MX | $ (MXN) | 2 | RFC | no |
| US | en-US | US$ (USD) | 2 | Tax ID | no |

Ejemplo — empresa paraguaya que factura en dólares:
```js
regional: { pais: 'PY', moneda: { codigo: 'USD', simbolo: 'US$', decimales: 2 } },
```

## `tema`
`primario` (menú lateral, botones principales, encabezado de tablas en PDF) y
`acento` (botones "+ Nuevo…", foco). Colores en hex (`#RRGGBB`).

## `modulos`
`compras`, `proveedores`, `sectores`, `reportes`, `tomaInventario`,
`ajusteInventario`, `ubicaciones`, `prestamos`, `reposicion` — `true`/`false`. Lo apagado desaparece del menú
y no se consulta en Firestore.

Reglas automáticas:
- `compras` solo funciona con `controlValores: true` (si no, se apaga).
- `compras: true` fuerza `proveedores: true`.
- Con `compras: false` se habilita la **entrada manual** de stock (ver abajo),
  si no, no habría forma de ingresar mercadería.
- Con `sectores: false` las salidas no piden sector y se ocultan columnas,
  filtros y el reporte "Gasto por sector".
- Con `ubicaciones: false` la ficha pública `ubicacion.html` responde "módulo no habilitado".

## `movimientos`

| Campo | Default | Uso |
|---|---|---|
| `entradaManual` | `!modulos.compras` | Botón "+ Ingreso" en Movimientos (producto + cantidad + origen, sin factura). |
| `origenObligatorioEnIngreso` | `false` | Exige indicar el origen de cada ingreso. |
| `sectorObligatorioEnSalida` | `true` | Si es `false`, el sector es opcional en las salidas. |
| `personaObligatoriaEnSalida` | `false` | Exige el nombre de quien recibe en cada salida. |
| `permitirStockNegativo` | `false` | Permite salidas que dejan stock negativo. |

## `textos`
Cómo llama la empresa a cada cosa. Solo cambia lo que se **muestra**; las
colecciones de Firestore siempre se llaman igual (`insumos`, `depositos`…).

Claves: `insumo` (default **Artículo**), `deposito` (Depósito), `sector` (Sector),
`proveedor` (default **Origen**), `ubicacion` (Ubicación), `categoria` (Categoría),
cada una con `{ singular, plural, genero: 'm' | 'f' }`. El género se usa para
"Nuevo/Nueva", "Todos los/Todas las", etc.

```js
textos: {
  insumo:   { singular: 'Mercadería', plural: 'Mercaderías', genero: 'f' },
  deposito: { singular: 'Bodega',     plural: 'Bodegas',     genero: 'f' },
  sector:   { singular: 'Centro de costo', plural: 'Centros de costo', genero: 'm' },
},
```

## `insumos`

| Campo | Default |
|---|---|
| `unidadesMedida` | `['unidad','kg','g','litro','ml','caja','paquete','metro']` |
| `unidadPorDefecto` | `unidad` (se usa al crear insumos desde Compras/Entradas) |
| `factorAlertaMedia` | `1.5` — alerta amarilla entre mínimo y mínimo × factor |

## `prestamos`

| Campo | Default | Uso |
|---|---|---|
| `diasPorDefecto` | `7` | Días de préstamo que se proponen al cargar uno (se pueden cambiar en cada préstamo). |
| `avisarDiasAntes` | `1` | Marca "Vence pronto" cuando faltan esa cantidad de días o menos. |
| `personaObligatoria` | `true` | Exige completar "Entregado a". |

Con `modulos.prestamos: false` desaparecen los botones "+ Préstamo" /
"+ Devolución", la pestaña y el bloque del Panel general.

## `reposicion`

| Campo | Default | Uso |
|---|---|---|
| `objetivo` | `'alerta'` | Cantidad sugerida a reponer: `'alerta'` = hasta mínimo × `insumos.factorAlertaMedia` (sale de la alerta amarilla); `'minimo'` = solo hasta el mínimo. |

Solo se controlan los artículos con **stock mínimo mayor a 0**. Con
`modulos.reposicion: false` desaparece la página (el Panel general sigue
mostrando lo que está bajo el mínimo).

## `codigos`

Cada operación recibe un código correlativo propio, con numeración separada
por tipo: `digitos` (default 5) y `prefijos` (default `ingreso: 'ING'`,
`salida: 'SAL'`, `prestamo: 'PRE'`, `devolucion: 'DEV'`, `ajuste: 'AJU'`,
`compra: 'COM'`, `anulacion: 'ANU'`, `reposicion: 'REP'`). Cambiar un prefijo no modifica los
códigos ya emitidos.

## `ubicaciones`

Dónde está guardado físicamente cada artículo. Cada ubicación une **un
artículo ya creado** con un lugar: Depósito → Piso → Rack → Fila → Columna,
más cantidad (opcional) y observación. Un artículo puede tener varias.
La foto es la del artículo. Cada ubicación tiene código y etiqueta QR.

| Campo | Default | Uso |
|---|---|---|
| `prefijoCodigo` / `digitosCodigo` | `UBI` / `5` | `UBI-00001`. Cambiarlo no renumera las ya creadas. |
| `niveles` | piso, rack, fila, columna | Cada nivel: `{ habilitado, singular, plural, genero, ejemplo }`. El depósito siempre está. |

Ejemplo — una empresa que solo usa estanterías y estantes:
```js
ubicaciones: {
  niveles: {
    piso:    { habilitado: false },
    rack:    { singular: 'Estantería', plural: 'Estanterías', genero: 'f' },
    fila:    { singular: 'Estante', plural: 'Estantes', genero: 'm' },
    columna: { habilitado: false },
  },
},
```

> Hasta la v2.2 este módulo se llamaba "activos". Las configs viejas con
> `modulos.activos` o `activos.ubicacion` se siguen leyendo.

## `formularios`

| Campo | Default | Uso |
|---|---|---|
| `mayusculas` | `true` | Todo lo que se escribe en campos de texto se convierte y guarda en MAYÚSCULAS. No afecta email, contraseñas, números ni fechas. Un campo puntual se excluye con el atributo `data-sin-mayusculas`. |

Para pasar a mayúsculas los catálogos cargados antes: `scripts/normalizar-mayusculas.js`.

## `roles.etiquetas`
Cambia solo el **nombre** visible de cada rol:
```js
roles: { etiquetas: { encargado: 'Pañolero', consulta: 'Auditor' } },
```

### ¿Y si una empresa necesita permisos distintos?
Los permisos viven en dos lugares que deben coincidir:
- `js/permissions.js` → qué botones se muestran (UX).
- `firestore.rules` → lo que realmente se permite (seguridad).

Ambos son **compartidos** por todas las empresas. Si una empresa necesita una
regla distinta, lo más sano es agregar una opción a la config y a las reglas
de la plantilla (para todas), en vez de editar esos archivos en un solo repo:
cualquier cambio local en archivos compartidos va a chocar al traer
actualizaciones de la plantilla.

## Logo e íconos
- **Logo** de la app y los PDFs: se sube desde la pantalla **Configuración** (queda en Firestore).
- **Íconos de la PWA** (ficha del QR instalada en el celular): `config/icon-192.png` y
  `config/icon-512.png`, PNG cuadrados de esos tamaños.
