# Alta de una empresa nueva

Checklist completo para poner en marcha el sistema para una empresa. Tiempo
estimado: 20–30 minutos.

> Regla de oro: **una empresa = un repositorio + un proyecto de Firebase**.
> Nunca reutilices el proyecto de Firebase de otra empresa: los datos se mezclarían.

---

## 1. Proyecto de Firebase (la base de datos de la empresa)

1. Entrá a <https://console.firebase.google.com> → **Agregar proyecto**.
   Nombre sugerido: `stock-<empresa>` (ej. `stock-ferreteria-lopez`). Analytics no hace falta.
2. **Authentication** → Comenzar → habilitá **Correo electrónico/contraseña**.
3. **Firestore Database** → Crear base de datos → **modo producción** → región
   `southamerica-east1` (São Paulo) es la más cercana para Paraguay/Argentina.
4. **Configuración del proyecto** (ícono de engranaje) → **Tus apps** → ícono `</>` (Web)
   → registrá la app (sin Hosting) → copiá el bloque **Config** (`const firebaseConfig = {...}`).

## 2. Repositorio de la empresa

Opción A — plantilla de GitHub (recomendada):
1. En el repo `control-depositos-generico` → **Settings** → marcá **Template repository** (una sola vez).
2. **Use this template** → **Create a new repository** → nombre: `stock-<empresa>`.
3. Cloná el repo nuevo y agregá la plantilla como remoto para recibir actualizaciones:
   ```bash
   git clone https://github.com/<usuario>/stock-<empresa>.git
   cd stock-<empresa>
   git remote add plantilla https://github.com/<usuario>/control-depositos-generico.git
   ```

Opción B — copia manual: copiá todos los archivos de la plantilla a un repo nuevo.

> Si manejás distintas cuentas de GitHub por cliente, creá el repo en la cuenta
> de ese cliente; el remoto `plantilla` puede apuntar a tu cuenta principal.

## 3. Configuración (`config/`)

Con Node 18+ instalado:

```bash
node tools/nueva-empresa.mjs
```

Te pregunta nombre, país, colores, pega la config de Firebase, módulos y cómo
le dicen a los insumos/depósitos. Genera:

- `config/empresa.config.js`
- `config/manifest.json`
- `config/icon-192.png` y `config/icon-512.png` (genéricos — reemplazalos por el logo, mismos nombres)
- `.firebaserc`

Sin preguntas (útil si das de alta varias): completá un JSON como
`tools/empresa.ejemplo.json` y corré `node tools/nueva-empresa.mjs --desde mi-empresa.json`.

Sin Node: copiá `config/empresa.config.ejemplo.js` como `config/empresa.config.js`,
completalo a mano, y copiá `icons/*.png` a `config/`. (El `manifest.json` es
opcional: solo hace falta para instalar la ficha del QR como app.)

Para ajustes finos (niveles de ubicación, unidades de medida, permisos de stock
negativo, etc.) ver [PERSONALIZAR.md](PERSONALIZAR.md).

## 4. Reglas de seguridad

Opción A — Firebase CLI (`npm i -g firebase-tools`, una sola vez):
```bash
firebase login
firebase deploy --only firestore:rules      # usa el proyecto de .firebaserc
```

Opción B — a mano: Firebase Console → Firestore → **Reglas** → pegá el
contenido de `firestore.rules` → **Publicar**.

## 5. Primer usuario Admin (a mano, una sola vez)

La app no puede crear el primer Admin (todavía nadie tiene permiso):

1. Firebase Console → **Authentication → Users → Agregar usuario** (email + contraseña). Copiá el **UID**.
2. **Firestore → Iniciar colección** `usuarios` → ID del documento = **ese UID** → campos:
   | Campo | Tipo | Valor |
   |---|---|---|
   | `nombre` | string | Nombre de la persona |
   | `email` | string | el mismo email |
   | `rol` | string | `admin` |
   | `depositosAsignados` | array | (vacío) |
   | `activo` | boolean | `true` |

## 6. Publicar en GitHub Pages

```bash
git add .
git commit -m "Configuración de <empresa>"
git push
```

1. En el repo → **Settings → Pages** → Source: **Deploy from a branch** → `main` / `(root)`.
2. En 1–2 minutos queda en `https://<usuario>.github.io/stock-<empresa>/`.
3. Firebase Console → **Authentication → Configuración → Dominios autorizados** →
   agregá `<usuario>.github.io`. (Sin esto el login falla en producción.)

## 7. Datos iniciales

Entrá con el Admin y cargá, en orden:
1. **Configuración**: logo (y nombre, si querés pisar el del archivo).
2. **Depósitos**, **Sectores**, **Proveedores**, **Categorías** — o en bloque con
   `scripts/cargar-datos-base.js` (instrucciones dentro del archivo).
3. **Insumos** y stock existente — en bloque con `scripts/cargar-stock-inicial.js`.
4. **Usuarios** del equipo, con su rol (y depósitos si son Encargados).
5. Si usa ubicaciones: **Catálogos de ubicación** (pisos, racks, filas, columnas) y después **Ubicaciones**: a cada artículo se le asigna dónde está guardado.

## Checklist rápido

- [ ] Proyecto Firebase creado (Auth email/password + Firestore)
- [ ] Repo creado desde la plantilla + remoto `plantilla`
- [ ] `config/` generado y logo reemplazado
- [ ] Reglas publicadas
- [ ] Primer Admin creado (Auth + `usuarios/{uid}`)
- [ ] Push + GitHub Pages activo
- [ ] Dominio `github.io` autorizado en Firebase Auth
- [ ] En la app: **Configuración** muestra el proyecto Firebase correcto
- [ ] Datos base y usuarios cargados

## Problemas frecuentes

| Síntoma | Causa |
|---|---|
| "Falta la configuración de la empresa" | No existe `config/empresa.config.js` (o no se subió al repo). |
| "Configuración de Firebase incompleta" | Quedaron valores `TU_...` en el bloque `firebase`. |
| Login falla solo en la URL publicada | Falta autorizar `<usuario>.github.io` en Firebase Auth. |
| "Tu cuenta no tiene un perfil asignado" | El documento `usuarios/{uid}` no existe o el ID no coincide con el UID. |
| Errores "Missing or insufficient permissions" | Reglas no publicadas, o desactualizadas respecto de la versión de la app. |
| Veo datos de otra empresa | El `firebase.projectId` de `config/empresa.config.js` apunta al proyecto equivocado. |
