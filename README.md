# Control de Depósitos — versión genérica (multi-empresa)

App web de **control de stock físico**: ingresos (producto, cantidad y origen),
salidas (cantidad y a qué sector/persona se entrega), **préstamos con devolución parcial y vencimiento**, código por operación, **reposición** de lo que está bajo el mínimo, depósitos, toma y ajuste
de inventario y **ubicación física** de cada artículo (rack/fila/columna) con etiqueta QR. Opcionalmente (`controlValores: true`) también
compras con precio, costo promedio y gasto por sector. **Un mismo código para todas las empresas**: cada empresa
tiene su propio repositorio y su propio proyecto de Firebase (su base de
datos), y lo único que cambia entre una y otra es la carpeta `config/`.

- Sin build, sin servidor: HTML + React vía CDN + Firebase (Auth + Firestore).
- Hosting gratis en GitHub Pages.
- Configurable por empresa: nombre, colores, país/moneda, módulos, nombres de
  las cosas ("Insumos" vs "Productos", "Depósitos" vs "Bodegas"), estados y
  niveles de ubicación, prefijo de códigos.

## Cómo está pensado

```
  control-depositos-generico   ← ESTE repo: la plantilla (no tiene config/empresa.config.js)
          │
          │  "Use this template" / clonar + remote upstream
          ▼
  stock-empresa-a   → config/ de la empresa A → Firebase proyecto A → https://usuario.github.io/stock-empresa-a/
  stock-empresa-b   → config/ de la empresa B → Firebase proyecto B → https://usuario.github.io/stock-empresa-b/
```

Lo que es **igual en todos los repos** (se actualiza desde la plantilla):
`index.html`, `ubicacion.html`, `js/`, `css/`, `firestore.rules`, `scripts/`, `tools/`, `docs/`.

Lo que es **propio de cada empresa** (solo existe en su repo):

| Archivo | Qué es |
|---|---|
| `config/empresa.config.js` | Configuración: Firebase, país, módulos, textos, colores |
| `config/manifest.json` | PWA de la ficha pública del QR (nombre/colores) |
| `config/icon-192.png`, `config/icon-512.png` | Ícono de la empresa |
| `.firebaserc` | Proyecto de Firebase al que se publican las reglas |

## Empresa nueva en 5 pasos

1. **Firebase**: crear proyecto → Authentication (Email/Password) → Firestore.
2. **Repo**: crear el repo de la empresa desde esta plantilla y clonarlo.
3. **Config**: `node tools/nueva-empresa.mjs` (pregunta todo y genera `config/`).
4. **Reglas + primer Admin**: `firebase deploy --only firestore:rules` y crear el Admin a mano.
5. **Publicar**: push + GitHub Pages + autorizar el dominio en Firebase Auth.

Paso a paso detallado: **[docs/NUEVA-EMPRESA.md](docs/NUEVA-EMPRESA.md)**.
Todas las opciones de configuración: **[docs/PERSONALIZAR.md](docs/PERSONALIZAR.md)**.

## Llevar mejoras a todas las empresas

En el repo de cada empresa, una sola vez:

```bash
git remote add plantilla https://github.com/<usuario>/control-depositos-generico.git
```

Cada vez que hay una versión nueva en la plantilla:

```bash
git pull plantilla main --allow-unrelated-histories   # la primera vez
git pull plantilla main                                # las siguientes
git push
```

Como la plantilla **no tiene** archivos en `config/` propios de una empresa, el
`pull` nunca pisa la configuración. Si la versión nueva cambia
`firestore.rules`, volvé a publicarlas en el Firebase de cada empresa
(`firebase deploy --only firestore:rules`).

## Estructura

```
index.html                  App principal
ubicacion.html              Ficha pública de una ubicación (QR, sin login)
activo.html                 Redirección a ubicacion.html (QR viejos, v2.2 o anterior)
config/
  empresa.config.ejemplo.js Plantilla documentada de configuración
js/
  config-loader.js          Lee la config, aplica defaults/tema, inicializa Firebase
  permissions.js            Roles y permisos (UI)
  app.js                    Toda la app (React sin build)
css/styles.css              Estilos (los colores de marca los pone config-loader)
icons/                      Íconos genéricos (los copia la herramienta a config/)
firestore.rules             Seguridad real (igual para todas las empresas)
firebase.json               Para publicar reglas con Firebase CLI
sw.js                       Service worker mínimo (PWA de la ficha)
scripts/                    Scripts para pegar en la consola (carga masiva, reset)
tools/nueva-empresa.mjs     Genera config/ de una empresa nueva
docs/                       Arquitectura, funcionalidad, alta y personalización
```

## Probar en local

Necesita un servidor estático (no funciona con `file://`):

```bash
npx serve .        # o: python3 -m http.server 8080
```

Sin `config/empresa.config.js` la app muestra un aviso explicando cómo crearlo
(eso es lo esperado en el repo plantilla).

## Documentación

- [docs/NUEVA-EMPRESA.md](docs/NUEVA-EMPRESA.md) — alta de una empresa, paso a paso
- [docs/PERSONALIZAR.md](docs/PERSONALIZAR.md) — referencia de configuración
- [docs/PROYECTO.md](docs/PROYECTO.md) — qué hace la app, módulos y modelo de datos
- [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) — patrón técnico (sin build, Firebase, Pages)
- [docs/VERSIONADO.md](docs/VERSIONADO.md) — cómo se versiona y cómo actualizar cada empresa
- [CHANGELOG.md](CHANGELOG.md) — historial de versiones
