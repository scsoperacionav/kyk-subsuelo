# Versionado

Versión actual: ver el archivo `VERSION` (también se muestra al pie del menú
lateral y en **Configuración → Configuración técnica**).

## Regla de números (MAYOR.MENOR.PARCHE)

| Cambio | Ejemplo | Sube |
|---|---|---|
| Corrección chica, sin funciones nuevas | arreglo de un texto, un bug | PARCHE: 2.2.0 → 2.2.1 |
| Función nueva compatible con lo anterior | foto de artículo, un reporte nuevo | MENOR: 2.2.x → 2.3.0 |
| Cambio que obliga a tocar la config o los datos de las empresas | renombrar un campo de la config, migrar datos | MAYOR: 2.x → 3.0.0 |

## Al cerrar una versión (en la plantilla)

1. Actualizar el número en **los tres lugares**:
   - `VERSION`
   - `APP_VERSION` en `js/app.js`
   - el encabezado de `firestore.rules` (aunque las reglas no cambien, anotarlo)
2. Agregar la entrada arriba de todo en `CHANGELOG.md`, indicando si hay que
   **volver a publicar las reglas**.
3. Commit y etiqueta:
   ```bash
   git add .
   git commit -m "v2.8.1 - Tablas sin barra de desplazamiento"
   git tag v2.8.1
   git push && git push --tags
   ```
4. (Opcional) En GitHub → **Releases → Draft a new release** → elegir la
   etiqueta y pegar la entrada del CHANGELOG.

## Actualizar una empresa a la versión nueva

En el repo de la empresa:

```bash
git pull plantilla main        # o una versión puntual: git pull plantilla v2.2.0
git push
```

Sin terminal: reemplazar en el repo de la empresa **todos los archivos menos
la carpeta `config/`** (y `.firebaserc`) por los de la versión nueva.

Después:
- Si el CHANGELOG dice que cambiaron las reglas → publicar `firestore.rules`
  en el Firebase de esa empresa.
- Confirmar en la app (pie del menú) que muestra la versión nueva. Si no,
  recargar con Ctrl+F5 (GitHub Pages puede tardar 1–2 minutos).

## Registro de versiones por empresa

Conviene llevar una tabla simple de qué versión tiene cada empresa:

| Empresa | Repo | Proyecto Firebase | Versión | Reglas publicadas |
|---|---|---|---|---|
| Paris | paris-p4b | paris-p4b | 2.8.1 | (pendiente 2.8.0) |
| KYK Subsuelo | kyk-subsuelo | kyk-subsuelo | 2.8.1 | (pendiente 2.8.0) |
