// js/app.js
// App de control de stock (versión genérica multi-empresa). React sin build, vía Babel standalone.
// Depende de (en este orden): config/empresa.config.js, js/config-loader.js y js/permissions.js.
//
// Este archivo es IGUAL para todas las empresas. Todo lo que cambia entre una
// empresa y otra (nombres, moneda, módulos, colores, Firebase) se lee de CONFIG
// (ver config/empresa.config.ejemplo.js). No pongas datos de una empresa acá.

const { useState, useEffect, useMemo, useRef } = React;

// Versión de la app: se actualiza a mano en cada tanda de cambios que se sube.
// Ver CHANGELOG.md para el detalle de qué cambió en cada versión.
const APP_VERSION = '2.8.1';

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

// formatFecha, formatMoneda, hoyISO, L (textos), moduloActivo: vienen de js/config-loader.js

function stockDocId(insumoId, depositoId) {
  return `${insumoId}_${depositoId}`;
}

function claseNivelStock(cantidad, minimo) {
  if (cantidad <= minimo) return 'low';
  if (cantidad <= minimo * (Number(CONFIG.insumos.factorAlertaMedia) || 1.5)) return 'mid';
  return '';
}

// Color primario de la empresa para encabezados de tablas en PDF
function colorPDF() {
  return CONFIG.tema.primarioRGB;
}

// Encabezado común de todos los PDF (logo + nombre de empresa + título)
function encabezadoPDF(doc, configuracion, titulo) {
  if (configuracion.logoBase64) {
    try { doc.addImage(configuracion.logoBase64, 'JPEG', 150, 8, 40, 20); } catch (e) { /* logo inválido, seguimos sin él */ }
  }
  doc.setFontSize(13);
  doc.text(configuracion.nombreEmpresa || CONFIG.empresa.nombre, 14, 16);
  doc.setFontSize(11);
  doc.text(titulo, 14, 23);
  return 29; // siguiente "y" libre
}

// Traduce los errores técnicos de Firebase a algo que el usuario entienda.
function textoError(err, porDefecto) {
  const codigo = err && err.code ? String(err.code) : '';
  const msg = err && err.message ? String(err.message) : '';
  if (codigo.includes('permission-denied') || /insufficient permissions/i.test(msg)) {
    return 'La base de datos no permitió guardar (permisos). Si es la primera vez que usás esta función, '
      + `probablemente falta publicar las reglas de la versión ${APP_VERSION} en Firebase (firestore.rules). `
      + `También puede ser que tu rol o ${L.sl('deposito')} no lo permitan.`;
  }
  if (codigo.includes('unavailable') || /offline|network/i.test(msg)) {
    return 'Sin conexión con la base de datos. Revisá internet y volvé a intentar.';
  }
  return msg || porDefecto;
}

function nuevaClave() {
  return Math.random().toString(36).slice(2);
}

// ---------------------------------------------------------------------------
// Componentes genéricos
// ---------------------------------------------------------------------------

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function EmptyState({ text }) {
  return <div className="empty-state">{text}</div>;
}

// ---------------------------------------------------------------------------
// Pantalla de Login
// ---------------------------------------------------------------------------

function LoginScreen({ configuracion }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await auth.signInWithEmailAndPassword(email, password);
    } catch (err) {
      setError('No pudimos iniciar sesión. Revisá el email y la contraseña.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        {configuracion.logoBase64 ? (
          <img src={configuracion.logoBase64} alt="Logo" style={{ maxHeight: 40, marginBottom: 8 }} />
        ) : (
          <div className="mark">{CONFIG.empresa.tituloApp.toUpperCase()}</div>
        )}
        {configuracion.nombreEmpresa && <div className="mark">{configuracion.nombreEmpresa.toUpperCase()}</div>}
        <h1>Iniciar sesión</h1>
        <p className="sub">Ingresá con el email y contraseña que te asignó el administrador.</p>
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
          <div className="field">
            <label>Contraseña</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <div className="error-text">{error}</div>}
          <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} disabled={loading}>
            {loading ? 'Ingresando...' : 'Ingresar'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layout: Sidebar + navegación
// ---------------------------------------------------------------------------

// "modulo": si la empresa lo apagó en config/empresa.config.js (modulos.xxx = false),
// la opción desaparece del menú y la vista no se puede abrir.
const NAV_ITEMS = [
  { id: 'dashboard', label: 'Panel general', permiso: null },
  { id: 'movimientos', label: 'Movimientos', permiso: null },
  { id: 'compras', label: 'Compras', permiso: 'registrarCompra', modulo: 'compras' },
  { id: 'insumos', label: L.p('insumo'), permiso: null },
  { id: 'reposicion', label: 'Reposición', permiso: null, modulo: 'reposicion' },
  { id: 'depositos', label: L.p('deposito'), permiso: null },
  { id: 'sectores', label: L.p('sector'), permiso: null, modulo: 'sectores' },
  { id: 'proveedores', label: L.p('proveedor'), permiso: null, modulo: 'proveedores' },
  { id: 'reportes', label: 'Reportes', permiso: 'exportarReportes', modulo: 'reportes' },
  { id: 'tomaInventario', label: 'Toma de Inventario', permiso: 'imprimirTomaInventario', modulo: 'tomaInventario' },
  { id: 'ajusteInventario', label: 'Ajuste de Inventario', permiso: 'ajustarInventario', modulo: 'ajusteInventario' },
  { id: 'ubicaciones', label: L.p('ubicacion'), permiso: null, modulo: 'ubicaciones' },
  { id: 'catalogosUbicacion', label: `Catálogos de ${L.sl('ubicacion')}`, permiso: 'gestionarCatalogosUbicacion', modulo: 'ubicaciones' },
  { id: 'usuarios', label: 'Usuarios', permiso: 'gestionarUsuarios' },
  { id: 'configuracion', label: 'Configuración', permiso: 'gestionarConfiguracion' },
  { id: 'miCuenta', label: 'Mi cuenta', permiso: null },
];

function vistaPermitida(id, usuario) {
  const item = NAV_ITEMS.find((i) => i.id === id);
  if (!item) return false;
  if (!moduloActivo(item.modulo)) return false;
  return !item.permiso || tienePermiso(usuario.rol, item.permiso);
}

function Sidebar({ vista, setVista, usuario, configuracion, colapsado, onToggleColapso }) {
  const itemsVisibles = NAV_ITEMS.filter((item) => vistaPermitida(item.id, usuario));

  return (
    <div className={`sidebar ${colapsado ? 'sidebar-colapsado' : ''}`}>
      <div className="sidebar-brand">
        {!colapsado && (
          configuracion.logoBase64 ? (
            <img src={configuracion.logoBase64} alt="Logo" style={{ height: 26, width: 'auto', borderRadius: 4 }} />
          ) : (
            <span className="mark">#</span>
          )
        )}
        {!colapsado && <span className="name">{configuracion.nombreEmpresa || CONFIG.empresa.nombreCorto}</span>}
        <button
          className="sidebar-toggle"
          onClick={onToggleColapso}
          title={colapsado ? 'Expandir menú' : 'Ocultar menú'}
        >
          {colapsado ? '»' : '«'}
        </button>
      </div>

      <nav>
        {itemsVisibles.map((item) => (
          <button
            key={item.id}
            className={`nav-item ${vista === item.id ? 'active' : ''}`}
            onClick={() => setVista(item.id)}
            title={colapsado ? item.label : undefined}
          >
            {colapsado ? item.label.charAt(0) : item.label}
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        {!colapsado && (
          <React.Fragment>
            <div>{usuario.nombre || usuario.email}</div>
            <span className="role-tag">{ROLE_LABELS[usuario.rol] || usuario.rol}</span>
            <a href="#" className="link-cuenta" onClick={(e) => { e.preventDefault(); setVista('miCuenta'); }}>Cambiar contraseña</a>
          </React.Fragment>
        )}
        <button onClick={() => auth.signOut()} title={colapsado ? 'Cerrar sesión' : undefined}>
          {colapsado ? '⏻' : 'Cerrar sesión'}
        </button>
        {!colapsado && <div style={{ marginTop: 10, fontSize: 10.5, opacity: 0.5, fontFamily: 'var(--font-mono)' }}>v{APP_VERSION}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

function DashboardView({ usuario, insumos, depositos, stock, categorias = [], prestamosAbiertos = [], onIrAPrestamos, onIrAReposicion }) {
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const conPrestamos = moduloActivo('prestamos');
  const prestamosVisibles = prestamosAbiertos.filter((p) => puedeVerDeposito(usuario, p.depositoId));
  const prestamosVencidos = prestamosVisibles.filter((p) => situacionPrestamo(p).clave === 'vencido');
  const depositosVisiblesList = useMemo(() => depositosVisibles(usuario, depositos), [usuario, depositos]);

  // Mismo cálculo que la página Reposición (solo artículos con mínimo > 0)
  const bajoMinimoTodos = useMemo(
    () => calcularFaltantes({ insumos, depositosVisiblesList, stock, categorias, incluirProximos: false }),
    [insumos, depositosVisiblesList, stock, categorias],
  );
  const bajoMinimo = bajoMinimoTodos;
  const bajoMinimoFiltrado = bajoMinimoTodos.filter((f) => filtraCategoria(f, filtroCategoria));
  const totalInsumos = insumos.length;
  const totalDepositos = depositosVisiblesList.length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Panel general</h1>
          <p>Estado del stock en {L.los('deposito')} que podés ver.</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card stat-card">
          <div className="label">{L.p('insumo')}</div>
          <div className="value">{totalInsumos}</div>
        </div>
        <div className="card stat-card">
          <div className="label">{L.p('deposito')}</div>
          <div className="value">{totalDepositos}</div>
        </div>
        <div className={`card stat-card ${bajoMinimo.length > 0 ? 'warn' : ''}`}>
          <div className="label">Alertas de stock mínimo</div>
          <div className="value">{bajoMinimo.length}</div>
        </div>
        {conPrestamos && (
          <div className="card stat-card">
            <div className="label">Préstamos pendientes</div>
            <div className="value">{prestamosVisibles.length}</div>
          </div>
        )}
        {conPrestamos && (
          <div className={`card stat-card ${prestamosVencidos.length > 0 ? 'warn' : ''}`}>
            <div className="label">Préstamos vencidos</div>
            <div className="value">{prestamosVencidos.length}</div>
          </div>
        )}
      </div>

      {conPrestamos && <PanelPrestamos usuario={usuario} prestamosAbiertos={prestamosAbiertos} onIrAPrestamos={onIrAPrestamos} />}

      <div className="card" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>{L.p('insumo')} por debajo del mínimo</h2>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {bajoMinimo.length > 0 && <SelectorCategoria categorias={categorias} valor={filtroCategoria} onChange={setFiltroCategoria} />}
            {bajoMinimo.length > 0 && onIrAReposicion && moduloActivo('reposicion') && (
              <button className="btn btn-outline" style={{ padding: '6px 10px', fontSize: 12.5 }} onClick={onIrAReposicion}>Ir a Reposición</button>
            )}
          </div>
        </div>
        {bajoMinimoFiltrado.length === 0 ? (
          <EmptyState text={bajoMinimo.length === 0 ? `No hay ${L.pl('insumo')} por debajo del mínimo en este momento.` : 'No hay artículos por debajo del mínimo en esta categoría.'} />
        ) : (
          <div className="table-wrap" style={{ border: 'none' }}>
            <table>
              <thead>
                <tr><th>{L.s('insumo')}</th><th>Categoría</th><th>{L.s('deposito')}</th><th>Stock actual</th><th>Mínimo</th></tr>
              </thead>
              <tbody>
                {bajoMinimoFiltrado.map((f) => (
                  <tr key={f.insumo.id + f.deposito.id}>
                    <td>{f.insumo.nombre}</td>
                    <td>{f.categoriaNombre}</td>
                    <td>{f.deposito.nombre}</td>
                    <td className="qty">
                      <span className={`bin-tag ${claseNivelStock(f.cantidad, f.insumo.stockMinimo)}`}>{f.cantidad} {f.insumo.unidadMedida}</span>
                    </td>
                    <td className="qty">{f.insumo.stockMinimo} {f.insumo.unidadMedida}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Categorías (gestión simple: nombre + lista de subcategorías)
// ---------------------------------------------------------------------------

function CategoriasModal({ categorias, onClose }) {
  const [nombreNueva, setNombreNueva] = useState('');
  const [subNueva, setSubNueva] = useState({});

  async function crearCategoria() {
    if (!nombreNueva.trim()) return;
    await db.collection('categorias').add({ nombre: nombreNueva.trim(), subcategorias: [] });
    setNombreNueva('');
  }

  async function eliminarCategoria(cat) {
    if (!confirm(`¿Eliminar la categoría "${cat.nombre}"? Los ${L.pl('insumo')} que la usan quedarán sin categoría.`)) return;
    await db.collection('categorias').doc(cat.id).delete();
  }

  async function agregarSubcategoria(cat) {
    const nombre = (subNueva[cat.id] || '').trim();
    if (!nombre) return;
    await db.collection('categorias').doc(cat.id).update({
      subcategorias: [...(cat.subcategorias || []), nombre],
    });
    setSubNueva({ ...subNueva, [cat.id]: '' });
  }

  async function quitarSubcategoria(cat, sub) {
    await db.collection('categorias').doc(cat.id).update({
      subcategorias: (cat.subcategorias || []).filter((s) => s !== sub),
    });
  }

  return (
    <Modal title="Categorías y subcategorías" onClose={onClose}>
      <div className="field" style={{ display: 'flex', gap: 8 }}>
        <input placeholder="Nueva categoría" value={nombreNueva} onChange={(e) => setNombreNueva(e.target.value)} />
        <button className="btn btn-outline" onClick={crearCategoria}>Agregar</button>
      </div>

      {categorias.length === 0 && <EmptyState text="Todavía no hay categorías creadas." />}

      {categorias.map((cat) => (
        <div key={cat.id} className="card" style={{ marginBottom: 10, padding: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13.5 }}>{cat.nombre}</strong>
            <button className="btn btn-danger" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => eliminarCategoria(cat)}>Eliminar</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '8px 0' }}>
            {(cat.subcategorias || []).map((sub) => (
              <span key={sub} className="role-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {sub}
                <span style={{ cursor: 'pointer', color: 'var(--danger)' }} onClick={() => quitarSubcategoria(cat, sub)}>×</span>
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              placeholder="Nueva subcategoría"
              style={{ padding: '6px 9px', fontSize: 12.5, border: '1px solid var(--border)', borderRadius: 6, flex: 1 }}
              value={subNueva[cat.id] || ''}
              onChange={(e) => setSubNueva({ ...subNueva, [cat.id]: e.target.value })}
            />
            <button className="btn btn-outline" style={{ padding: '5px 10px', fontSize: 12.5 }} onClick={() => agregarSubcategoria(cat)}>+</button>
          </div>
        </div>
      ))}

      <div className="modal-actions">
        <button className="btn btn-primary" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Insumos
// ---------------------------------------------------------------------------

const UNIDADES_MEDIDA = CONFIG.insumos.unidadesMedida;
const UNIDAD_POR_DEFECTO = CONFIG.insumos.unidadPorDefecto || UNIDADES_MEDIDA[0];

// ---------------------------------------------------------------------------
// Foto del artículo
// Se guarda en DOS lugares, para que la app no se vuelva lenta con muchos
// artículos (todos se cargan en tiempo real al entrar):
//   insumos/{id}.fotoMini      → miniatura chica (~3 KB), viaja siempre
//   insumosFoto/{id}.foto      → imagen grande (~40 KB), se pide solo al verla
// Ambas comprimidas en el navegador (sin Firebase Storage).
// ---------------------------------------------------------------------------

const FOTO_ARTICULO_ANCHO = 700;
const FOTO_ARTICULO_MINI = 120;

async function prepararFotoArticulo(file) {
  if (!file) return null;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    alert('Solo se aceptan imágenes PNG, JPG o WEBP.');
    return null;
  }
  const [grande, mini] = await Promise.all([
    redimensionarImagen(file, FOTO_ARTICULO_ANCHO),
    redimensionarImagen(file, FOTO_ARTICULO_MINI),
  ]);
  return { grande, mini };
}

// Guarda (o borra, si foto === null) la foto de un artículo ya creado.
async function guardarFotoArticulo(insumoId, foto) {
  if (foto) {
    await db.collection('insumosFoto').doc(insumoId).set({ foto: foto.grande });
    await db.collection('insumos').doc(insumoId).update({ fotoMini: foto.mini });
  } else {
    await db.collection('insumosFoto').doc(insumoId).delete();
    await db.collection('insumos').doc(insumoId).update({ fotoMini: '' });
  }
}

function MiniaturaArticulo({ insumo, tamano = 36, onClick }) {
  const estilo = { width: tamano, height: tamano, borderRadius: 6, flexShrink: 0 };
  if (insumo && insumo.fotoMini) {
    return (
      <img
        src={insumo.fotoMini} alt={insumo.nombre} onClick={onClick}
        style={{ ...estilo, objectFit: 'cover', border: '1px solid var(--border)', cursor: onClick ? 'zoom-in' : 'default' }}
      />
    );
  }
  return <div style={{ ...estilo, background: '#F0F1F5' }} />;
}

function FotoArticuloModal({ insumo, onClose }) {
  const [foto, setFoto] = useState(insumo.fotoMini || '');
  useEffect(() => {
    db.collection('insumosFoto').doc(insumo.id).get().then((snap) => {
      if (snap.exists && snap.data().foto) setFoto(snap.data().foto);
    }).catch(() => { /* nos quedamos con la miniatura */ });
  }, [insumo.id]);
  return (
    <Modal title={insumo.nombre} onClose={onClose}>
      <div style={{ textAlign: 'center' }}>
        {foto ? <img src={foto} alt={insumo.nombre} style={{ maxWidth: '100%', maxHeight: '60vh', borderRadius: 8 }} /> : <EmptyState text="Sin foto." />}
      </div>
      <div className="modal-actions">
        <button className="btn btn-primary" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

// Selector de foto reutilizable (formulario de artículo e ingreso)
function SelectorFotoArticulo({ preview, onElegir, onQuitar, compacto }) {
  const inputRef = useRef(null);
  async function manejar(e) {
    const foto = await prepararFotoArticulo(e.target.files[0]);
    e.target.value = '';
    if (foto) onElegir(foto);
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: compacto ? 4 : 0 }}>
      {preview && <img src={preview} alt="Foto" style={{ width: compacto ? 32 : 90, height: compacto ? 32 : 90, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />}
      <input ref={inputRef} type="file" accept="image/png, image/jpeg, image/webp" capture="environment" style={{ display: 'none' }} onChange={manejar} />
      <button type="button" className="btn btn-outline" style={{ padding: compacto ? '3px 8px' : '6px 10px', fontSize: 12 }} onClick={() => inputRef.current.click()}>
        {preview ? 'Cambiar foto' : (compacto ? '+ Foto' : 'Agregar foto')}
      </button>
      {preview && onQuitar && (
        <button type="button" className="btn btn-danger" style={{ padding: compacto ? '3px 8px' : '6px 10px', fontSize: 12 }} onClick={onQuitar}>Quitar</button>
      )}
    </div>
  );
}

// Las ubicaciones guardan una copia del nombre/miniatura/unidad del artículo
// (la ficha pública del QR no puede leer el catálogo). Al editar el artículo
// se refresca esa copia.
async function sincronizarUbicacionesDeArticulo(insumoId) {
  if (!moduloActivo('ubicaciones')) return;
  try {
    const art = (await db.collection('insumos').doc(insumoId).get()).data() || {};
    const snap = await db.collection('ubicaciones').where('articuloId', '==', insumoId).get();
    for (const d of snap.docs) {
      await d.ref.update({ articuloNombre: art.nombre || '', articuloFotoMini: art.fotoMini || '', articuloUnidad: art.unidadMedida || '' });
    }
  } catch (e) {
    console.warn('No se pudieron actualizar las ubicaciones del artículo', e);
  }
}

function InsumoForm({ insumo, categorias, onClose }) {
  const [form, setForm] = useState(insumo || {
    nombre: '', categoriaId: '', subcategoria: '', unidadMedida: UNIDAD_POR_DEFECTO, stockMinimo: 0, proveedor: '', activo: true,
  });
  // undefined = sin cambios · null = quitar · { grande, mini } = nueva foto
  const [fotoNueva, setFotoNueva] = useState(undefined);
  const [previewActual, setPreviewActual] = useState(insumo ? insumo.fotoMini || '' : '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const categoriaSeleccionada = categorias.find((c) => c.id === form.categoriaId);

  // Al editar, traemos la foto grande para mostrarla nítida
  useEffect(() => {
    if (!insumo || !insumo.fotoMini) return;
    db.collection('insumosFoto').doc(insumo.id).get().then((snap) => {
      if (snap.exists && snap.data().foto) setPreviewActual(snap.data().foto);
    }).catch(() => {});
  }, [insumo]);

  const preview = fotoNueva === undefined ? previewActual : fotoNueva ? fotoNueva.grande : '';

  async function guardar(e) {
    e.preventDefault();
    setError('');
    setGuardando(true);
    try {
      const { id, fotoMini, ...resto } = form;
      const data = { ...resto, nombre: form.nombre.trim(), stockMinimo: Number(form.stockMinimo) || 0 };
      let insumoId;
      if (insumo) {
        insumoId = insumo.id;
        await db.collection('insumos').doc(insumoId).update(data);
      } else {
        const ref = db.collection('insumos').doc();
        insumoId = ref.id;
        await ref.set({ ...data, fotoMini: '' });
      }
      if (fotoNueva !== undefined) await guardarFotoArticulo(insumoId, fotoNueva);
      if (insumo) await sincronizarUbicacionesDeArticulo(insumoId);
      onClose();
    } catch (err) {
      setError(textoError(err, 'No se pudo guardar.'));
      setGuardando(false);
    }
  }

  return (
    <Modal title={insumo ? L.editar('insumo') : L.nuevo('insumo')} onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Nombre</label>
          <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        </div>
        <div className="field">
          <label>Foto (opcional)</label>
          <SelectorFotoArticulo
            preview={preview}
            onElegir={(f) => setFotoNueva(f)}
            onQuitar={() => setFotoNueva(null)}
          />
        </div>
        <div className="field">
          <label>Categoría</label>
          <select value={form.categoriaId} onChange={(e) => setForm({ ...form, categoriaId: e.target.value, subcategoria: '' })}>
            <option value="">Sin categoría</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
        {categoriaSeleccionada && (categoriaSeleccionada.subcategorias || []).length > 0 && (
          <div className="field">
            <label>Subcategoría</label>
            <select value={form.subcategoria} onChange={(e) => setForm({ ...form, subcategoria: e.target.value })}>
              <option value="">Sin subcategoría</option>
              {categoriaSeleccionada.subcategorias.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>Unidad de medida</label>
            <select value={form.unidadMedida} onChange={(e) => setForm({ ...form, unidadMedida: e.target.value })}>
              {UNIDADES_MEDIDA.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>Stock mínimo (alerta)</label>
            <input type="number" min="0" value={form.stockMinimo} onChange={(e) => setForm({ ...form, stockMinimo: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label>{L.s('proveedor')} habitual (opcional)</label>
          <input value={form.proveedor} onChange={(e) => setForm({ ...form, proveedor: e.target.value })} />
        </div>
        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function InsumosView({ usuario, insumos, categorias, ubicaciones = [] }) {
  const conUbicaciones = moduloActivo('ubicaciones');
  const ubicacionesPorArticulo = useMemo(() => {
    const m = {};
    ubicaciones.forEach((u) => { (m[u.articuloId] = m[u.articuloId] || []).push(u); });
    return m;
  }, [ubicaciones]);
  const [modalInsumo, setModalInsumo] = useState(null); // null | 'nuevo' | insumoObj
  const [modalCategorias, setModalCategorias] = useState(false);
  const [verFoto, setVerFoto] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const puedeEscribir = tienePermiso(usuario.rol, 'gestionarInsumos');

  async function eliminarInsumo(insumo) {
    if (!confirm(`¿Eliminar "${insumo.nombre}"? Esto no borra su historial de movimientos.`)) return;
    if ((ubicacionesPorArticulo[insumo.id] || []).length > 0
      && !confirm(`Tiene ${ubicacionesPorArticulo[insumo.id].length} ${L.pl('ubicacion')} asignada(s), que van a quedar marcadas como "eliminado del catálogo". ¿Seguir?`)) return;
    await db.collection('insumos').doc(insumo.id).delete();
    db.collection('insumosFoto').doc(insumo.id).delete().catch(() => {});
  }

  function nombreCategoria(id) {
    const c = categorias.find((c) => c.id === id);
    return c ? c.nombre : '-';
  }

  const visibles = insumos.filter((i) => !busqueda || i.nombre.toLowerCase().includes(busqueda.toLowerCase()));
  // La columna Subcategoría solo se muestra si algún artículo la tiene cargada
  const conSubcategorias = insumos.some((i) => i.subcategoria);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{L.p('insumo')}</h1>
          <p>Catálogo de {L.pl('insumo')}, organizados por categoría y subcategoría.</p>
        </div>
        {puedeEscribir && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={() => setModalCategorias(true)}>Categorías</button>
            <button className="btn btn-accent" onClick={() => setModalInsumo('nuevo')}>+ {L.nuevo('insumo')}</button>
          </div>
        )}
      </div>

      {insumos.length > 0 && (
        <div className="filters-row">
          <input placeholder={`Buscar ${L.sl('insumo')}...`} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
      )}

      <div className="table-wrap">
        {insumos.length === 0 ? <EmptyState text={L.ninguno('insumo')} /> : (
          <table>
            <thead>
              <tr>
                <th></th><th>Nombre</th><th>Categoría</th>{conSubcategorias && <th>Subcategoría</th>}<th>Mínimo</th>{conUbicaciones && <th>{L.s('ubicacion')}</th>}
                {puedeEscribir && <th></th>}
              </tr>
            </thead>
            <tbody>
              {visibles.map((i) => (
                <tr key={i.id}>
                  <td style={{ width: 48 }}><MiniaturaArticulo insumo={i} onClick={i.fotoMini ? () => setVerFoto(i) : undefined} /></td>
                  <td style={{ minWidth: 180 }}>{i.nombre}</td>
                  <td>{nombreCategoria(i.categoriaId)}</td>
                  {conSubcategorias && <td>{i.subcategoria || '-'}</td>}
                  <td className="qty">{i.stockMinimo} <span style={{ color: 'var(--text-muted)' }}>{i.unidadMedida}</span></td>
                  {conUbicaciones && (
                    <td style={{ fontSize: 13, minWidth: 170 }}>
                      {(ubicacionesPorArticulo[i.id] || []).map((u, idx) => (
                        <div key={u.id} style={idx > 0 ? { marginTop: 6, paddingTop: 6, borderTop: '1px dashed var(--border)' } : undefined}><UbicacionTexto u={u} /></div>
                      ))}
                      {!(ubicacionesPorArticulo[i.id] || []).length && <span style={{ color: 'var(--text-muted)' }}>Sin asignar</span>}
                    </td>
                  )}
                  {puedeEscribir && (
                    <td className="acciones">
                      <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setModalInsumo(i)}>Editar</button>
                      <button className="btn btn-danger" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => eliminarInsumo(i)}>Eliminar</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalInsumo && (
        <InsumoForm
          insumo={modalInsumo === 'nuevo' ? null : modalInsumo}
          categorias={categorias}
          onClose={() => setModalInsumo(null)}
        />
      )}
      {verFoto && <FotoArticuloModal insumo={verFoto} onClose={() => setVerFoto(null)} />}
      {modalCategorias && <CategoriasModal categorias={categorias} onClose={() => setModalCategorias(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Depósitos
// ---------------------------------------------------------------------------

function DepositoForm({ deposito, onClose }) {
  const [form, setForm] = useState(deposito || { nombre: '', direccion: '', activo: true });
  const [guardando, setGuardando] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    if (deposito) {
      await db.collection('depositos').doc(deposito.id).update(form);
    } else {
      await db.collection('depositos').add(form);
    }
    setGuardando(false);
    onClose();
  }

  return (
    <Modal title={deposito ? L.editar('deposito') : L.nuevo('deposito')} onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Nombre</label>
          <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        </div>
        <div className="field">
          <label>Dirección / referencia (opcional)</label>
          <input value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function DepositosView({ usuario, depositos, stock }) {
  const [modal, setModal] = useState(null);
  const puedeEscribir = tienePermiso(usuario.rol, 'gestionarDepositos');
  const puedeEliminar = tienePermiso(usuario.rol, 'eliminarDepositos');

  function tieneStock(dep) {
    return Object.values(stock).some((s) => s.depositoId === dep.id && s.cantidad > 0);
  }

  async function eliminarDeposito(dep) {
    if (tieneStock(dep)) {
      alert(`No se puede eliminar "${dep.nombre}" porque todavía tiene stock cargado. Vaciá el stock (con salidas) antes de eliminarlo.`);
      return;
    }
    if (!confirm(`¿Eliminar ${L.el('deposito')} "${dep.nombre}"? El historial de movimientos se conserva.`)) return;
    await db.collection('depositos').doc(dep.id).delete();
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{L.p('deposito')}</h1>
          <p>Ubicaciones donde se almacena el stock.</p>
        </div>
        {puedeEscribir && <button className="btn btn-accent" onClick={() => setModal('nuevo')}>+ {L.nuevo('deposito')}</button>}
      </div>

      <div className="table-wrap">
        {depositos.length === 0 ? <EmptyState text={L.ninguno('deposito')} /> : (
          <table>
            <thead><tr><th>Nombre</th><th>Dirección</th>{(puedeEscribir || puedeEliminar) && <th></th>}</tr></thead>
            <tbody>
              {depositos.map((d) => (
                <tr key={d.id}>
                  <td>{d.nombre}</td>
                  <td>{d.direccion || '-'}</td>
                  {(puedeEscribir || puedeEliminar) && (
                    <td className="acciones">
                      {puedeEscribir && <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setModal(d)}>Editar</button>}
                      {puedeEliminar && <button className="btn btn-danger" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => eliminarDeposito(d)}>Eliminar</button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modal && <DepositoForm deposito={modal === 'nuevo' ? null : modal} onClose={() => setModal(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sectores (destino del gasto en cada salida: Cocina, Limpieza general, etc.)
// ---------------------------------------------------------------------------

function SectorForm({ sector, onClose }) {
  const [form, setForm] = useState(sector || { nombre: '', activo: true });
  const [guardando, setGuardando] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    if (sector) {
      await db.collection('sectores').doc(sector.id).update(form);
    } else {
      await db.collection('sectores').add(form);
    }
    setGuardando(false);
    onClose();
  }

  return (
    <Modal title={sector ? L.editar('sector') : L.nuevo('sector')} onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Nombre</label>
          <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Ej: Cocina, Recepción, Mantenimiento" />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function SectoresView({ usuario, sectores }) {
  const [modal, setModal] = useState(null);
  const puedeEscribir = tienePermiso(usuario.rol, 'gestionarSectores');

  async function eliminar(s) {
    if (!confirm(`¿Eliminar ${L.el('sector')} "${s.nombre}"? El historial de salidas se conserva.`)) return;
    await db.collection('sectores').doc(s.id).delete();
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{L.p('sector')}</h1>
          <p>Áreas o departamentos que reciben {L.pl('insumo')} en cada salida.</p>
        </div>
        {puedeEscribir && <button className="btn btn-accent" onClick={() => setModal('nuevo')}>+ {L.nuevo('sector')}</button>}
      </div>

      <div className="table-wrap">
        {sectores.length === 0 ? <EmptyState text={L.ninguno('sector')} /> : (
          <table>
            <thead><tr><th>Nombre</th>{puedeEscribir && <th></th>}</tr></thead>
            <tbody>
              {sectores.map((s) => (
                <tr key={s.id}>
                  <td>{s.nombre}</td>
                  {puedeEscribir && (
                    <td className="acciones">
                      <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setModal(s)}>Editar</button>
                      <button className="btn btn-danger" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => eliminar(s)}>Eliminar</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modal && <SectorForm sector={modal === 'nuevo' ? null : modal} onClose={() => setModal(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Proveedores
// ---------------------------------------------------------------------------

function ProveedorForm({ proveedor, onClose }) {
  const [form, setForm] = useState(proveedor || { nombre: '', ruc: '', telefono: '', email: '', direccion: '', activo: true });
  const [guardando, setGuardando] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    if (proveedor) {
      await db.collection('proveedores').doc(proveedor.id).update(form);
    } else {
      await db.collection('proveedores').add(form);
    }
    setGuardando(false);
    onClose();
  }

  return (
    <Modal title={proveedor ? L.editar('proveedor') : L.nuevo('proveedor')} onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Nombre / Razón social</label>
          <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        </div>
        <div className="field">
          <label>{CONFIG.regional.identificadorFiscal} (opcional)</label>
          <input value={form.ruc} onChange={(e) => setForm({ ...form, ruc: e.target.value })} />
        </div>
        <div className="field">
          <label>Teléfono (opcional)</label>
          <input value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
        </div>
        <div className="field">
          <label>Email (opcional)</label>
          <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="field">
          <label>Dirección (opcional)</label>
          <input value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ProveedoresView({ usuario, proveedores }) {
  const [modal, setModal] = useState(null);
  const puedeEscribir = tienePermiso(usuario.rol, 'gestionarProveedores');

  async function eliminar(p) {
    if (!confirm(`¿Eliminar ${L.el('proveedor')} "${p.nombre}"? El historial de compras se conserva.`)) return;
    await db.collection('proveedores').doc(p.id).delete();
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{L.p('proveedor')}</h1>
          <p>{CONFIG.controlValores ? `Empresas a las que se les compran ${L.pl('insumo')}.` : `Orígenes de los ingresos de ${L.pl('insumo')} (proveedores, casa central, etc.).`}</p>
        </div>
        {puedeEscribir && <button className="btn btn-accent" onClick={() => setModal('nuevo')}>+ {L.nuevo('proveedor')}</button>}
      </div>

      <div className="table-wrap">
        {proveedores.length === 0 ? <EmptyState text={L.ninguno('proveedor')} /> : (
          <table>
            <thead><tr><th>Nombre</th><th>{CONFIG.regional.identificadorFiscal}</th><th>Teléfono</th><th>Email</th>{puedeEscribir && <th></th>}</tr></thead>
            <tbody>
              {proveedores.map((p) => (
                <tr key={p.id}>
                  <td>{p.nombre}</td>
                  <td>{p.ruc || '-'}</td>
                  <td>{p.telefono || '-'}</td>
                  <td>{p.email || '-'}</td>
                  {puedeEscribir && (
                    <td className="acciones">
                      <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setModal(p)}>Editar</button>
                      <button className="btn btn-danger" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => eliminar(p)}>Eliminar</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modal && <ProveedorForm proveedor={modal === 'nuevo' ? null : modal} onClose={() => setModal(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Movimientos (entradas / salidas / ajustes) + transacción de stock
// ---------------------------------------------------------------------------

// Registra un movimiento y actualiza el documento de stock correspondiente
// (cantidad + costo promedio ponderado) dentro de una transacción, para evitar
// condiciones de carrera si dos personas cargan movimientos del mismo insumo
// al mismo tiempo.
//
// Costo promedio ponderado: cuando entra stock CON precioUnitario (ej: desde
// una factura de compra), se recalcula el costo promedio del insumo en ESE
// depósito. Las salidas usan ese costo promedio para calcular el gasto real,
// y no lo modifican. Los ajustes (anulaciones) tampoco lo modifican, para no
// distorsionar el promedio con correcciones administrativas.
async function registrarMovimiento({
  insumo, deposito, tipo, cantidad, motivo, usuario,
  precioUnitario, sector, esAjuste, movimientoOriginalId, proveedorId, facturaCompraId, solicitante, entradaId,
  origen, referencia, operacionTipo, operacionCodigo, prestamoId, devolucionId,
}) {
  if (tipo === 'salida' && !esAjuste && !sector && CONFIG.movimientos.sectorObligatorio) {
    throw new Error(`Falta elegir ${L.el('sector')} para registrar una salida.`);
  }

  const stockId = stockDocId(insumo.id, deposito.id);
  const stockRef = db.collection('stock').doc(stockId);
  const movRef = db.collection('movimientos').doc();
  const contadorRef = db.collection('contadores').doc('movimientos');

  await db.runTransaction(async (tx) => {
    // Todas las lecturas de una transacción van antes que cualquier escritura.
    const stockSnap = await tx.get(stockRef);
    const contadorSnap = await tx.get(contadorRef);
    const numeroMovimiento = (contadorSnap.exists ? contadorSnap.data().ultimo : 0) + 1;

    const stockData = stockSnap.exists ? stockSnap.data() : {};
    const cantidadActual = stockData.cantidad || 0;
    const costoPromedioActual = stockData.costoPromedio || 0;

    let nuevaCantidad;
    let nuevoCostoPromedio = costoPromedioActual;
    let costoUnitarioMovimiento = costoPromedioActual;
    let gasto = null;

    if (tipo === 'entrada') {
      nuevaCantidad = cantidadActual + cantidad;
      if (!esAjuste && precioUnitario > 0) {
        // Recalcula el promedio ponderado incorporando la nueva entrada.
        nuevoCostoPromedio = ((cantidadActual * costoPromedioActual) + (cantidad * precioUnitario)) / nuevaCantidad;
        costoUnitarioMovimiento = precioUnitario;
      }
    } else {
      // salida (incluye la salida generada al anular una entrada)
      nuevaCantidad = cantidadActual - cantidad;
      if (nuevaCantidad < 0 && !CONFIG.movimientos.permitirStockNegativo) {
        throw new Error('La salida deja el stock en negativo. Revisá la cantidad.');
      }
      costoUnitarioMovimiento = costoPromedioActual;
      if (!esAjuste && CONFIG.controlValores) {
        gasto = Number((cantidad * costoPromedioActual).toFixed(2));
      }
    }

    tx.set(stockRef, {
      insumoId: insumo.id,
      depositoId: deposito.id,
      cantidad: nuevaCantidad,
      costoPromedio: nuevoCostoPromedio,
    }, { merge: true });

    tx.set(contadorRef, { ultimo: numeroMovimiento }, { merge: true });

    tx.set(movRef, {
      numero: numeroMovimiento,
      insumoId: insumo.id,
      insumoNombre: insumo.nombre,
      depositoId: deposito.id,
      depositoNombre: deposito.nombre,
      tipo,
      cantidad,
      costoUnitario: Number(costoUnitarioMovimiento.toFixed(4)),
      gasto,
      sectorId: sector ? sector.id : null,
      sectorNombre: sector ? sector.nombre : null,
      motivo: motivo || '',
      solicitante: solicitante || '',
      origen: origen || '',
      referencia: referencia || '',
      usuarioId: usuario.uid,
      usuarioNombre: usuario.nombre || usuario.email,
      fecha: firebase.firestore.FieldValue.serverTimestamp(),
      movimientoOriginalId: movimientoOriginalId || null,
      proveedorId: proveedorId || null,
      facturaCompraId: facturaCompraId || null,
      entradaId: entradaId || null,
      // Código de la operación a la que pertenece esta línea (SAL-00012, PRE-00003…)
      operacionTipo: operacionTipo || null,
      operacionCodigo: operacionCodigo || null,
      prestamoId: prestamoId || null,
      devolucionId: devolucionId || null,
    });
  });
}

// ---------------------------------------------------------------------------
// Códigos de operación: cada operación (ingreso, salida, préstamo, devolución,
// ajuste, compra, anulación) recibe un código propio y correlativo, p. ej.
// SAL-00012. Todas las líneas (movimientos) de esa operación lo llevan, así se
// encuentra la operación completa buscando el código.
// Prefijos configurables en CONFIG.codigos.prefijos.
// ---------------------------------------------------------------------------

const TIPOS_OPERACION = {
  ingreso: 'Ingreso', salida: 'Salida', prestamo: 'Préstamo', devolucion: 'Devolución',
  ajuste: 'Ajuste', compra: 'Compra', anulacion: 'Anulación', reposicion: 'Solicitud de reposición',
};

async function siguienteCodigoOperacion(tipo) {
  const prefijo = CONFIG.codigos.prefijos[tipo] || tipo.slice(0, 3).toUpperCase();
  const digitos = Number(CONFIG.codigos.digitos) || 5;
  const ref = db.collection('contadores').doc(`op_${tipo}`);
  let numero = 0;
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    numero = (snap.exists ? snap.data().ultimo : 0) + 1;
    tx.set(ref, { ultimo: numero }, { merge: true });
  });
  return `${prefijo}-${String(numero).padStart(digitos, '0')}`;
}

function etiquetaOperacion(m) {
  return TIPOS_OPERACION[m.operacionTipo] || (m.tipo === 'entrada' ? 'Entrada' : 'Salida');
}

// Anula un movimiento generando el contramovimiento inverso (nunca se borra el original).
// Se marca esAjuste para que NO afecte el costo promedio ponderado del insumo.
async function anularMovimiento(movimiento, insumos, depositos, usuario) {
  const insumo = insumos.find((i) => i.id === movimiento.insumoId);
  const deposito = depositos.find((d) => d.id === movimiento.depositoId);
  if (!insumo || !deposito) throw new Error(`No se encontró ${L.el('insumo')} o ${L.el('deposito')} original.`);

  const tipoInverso = movimiento.tipo === 'entrada' ? 'salida' : 'entrada';
  // Conservamos el sector original como referencia si lo tenía, solo a modo informativo
  // (no es obligatorio: es un ajuste, no una salida real).
  const sector = movimiento.sectorId ? { id: movimiento.sectorId, nombre: movimiento.sectorNombre } : null;

  const codigo = await siguienteCodigoOperacion('anulacion');
  await registrarMovimiento({
    insumo, deposito,
    tipo: tipoInverso,
    cantidad: movimiento.cantidad,
    motivo: `Anulación de ${movimiento.operacionCodigo || `#${movimiento.numero || movimiento.id}`} (${movimiento.insumoNombre})`,
    usuario,
    esAjuste: true,
    sector,
    movimientoOriginalId: movimiento.id,
    operacionTipo: 'anulacion', operacionCodigo: codigo,
    referencia: movimiento.operacionCodigo || '',
  });
  return codigo;
}

// Salida múltiple: una sola operación (un depósito, un sector) puede sacar varios
// insumos distintos a la vez, con el mismo formato tabla que Compras. Sin precio:
// el gasto se calcula solo con el costo promedio ya guardado en el stock.
function RegistrarSalidaForm({ usuario, insumos, depositos, sectores, onClose }) {
  const depositosOperables = depositos.filter((d) => puedeOperarDeposito(usuario, d.id));
  const [cabecera, setCabecera] = useState({
    depositoId: depositosOperables[0]?.id || '', sectorId: '',
    fecha: hoyISO(), motivo: '', solicitante: '',
  });
  const [lineas, setLineas] = useState([{ key: Math.random().toString(36).slice(2), insumoTexto: '', cantidad: '' }]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  function actualizarLinea(key, campo, valor) {
    setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, [campo]: valor } : l)));
  }

  function agregarLinea() {
    setLineas((ls) => [...ls, { key: Math.random().toString(36).slice(2), insumoTexto: '', cantidad: '' }]);
  }

  function quitarLinea(key) {
    setLineas((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
  }

  function insumoPorNombre(texto) {
    const t = texto.trim().toLowerCase();
    return insumos.find((i) => i.nombre.trim().toLowerCase() === t);
  }

  async function guardar(e) {
    e.preventDefault();
    setError('');

    const deposito = depositos.find((d) => d.id === cabecera.depositoId);
    const sector = sectores.find((s) => s.id === cabecera.sectorId);

    if (!deposito || (CONFIG.movimientos.sectorObligatorio && !sector)) {
      setError(CONFIG.movimientos.sectorObligatorio ? `Completá ${L.el('deposito')} y ${L.el('sector')}.` : `Elegí ${L.un('deposito')}.`);
      return;
    }

    const lineasConTexto = lineas.filter((l) => l.insumoTexto.trim() && Number(l.cantidad) > 0);
    if (lineasConTexto.length === 0) {
      setError(`Agregá al menos una línea con ${L.sl('insumo')} y cantidad.`);
      return;
    }

    // A diferencia de Compras, en una salida el insumo TIENE que existir en el
    // catálogo (no se puede sacar stock de algo que nunca entró).
    const lineasSinMatch = lineasConTexto.filter((l) => !insumoPorNombre(l.insumoTexto));
    if (lineasSinMatch.length > 0) {
      setError(`No encontramos "${lineasSinMatch[0].insumoTexto}" en el catálogo de ${L.pl('insumo')}. Elegí una opción de la lista.`);
      return;
    }

    setGuardando(true);
    try {
      const salidaRef = db.collection('salidas').doc();
      const detalleGuardado = [];
      const codigo = await siguienteCodigoOperacion('salida');

      for (const linea of lineasConTexto) {
        const insumo = insumoPorNombre(linea.insumoTexto);
        const cantidad = Number(linea.cantidad);

        await registrarMovimiento({
          insumo, deposito, tipo: 'salida', cantidad,
          motivo: cabecera.motivo, solicitante: cabecera.solicitante, usuario, sector,
          operacionTipo: 'salida', operacionCodigo: codigo,
        });

        detalleGuardado.push({ insumoId: insumo.id, insumoNombre: insumo.nombre, cantidad });
      }

      await salidaRef.set({
        codigo,
        depositoId: deposito.id, depositoNombre: deposito.nombre,
        sectorId: sector ? sector.id : null, sectorNombre: sector ? sector.nombre : null,
        fecha: cabecera.fecha, motivo: cabecera.motivo, solicitante: cabecera.solicitante,
        detalle: detalleGuardado,
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fechaRegistro: firebase.firestore.FieldValue.serverTimestamp(),
      });

      onClose(codigo);
    } catch (err) {
      setError(textoError(err, 'No se pudo registrar la salida.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title="Registrar salida" onClose={onClose} wide>
      <form onSubmit={guardar}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>{L.s('deposito')}</label>
            <select required value={cabecera.depositoId} onChange={(e) => setCabecera({ ...cabecera, depositoId: e.target.value })}>
              <option value="">Seleccioná {L.un('deposito')}</option>
              {depositosOperables.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </div>
          {moduloActivo('sectores') && (
            <div className="field" style={{ flex: 1 }}>
              <label>{L.s('sector')} que recibe{CONFIG.movimientos.sectorObligatorio ? '' : ' (opcional)'}</label>
              <select required={CONFIG.movimientos.sectorObligatorio} value={cabecera.sectorId} onChange={(e) => setCabecera({ ...cabecera, sectorId: e.target.value })}>
                <option value="">Seleccioná {L.un('sector')}</option>
                {sectores.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>Fecha</label>
            <input type="date" required value={cabecera.fecha} onChange={(e) => setCabecera({ ...cabecera, fecha: e.target.value })} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>Motivo (opcional)</label>
            <input value={cabecera.motivo} onChange={(e) => setCabecera({ ...cabecera, motivo: e.target.value })} placeholder="Ej: reposición semanal" />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>Entregado a{CONFIG.movimientos.personaObligatoriaEnSalida ? '' : ' (opcional)'}</label>
            <input required={!!CONFIG.movimientos.personaObligatoriaEnSalida} value={cabecera.solicitante} onChange={(e) => setCabecera({ ...cabecera, solicitante: e.target.value })} placeholder="Nombre de quien recibe" />
          </div>
        </div>

        <label style={{ fontSize: 12.5, fontWeight: 500, display: 'block', marginBottom: 6 }}>Detalle de {L.pl('insumo')}</label>

        <datalist id="lista-insumos-catalogo-salida">
          {insumos.map((i) => <option key={i.id} value={i.nombre} />)}
        </datalist>

        <table className="detalle-table">
          <thead>
            <tr>
              <th className="col-item">Ítem</th>
              <th>Descripción</th>
              <th className="col-cantidad">Cantidad</th>
              <th className="col-quitar"></th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((l, idx) => {
              const existe = !!insumoPorNombre(l.insumoTexto);
              return (
                <tr key={l.key}>
                  <td className="col-item">{idx + 1}</td>
                  <td>
                    <input
                      list="lista-insumos-catalogo-salida"
                      placeholder={`Escribí para buscar ${L.un('insumo')} del catálogo`}
                      value={l.insumoTexto}
                      onChange={(e) => actualizarLinea(l.key, 'insumoTexto', e.target.value)}
                    />
                    {l.insumoTexto.trim() && !existe && (
                      <div className="hint" style={{ color: 'var(--danger)' }}>No existe en el catálogo.</div>
                    )}
                    {existe && (
                      <div className="hint" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                        <MiniaturaArticulo insumo={insumoPorNombre(l.insumoTexto)} tamano={28} />
                        Unidad: {insumoPorNombre(l.insumoTexto).unidadMedida}
                      </div>
                    )}
                  </td>
                  <td className="col-cantidad">
                    <input type="number" min="0.01" step="0.01" value={l.cantidad} onChange={(e) => actualizarLinea(l.key, 'cantidad', e.target.value)} />
                  </td>
                  <td className="col-quitar">
                    <button type="button" className="btn btn-danger" style={{ padding: '5px 8px', fontSize: 12 }} onClick={() => quitarLinea(l.key)}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="btn btn-outline" style={{ marginBottom: 14 }} onClick={agregarLinea}>+ Agregar línea</button>

        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Registrar salida'}</button>
        </div>
      </form>
    </Modal>
  );
}

function SalidaDetalleModal({ salida, onClose }) {
  return (
    <Modal title={`Salida ${salida.codigo || ''} - ${salida.sectorNombre || salida.depositoNombre}`} onClose={onClose} wide>
      <div className="filters-row" style={{ marginBottom: 6 }}>
        <div><strong>{L.s('deposito')}:</strong> {salida.depositoNombre}</div>
        {salida.sectorNombre && <div><strong>{L.s('sector')}:</strong> {salida.sectorNombre}</div>}
        <div><strong>Fecha:</strong> {salida.fecha}</div>
      </div>
      {(salida.motivo || salida.solicitante) && (
        <div className="filters-row" style={{ marginBottom: 14 }}>
          {salida.motivo && <div style={{ fontSize: 13.5 }}><strong>Motivo:</strong> {salida.motivo}</div>}
          {salida.solicitante && <div style={{ fontSize: 13.5 }}><strong>Entregado a:</strong> {salida.solicitante}</div>}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{L.s('insumo')}</th><th>Cantidad</th></tr></thead>
          <tbody>
            {(salida.detalle || []).map((d, idx) => (
              <tr key={idx}><td>{d.insumoNombre}</td><td className="qty">{d.cantidad}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="modal-actions">
        <BotonComprobante tipo="salida" cabecera={salida} etiqueta="Imprimir comprobante" estilo={{ padding: '8px 14px', fontSize: 13 }} />
        <button className="btn btn-primary" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

// Genera un comprobante imprimible de la salida, con el detalle de insumos y un
// espacio de firma al pie mostrando el sector/solicitante cargado en "Motivo".
// Se mantiene el nombre por compatibilidad; ahora usa el comprobante A4 común.
function exportarSalidaPDF(salida) {
  return imprimirComprobante('salida', salida);
}

function SalidasRegistradasTabla({ usuario, configuracion }) {
  const conSectores = moduloActivo('sectores');
  const [salidas, setSalidas] = useState([]);
  const [verSalida, setVerSalida] = useState(null);

  useEffect(() => {
    const unsub = db.collection('salidas').orderBy('fechaRegistro', 'desc').limit(100)
      .onSnapshot((snap) => setSalidas(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  const visibles = salidas.filter((s) => puedeVerDeposito(usuario, s.depositoId));

  return (
    <div className="table-wrap">
      {visibles.length === 0 ? <EmptyState text="No hay salidas registradas todavía." /> : (
        <table>
          <thead><tr><th>Código</th><th>Fecha</th><th>{L.s('deposito')}</th>{conSectores && <th>{L.s('sector')}</th>}<th>Ítems</th><th>Motivo</th><th>Entregado a</th><th>Registrado por</th><th></th></tr></thead>
          <tbody>
            {visibles.map((s) => (
              <tr key={s.id}>
                <td className="qty" style={{ fontSize: 12 }}>{s.codigo || '-'}</td>
                <td className="nowrap">{s.fecha}</td>
                <td>{s.depositoNombre}</td>
                {conSectores && <td>{s.sectorNombre || '-'}</td>}
                <td className="qty">{(s.detalle || []).length}</td>
                <td>{s.motivo || '-'}</td>
                <td>{s.solicitante || '-'}</td>
                <td>{s.usuarioNombre}</td>
                <td className="acciones">
                  <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setVerSalida(s)}>Ver</button>
                  <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => exportarSalidaPDF(s, configuracion)}>PDF</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {verSalida && <SalidaDetalleModal salida={verSalida} onClose={() => setVerSalida(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ingreso de stock (sin factura): producto, cantidad y ORIGEN.
// Es la forma normal de entrada cuando la empresa controla solo stock físico
// (CONFIG.controlValores = false). Se habilita con CONFIG.movimientos.entradaManual
// — por defecto, siempre que el módulo "compras" esté apagado.
// Mismo patrón cabecera ("entradas") + detalle (un movimiento por línea).
// ---------------------------------------------------------------------------

// "Origen" de un ingreso: si la empresa usa el catálogo de proveedores, se
// elige de la lista (o "Otro" y se escribe); si no, es texto libre.
const ORIGEN_OTRO = '__otro__';

function RegistrarEntradaForm({ usuario, insumos, depositos, proveedores, onClose, inicial }) {
  const depositosOperables = depositos.filter((d) => puedeOperarDeposito(usuario, d.id));
  const conProveedores = moduloActivo('proveedores') && proveedores.length > 0;
  const conValores = !!CONFIG.controlValores;
  // "inicial" permite abrir el ingreso ya completado (p. ej. desde una solicitud de reposición)
  const origenInicial = inicial && inicial.origenTexto
    ? proveedores.find((p) => p.nombre.trim().toLowerCase() === inicial.origenTexto.trim().toLowerCase())
    : null;
  const [cabecera, setCabecera] = useState({
    depositoId: (inicial && inicial.depositoId && depositosOperables.some((d) => d.id === inicial.depositoId) ? inicial.depositoId : depositosOperables[0]?.id) || '',
    fecha: hoyISO(),
    origenId: origenInicial ? origenInicial.id : (inicial && inicial.origenTexto && conProveedores ? '__otro__' : ''),
    origenTexto: origenInicial ? '' : ((inicial && inicial.origenTexto) || ''),
    referencia: (inicial && inicial.referencia) || '',
    motivo: (inicial && inicial.motivo) || '',
  });
  const [lineas, setLineas] = useState(() => (inicial && inicial.lineas && inicial.lineas.length
    ? inicial.lineas.map((l) => ({ key: nuevaClave(), insumoTexto: l.insumoTexto, cantidad: l.cantidad, precioUnitario: '', foto: null }))
    : [{ key: nuevaClave(), insumoTexto: '', cantidad: '', precioUnitario: '', foto: null }]));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const puedeCrearInsumos = tienePermiso(usuario.rol, 'gestionarInsumos');

  function actualizarLinea(key, campo, valor) {
    setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, [campo]: valor } : l)));
  }
  function agregarLinea() {
    setLineas((ls) => [...ls, { key: nuevaClave(), insumoTexto: '', cantidad: '', precioUnitario: '', foto: null }]);
  }
  function quitarLinea(key) {
    setLineas((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
  }
  function insumoPorNombre(texto) {
    const t = texto.trim().toLowerCase();
    return insumos.find((i) => i.nombre.trim().toLowerCase() === t);
  }

  // Resuelve el origen elegido a { texto, proveedorId }
  function origenElegido() {
    if (conProveedores && cabecera.origenId && cabecera.origenId !== ORIGEN_OTRO) {
      const p = proveedores.find((x) => x.id === cabecera.origenId);
      return { texto: p ? p.nombre : '', proveedorId: p ? p.id : null };
    }
    return { texto: cabecera.origenTexto.trim(), proveedorId: null };
  }

  async function guardar(e) {
    e.preventDefault();
    setError('');
    const deposito = depositos.find((d) => d.id === cabecera.depositoId);
    if (!deposito) { setError(`Elegí ${L.un('deposito')}.`); return; }
    const origen = origenElegido();
    if (CONFIG.movimientos.origenObligatorioEnIngreso && !origen.texto) {
      setError('Indicá el origen del ingreso.');
      return;
    }

    const lineasValidas = lineas.filter((l) => l.insumoTexto.trim() && Number(l.cantidad) > 0);
    if (lineasValidas.length === 0) {
      setError(`Agregá al menos una línea con ${L.sl('insumo')} y cantidad.`);
      return;
    }
    const sinMatch = lineasValidas.filter((l) => !insumoPorNombre(l.insumoTexto));
    if (sinMatch.length > 0 && !puedeCrearInsumos) {
      setError(`"${sinMatch[0].insumoTexto}" no existe en el catálogo de ${L.pl('insumo')}. Elegí una opción de la lista.`);
      return;
    }

    setGuardando(true);
    try {
      const entradaRef = db.collection('entradas').doc();
      const detalleGuardado = [];
      const motivo = cabecera.motivo.trim() || 'Ingreso de stock';
      const creadosEnEsteIngreso = {}; // por si el mismo artículo nuevo aparece en dos líneas
      const codigo = await siguienteCodigoOperacion('ingreso');

      for (const linea of lineasValidas) {
        let insumo = insumoPorNombre(linea.insumoTexto) || creadosEnEsteIngreso[linea.insumoTexto.trim().toLowerCase()];
        if (!insumo) {
          const nuevoRef = await db.collection('insumos').add({
            nombre: linea.insumoTexto.trim(),
            categoriaId: '', subcategoria: '', unidadMedida: UNIDAD_POR_DEFECTO, stockMinimo: 0, proveedor: origen.texto, activo: true,
            fotoMini: '',
          });
          insumo = { id: nuevoRef.id, nombre: linea.insumoTexto.trim() };
          creadosEnEsteIngreso[linea.insumoTexto.trim().toLowerCase()] = insumo;
          if (linea.foto) await guardarFotoArticulo(nuevoRef.id, linea.foto);
        }
        const cantidad = Number(linea.cantidad);
        const precioUnitario = conValores && linea.precioUnitario !== '' ? Number(linea.precioUnitario) : null;

        await registrarMovimiento({
          insumo, deposito, tipo: 'entrada', cantidad, precioUnitario,
          motivo, origen: origen.texto, referencia: cabecera.referencia.trim(),
          proveedorId: origen.proveedorId, usuario, entradaId: entradaRef.id,
          operacionTipo: 'ingreso', operacionCodigo: codigo,
        });
        const linGuardada = { insumoId: insumo.id, insumoNombre: insumo.nombre, cantidad };
        if (conValores) linGuardada.precioUnitario = precioUnitario;
        detalleGuardado.push(linGuardada);
      }

      await entradaRef.set({
        codigo,
        depositoId: deposito.id, depositoNombre: deposito.nombre,
        fecha: cabecera.fecha, motivo,
        origen: origen.texto, proveedorId: origen.proveedorId, referencia: cabecera.referencia.trim(),
        detalle: detalleGuardado,
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fechaRegistro: firebase.firestore.FieldValue.serverTimestamp(),
      });
      onClose(codigo);
    } catch (err) {
      setError(textoError(err, 'No se pudo registrar el ingreso.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title="Registrar ingreso" onClose={onClose} wide>
      <form onSubmit={guardar}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>{L.s('deposito')} donde ingresa</label>
            <select required value={cabecera.depositoId} onChange={(e) => setCabecera({ ...cabecera, depositoId: e.target.value })}>
              <option value="">Seleccioná {L.un('deposito')}</option>
              {depositosOperables.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>Fecha</label>
            <input type="date" required value={cabecera.fecha} onChange={(e) => setCabecera({ ...cabecera, fecha: e.target.value })} />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>Origen{CONFIG.movimientos.origenObligatorioEnIngreso ? '' : ' (opcional)'}</label>
            {conProveedores ? (
              <select value={cabecera.origenId} onChange={(e) => setCabecera({ ...cabecera, origenId: e.target.value })}>
                <option value="">Seleccioná el origen</option>
                {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                <option value={ORIGEN_OTRO}>Otro (escribir)…</option>
              </select>
            ) : null}
            {(!conProveedores || cabecera.origenId === ORIGEN_OTRO) && (
              <input
                style={conProveedores ? { marginTop: 6 } : undefined}
                value={cabecera.origenTexto}
                onChange={(e) => setCabecera({ ...cabecera, origenTexto: e.target.value })}
                placeholder="Ej: proveedor, casa central, devolución, donación"
              />
            )}
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>Documento / referencia (opcional)</label>
            <input value={cabecera.referencia} onChange={(e) => setCabecera({ ...cabecera, referencia: e.target.value })} placeholder="Ej: remito 0012345, nota de envío" />
          </div>
        </div>
        <div className="field">
          <label>Observación (opcional)</label>
          <input value={cabecera.motivo} onChange={(e) => setCabecera({ ...cabecera, motivo: e.target.value })} placeholder="Ej: reposición mensual" />
        </div>

        <label style={{ fontSize: 12.5, fontWeight: 500, display: 'block', marginBottom: 6 }}>Detalle de {L.pl('insumo')}</label>
        <datalist id="lista-insumos-catalogo-entrada">
          {insumos.map((i) => <option key={i.id} value={i.nombre} />)}
        </datalist>
        <table className="detalle-table">
          <thead>
            <tr>
              <th className="col-item">Ítem</th>
              <th>Descripción</th>
              <th className="col-cantidad">Cantidad</th>
              {conValores && <th className="col-precio">Costo unitario (opcional)</th>}
              <th className="col-quitar"></th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((l, idx) => {
              const insumo = insumoPorNombre(l.insumoTexto);
              return (
                <tr key={l.key}>
                  <td className="col-item">{idx + 1}</td>
                  <td>
                    <input
                      list="lista-insumos-catalogo-entrada"
                      placeholder={`Escribí para buscar ${L.un('insumo')}`}
                      value={l.insumoTexto}
                      onChange={(e) => actualizarLinea(l.key, 'insumoTexto', e.target.value)}
                    />
                    {l.insumoTexto.trim() && !insumo && (
                      <React.Fragment>
                        <div className="hint" style={puedeCrearInsumos ? undefined : { color: 'var(--danger)' }}>
                          {puedeCrearInsumos ? `${L.s('insumo')} nuev${L.o('insumo')}: se va a crear en el catálogo.` : 'No existe en el catálogo.'}
                        </div>
                        {puedeCrearInsumos && (
                          <SelectorFotoArticulo
                            compacto
                            preview={l.foto ? l.foto.mini : ''}
                            onElegir={(f) => actualizarLinea(l.key, 'foto', f)}
                            onQuitar={() => actualizarLinea(l.key, 'foto', null)}
                          />
                        )}
                      </React.Fragment>
                    )}
                    {insumo && (
                      <div className="hint" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                        <MiniaturaArticulo insumo={insumo} tamano={28} /> Unidad: {insumo.unidadMedida}
                      </div>
                    )}
                  </td>
                  <td className="col-cantidad">
                    <input type="number" min="0.01" step="0.01" value={l.cantidad} onChange={(e) => actualizarLinea(l.key, 'cantidad', e.target.value)} />
                  </td>
                  {conValores && (
                    <td className="col-precio">
                      <input type="number" min="0" step={CONFIG.regional.pasoPrecio} value={l.precioUnitario} onChange={(e) => actualizarLinea(l.key, 'precioUnitario', e.target.value)} />
                    </td>
                  )}
                  <td className="col-quitar">
                    <button type="button" className="btn btn-danger" style={{ padding: '5px 8px', fontSize: 12 }} onClick={() => quitarLinea(l.key)}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="btn btn-outline" style={{ marginBottom: 14 }} onClick={agregarLinea}>+ Agregar línea</button>
        {conValores && (
          <div className="hint" style={{ marginBottom: 10 }}>Si cargás costo unitario, se recalcula el costo promedio ponderado. Si lo dejás vacío, el costo promedio no cambia.</div>
        )}

        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Registrar ingreso'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EntradaDetalleModal({ entrada, onClose }) {
  const conValores = !!CONFIG.controlValores;
  return (
    <Modal title={`Ingreso ${entrada.codigo || ''} - ${entrada.depositoNombre}`} onClose={onClose} wide>
      <div className="filters-row" style={{ marginBottom: 14 }}>
        <div><strong>{L.s('deposito')}:</strong> {entrada.depositoNombre}</div>
        <div><strong>Fecha:</strong> {entrada.fecha}</div>
        <div><strong>Origen:</strong> {entrada.origen || '-'}</div>
        {entrada.referencia && <div><strong>Documento:</strong> {entrada.referencia}</div>}
      </div>
      {entrada.motivo && <div style={{ marginBottom: 14, fontSize: 13.5 }}><strong>Observación:</strong> {entrada.motivo}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{L.s('insumo')}</th><th>Cantidad</th>{conValores && <th>Costo unitario</th>}</tr></thead>
          <tbody>
            {(entrada.detalle || []).map((d, idx) => (
              <tr key={idx}>
                <td>{d.insumoNombre}</td>
                <td className="qty">{d.cantidad}</td>
                {conValores && <td className="qty">{d.precioUnitario != null ? formatMoneda(d.precioUnitario) : '-'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="modal-actions">
        <BotonComprobante tipo="ingreso" cabecera={entrada} etiqueta="Imprimir comprobante" estilo={{ padding: '8px 14px', fontSize: 13 }} />
        <button className="btn btn-primary" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

function EntradasRegistradasTabla({ usuario }) {
  const [entradas, setEntradas] = useState([]);
  const [verEntrada, setVerEntrada] = useState(null);

  useEffect(() => {
    const unsub = db.collection('entradas').orderBy('fechaRegistro', 'desc').limit(100)
      .onSnapshot((snap) => setEntradas(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  const visibles = entradas.filter((e) => puedeVerDeposito(usuario, e.depositoId));

  return (
    <div className="table-wrap">
      {visibles.length === 0 ? <EmptyState text="No hay ingresos registrados todavía." /> : (
        <table>
          <thead><tr><th>Código</th><th>Fecha</th><th>{L.s('deposito')}</th><th>Origen</th><th>Documento</th><th>Ítems</th><th>Observación</th><th>Registrado por</th><th></th></tr></thead>
          <tbody>
            {visibles.map((e) => (
              <tr key={e.id}>
                <td className="qty" style={{ fontSize: 12 }}>{e.codigo || '-'}</td>
                <td className="nowrap">{e.fecha}</td>
                <td>{e.depositoNombre}</td>
                <td>{e.origen || '-'}</td>
                <td>{e.referencia || '-'}</td>
                <td className="qty">{(e.detalle || []).length}</td>
                <td>{e.motivo || '-'}</td>
                <td>{e.usuarioNombre}</td>
                <td className="acciones">
                  <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setVerEntrada(e)}>Ver</button>
                  <BotonComprobante tipo="ingreso" cabecera={e} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {verEntrada && <EntradaDetalleModal entrada={verEntrada} onClose={() => setVerEntrada(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Préstamos y devoluciones
//
// Un préstamo SACA stock del depósito (movimiento tipo "salida", operacionTipo
// "prestamo") y queda abierto hasta que se devuelve todo. Cada devolución
// (total o parcial) VUELVE a entrar al mismo depósito (tipo "entrada",
// operacionTipo "devolucion") y descuenta lo pendiente.
//
//   prestamos/{id}     cabecera: código PRE-xxxxx, depósito, sector, fechas,
//                      días, motivo, entregado a, detalle [{ cantidad, devuelto }],
//                      estado (pendiente | parcial | devuelto), abierto (bool)
//   devoluciones/{id}  cabecera: código DEV-xxxxx, préstamo, fecha, devuelto
//                      por, detalle [{ cantidad }]
//
// Los préstamos NO cuentan en "Salidas por sector" (no es consumo).
// Sus movimientos no se pueden anular sueltos: se corrigen con una devolución.
// ---------------------------------------------------------------------------

function sumarDias(fechaISO, dias) {
  const [a, m, d] = fechaISO.split('-').map(Number);
  const f = new Date(a, m - 1, d + Number(dias || 0));
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

function diasEntre(desdeISO, hastaISO) {
  const [a1, m1, d1] = desdeISO.split('-').map(Number);
  const [a2, m2, d2] = hastaISO.split('-').map(Number);
  return Math.round((new Date(a2, m2 - 1, d2) - new Date(a1, m1 - 1, d1)) / 86400000);
}

function fechaCorta(iso) {
  if (!iso) return '-';
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function pendienteLinea(l) {
  return Math.max(0, Number((Number(l.cantidad) - Number(l.devuelto || 0)).toFixed(4)));
}

// Situación de un préstamo HOY: devuelto | vencido | por_vencer | vigente
function situacionPrestamo(p) {
  if (!p.abierto) return { clave: 'devuelto', etiqueta: 'Devuelto', clase: '' };
  const hoy = hoyISO();
  const restantes = diasEntre(hoy, p.fechaVencimiento);
  if (restantes < 0) return { clave: 'vencido', etiqueta: `Vencido hace ${-restantes} día${restantes === -1 ? '' : 's'}`, clase: 'low', diasAtraso: -restantes };
  if (restantes <= (Number(CONFIG.prestamos.avisarDiasAntes) || 0)) {
    return { clave: 'por_vencer', etiqueta: restantes === 0 ? 'Vence hoy' : `Vence en ${restantes} día${restantes === 1 ? '' : 's'}`, clase: 'mid' };
  }
  return { clave: 'vigente', etiqueta: p.estado === 'parcial' ? 'Devuelto parcial' : 'Pendiente', clase: '' };
}

function resumenCantidades(p) {
  const total = (p.detalle || []).reduce((s, l) => s + Number(l.cantidad), 0);
  const devuelto = (p.detalle || []).reduce((s, l) => s + Number(l.devuelto || 0), 0);
  return { total, devuelto, pendiente: Number((total - devuelto).toFixed(4)) };
}

function PrestamoForm({ usuario, insumos, depositos, sectores, stock, onClose }) {
  const depositosOperables = depositos.filter((d) => puedeOperarDeposito(usuario, d.id));
  const conSectores = moduloActivo('sectores');
  const [cabecera, setCabecera] = useState({
    depositoId: depositosOperables[0]?.id || '', sectorId: '', fecha: hoyISO(),
    dias: String(CONFIG.prestamos.diasPorDefecto || 7), motivo: '', entregadoA: '',
  });
  const [lineas, setLineas] = useState([{ key: nuevaClave(), insumoTexto: '', cantidad: '' }]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const vence = cabecera.fecha && Number(cabecera.dias) >= 0 ? sumarDias(cabecera.fecha, cabecera.dias) : '';

  function actualizarLinea(key, campo, valor) {
    setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, [campo]: valor } : l)));
  }
  function insumoPorNombre(texto) {
    const t = texto.trim().toLowerCase();
    return insumos.find((i) => i.nombre.trim().toLowerCase() === t);
  }
  function stockDisponible(insumo) {
    const s = stock[stockDocId(insumo.id, cabecera.depositoId)];
    return s ? s.cantidad : 0;
  }

  async function guardar(e) {
    e.preventDefault();
    setError('');
    const deposito = depositos.find((d) => d.id === cabecera.depositoId);
    const sector = sectores.find((s) => s.id === cabecera.sectorId) || null;
    if (!deposito) { setError(`Elegí de qué ${L.sl('deposito')} sale.`); return; }
    if (conSectores && !sector) { setError(`Elegí a qué ${L.sl('sector')} va.`); return; }
    if (CONFIG.prestamos.personaObligatoria && !cabecera.entregadoA.trim()) { setError('Indicá a quién se le entrega.'); return; }
    if (!(Number(cabecera.dias) >= 1)) { setError('La cantidad de días de préstamo tiene que ser 1 o más.'); return; }

    const validas = lineas.filter((l) => l.insumoTexto.trim() && Number(l.cantidad) > 0);
    if (validas.length === 0) { setError(`Agregá al menos ${L.un('insumo')} con cantidad.`); return; }
    const sinMatch = validas.find((l) => !insumoPorNombre(l.insumoTexto));
    if (sinMatch) { setError(`"${sinMatch.insumoTexto}" no existe en el catálogo. Elegí una opción de la lista.`); return; }
    // Agrupa por artículo para validar stock aunque lo hayan cargado en dos líneas
    const porArticulo = {};
    validas.forEach((l) => {
      const ins = insumoPorNombre(l.insumoTexto);
      porArticulo[ins.id] = porArticulo[ins.id] || { insumo: ins, cantidad: 0 };
      porArticulo[ins.id].cantidad += Number(l.cantidad);
    });
    if (!CONFIG.movimientos.permitirStockNegativo) {
      const falta = Object.values(porArticulo).find((x) => x.cantidad > stockDisponible(x.insumo));
      if (falta) {
        setError(`No hay stock suficiente de "${falta.insumo.nombre}" en ${deposito.nombre} (hay ${stockDisponible(falta.insumo)}).`);
        return;
      }
    }

    setGuardando(true);
    try {
      const codigo = await siguienteCodigoOperacion('prestamo');
      const prestamoRef = db.collection('prestamos').doc();
      const detalle = Object.values(porArticulo).map(({ insumo, cantidad }) => (
        { insumoId: insumo.id, insumoNombre: insumo.nombre, unidad: insumo.unidadMedida || '', cantidad, devuelto: 0 }
      ));
      // El préstamo se guarda ANTES de mover stock: si la base no lo permite
      // (reglas sin publicar, permisos), falla acá y el stock queda intacto.
      await prestamoRef.set({
        codigo,
        depositoId: deposito.id, depositoNombre: deposito.nombre,
        sectorId: sector ? sector.id : null, sectorNombre: sector ? sector.nombre : null,
        fechaPrestamo: cabecera.fecha, dias: Number(cabecera.dias), fechaVencimiento: vence,
        motivo: cabecera.motivo.trim(), entregadoA: cabecera.entregadoA.trim(),
        detalle, estado: 'pendiente', abierto: true,
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fechaRegistro: firebase.firestore.FieldValue.serverTimestamp(),
      });
      for (const { insumo, cantidad } of Object.values(porArticulo)) {
        await registrarMovimiento({
          insumo, deposito, tipo: 'salida', cantidad, usuario, sector,
          motivo: `Préstamo ${codigo}${cabecera.motivo ? ' - ' + cabecera.motivo : ''}`,
          solicitante: cabecera.entregadoA.trim(),
          esAjuste: true, // no es consumo: no genera gasto ni exige sector
          operacionTipo: 'prestamo', operacionCodigo: codigo, prestamoId: prestamoRef.id,
        });
      }
      onClose(codigo);
    } catch (err) {
      setError(textoError(err, 'No se pudo registrar el préstamo.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title="Registrar préstamo" onClose={() => onClose()} wide>
      <form onSubmit={guardar}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>Sale de ({L.sl('deposito')})</label>
            <select required value={cabecera.depositoId} onChange={(e) => setCabecera({ ...cabecera, depositoId: e.target.value })}>
              <option value="">Seleccioná {L.un('deposito')}</option>
              {depositosOperables.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </div>
          {conSectores && (
            <div className="field" style={{ flex: 1 }}>
              <label>Va a ({L.sl('sector')})</label>
              <select required value={cabecera.sectorId} onChange={(e) => setCabecera({ ...cabecera, sectorId: e.target.value })}>
                <option value="">Seleccioná {L.un('sector')}</option>
                {sectores.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            </div>
          )}
          <div className="field" style={{ flex: 1 }}>
            <label>Entregado a{CONFIG.prestamos.personaObligatoria ? '' : ' (opcional)'}</label>
            <input required={!!CONFIG.prestamos.personaObligatoria} value={cabecera.entregadoA} onChange={(e) => setCabecera({ ...cabecera, entregadoA: e.target.value })} placeholder="Nombre de quien recibe" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>Fecha de préstamo</label>
            <input type="date" required value={cabecera.fecha} onChange={(e) => setCabecera({ ...cabecera, fecha: e.target.value })} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>Días de préstamo</label>
            <input type="number" min="1" step="1" required value={cabecera.dias} onChange={(e) => setCabecera({ ...cabecera, dias: e.target.value })} />
            {vence && <div className="hint">Vence el {fechaCorta(vence)}</div>}
          </div>
          <div className="field" style={{ flex: 2 }}>
            <label>Motivo</label>
            <input value={cabecera.motivo} onChange={(e) => setCabecera({ ...cabecera, motivo: e.target.value })} placeholder="Ej: evento, reparación, uso temporal" />
          </div>
        </div>

        <label style={{ fontSize: 12.5, fontWeight: 500, display: 'block', marginBottom: 6 }}>{L.p('insumo')} prestad{L.o('insumo')}s</label>
        <datalist id="lista-articulos-prestamo">
          {insumos.map((i) => <option key={i.id} value={i.nombre} />)}
        </datalist>
        <table className="detalle-table">
          <thead><tr><th className="col-item">Ítem</th><th>Descripción</th><th className="col-cantidad">Cantidad</th><th className="col-quitar"></th></tr></thead>
          <tbody>
            {lineas.map((l, idx) => {
              const ins = insumoPorNombre(l.insumoTexto);
              return (
                <tr key={l.key}>
                  <td className="col-item">{idx + 1}</td>
                  <td>
                    <input list="lista-articulos-prestamo" placeholder={`Escribí para buscar ${L.un('insumo')}`} value={l.insumoTexto} onChange={(e) => actualizarLinea(l.key, 'insumoTexto', e.target.value)} />
                    {l.insumoTexto.trim() && !ins && <div className="hint" style={{ color: 'var(--danger)' }}>No existe en el catálogo.</div>}
                    {ins && (
                      <div className="hint" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                        <MiniaturaArticulo insumo={ins} tamano={28} /> Disponible: {stockDisponible(ins)} {ins.unidadMedida}
                      </div>
                    )}
                  </td>
                  <td className="col-cantidad"><input type="number" min="0.01" step="0.01" value={l.cantidad} onChange={(e) => actualizarLinea(l.key, 'cantidad', e.target.value)} /></td>
                  <td className="col-quitar">
                    <button type="button" className="btn btn-danger" style={{ padding: '5px 8px', fontSize: 12 }} onClick={() => setLineas((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="btn btn-outline" style={{ marginBottom: 14 }} onClick={() => setLineas((ls) => [...ls, { key: nuevaClave(), insumoTexto: '', cantidad: '' }])}>+ Agregar línea</button>

        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={() => onClose()}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Registrar préstamo'}</button>
        </div>
      </form>
    </Modal>
  );
}

function DevolucionForm({ usuario, prestamosAbiertos, depositos, prestamoInicial, onClose }) {
  const elegibles = prestamosAbiertos.filter((p) => puedeOperarDeposito(usuario, p.depositoId));
  const [prestamoId, setPrestamoId] = useState(prestamoInicial ? prestamoInicial.id : '');
  const [cantidades, setCantidades] = useState({});
  const [cabecera, setCabecera] = useState({ fecha: hoyISO(), devueltoPor: '', observacion: '' });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const prestamo = elegibles.find((p) => p.id === prestamoId) || (prestamoInicial && prestamoInicial.id === prestamoId ? prestamoInicial : null);

  useEffect(() => {
    setCantidades({});
    if (prestamo && !cabecera.devueltoPor) setCabecera((c) => ({ ...c, devueltoPor: prestamo.entregadoA || '' }));
  }, [prestamoId]);

  function devolverTodo() {
    const todo = {};
    (prestamo.detalle || []).forEach((l, i) => { if (pendienteLinea(l) > 0) todo[i] = String(pendienteLinea(l)); });
    setCantidades(todo);
  }

  async function guardar(e) {
    e.preventDefault();
    setError('');
    if (!prestamo) { setError('Elegí el préstamo que se devuelve.'); return; }
    const lineas = (prestamo.detalle || [])
      .map((l, i) => ({ l, i, cantidad: Number(cantidades[i] || 0) }))
      .filter((x) => x.cantidad > 0);
    if (lineas.length === 0) { setError('Cargá la cantidad devuelta en al menos una línea.'); return; }
    const excedida = lineas.find((x) => x.cantidad > pendienteLinea(x.l) + 1e-9);
    if (excedida) { setError(`En "${excedida.l.insumoNombre}" se devuelve más de lo pendiente (${pendienteLinea(excedida.l)}).`); return; }
    const deposito = depositos.find((d) => d.id === prestamo.depositoId) || { id: prestamo.depositoId, nombre: prestamo.depositoNombre };

    setGuardando(true);
    try {
      // Se relee el préstamo por si otra persona registró una devolución recién
      const fresco = (await db.collection('prestamos').doc(prestamo.id).get()).data();
      const detalleFresco = fresco.detalle.map((l) => ({ ...l }));
      for (const x of lineas) {
        if (x.cantidad > pendienteLinea(detalleFresco[x.i]) + 1e-9) {
          throw new Error(`Mientras tanto se registró otra devolución de "${x.l.insumoNombre}". Cerrá y volvé a intentar.`);
        }
      }

      const codigo = await siguienteCodigoOperacion('devolucion');
      const devolucionRef = db.collection('devoluciones').doc();
      const detalle = [];
      for (const x of lineas) {
        detalleFresco[x.i].devuelto = Number((Number(detalleFresco[x.i].devuelto || 0) + x.cantidad).toFixed(4));
        detalle.push({ insumoId: x.l.insumoId, insumoNombre: x.l.insumoNombre, unidad: x.l.unidad || '', cantidad: x.cantidad });
      }
      const completo = detalleFresco.every((l) => pendienteLinea(l) === 0);

      // Primero los documentos (si la base no lo permite, falla acá sin tocar stock)
      await devolucionRef.set({
        codigo, prestamoId: prestamo.id, prestamoCodigo: prestamo.codigo,
        depositoId: prestamo.depositoId, depositoNombre: prestamo.depositoNombre,
        sectorNombre: prestamo.sectorNombre || null,
        fecha: cabecera.fecha, devueltoPor: cabecera.devueltoPor.trim(), observacion: cabecera.observacion.trim(),
        detalle, completa: completo,
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fechaRegistro: firebase.firestore.FieldValue.serverTimestamp(),
      });
      await db.collection('prestamos').doc(prestamo.id).update({
        detalle: detalleFresco,
        estado: completo ? 'devuelto' : 'parcial',
        abierto: !completo,
        fechaUltimaDevolucion: cabecera.fecha,
      });

      // Después el stock vuelve al depósito
      for (const x of lineas) {
        await registrarMovimiento({
          insumo: { id: x.l.insumoId, nombre: x.l.insumoNombre }, deposito,
          tipo: 'entrada', cantidad: x.cantidad, usuario, esAjuste: true,
          motivo: `Devolución ${codigo} del préstamo ${prestamo.codigo}`,
          origen: cabecera.devueltoPor.trim() || prestamo.entregadoA || '',
          referencia: prestamo.codigo,
          sector: prestamo.sectorId ? { id: prestamo.sectorId, nombre: prestamo.sectorNombre } : null,
          operacionTipo: 'devolucion', operacionCodigo: codigo, prestamoId: prestamo.id, devolucionId: devolucionRef.id,
        });
      }
      onClose(codigo);
    } catch (err) {
      setError(textoError(err, 'No se pudo registrar la devolución.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title="Registrar devolución" onClose={() => onClose()} wide>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Préstamo</label>
          {elegibles.length === 0 && !prestamoInicial ? (
            <div className="hint">No hay préstamos pendientes de devolución.</div>
          ) : (
            <select required value={prestamoId} onChange={(e) => setPrestamoId(e.target.value)}>
              <option value="">Seleccioná el préstamo</option>
              {elegibles
                .slice()
                .sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo} — {p.entregadoA || '-'}{p.sectorNombre ? ` (${p.sectorNombre})` : ''} — {situacionPrestamo(p).etiqueta}
                  </option>
                ))}
            </select>
          )}
        </div>

        {prestamo && (
          <React.Fragment>
            <div className="filters-row" style={{ marginBottom: 10, fontSize: 13 }}>
              <div><strong>{L.s('deposito')}:</strong> {prestamo.depositoNombre}</div>
              {prestamo.sectorNombre && <div><strong>{L.s('sector')}:</strong> {prestamo.sectorNombre}</div>}
              <div><strong>Prestado:</strong> {fechaCorta(prestamo.fechaPrestamo)}</div>
              <div><strong>Vence:</strong> {fechaCorta(prestamo.fechaVencimiento)}</div>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <div className="field" style={{ flex: 1 }}>
                <label>Fecha de devolución</label>
                <input type="date" required value={cabecera.fecha} onChange={(e) => setCabecera({ ...cabecera, fecha: e.target.value })} />
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Devuelto por</label>
                <input value={cabecera.devueltoPor} onChange={(e) => setCabecera({ ...cabecera, devueltoPor: e.target.value })} placeholder="Nombre de quien devuelve" />
              </div>
              <div className="field" style={{ flex: 2 }}>
                <label>Observación (opcional)</label>
                <input value={cabecera.observacion} onChange={(e) => setCabecera({ ...cabecera, observacion: e.target.value })} placeholder="Ej: falta 1 unidad, viene con daño" />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ fontSize: 12.5, fontWeight: 500 }}>¿Qué se devuelve? (podés devolver solo una parte)</label>
              <button type="button" className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12 }} onClick={devolverTodo}>Devolver todo lo pendiente</button>
            </div>
            <table className="detalle-table">
              <thead><tr><th>{L.s('insumo')}</th><th className="col-cantidad">Prestado</th><th className="col-cantidad">Ya devuelto</th><th className="col-cantidad">Pendiente</th><th className="col-cantidad">Devuelve ahora</th></tr></thead>
              <tbody>
                {(prestamo.detalle || []).map((l, i) => (
                  <tr key={i} style={pendienteLinea(l) === 0 ? { opacity: 0.5 } : undefined}>
                    <td>{l.insumoNombre}</td>
                    <td className="col-cantidad qty">{l.cantidad} {l.unidad}</td>
                    <td className="col-cantidad qty">{l.devuelto || 0}</td>
                    <td className="col-cantidad qty"><strong>{pendienteLinea(l)}</strong></td>
                    <td className="col-cantidad">
                      {pendienteLinea(l) > 0 ? (
                        <input type="number" min="0" max={pendienteLinea(l)} step="0.01" value={cantidades[i] || ''} onChange={(e) => setCantidades({ ...cantidades, [i]: e.target.value })} />
                      ) : <span className="hint">Completo</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </React.Fragment>
        )}

        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={() => onClose()}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando || !prestamo}>{guardando ? 'Guardando...' : 'Registrar devolución'}</button>
        </div>
      </form>
    </Modal>
  );
}

function PrestamoDetalleModal({ prestamo, usuario, onDevolver, onClose }) {
  const [devoluciones, setDevoluciones] = useState([]);
  useEffect(() => {
    const unsub = db.collection('devoluciones').where('prestamoId', '==', prestamo.id)
      .onSnapshot((snap) => setDevoluciones(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.codigo || '').localeCompare(b.codigo || ''))));
    return unsub;
  }, [prestamo.id]);
  const sit = situacionPrestamo(prestamo);
  const puedeDevolver = prestamo.abierto && tienePermiso(usuario.rol, 'registrarMovimiento') && puedeOperarDeposito(usuario, prestamo.depositoId);

  return (
    <Modal title={`Préstamo ${prestamo.codigo}`} onClose={onClose} wide>
      <div style={{ marginBottom: 12 }}><span className={`bin-tag ${sit.clase}`}>{sit.etiqueta}</span></div>
      <div className="filters-row" style={{ marginBottom: 10, fontSize: 13 }}>
        <div><strong>Sale de:</strong> {prestamo.depositoNombre}</div>
        {prestamo.sectorNombre && <div><strong>Va a:</strong> {prestamo.sectorNombre}</div>}
        <div><strong>Entregado a:</strong> {prestamo.entregadoA || '-'}</div>
      </div>
      <div className="filters-row" style={{ marginBottom: 10, fontSize: 13 }}>
        <div><strong>Fecha:</strong> {fechaCorta(prestamo.fechaPrestamo)}</div>
        <div><strong>Días:</strong> {prestamo.dias}</div>
        <div><strong>Vence:</strong> {fechaCorta(prestamo.fechaVencimiento)}</div>
        <div><strong>Registró:</strong> {prestamo.usuarioNombre}</div>
      </div>
      {prestamo.motivo && <div style={{ marginBottom: 12, fontSize: 13.5 }}><strong>Motivo:</strong> {prestamo.motivo}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{L.s('insumo')}</th><th>Prestado</th><th>Devuelto</th><th>Pendiente</th></tr></thead>
          <tbody>
            {(prestamo.detalle || []).map((l, i) => (
              <tr key={i}>
                <td>{l.insumoNombre}</td>
                <td className="qty">{l.cantidad} {l.unidad}</td>
                <td className="qty">{l.devuelto || 0}</td>
                <td className="qty"><span className={`bin-tag ${pendienteLinea(l) > 0 ? 'mid' : ''}`}>{pendienteLinea(l)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 style={{ fontSize: 13.5, margin: '16px 0 8px' }}>Devoluciones</h3>
      {devoluciones.length === 0 ? <div className="hint">Todavía no se devolvió nada.</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Código</th><th>Fecha</th><th>Devuelto por</th><th>Detalle</th><th>Observación</th><th></th></tr></thead>
            <tbody>
              {devoluciones.map((d) => (
                <tr key={d.id}>
                  <td className="qty" style={{ fontSize: 12 }}>{d.codigo}</td>
                  <td className="nowrap">{fechaCorta(d.fecha)}</td>
                  <td>{d.devueltoPor || '-'}</td>
                  <td style={{ fontSize: 12.5 }}>{(d.detalle || []).map((x) => `${x.cantidad} ${x.insumoNombre}`).join(', ')}</td>
                  <td style={{ fontSize: 12.5 }}>{d.observacion || '-'}</td>
                  <td><BotonComprobante tipo="devolucion" cabecera={d} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="modal-actions">
        <button className="btn btn-outline" onClick={onClose}>Cerrar</button>
        <BotonComprobante tipo="prestamo" cabecera={prestamo} etiqueta="Imprimir comprobante" estilo={{ padding: '8px 14px', fontSize: 13 }} />
        {puedeDevolver && <button className="btn btn-primary" onClick={() => onDevolver(prestamo)}>Registrar devolución</button>}
      </div>
    </Modal>
  );
}

function PrestamosTabla({ usuario, onDevolver }) {
  const [prestamos, setPrestamos] = useState([]);
  const [filtro, setFiltro] = useState('abiertos');
  const [busqueda, setBusqueda] = useState('');
  const [ver, setVer] = useState(null);

  useEffect(() => {
    const unsub = db.collection('prestamos').orderBy('fechaRegistro', 'desc').limit(300)
      .onSnapshot((snap) => setPrestamos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  // Mantiene el modal abierto actualizado si llega una devolución
  const verActual = ver ? prestamos.find((p) => p.id === ver.id) || ver : null;

  const visibles = prestamos
    .filter((p) => puedeVerDeposito(usuario, p.depositoId))
    .filter((p) => {
      const sit = situacionPrestamo(p).clave;
      if (filtro === 'abiertos') return p.abierto;
      if (filtro === 'vencidos') return sit === 'vencido';
      if (filtro === 'devueltos') return !p.abierto;
      return true;
    })
    .filter((p) => {
      if (!busqueda) return true;
      const t = busqueda.toLowerCase();
      return [p.codigo, p.entregadoA, p.sectorNombre, p.motivo, ...(p.detalle || []).map((l) => l.insumoNombre)]
        .some((v) => (v || '').toLowerCase().includes(t));
    });

  return (
    <div>
      <div className="filters-row">
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="abiertos">Pendientes de devolución</option>
          <option value="vencidos">Solo vencidos</option>
          <option value="devueltos">Devueltos</option>
          <option value="todos">Todos</option>
        </select>
        <input placeholder={`Buscar código, persona, ${L.sl('sector')} o ${L.sl('insumo')}...`} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      <div className="table-wrap">
        {visibles.length === 0 ? <EmptyState text="No hay préstamos para este filtro." /> : (
          <table>
            <thead><tr><th>Código</th><th>Fecha</th><th>Sale de</th><th>Va a</th><th>Entregado a</th><th>{L.p('insumo')}</th><th>Pendiente</th><th>Vence</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {visibles.map((p) => {
                const sit = situacionPrestamo(p);
                const r = resumenCantidades(p);
                return (
                  <tr key={p.id}>
                    <td className="qty" style={{ fontSize: 12 }}>{p.codigo}</td>
                    <td className="nowrap">{fechaCorta(p.fechaPrestamo)}</td>
                    <td>{p.depositoNombre}</td>
                    <td>{p.sectorNombre || '-'}</td>
                    <td>{p.entregadoA || '-'}</td>
                    <td style={{ fontSize: 12.5 }}>{(p.detalle || []).map((l) => `${l.cantidad} ${l.insumoNombre}`).join(', ')}</td>
                    <td className="qty">{r.pendiente} / {r.total}</td>
                    <td className="nowrap">{fechaCorta(p.fechaVencimiento)}</td>
                    <td><span className={`bin-tag ${sit.clase}`}>{sit.etiqueta}</span></td>
                    <td className="acciones">
                      <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setVer(p)}>Ver</button>
                      <BotonComprobante tipo="prestamo" cabecera={p} />
                      {p.abierto && tienePermiso(usuario.rol, 'registrarMovimiento') && puedeOperarDeposito(usuario, p.depositoId) && (
                        <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => onDevolver(p)}>Devolver</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {verActual && (
        <PrestamoDetalleModal
          prestamo={verActual} usuario={usuario}
          onDevolver={(p) => { setVer(null); onDevolver(p); }}
          onClose={() => setVer(null)}
        />
      )}
    </div>
  );
}

// Bloque del Panel general: préstamos vencidos y pendientes de devolución
function PanelPrestamos({ usuario, prestamosAbiertos, onIrAPrestamos }) {
  const visibles = prestamosAbiertos
    .filter((p) => puedeVerDeposito(usuario, p.depositoId))
    .map((p) => ({ p, sit: situacionPrestamo(p) }))
    .sort((a, b) => a.p.fechaVencimiento.localeCompare(b.p.fechaVencimiento));
  const vencidos = visibles.filter((x) => x.sit.clave === 'vencido');

  return (
    <div className="card" style={{ marginBottom: 22 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2 style={{ fontSize: 15, marginTop: 0 }}>
          Préstamos pendientes de devolución
          {vencidos.length > 0 && <span className="bin-tag low" style={{ marginLeft: 8, fontSize: 12 }}>{vencidos.length} vencido{vencidos.length === 1 ? '' : 's'}</span>}
        </h2>
        {onIrAPrestamos && visibles.length > 0 && <button className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12 }} onClick={onIrAPrestamos}>Ver todos</button>}
      </div>
      {visibles.length === 0 ? <EmptyState text="No hay préstamos pendientes." /> : (
        <div className="table-wrap" style={{ border: 'none' }}>
          <table>
            <thead><tr><th>Código</th><th>Entregado a</th><th>{L.s('sector')}</th><th>{L.p('insumo')} pendientes</th><th>Vence</th><th>Estado</th></tr></thead>
            <tbody>
              {visibles.map(({ p, sit }) => (
                <tr key={p.id}>
                  <td className="qty" style={{ fontSize: 12 }}>{p.codigo}</td>
                  <td>{p.entregadoA || '-'}</td>
                  <td>{p.sectorNombre || '-'}</td>
                  <td style={{ fontSize: 12.5 }}>
                    {(p.detalle || []).filter((l) => pendienteLinea(l) > 0).map((l) => `${pendienteLinea(l)} ${l.insumoNombre}`).join(', ')}
                  </td>
                  <td className="nowrap">{fechaCorta(p.fechaVencimiento)}</td>
                  <td><span className={`bin-tag ${sit.clase}`}>{sit.etiqueta}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Eliminar operaciones (solo Administrador)
//
// Borrar un movimiento no es solo quitar la fila: hay que devolver el stock a
// como estaba y limpiar lo relacionado. Por eso se elimina la OPERACIÓN
// completa (todas las líneas con el mismo código), junto con:
//   - su cabecera (salida, ingreso, compra, ajuste, préstamo, devolución),
//   - las anulaciones que se le hubieran hecho,
//   - si es un préstamo: también sus devoluciones;
//   - si es una devolución: se resta lo devuelto del préstamo (vuelve a quedar pendiente).
// El stock se revierte línea por línea (entrada → resta, salida → suma).
//
// Cada eliminación queda registrada en "eliminaciones" (quién, cuándo, por
// qué y copia de las líneas borradas), visible en la pestaña "Eliminados".
// Movimientos viejos sin código (anteriores a la v2.4) se eliminan de a uno.
// ---------------------------------------------------------------------------

async function docsDonde(coleccion, campo, valor) {
  const snap = await db.collection(coleccion).where(campo, '==', valor).get();
  return snap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
}

// Junta todo lo que se va a borrar a partir de un movimiento elegido.
async function armarEliminacion(m) {
  let movs = [];
  const cabeceras = []; // { coleccion, id, codigo }
  let prestamoAjustar = null; // { prestamo, devolucion } cuando se borra una devolución

  if (m.operacionCodigo) {
    movs = await docsDonde('movimientos', 'operacionCodigo', m.operacionCodigo);
  } else {
    movs = [{ ...m, ref: db.collection('movimientos').doc(m.id) }];
  }

  const tipo = m.operacionTipo;
  const coleccionCabecera = { salida: 'salidas', ingreso: 'entradas', compra: 'facturasCompra', ajuste: 'ajustesInventario', devolucion: 'devoluciones' }[tipo];
  if (coleccionCabecera && m.operacionCodigo) {
    (await docsDonde(coleccionCabecera, 'codigo', m.operacionCodigo)).forEach((c) => cabeceras.push({ coleccion: coleccionCabecera, id: c.id, codigo: c.codigo }));
  }

  if (tipo === 'prestamo' && m.prestamoId) {
    // Préstamo: se va todo lo del préstamo, incluidas sus devoluciones
    const delPrestamo = await docsDonde('movimientos', 'prestamoId', m.prestamoId);
    const ids = new Set(movs.map((x) => x.id));
    delPrestamo.forEach((x) => { if (!ids.has(x.id)) movs.push(x); });
    const prestamoSnap = await db.collection('prestamos').doc(m.prestamoId).get();
    if (prestamoSnap.exists) cabeceras.push({ coleccion: 'prestamos', id: m.prestamoId, codigo: prestamoSnap.data().codigo });
    (await docsDonde('devoluciones', 'prestamoId', m.prestamoId)).forEach((d) => cabeceras.push({ coleccion: 'devoluciones', id: d.id, codigo: d.codigo }));
  }

  if (tipo === 'devolucion' && m.prestamoId) {
    const prestamoSnap = await db.collection('prestamos').doc(m.prestamoId).get();
    if (prestamoSnap.exists) prestamoAjustar = { id: m.prestamoId, ...prestamoSnap.data() };
  }

  // Anulaciones hechas sobre estas líneas (si no, quedarían "anulando" algo que ya no existe)
  const idsMovs = new Set(movs.map((x) => x.id));
  for (const x of [...movs]) {
    const anul = await docsDonde('movimientos', 'movimientoOriginalId', x.id);
    anul.forEach((a) => { if (!idsMovs.has(a.id)) { movs.push(a); idsMovs.add(a.id); } });
  }

  // Efecto en el stock: lo inverso de cada línea
  const efecto = {}; // stockId -> { insumoId, depositoId, insumoNombre, depositoNombre, delta }
  movs.forEach((x) => {
    const id = stockDocId(x.insumoId, x.depositoId);
    efecto[id] = efecto[id] || { insumoId: x.insumoId, depositoId: x.depositoId, insumoNombre: x.insumoNombre, depositoNombre: x.depositoNombre, delta: 0 };
    efecto[id].delta += x.tipo === 'entrada' ? -Number(x.cantidad) : Number(x.cantidad);
  });
  Object.values(efecto).forEach((e) => { e.delta = Number(e.delta.toFixed(4)); });

  return { movs, cabeceras, prestamoAjustar, efecto };
}

async function ejecutarEliminacion(plan, m, motivo, usuario) {
  const { movs, cabeceras, prestamoAjustar, efecto } = plan;

  // 1. Stock + movimientos en una sola transacción (todo o nada)
  await db.runTransaction(async (tx) => {
    const lecturas = {};
    for (const stockId of Object.keys(efecto)) {
      lecturas[stockId] = await tx.get(db.collection('stock').doc(stockId));
    }
    for (const [stockId, e] of Object.entries(efecto)) {
      if (e.delta === 0) continue;
      const actual = lecturas[stockId].exists ? Number(lecturas[stockId].data().cantidad) || 0 : 0;
      const nueva = Number((actual + e.delta).toFixed(4));
      if (nueva < 0 && !CONFIG.movimientos.permitirStockNegativo) {
        throw new Error(`No se puede eliminar: "${e.insumoNombre}" en ${e.depositoNombre} quedaría en ${nueva} (hoy hay ${actual}; ya se usó parte de lo que entró).`);
      }
      tx.set(db.collection('stock').doc(stockId), {
        insumoId: e.insumoId, depositoId: e.depositoId, cantidad: nueva,
        ultimaActualizacion: firebase.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    movs.forEach((x) => tx.delete(db.collection('movimientos').doc(x.id)));
  });

  // 2. Si se borró una devolución, el préstamo vuelve a quedar pendiente por esa cantidad
  if (prestamoAjustar) {
    const detalle = (prestamoAjustar.detalle || []).map((l) => ({ ...l }));
    movs.filter((x) => x.operacionTipo === 'devolucion').forEach((x) => {
      const linea = detalle.find((l) => l.insumoId === x.insumoId);
      if (linea) linea.devuelto = Math.max(0, Number((Number(linea.devuelto || 0) - Number(x.cantidad)).toFixed(4)));
    });
    const algoDevuelto = detalle.some((l) => Number(l.devuelto || 0) > 0);
    await db.collection('prestamos').doc(prestamoAjustar.id).update({
      detalle, abierto: true, estado: algoDevuelto ? 'parcial' : 'pendiente',
      fechaUltimaDevolucion: prestamoAjustar.fechaUltimaDevolucion || null,
    });
  }

  // 3. Cabeceras
  for (const c of cabeceras) {
    await db.collection(c.coleccion).doc(c.id).delete();
  }

  // 4. Registro de auditoría
  await db.collection('eliminaciones').add({
    operacionCodigo: m.operacionCodigo || null,
    operacionTipo: m.operacionTipo || null,
    descripcion: m.operacionCodigo ? `${etiquetaOperacion(m)} ${m.operacionCodigo}` : `Movimiento N° ${m.numero || m.id}`,
    motivo,
    cabeceras: cabeceras.map((c) => `${c.coleccion}${c.codigo ? ' ' + c.codigo : ''}`),
    lineas: movs.map((x) => ({
      numero: x.numero || null, operacionCodigo: x.operacionCodigo || null, tipo: x.tipo,
      insumoNombre: x.insumoNombre, depositoNombre: x.depositoNombre, cantidad: x.cantidad,
      fecha: x.fecha && x.fecha.toDate ? x.fecha.toDate().toISOString() : null,
      usuarioNombre: x.usuarioNombre || '', motivo: x.motivo || '',
    })),
    stockRevertido: Object.values(efecto).filter((e) => e.delta !== 0).map((e) => ({ insumoNombre: e.insumoNombre, depositoNombre: e.depositoNombre, delta: e.delta })),
    usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
    fecha: firebase.firestore.FieldValue.serverTimestamp(),
  });
}

function EliminarOperacionModal({ movimiento, usuario, onClose }) {
  const [plan, setPlan] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [borrando, setBorrando] = useState(false);
  const titulo = movimiento.operacionCodigo ? `${etiquetaOperacion(movimiento)} ${movimiento.operacionCodigo}` : `movimiento N° ${movimiento.numero || ''}`;

  useEffect(() => {
    armarEliminacion(movimiento).then(setPlan).catch((err) => setError(textoError(err, 'No se pudo preparar la eliminación.')));
  }, [movimiento.id]);

  async function eliminar(e) {
    e.preventDefault();
    if (!motivo.trim()) { setError('Escribí el motivo de la eliminación (queda registrado).'); return; }
    setError('');
    setBorrando(true);
    try {
      await ejecutarEliminacion(plan, movimiento, motivo.trim(), usuario);
      onClose(true);
    } catch (err) {
      setError(textoError(err, 'No se pudo eliminar.'));
      setBorrando(false);
    }
  }

  const cambiosStock = plan ? Object.values(plan.efecto).filter((x) => x.delta !== 0) : [];

  return (
    <Modal title={`Eliminar ${titulo}`} onClose={() => onClose(false)} wide>
      <form onSubmit={eliminar}>
        {!plan && !error && <div className="hint">Revisando qué se va a borrar…</div>}
        {plan && (
          <React.Fragment>
            <div className="error-text" style={{ marginBottom: 12 }}>
              Esta acción no se puede deshacer. Se {plan.movs.length === 1 ? 'borra' : 'borran'} {plan.movs.length} movimiento{plan.movs.length === 1 ? '' : 's'}
              {plan.cabeceras.length > 0 ? ` y ${plan.cabeceras.map((c) => c.codigo || c.coleccion).join(', ')}` : ''}. El stock vuelve a como estaba.
            </div>
            {!movimiento.operacionCodigo && (
              <div className="hint" style={{ marginBottom: 10 }}>Es un movimiento anterior a los códigos de operación: se elimina solo esta línea (si pertenecía a una salida o ingreso, ese comprobante queda en su lista).</div>
            )}
            {plan.prestamoAjustar && (
              <div className="hint" style={{ marginBottom: 10 }}>El préstamo {plan.prestamoAjustar.codigo} vuelve a quedar pendiente por lo que se había devuelto en esta devolución.</div>
            )}
            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table>
                <thead><tr><th>N°</th><th>Operación</th><th>Tipo</th><th>{L.s('insumo')}</th><th>{L.s('deposito')}</th><th>Cantidad</th></tr></thead>
                <tbody>
                  {plan.movs.map((x) => (
                    <tr key={x.id}>
                      <td className="qty">{x.numero || '-'}</td>
                      <td className="qty" style={{ fontSize: 12 }}>{x.operacionCodigo || '-'}</td>
                      <td>{etiquetaOperacion(x)}</td>
                      <td>{x.insumoNombre}</td>
                      <td>{x.depositoNombre}</td>
                      <td className="qty">{x.cantidad}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {cambiosStock.length > 0 && (
              <div style={{ fontSize: 13, marginBottom: 12 }}>
                <strong>Stock que se corrige:</strong>{' '}
                {cambiosStock.map((x) => `${x.insumoNombre} (${x.depositoNombre}) ${x.delta > 0 ? '+' : ''}${x.delta}`).join(' · ')}
              </div>
            )}
            <div className="field">
              <label>Motivo de la eliminación</label>
              <input required autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: carga de prueba, cargado por error" />
            </div>
          </React.Fragment>
        )}
        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={() => onClose(false)}>Cancelar</button>
          <button className="btn btn-danger" disabled={!plan || borrando}>{borrando ? 'Eliminando...' : 'Eliminar definitivamente'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EliminacionesTabla() {
  const [items, setItems] = useState([]);
  const [ver, setVer] = useState(null);
  useEffect(() => {
    const unsub = db.collection('eliminaciones').orderBy('fecha', 'desc').limit(200)
      .onSnapshot((snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {});
    return unsub;
  }, []);
  return (
    <div className="table-wrap">
      {items.length === 0 ? <EmptyState text="No se eliminó ninguna operación." /> : (
        <table>
          <thead><tr><th>Fecha</th><th>Operación</th><th>Líneas</th><th>Motivo</th><th>Eliminado por</th><th></th></tr></thead>
          <tbody>
            {items.map((x) => (
              <tr key={x.id}>
                <td className="nowrap">{formatFecha(x.fecha)}</td>
                <td>{x.descripcion}</td>
                <td className="qty">{(x.lineas || []).length}</td>
                <td>{x.motivo}</td>
                <td>{x.usuarioNombre}</td>
                <td><button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setVer(x)}>Ver</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {ver && (
        <Modal title={`Eliminado: ${ver.descripcion}`} onClose={() => setVer(null)} wide>
          <div style={{ fontSize: 13, marginBottom: 10 }}><strong>Motivo:</strong> {ver.motivo} · <strong>Por:</strong> {ver.usuarioNombre} · {formatFecha(ver.fecha)}</div>
          {(ver.cabeceras || []).length > 0 && <div className="hint" style={{ marginBottom: 10 }}>También se borró: {ver.cabeceras.join(', ')}</div>}
          <div className="table-wrap">
            <table>
              <thead><tr><th>N°</th><th>Operación</th><th>Tipo</th><th>{L.s('insumo')}</th><th>{L.s('deposito')}</th><th>Cantidad</th><th>Registrado por</th><th>Motivo original</th></tr></thead>
              <tbody>
                {(ver.lineas || []).map((l, i) => (
                  <tr key={i}>
                    <td className="qty">{l.numero || '-'}</td><td className="qty" style={{ fontSize: 12 }}>{l.operacionCodigo || '-'}</td>
                    <td>{l.tipo}</td><td>{l.insumoNombre}</td><td>{l.depositoNombre}</td><td className="qty">{l.cantidad}</td>
                    <td>{l.usuarioNombre}</td><td>{l.motivo || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(ver.stockRevertido || []).length > 0 && (
            <div style={{ fontSize: 13, marginTop: 10 }}><strong>Stock corregido:</strong> {ver.stockRevertido.map((x) => `${x.insumoNombre} (${x.depositoNombre}) ${x.delta > 0 ? '+' : ''}${x.delta}`).join(' · ')}</div>
          )}
          <div className="modal-actions"><button className="btn btn-primary" onClick={() => setVer(null)}>Cerrar</button></div>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Comprobantes A4 de todas las operaciones
//
// Un solo formato para todos: logo + empresa, título y CÓDIGO bien visible,
// bloque de datos, tabla de artículos, observación, firmas y pie con quién lo
// registró y cuándo se imprimió. Todo en el navegador (jsPDF, tamaño A4).
//
//   imprimirComprobante(tipo, cabecera)          → cuando ya tenés el documento
//   imprimirComprobantePorCodigo(tipo, codigo)   → busca el documento por código
//
// tipo: salida | ingreso | prestamo | devolucion | ajuste | compra | anulacion
// ---------------------------------------------------------------------------

// Nombre/logo de la empresa (lo actualiza App al leer "configuracion/empresa"),
// así los comprobantes se pueden imprimir desde cualquier pantalla.
let CONFIGURACION_EMPRESA = {};

const COLECCION_POR_OPERACION = {
  salida: 'salidas', ingreso: 'entradas', prestamo: 'prestamos', devolucion: 'devoluciones',
  ajuste: 'ajustesInventario', compra: 'facturasCompra', reposicion: 'solicitudesReposicion',
};

function fechaTexto(valor) {
  if (!valor) return '-';
  if (typeof valor === 'string') return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? fechaCorta(valor) : valor;
  return formatFecha(valor);
}

function cant(n, unidad) {
  const v = Number(n) || 0;
  const t = v.toLocaleString(CONFIG.regional.locale, { maximumFractionDigits: 3 });
  return unidad ? `${t} ${unidad}` : t;
}

// Arma y descarga el PDF con el formato común
function pdfComprobante({ titulo, codigo, datos, tabla, observacion, firmas, nota, pie, archivo }) {
  const doc = new jspdf.jsPDF({ format: 'a4', unit: 'mm' });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const conf = CONFIGURACION_EMPRESA || {};

  // Encabezado
  if (conf.logoBase64) {
    try { doc.addImage(conf.logoBase64, 'JPEG', 14, 10, 36, 18); } catch (e) { /* logo inválido */ }
  }
  const xNombre = conf.logoBase64 ? 54 : 14;
  doc.setFontSize(13);
  doc.setFont(undefined, 'bold');
  doc.text(conf.nombreEmpresa || CONFIG.empresa.nombre, xNombre, 17);
  doc.setFont(undefined, 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(CONFIG.empresa.tituloApp, xNombre, 23);
  doc.setTextColor(0);

  // Recuadro con el código (arriba a la derecha)
  if (codigo) {
    doc.setDrawColor(...colorPDF());
    doc.setLineWidth(0.6);
    doc.roundedRect(ancho - 66, 9, 52, 18, 2, 2);
    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text('CÓDIGO', ancho - 40, 14.5, { align: 'center' });
    doc.setTextColor(0);
    doc.setFontSize(15);
    doc.setFont(undefined, 'bold');
    doc.text(codigo, ancho - 40, 22.5, { align: 'center' });
    doc.setFont(undefined, 'normal');
  }

  // Título
  doc.setFillColor(...colorPDF());
  doc.rect(14, 32, ancho - 28, 9, 'F');
  doc.setTextColor(255);
  doc.setFontSize(12);
  doc.setFont(undefined, 'bold');
  doc.text(titulo.toUpperCase(), 17, 38);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(0);

  // Datos en dos columnas
  let y = 49;
  doc.setFontSize(9.5);
  const colX = [14, ancho / 2 + 2];
  const anchoCol = ancho / 2 - 18;
  const pares = (datos || []).filter(([, v]) => v !== undefined && v !== null && v !== '');
  for (let i = 0; i < pares.length; i += 2) {
    let altoFila = 0;
    [pares[i], pares[i + 1]].forEach((par, j) => {
      if (!par) return;
      const [etq, valor] = par;
      doc.setFont(undefined, 'bold');
      doc.text(`${etq}:`, colX[j], y);
      const anchoEtq = doc.getTextWidth(`${etq}:`) + 2; // medido en negrita, + espacio
      doc.setFont(undefined, 'normal');
      const lineas = doc.splitTextToSize(String(valor), anchoCol - anchoEtq);
      doc.text(lineas, colX[j] + anchoEtq, y);
      altoFila = Math.max(altoFila, lineas.length * 4.6);
    });
    y += Math.max(altoFila, 4.6) + 1.6;
  }

  // Tabla de artículos
  doc.autoTable({
    startY: y + 2,
    head: [tabla.head],
    body: tabla.body,
    foot: tabla.foot ? [tabla.foot] : undefined,
    styles: { fontSize: 9, cellPadding: 2.2 },
    headStyles: { fillColor: colorPDF() },
    footStyles: { fillColor: [240, 241, 245], textColor: 20, fontStyle: 'bold' },
    columnStyles: tabla.columnStyles || {},
    margin: { left: 14, right: 14 },
  });
  y = doc.lastAutoTable.finalY + 7;

  if (observacion) {
    doc.setFontSize(9.5);
    doc.setFont(undefined, 'bold');
    doc.text('Observación:', 14, y);
    doc.setFont(undefined, 'normal');
    const lineas = doc.splitTextToSize(observacion, ancho - 28);
    doc.text(lineas, 14, y + 5);
    y += 5 + lineas.length * 4.6;
  }
  if (nota) {
    doc.setFontSize(8.5);
    doc.setTextColor(110);
    const lineas = doc.splitTextToSize(nota, ancho - 28);
    doc.text(lineas, 14, y + 3);
    doc.setTextColor(0);
    y += 3 + lineas.length * 4.2;
  }

  // Firmas (si no entran, página nueva)
  if (firmas && firmas.length) {
    let yF = Math.max(y + 26, alto - 62);
    if (yF > alto - 30) { doc.addPage(); yF = 60; }
    const n = firmas.length;
    const anchoF = (ancho - 28 - (n - 1) * 12) / n;
    firmas.forEach((f, i) => {
      const x = 14 + i * (anchoF + 12);
      doc.setDrawColor(60);
      doc.setLineWidth(0.3);
      doc.line(x, yF, x + anchoF, yF);
      doc.setFontSize(9.5);
      doc.text(f.titulo, x + anchoF / 2, yF + 5, { align: 'center' });
      doc.setFontSize(8.5);
      doc.setTextColor(90);
      doc.text(f.nombre ? f.nombre : 'Aclaración: ______________________', x + anchoF / 2, yF + 10, { align: 'center' });
      doc.setTextColor(0);
    });
  }

  // Pie en todas las páginas
  const total = doc.internal.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setDrawColor(200);
    doc.line(14, alto - 14, ancho - 14, alto - 14);
    doc.setFontSize(7.5);
    doc.setTextColor(120);
    doc.text(`${pie || ''}  ·  Impreso el ${formatFechaHora()}`, 14, alto - 9.5);
    doc.text(`${codigo || ''}  ·  Página ${p} de ${total}`, ancho - 14, alto - 9.5, { align: 'right' });
    doc.setTextColor(0);
  }

  doc.save(`${archivo}.pdf`);
}

function pieRegistro(c) {
  const cuando = c.fechaRegistro || c.fecha;
  return `Registrado por ${c.usuarioNombre || '-'}${cuando && cuando.toDate ? ' el ' + formatFecha(cuando) : ''}`;
}

const COMPROBANTES = {
  salida: (c) => ({
    titulo: 'Comprobante de salida',
    datos: [
      ['Fecha', fechaTexto(c.fecha)], [L.s('deposito'), c.depositoNombre],
      [`${L.s('sector')} que recibe`, c.sectorNombre], ['Entregado a', c.solicitante],
      ['Motivo', c.motivo],
    ],
    tabla: {
      head: ['#', L.s('insumo'), 'Cantidad'],
      body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, cant(d.cantidad, d.unidad)]),
      columnStyles: { 0: { cellWidth: 10 }, 2: { halign: 'right', cellWidth: 35 } },
    },
    firmas: [{ titulo: 'Entregó (depósito)', nombre: c.usuarioNombre }, { titulo: 'Recibió', nombre: c.solicitante }],
  }),

  ingreso: (c) => ({
    titulo: 'Comprobante de ingreso',
    datos: [
      ['Fecha', fechaTexto(c.fecha)], [L.s('deposito'), c.depositoNombre],
      ['Origen', c.origen], ['Documento / remito', c.referencia],
    ],
    observacion: c.motivo && c.motivo !== 'Ingreso de stock' ? c.motivo : '',
    tabla: {
      head: ['#', L.s('insumo'), 'Cantidad', ...(CONFIG.controlValores ? ['Costo unit.'] : [])],
      body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, cant(d.cantidad, d.unidad),
        ...(CONFIG.controlValores ? [d.precioUnitario != null ? formatMoneda(d.precioUnitario) : '-'] : [])]),
      columnStyles: { 0: { cellWidth: 10 }, 2: { halign: 'right', cellWidth: 35 }, 3: { halign: 'right', cellWidth: 35 } },
    },
    firmas: [{ titulo: 'Entregó', nombre: c.origen }, { titulo: 'Recibió (depósito)', nombre: c.usuarioNombre }],
  }),

  prestamo: (c) => {
    const r = resumenCantidades(c);
    return {
      titulo: 'Comprobante de préstamo',
      datos: [
        ['Fecha de préstamo', fechaTexto(c.fechaPrestamo)], ['Sale de', c.depositoNombre],
        ['Días de préstamo', String(c.dias)], [`Va a (${L.sl('sector')})`, c.sectorNombre],
        ['Vence el', fechaTexto(c.fechaVencimiento)], ['Entregado a', c.entregadoA],
        ['Motivo', c.motivo], ['Estado', situacionPrestamo(c).etiqueta],
      ],
      tabla: {
        head: ['#', L.s('insumo'), 'Prestado', 'Devuelto', 'Pendiente'],
        body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, cant(d.cantidad, d.unidad), cant(d.devuelto || 0), cant(pendienteLinea(d))]),
        foot: ['', 'Total', cant(r.total), cant(r.devuelto), cant(r.pendiente)],
        columnStyles: { 0: { cellWidth: 10 }, 2: { halign: 'right', cellWidth: 30 }, 3: { halign: 'right', cellWidth: 26 }, 4: { halign: 'right', cellWidth: 26 } },
      },
      nota: `Quien recibe se compromete a devolver ${L.los('insumo')} detallad${L.o('insumo')}s en el mismo estado, a más tardar el ${fechaTexto(c.fechaVencimiento)}.`,
      firmas: [{ titulo: 'Entregó (depósito)', nombre: c.usuarioNombre }, { titulo: 'Recibió', nombre: c.entregadoA }],
    };
  },

  devolucion: (c, extra) => {
    const prestamo = extra && extra.prestamo;
    const pendientes = prestamo ? (prestamo.detalle || []).filter((l) => pendienteLinea(l) > 0) : [];
    return {
      titulo: `Comprobante de devolución${c.completa ? ' (total)' : ' (parcial)'}`,
      datos: [
        ['Fecha', fechaTexto(c.fecha)], ['Préstamo', c.prestamoCodigo],
        ['Vuelve a', c.depositoNombre], [L.s('sector'), c.sectorNombre],
        ['Devuelto por', c.devueltoPor], ['Prestado el', prestamo ? fechaTexto(prestamo.fechaPrestamo) : ''],
      ],
      observacion: c.observacion,
      tabla: {
        head: ['#', `${L.s('insumo')} devuelt${L.o('insumo')}`, 'Cantidad'],
        body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, cant(d.cantidad, d.unidad)]),
        columnStyles: { 0: { cellWidth: 10 }, 2: { halign: 'right', cellWidth: 35 } },
      },
      nota: c.completa
        ? `Con esta devolución el préstamo ${c.prestamoCodigo} queda COMPLETO.`
        : (pendientes.length
          ? `Queda pendiente del préstamo ${c.prestamoCodigo}: ${pendientes.map((l) => `${cant(pendienteLinea(l), l.unidad)} de ${l.insumoNombre}`).join('; ')}.`
          : `El préstamo ${c.prestamoCodigo} todavía tiene cantidades pendientes.`),
      firmas: [{ titulo: 'Devolvió', nombre: c.devueltoPor }, { titulo: 'Recibió (depósito)', nombre: c.usuarioNombre }],
    };
  },

  ajuste: (c) => ({
    titulo: c.tipo === 'conteo_completo' ? 'Ajuste de inventario (conteo)' : 'Ajuste de inventario',
    datos: [['Fecha', fechaTexto(c.fecha)], [L.s('deposito'), c.depositoNombre], ['Tipo', c.tipo === 'conteo_completo' ? 'Conteo completo' : 'Ajuste rápido']],
    tabla: {
      head: ['#', L.s('insumo'), 'Sistema', 'Contado', 'Diferencia'],
      body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, cant(d.stockSistema), cant(d.stockContado), `${d.diferencia > 0 ? '+' : ''}${cant(d.diferencia)}`]),
      columnStyles: { 0: { cellWidth: 10 }, 2: { halign: 'right', cellWidth: 26 }, 3: { halign: 'right', cellWidth: 26 }, 4: { halign: 'right', cellWidth: 26 } },
    },
    firmas: [{ titulo: 'Contó / registró', nombre: c.usuarioNombre }, { titulo: 'Autorizó', nombre: '' }],
  }),

  compra: (c) => ({
    titulo: 'Comprobante de compra',
    datos: [
      ['Fecha', fechaTexto(c.fecha)], [L.s('proveedor'), c.proveedorNombre],
      ['N° de factura', c.numeroFactura], ['Timbrado', c.timbrado], [L.s('deposito'), c.depositoNombre],
    ],
    tabla: {
      head: ['#', L.s('insumo'), 'Cantidad', 'Precio unit.', 'Subtotal'],
      body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, cant(d.cantidad), formatMoneda(d.precioUnitario), formatMoneda(d.subtotal)]),
      foot: ['', '', '', 'Total', formatMoneda(c.total)],
      columnStyles: { 0: { cellWidth: 10 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
    },
    firmas: [{ titulo: 'Recibió (depósito)', nombre: c.usuarioNombre }],
  }),

  reposicion: (c) => ({
    titulo: 'Solicitud de reposición',
    datos: [
      ['Fecha', fechaTexto(c.fecha)], [L.s('deposito'), (c.depositosNombres || []).join(', ')],
      ['Solicitado por', c.solicitante], ['Se solicita a', c.para],
      ['Estado', (ESTADOS_SOLICITUD[c.estado] || ESTADOS_SOLICITUD.pendiente).etiqueta], ['Ingreso', c.ingresoCodigo],
    ],
    observacion: c.observacion,
    tabla: {
      head: ['#', L.s('insumo'), 'Categoría', 'Stock', 'Mínimo', 'A reponer'],
      body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, d.categoriaNombre, cant(d.stockActual), cant(d.minimo), cant(d.cantidad, d.unidad)]),
      columnStyles: { 0: { cellWidth: 10 }, 3: { halign: 'right', cellWidth: 20 }, 4: { halign: 'right', cellWidth: 20 }, 5: { halign: 'right', cellWidth: 32, fontStyle: 'bold' } },
    },
    firmas: [{ titulo: 'Solicitó', nombre: c.solicitante }, { titulo: 'Autorizó', nombre: '' }],
  }),

  // Las anulaciones no tienen cabecera: se arman con sus movimientos
  anulacion: (c) => ({
    titulo: 'Comprobante de anulación',
    datos: [['Fecha', fechaTexto(c.fecha)], ['Anula', c.referencia || '-'], [L.s('deposito'), c.depositoNombre]],
    tabla: {
      head: ['#', L.s('insumo'), 'Movimiento', 'Cantidad'],
      body: (c.detalle || []).map((d, i) => [i + 1, d.insumoNombre, d.tipo === 'entrada' ? 'Vuelve al stock' : 'Sale del stock', cant(d.cantidad)]),
      columnStyles: { 0: { cellWidth: 10 }, 3: { halign: 'right', cellWidth: 30 } },
    },
    observacion: c.motivo,
    firmas: [{ titulo: 'Anuló', nombre: c.usuarioNombre }, { titulo: 'Autorizó', nombre: '' }],
  }),
};

async function imprimirComprobante(tipo, cabecera, extra) {
  const armar = COMPROBANTES[tipo];
  if (!armar) throw new Error('Esta operación no tiene comprobante.');
  let datosExtra = extra;
  if (tipo === 'devolucion' && !datosExtra && cabecera.prestamoId) {
    const snap = await db.collection('prestamos').doc(cabecera.prestamoId).get();
    datosExtra = { prestamo: snap.exists ? { id: snap.id, ...snap.data() } : null };
  }
  const def = armar(cabecera, datosExtra);
  const codigo = cabecera.codigo || '';
  pdfComprobante({
    ...def,
    codigo,
    pie: pieRegistro(cabecera),
    archivo: `${codigo || TIPOS_OPERACION[tipo] || 'Comprobante'}_${slugArchivo(def.titulo)}`,
  });
}

async function imprimirComprobantePorCodigo(tipo, codigo) {
  if (tipo === 'anulacion') {
    const movs = (await db.collection('movimientos').where('operacionCodigo', '==', codigo).get()).docs.map((d) => d.data());
    if (!movs.length) throw new Error(`No se encontró la operación ${codigo}.`);
    const m = movs[0];
    return imprimirComprobante('anulacion', {
      codigo, fecha: m.fecha, referencia: m.referencia, depositoNombre: m.depositoNombre, motivo: m.motivo,
      usuarioNombre: m.usuarioNombre, fechaRegistro: m.fecha,
      detalle: movs.map((x) => ({ insumoNombre: x.insumoNombre, tipo: x.tipo, cantidad: x.cantidad })),
    });
  }
  const coleccion = COLECCION_POR_OPERACION[tipo];
  if (!coleccion) throw new Error('Esta operación no tiene comprobante.');
  const snap = await db.collection(coleccion).where('codigo', '==', codigo).get();
  if (snap.empty) throw new Error(`No se encontró el comprobante de ${codigo}.`);
  const d = snap.docs[0];
  return imprimirComprobante(tipo, { id: d.id, ...d.data() });
}

// Botón chico reutilizable "PDF" para las listas
function BotonComprobante({ tipo, cabecera, codigo, etiqueta = 'PDF', estilo }) {
  const [ocupado, setOcupado] = useState(false);
  async function imprimir() {
    setOcupado(true);
    try {
      if (cabecera) await imprimirComprobante(tipo, cabecera);
      else await imprimirComprobantePorCodigo(tipo, codigo);
    } catch (err) {
      alert(textoError(err, 'No se pudo generar el comprobante.'));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <button type="button" className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12, ...(estilo || {}) }} disabled={ocupado} onClick={imprimir} title="Comprobante A4 para imprimir">
      {ocupado ? '…' : etiqueta}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Mi cuenta: datos del usuario y cambio de contraseña (cualquier rol)
// Firebase exige confirmar la contraseña actual antes de cambiarla
// (reauthenticateWithCredential) — así nadie la cambia en una sesión ajena abierta.
// ---------------------------------------------------------------------------

function mensajeErrorAuth(err) {
  const c = (err && err.code) || '';
  if (c.includes('wrong-password') || c.includes('invalid-credential') || c.includes('invalid-login-credentials')) return 'La contraseña actual no es correcta.';
  if (c.includes('weak-password')) return 'La contraseña nueva es muy débil: usá al menos 6 caracteres.';
  if (c.includes('too-many-requests')) return 'Demasiados intentos. Esperá unos minutos y volvé a probar.';
  if (c.includes('requires-recent-login')) return 'Por seguridad, cerrá sesión, volvé a entrar y probá de nuevo.';
  if (c.includes('network')) return 'Sin conexión. Revisá internet y volvé a intentar.';
  return (err && err.message) || 'No se pudo cambiar la contraseña.';
}

function CambiarContrasenaForm() {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setError('');
    setOk('');
    if (nueva.length < 6) { setError('La contraseña nueva tiene que tener al menos 6 caracteres.'); return; }
    if (nueva !== repetir) { setError('Las dos contraseñas nuevas no coinciden.'); return; }
    if (nueva === actual) { setError('La contraseña nueva tiene que ser distinta de la actual.'); return; }
    const user = auth.currentUser;
    if (!user) { setError('La sesión expiró. Volvé a iniciar sesión.'); return; }

    setGuardando(true);
    try {
      const credencial = firebase.auth.EmailAuthProvider.credential(user.email, actual);
      await user.reauthenticateWithCredential(credencial);
      await user.updatePassword(nueva);
      setActual('');
      setNueva('');
      setRepetir('');
      setOk('Listo: tu contraseña se cambió. La próxima vez que entres usá la nueva.');
    } catch (err) {
      setError(mensajeErrorAuth(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} autoComplete="off">
      <div className="field">
        <label>Contraseña actual</label>
        <input type="password" required autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} />
      </div>
      <div className="field">
        <label>Contraseña nueva</label>
        <input type="password" required minLength={6} autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} />
        <div className="hint">Mínimo 6 caracteres. Distingue mayúsculas de minúsculas.</div>
      </div>
      <div className="field">
        <label>Repetir contraseña nueva</label>
        <input type="password" required autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
      </div>
      {error && <div className="error-text">{error}</div>}
      {ok && <div style={{ color: 'var(--ok, #1E7F4F)', fontSize: 13, marginBottom: 10 }}>✓ {ok}</div>}
      <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Cambiar contraseña'}</button>
    </form>
  );
}

function MiCuentaView({ usuario, depositos }) {
  const nombresDepositos = (usuario.depositosAsignados || [])
    .map((id) => (depositos.find((d) => d.id === id) || {}).nombre)
    .filter(Boolean);
  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Mi cuenta</h1>
          <p>Tus datos de acceso y cambio de contraseña.</p>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div className="card" style={{ flex: '1 1 300px', maxWidth: 420 }}>
          <h2 style={{ fontSize: 15, marginTop: 0 }}>Datos</h2>
          <div className="table-wrap" style={{ border: 'none' }}>
            <table>
              <tbody>
                <tr><td style={{ color: 'var(--text-muted)' }}>Nombre</td><td>{usuario.nombre || '-'}</td></tr>
                <tr><td style={{ color: 'var(--text-muted)' }}>Email</td><td>{usuario.email}</td></tr>
                <tr><td style={{ color: 'var(--text-muted)' }}>Rol</td><td>{ROLE_LABELS[usuario.rol] || usuario.rol}</td></tr>
                {usuario.rol === ROLES.ENCARGADO && (
                  <tr><td style={{ color: 'var(--text-muted)' }}>{L.p('deposito')}</td><td>{nombresDepositos.join(', ') || '-'}</td></tr>
                )}
                <tr><td style={{ color: 'var(--text-muted)' }}>Empresa</td><td>{CONFIG.empresa.nombre}</td></tr>
                <tr><td style={{ color: 'var(--text-muted)' }}>Versión</td><td>v{APP_VERSION}</td></tr>
              </tbody>
            </table>
          </div>
          <div className="hint" style={{ margin: '8px 0 12px' }}>El nombre, el rol y {L.los('deposito')} los cambia un Administrador desde "Usuarios".</div>
          <button className="btn btn-outline" onClick={() => auth.signOut()}>Cerrar sesión</button>
        </div>
        <div className="card" style={{ flex: '1 1 300px', maxWidth: 420 }}>
          <h2 style={{ fontSize: 15, marginTop: 0 }}>Cambiar contraseña</h2>
          <CambiarContrasenaForm />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reposición: artículos por debajo del stock mínimo y solicitudes de reposición
//
//  - "Para reponer": lista agrupada por categoría de lo que está en o por
//    debajo del mínimo (opcionalmente también lo "próximo al mínimo"), con la
//    cantidad sugerida y un campo para indicar cuánto reponer.
//  - Con lo marcado se genera una SOLICITUD DE REPOSICIÓN (código REP-xxxxx,
//    colección "solicitudesReposicion") imprimible en A4.
//  - Cuando llega la mercadería, desde la solicitud se carga el INGRESO con
//    los artículos ya completados y la solicitud queda "Atendida".
// ---------------------------------------------------------------------------

const ESTADOS_SOLICITUD = {
  pendiente: { etiqueta: 'Pendiente', clase: 'mid' },
  atendida: { etiqueta: 'Atendida', clase: '' },
  anulada: { etiqueta: 'Anulada', clase: 'low' },
};

function nombreCategoriaDe(categorias, id) {
  const c = categorias.find((x) => x.id === id);
  return c ? c.nombre : 'Sin categoría';
}

// Filas artículo × depósito en o por debajo del mínimo (nivel "bajo") y, si se
// pide, las próximas al mínimo (nivel "medio"). Solo artículos con mínimo > 0.
// Se evalúan los depósitos donde el artículo tiene stock registrado; si nunca
// tuvo stock en ninguno, se lo muestra en cada depósito visible.
function calcularFaltantes({ insumos, depositosVisiblesList, stock, categorias, incluirProximos }) {
  const factor = Number(CONFIG.insumos.factorAlertaMedia) || 1.5;
  const objetivoHastaAlerta = (CONFIG.reposicion.objetivo || 'alerta') === 'alerta';
  const out = [];
  insumos.forEach((insumo) => {
    const minimo = Number(insumo.stockMinimo) || 0;
    if (minimo <= 0 || insumo.activo === false) return;
    const conStock = depositosVisiblesList.filter((d) => stock[stockDocId(insumo.id, d.id)]);
    const deps = conStock.length > 0 ? conStock : depositosVisiblesList;
    deps.forEach((dep) => {
      const s = stock[stockDocId(insumo.id, dep.id)];
      const cantidad = s ? Number(s.cantidad) || 0 : 0;
      const nivel = cantidad <= minimo ? 'bajo' : (cantidad <= minimo * factor ? 'medio' : 'ok');
      if (nivel === 'ok' || (nivel === 'medio' && !incluirProximos)) return;
      const objetivo = objetivoHastaAlerta ? minimo * factor : minimo;
      const sugerido = Math.max(1, Math.ceil(objetivo - cantidad));
      out.push({
        clave: `${insumo.id}_${dep.id}`, insumo, deposito: dep, cantidad, minimo, nivel,
        faltante: Math.max(0, Number((minimo - cantidad).toFixed(3))), sugerido,
        categoriaId: insumo.categoriaId || '', categoriaNombre: nombreCategoriaDe(categorias, insumo.categoriaId),
      });
    });
  });
  return out.sort((a, b) => a.categoriaNombre.localeCompare(b.categoriaNombre) || a.insumo.nombre.localeCompare(b.insumo.nombre));
}

function SelectorCategoria({ categorias, valor, onChange, incluirTodas = true }) {
  return (
    <select value={valor} onChange={(e) => onChange(e.target.value)}>
      {incluirTodas && <option value="">Todas las categorías</option>}
      {categorias.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      <option value="__sin__">Sin categoría</option>
    </select>
  );
}

function filtraCategoria(fila, filtro) {
  if (!filtro) return true;
  if (filtro === '__sin__') return !fila.categoriaId;
  return fila.categoriaId === filtro;
}

function NuevaSolicitudModal({ usuario, filas, cantidades, proveedores, onClose }) {
  const conProveedores = moduloActivo('proveedores') && proveedores.length > 0;
  const [cabecera, setCabecera] = useState({ fecha: hoyISO(), paraId: '', paraTexto: '', observacion: '', solicitante: usuario.nombre || usuario.email });
  const [cant, setCant] = useState(() => Object.fromEntries(filas.map((f) => [f.clave, cantidades[f.clave] != null ? cantidades[f.clave] : String(f.sugerido)])));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setError('');
    const lineas = filas.filter((f) => Number(cant[f.clave]) > 0);
    if (lineas.length === 0) { setError('Indicá la cantidad a reponer en al menos un artículo.'); return; }
    const para = conProveedores && cabecera.paraId && cabecera.paraId !== '__otro__'
      ? (proveedores.find((p) => p.id === cabecera.paraId) || {}).nombre || ''
      : cabecera.paraTexto.trim();
    const depositosIds = [...new Set(lineas.map((f) => f.deposito.id))];
    if (depositosIds.length > 1) {
      setError(`Una solicitud es para un solo ${L.sl('deposito')}. Filtrá por ${L.sl('deposito')} y generá una solicitud para cada uno.`);
      return;
    }
    setGuardando(true);
    try {
      const codigo = await siguienteCodigoOperacion('reposicion');
      await db.collection('solicitudesReposicion').add({
        codigo, fecha: cabecera.fecha, estado: 'pendiente',
        para, solicitante: cabecera.solicitante.trim(), observacion: cabecera.observacion.trim(),
        depositosIds,
        depositosNombres: [...new Set(lineas.map((f) => f.deposito.nombre))],
        detalle: lineas.map((f) => ({
          insumoId: f.insumo.id, insumoNombre: f.insumo.nombre, unidad: f.insumo.unidadMedida || '',
          categoriaNombre: f.categoriaNombre, depositoId: f.deposito.id, depositoNombre: f.deposito.nombre,
          stockActual: f.cantidad, minimo: f.minimo, cantidad: Number(cant[f.clave]),
        })),
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fechaRegistro: firebase.firestore.FieldValue.serverTimestamp(),
      });
      onClose(codigo);
    } catch (err) {
      setError(textoError(err, 'No se pudo guardar la solicitud.'));
      setGuardando(false);
    }
  }

  return (
    <Modal title="Nueva solicitud de reposición" onClose={() => onClose()} wide>
      <form onSubmit={guardar}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>Fecha</label>
            <input type="date" required value={cabecera.fecha} onChange={(e) => setCabecera({ ...cabecera, fecha: e.target.value })} />
          </div>
          <div className="field" style={{ flex: 2 }}>
            <label>Se solicita a (opcional)</label>
            {conProveedores && (
              <select value={cabecera.paraId} onChange={(e) => setCabecera({ ...cabecera, paraId: e.target.value })}>
                <option value="">Sin indicar</option>
                {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                <option value="__otro__">Otro (escribir)…</option>
              </select>
            )}
            {(!conProveedores || cabecera.paraId === '__otro__') && (
              <input style={conProveedores ? { marginTop: 6 } : undefined} value={cabecera.paraTexto} onChange={(e) => setCabecera({ ...cabecera, paraTexto: e.target.value })} placeholder="Ej: compras, casa central, proveedor" />
            )}
          </div>
          <div className="field" style={{ flex: 2 }}>
            <label>Solicitado por</label>
            <input required value={cabecera.solicitante} onChange={(e) => setCabecera({ ...cabecera, solicitante: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label>Observación (opcional)</label>
          <input value={cabecera.observacion} onChange={(e) => setCabecera({ ...cabecera, observacion: e.target.value })} placeholder="Ej: urgente para fin de mes" />
        </div>
        <div className="table-wrap" style={{ marginBottom: 12, maxHeight: '45vh', overflowY: 'auto' }}>
          <table>
            <thead><tr><th>{L.s('insumo')}</th><th>Categoría</th><th>{L.s('deposito')}</th><th>Stock</th><th>Mínimo</th><th style={{ width: 120 }}>A reponer</th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.clave}>
                  <td>{f.insumo.nombre}</td>
                  <td>{f.categoriaNombre}</td>
                  <td>{f.deposito.nombre}</td>
                  <td className="qty"><span className={`bin-tag ${f.nivel === 'bajo' ? 'low' : 'mid'}`}>{f.cantidad}</span></td>
                  <td className="qty">{f.minimo}</td>
                  <td><input type="number" min="0" step="0.01" value={cant[f.clave]} onChange={(e) => setCant({ ...cant, [f.clave]: e.target.value })} style={{ width: 100 }} /> <span className="hint">{f.insumo.unidadMedida}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={() => onClose()}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Generar solicitud'}</button>
        </div>
      </form>
    </Modal>
  );
}

function SolicitudDetalleModal({ solicitud, usuario, onRecibir, onClose }) {
  const est = ESTADOS_SOLICITUD[solicitud.estado] || ESTADOS_SOLICITUD.pendiente;
  const puedeOperar = tienePermiso(usuario.rol, 'registrarMovimiento');

  async function cambiarEstado(estado) {
    const texto = estado === 'anulada' ? '¿Anular esta solicitud? Queda registrada como anulada.' : '¿Marcar la solicitud como atendida sin cargar un ingreso?';
    if (!confirm(texto)) return;
    try {
      await db.collection('solicitudesReposicion').doc(solicitud.id).update({
        estado, fechaCambioEstado: hoyISO(), cambioEstadoPor: usuario.nombre || usuario.email,
      });
      onClose();
    } catch (err) {
      alert(textoError(err, 'No se pudo actualizar la solicitud.'));
    }
  }

  return (
    <Modal title={`Solicitud de reposición ${solicitud.codigo}`} onClose={onClose} wide>
      <div style={{ marginBottom: 10 }}><span className={`bin-tag ${est.clase}`}>{est.etiqueta}</span>
        {solicitud.ingresoCodigo && <span className="hint" style={{ marginLeft: 8 }}>Ingreso {solicitud.ingresoCodigo}</span>}
      </div>
      <div className="filters-row" style={{ marginBottom: 10, fontSize: 13 }}>
        <div><strong>Fecha:</strong> {fechaCorta(solicitud.fecha)}</div>
        <div><strong>Solicitado por:</strong> {solicitud.solicitante || '-'}</div>
        {solicitud.para && <div><strong>Se solicita a:</strong> {solicitud.para}</div>}
      </div>
      {solicitud.observacion && <div style={{ marginBottom: 10, fontSize: 13.5 }}><strong>Observación:</strong> {solicitud.observacion}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{L.s('insumo')}</th><th>Categoría</th><th>{L.s('deposito')}</th><th>Stock al pedir</th><th>Mínimo</th><th>Solicitado</th></tr></thead>
          <tbody>
            {(solicitud.detalle || []).map((d, i) => (
              <tr key={i}>
                <td>{d.insumoNombre}</td><td>{d.categoriaNombre}</td><td>{d.depositoNombre}</td>
                <td className="qty">{d.stockActual}</td><td className="qty">{d.minimo}</td>
                <td className="qty"><strong>{d.cantidad} {d.unidad}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="modal-actions" style={{ flexWrap: 'wrap' }}>
        {solicitud.estado === 'pendiente' && puedeOperar && (
          <React.Fragment>
            <button className="btn btn-outline" style={{ color: 'var(--danger)' }} onClick={() => cambiarEstado('anulada')}>Anular</button>
            <button className="btn btn-outline" onClick={() => cambiarEstado('atendida')}>Marcar atendida</button>
          </React.Fragment>
        )}
        <BotonComprobante tipo="reposicion" cabecera={solicitud} etiqueta="Imprimir solicitud" estilo={{ padding: '8px 14px', fontSize: 13 }} />
        {solicitud.estado === 'pendiente' && puedeOperar && CONFIG.movimientos.entradaManual && (
          <button className="btn btn-primary" onClick={() => onRecibir(solicitud)}>Recibir (cargar ingreso)</button>
        )}
        <button className="btn btn-outline" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

function SolicitudesReposicionTabla({ usuario, solicitudes, onRecibir }) {
  const [filtro, setFiltro] = useState('pendiente');
  const [ver, setVer] = useState(null);
  const verActual = ver ? solicitudes.find((s) => s.id === ver.id) || ver : null;
  const visibles = solicitudes
    .filter((s) => !filtro || s.estado === filtro)
    .filter((s) => (s.depositosIds || []).some((id) => puedeVerDeposito(usuario, id)) || !(s.depositosIds || []).length);

  return (
    <div>
      <div className="filters-row">
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="pendiente">Pendientes</option>
          <option value="atendida">Atendidas</option>
          <option value="anulada">Anuladas</option>
          <option value="">Todas</option>
        </select>
      </div>
      <div className="table-wrap">
        {visibles.length === 0 ? <EmptyState text="No hay solicitudes para este filtro." /> : (
          <table>
            <thead><tr><th>Código</th><th>Fecha</th><th>{L.p('deposito')}</th><th>Se solicita a</th><th>Ítems</th><th>Solicitado por</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {visibles.map((s) => {
                const est = ESTADOS_SOLICITUD[s.estado] || ESTADOS_SOLICITUD.pendiente;
                return (
                  <tr key={s.id}>
                    <td className="qty" style={{ fontSize: 12 }}>{s.codigo}</td>
                    <td className="nowrap">{fechaCorta(s.fecha)}</td>
                    <td>{(s.depositosNombres || []).join(', ')}</td>
                    <td>{s.para || '-'}</td>
                    <td className="qty">{(s.detalle || []).length}</td>
                    <td>{s.solicitante || s.usuarioNombre}</td>
                    <td><span className={`bin-tag ${est.clase}`}>{est.etiqueta}</span>{s.ingresoCodigo && <div className="hint">{s.ingresoCodigo}</div>}</td>
                    <td className="acciones">
                      <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setVer(s)}>Ver</button>
                      <BotonComprobante tipo="reposicion" cabecera={s} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {verActual && (
        <SolicitudDetalleModal
          solicitud={verActual} usuario={usuario}
          onRecibir={(s) => { setVer(null); onRecibir(s); }}
          onClose={() => setVer(null)}
        />
      )}
    </div>
  );
}

function ReposicionView({ usuario, insumos, depositos, categorias, stock, proveedores, tabInicial }) {
  const [tab, setTab] = useState(tabInicial || 'reponer');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroDeposito, setFiltroDeposito] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [incluirProximos, setIncluirProximos] = useState(false);
  const [seleccion, setSeleccion] = useState(new Set());
  const [cantidades, setCantidades] = useState({});
  const [modalSolicitud, setModalSolicitud] = useState(false);
  const [recibir, setRecibir] = useState(null);
  const [aviso, setAviso] = useState(null); // { texto, codigo, tipo }
  const [solicitudes, setSolicitudes] = useState([]);

  const depositosVisiblesList = useMemo(() => depositosVisibles(usuario, depositos), [usuario, depositos]);
  const puedeSolicitar = tienePermiso(usuario.rol, 'registrarMovimiento');

  useEffect(() => {
    const unsub = db.collection('solicitudesReposicion').orderBy('fechaRegistro', 'desc').limit(300)
      .onSnapshot((snap) => setSolicitudes(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {});
    return unsub;
  }, []);

  // Artículo+depósito que ya están pedidos en una solicitud pendiente
  const enSolicitud = useMemo(() => {
    const m = {};
    solicitudes.filter((s) => s.estado === 'pendiente').forEach((s) => (s.detalle || []).forEach((d) => {
      m[`${d.insumoId}_${d.depositoId}`] = s.codigo;
    }));
    return m;
  }, [solicitudes]);

  const todas = useMemo(
    () => calcularFaltantes({ insumos, depositosVisiblesList, stock, categorias, incluirProximos }),
    [insumos, depositosVisiblesList, stock, categorias, incluirProximos],
  );
  const filas = todas
    .filter((f) => filtraCategoria(f, filtroCategoria))
    .filter((f) => !filtroDeposito || f.deposito.id === filtroDeposito)
    .filter((f) => !busqueda || f.insumo.nombre.toLowerCase().includes(busqueda.toLowerCase()));

  // Agrupado por categoría
  const grupos = [];
  filas.forEach((f) => {
    let g = grupos[grupos.length - 1];
    if (!g || g.nombre !== f.categoriaNombre) { g = { nombre: f.categoriaNombre, filas: [] }; grupos.push(g); }
    g.filas.push(f);
  });

  function toggle(clave) {
    setSeleccion((s) => { const n = new Set(s); if (n.has(clave)) n.delete(clave); else n.add(clave); return n; });
  }
  function toggleGrupo(g) {
    const todasMarcadas = g.filas.every((f) => seleccion.has(f.clave));
    setSeleccion((s) => { const n = new Set(s); g.filas.forEach((f) => (todasMarcadas ? n.delete(f.clave) : n.add(f.clave))); return n; });
  }
  const seleccionadas = todas.filter((f) => seleccion.has(f.clave));
  const pendientes = solicitudes.filter((s) => s.estado === 'pendiente').length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Reposición</h1>
          <p>{L.p('insumo')} en o por debajo del stock mínimo, por categoría, y solicitudes de reposición.</p>
        </div>
        {tab === 'reponer' && puedeSolicitar && (
          <button className="btn btn-accent" disabled={seleccionadas.length === 0} onClick={() => setModalSolicitud(true)}>
            Generar solicitud{seleccionadas.length ? ` (${seleccionadas.length})` : ''}
          </button>
        )}
      </div>

      {aviso && (
        <div className="card" style={{ marginBottom: 14, padding: '10px 14px', borderColor: 'var(--accent)', fontSize: 13.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            ✓ {aviso.texto}
            {aviso.codigo && <BotonComprobante tipo={aviso.tipo} codigo={aviso.codigo} etiqueta="Imprimir" estilo={{ padding: '4px 10px', fontSize: 12 }} />}
          </span>
          <a href="#" onClick={(e) => { e.preventDefault(); setAviso(null); }} style={{ color: 'var(--text-muted)' }}>cerrar</a>
        </div>
      )}

      <div className="tabs">
        <div className={`tab ${tab === 'reponer' ? 'active' : ''}`} onClick={() => setTab('reponer')}>Para reponer ({todas.filter((f) => f.nivel === 'bajo').length})</div>
        <div className={`tab ${tab === 'solicitudes' ? 'active' : ''}`} onClick={() => setTab('solicitudes')}>Solicitudes{pendientes ? ` (${pendientes} pendiente${pendientes === 1 ? '' : 's'})` : ''}</div>
      </div>

      {tab === 'reponer' && (
        <React.Fragment>
          <div className="filters-row">
            <SelectorCategoria categorias={categorias} valor={filtroCategoria} onChange={setFiltroCategoria} />
            {depositosVisiblesList.length > 1 && (
              <select value={filtroDeposito} onChange={(e) => setFiltroDeposito(e.target.value)}>
                <option value="">{L.todos('deposito')}</option>
                {depositosVisiblesList.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
              </select>
            )}
            <input placeholder={`Buscar ${L.sl('insumo')}...`} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={incluirProximos} onChange={(e) => setIncluirProximos(e.target.checked)} />
              Incluir próximos al mínimo
            </label>
          </div>
          <div className="table-wrap">
            {filas.length === 0 ? (
              <EmptyState text={todas.length === 0 ? `No hay ${L.pl('insumo')} para reponer. (Solo se controlan los que tienen stock mínimo mayor a 0.)` : 'No hay resultados para este filtro.'} />
            ) : (
              <table>
                <thead>
                  <tr><th></th><th></th><th>{L.s('insumo')}</th><th>{L.s('deposito')}</th><th>Stock</th><th>Mínimo</th><th>Faltante</th><th>Sugerido</th><th style={{ width: 130 }}>A reponer</th><th></th></tr>
                </thead>
                <tbody>
                  {grupos.map((g) => (
                    <React.Fragment key={g.nombre}>
                      <tr style={{ background: '#F5F6F9' }}>
                        <td><input type="checkbox" checked={g.filas.every((f) => seleccion.has(f.clave))} onChange={() => toggleGrupo(g)} title="Marcar toda la categoría" /></td>
                        <td colSpan={9} style={{ fontWeight: 600, fontSize: 13 }}>{g.nombre} <span className="hint" style={{ fontWeight: 400 }}>· {g.filas.length} {g.filas.length === 1 ? L.sl('insumo') : L.pl('insumo')}</span></td>
                      </tr>
                      {g.filas.map((f) => (
                        <tr key={f.clave}>
                          <td><input type="checkbox" checked={seleccion.has(f.clave)} onChange={() => toggle(f.clave)} /></td>
                          <td style={{ width: 44 }}><MiniaturaArticulo insumo={f.insumo} tamano={30} /></td>
                          <td>{f.insumo.nombre}</td>
                          <td>{f.deposito.nombre}</td>
                          <td className="qty"><span className={`bin-tag ${f.nivel === 'bajo' ? 'low' : 'mid'}`}>{f.cantidad} {f.insumo.unidadMedida}</span></td>
                          <td className="qty">{f.minimo}</td>
                          <td className="qty">{f.faltante || '-'}</td>
                          <td className="qty">{f.sugerido}</td>
                          <td>
                            <input
                              type="number" min="0" step="0.01" style={{ width: 100 }}
                              value={cantidades[f.clave] != null ? cantidades[f.clave] : String(f.sugerido)}
                              onChange={(e) => { setCantidades({ ...cantidades, [f.clave]: e.target.value }); if (!seleccion.has(f.clave)) toggle(f.clave); }}
                            />
                          </td>
                          <td>{enSolicitud[f.clave] && <span className="bin-tag mid" title="Ya está pedido en una solicitud pendiente">{enSolicitud[f.clave]}</span>}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="hint" style={{ marginTop: 8 }}>
            Sugerido: lo que falta para llegar a {(CONFIG.reposicion.objetivo || 'alerta') === 'alerta' ? `${Number(CONFIG.insumos.factorAlertaMedia) || 1.5} × el mínimo (fuera de alerta)` : 'el mínimo'}. Podés cambiar la cantidad antes de generar la solicitud.
          </div>
        </React.Fragment>
      )}

      {tab === 'solicitudes' && (
        <SolicitudesReposicionTabla usuario={usuario} solicitudes={solicitudes} onRecibir={(s) => setRecibir(s)} />
      )}

      {modalSolicitud && (
        <NuevaSolicitudModal
          usuario={usuario} filas={seleccionadas} cantidades={cantidades} proveedores={proveedores}
          onClose={(codigo) => {
            setModalSolicitud(false);
            if (typeof codigo === 'string') {
              setSeleccion(new Set());
              setCantidades({});
              setAviso({ texto: `Solicitud generada con el código ${codigo}.`, codigo, tipo: 'reposicion' });
            }
          }}
        />
      )}

      {recibir && (
        <RegistrarEntradaForm
          usuario={usuario} insumos={insumos} depositos={depositos} proveedores={proveedores}
          inicial={{
            depositoId: (recibir.depositosIds || [])[0],
            origenTexto: recibir.para || '',
            referencia: recibir.codigo,
            motivo: `Reposición ${recibir.codigo}`,
            lineas: (recibir.detalle || [])
              .filter((d) => d.depositoId === (recibir.depositosIds || [])[0])
              .map((d) => ({ insumoTexto: d.insumoNombre, cantidad: String(d.cantidad) })),
          }}
          onClose={async (codigo) => {
            const sol = recibir;
            setRecibir(null);
            if (typeof codigo === 'string') {
              try {
                await db.collection('solicitudesReposicion').doc(sol.id).update({
                  estado: 'atendida', ingresoCodigo: codigo, fechaCambioEstado: hoyISO(), cambioEstadoPor: usuario.nombre || usuario.email,
                });
              } catch (err) { /* el ingreso ya quedó; la solicitud se puede marcar a mano */ }
              setAviso({ texto: `Ingreso ${codigo} registrado; la solicitud ${sol.codigo} quedó atendida.`, codigo, tipo: 'ingreso' });
            }
          }}
        />
      )}
    </div>
  );
}

// Texto "origen / destino" de un movimiento: de dónde vino (ingreso) o a
// quién se entregó (salida: sector + persona).
function origenDestino(m) {
  if (m.tipo === 'entrada') return [m.origen, m.referencia].filter(Boolean).join(' · ');
  return [m.sectorNombre, m.solicitante].filter(Boolean).join(' · ');
}

function MovimientosView({ usuario, insumos, depositos, sectores, proveedores, stock, prestamosAbiertos = [], configuracion, tabInicial }) {
  const [modalSalida, setModalSalida] = useState(false);
  const [modalEntrada, setModalEntrada] = useState(false);
  const [modalPrestamo, setModalPrestamo] = useState(false);
  const [modalDevolucion, setModalDevolucion] = useState(null); // null | true | prestamo
  const [aviso, setAvisoTexto] = useState('');
  const [ultimaOperacion, setUltimaOperacion] = useState(null); // { tipo, codigo }
  // setAviso(texto) o setAviso(texto, { tipo, codigo }) para ofrecer imprimir
  function setAviso(texto, operacion) {
    setAvisoTexto(texto);
    setUltimaOperacion(operacion || null);
  }
  const conPrestamos = moduloActivo('prestamos');
  const conSectores = moduloActivo('sectores');
  const conEntradaManual = !!CONFIG.movimientos.entradaManual;
  const conValores = !!CONFIG.controlValores;
  const [tab, setTab] = useState(tabInicial || 'movimientos');
  const [movimientos, setMovimientos] = useState([]);
  const [filtros, setFiltros] = useState({
    tipo: '', insumoId: '', depositoId: '', sectorId: '', usuario: '', motivo: '', solicitante: '', operacion: '',
  });
  const puedeRegistrar = tienePermiso(usuario.rol, 'registrarMovimiento');
  const puedeAnularMov = tienePermiso(usuario.rol, 'anularMovimiento');
  const puedeEliminar = tienePermiso(usuario.rol, 'eliminarMovimientos');
  const puedeAnular = puedeAnularMov || puedeEliminar; // muestra la columna de acciones
  const [eliminando, setEliminando] = useState(null);

  useEffect(() => {
    const unsub = db.collection('movimientos').orderBy('fecha', 'desc').limit(200)
      .onSnapshot((snap) => setMovimientos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  function setFiltro(campo, valor) {
    setFiltros((f) => ({ ...f, [campo]: valor }));
  }

  const visibles = movimientos
    .filter((m) => puedeVerDeposito(usuario, m.depositoId))
    .filter((m) => !filtros.tipo || (filtros.tipo.startsWith('op:') ? m.operacionTipo === filtros.tipo.slice(3) : m.tipo === filtros.tipo))
    .filter((m) => !filtros.operacion || (m.operacionCodigo || '').toLowerCase().includes(filtros.operacion.toLowerCase().trim()))
    .filter((m) => !filtros.insumoId || m.insumoId === filtros.insumoId)
    .filter((m) => !filtros.depositoId || m.depositoId === filtros.depositoId)
    .filter((m) => !filtros.sectorId || m.sectorId === filtros.sectorId)
    .filter((m) => !filtros.usuario || (m.usuarioNombre || '').toLowerCase().includes(filtros.usuario.toLowerCase()))
    .filter((m) => !filtros.motivo || (m.motivo || '').toLowerCase().includes(filtros.motivo.toLowerCase()))
    .filter((m) => !filtros.solicitante || origenDestino(m).toLowerCase().includes(filtros.solicitante.toLowerCase()));

  const depositosVisiblesList = depositosVisibles(usuario, depositos);

  // IDs de movimientos que YA tienen un ajuste de anulación generado (para no
  // permitir anular dos veces el mismo movimiento y para marcarlo visualmente).
  const idsAnulados = useMemo(
    () => new Set(movimientos.filter((m) => m.movimientoOriginalId).map((m) => m.movimientoOriginalId)),
    [movimientos]
  );

  // Préstamos que sí existen (para detectar movimientos de préstamo huérfanos)
  const [idsPrestamosExistentes, setIdsPrestamosExistentes] = useState(new Set());
  useEffect(() => {
    if (!conPrestamos) return undefined;
    const unsub = db.collection('prestamos').onSnapshot(
      (snap) => setIdsPrestamosExistentes(new Set(snap.docs.map((d) => d.id))),
      () => {},
    );
    return unsub;
  }, [conPrestamos]);

  async function handleAnular(m) {
    if (m.prestamoId) {
      // Si el préstamo existe, se corrige con una devolución. Si NO existe
      // (quedó a medias, p. ej. por reglas sin publicar en la v2.4.0), el
      // movimiento quedó huérfano y sí se permite anularlo para devolver el stock.
      const existe = (await db.collection('prestamos').doc(m.prestamoId).get()).exists;
      if (existe) {
        alert('Los movimientos de préstamos no se anulan sueltos: registrá una devolución (o devolución parcial) desde "+ Devolución".');
        return;
      }
      if (!confirm(`El préstamo ${m.operacionCodigo || ''} no llegó a guardarse, pero el stock sí se descontó. ¿Anular este movimiento para devolver ${m.cantidad} de "${m.insumoNombre}" al stock?`)) return;
      try {
        const codigoAnul = await anularMovimiento(m, insumos, depositos, usuario);
        setAviso(`Anulación registrada con el código ${codigoAnul}.`, { tipo: 'anulacion', codigo: codigoAnul });
      } catch (err) {
        alert(textoError(err, 'No se pudo anular el movimiento.'));
      }
      return;
    }
    if (idsAnulados.has(m.id)) {
      alert('Este movimiento ya fue anulado antes. No se puede anular dos veces.');
      return;
    }
    if (!confirm('¿Anular este movimiento? Se va a generar un movimiento inverso para dejar el stock correcto.')) return;
    try {
      const codigoAnul = await anularMovimiento(m, insumos, depositos, usuario);
      setAviso(`Anulación registrada con el código ${codigoAnul}.`, { tipo: 'anulacion', codigo: codigoAnul });
    } catch (err) {
      alert(textoError(err, 'No se pudo anular el movimiento.'));
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Movimientos</h1>
          <p>
            Historial de stock y registro de {conEntradaManual ? 'ingresos, salidas' : 'salidas'}{conPrestamos ? ', préstamos y devoluciones' : ''}. Cada operación tiene su código.
            {moduloActivo('compras') && ' Las entradas con factura se cargan desde "Compras".'}
          </p>
        </div>
        {puedeRegistrar && (
          <div style={{ display: 'flex', gap: 8 }}>
            {conEntradaManual && <button className="btn btn-accent" onClick={() => setModalEntrada(true)}>+ Ingreso</button>}
            <button className="btn btn-primary" onClick={() => setModalSalida(true)}>+ Salida</button>
            {conPrestamos && <button className="btn btn-outline" onClick={() => setModalPrestamo(true)}>+ Préstamo</button>}
            {conPrestamos && <button className="btn btn-outline" onClick={() => setModalDevolucion(true)}>+ Devolución</button>}
          </div>
        )}
      </div>

      {aviso && (
        <div className="card" style={{ marginBottom: 14, padding: '10px 14px', borderColor: 'var(--accent)', fontSize: 13.5, display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            ✓ {aviso}
            {ultimaOperacion && (
              <BotonComprobante tipo={ultimaOperacion.tipo} codigo={ultimaOperacion.codigo} etiqueta="Imprimir comprobante" estilo={{ padding: '4px 10px', fontSize: 12 }} />
            )}
          </span>
          <a href="#" onClick={(e) => { e.preventDefault(); setAviso(''); }} style={{ color: 'var(--text-muted)' }}>cerrar</a>
        </div>
      )}

      <div className="tabs">
        <div className={`tab ${tab === 'movimientos' ? 'active' : ''}`} onClick={() => setTab('movimientos')}>Movimientos (línea por línea)</div>
        <div className={`tab ${tab === 'salidas' ? 'active' : ''}`} onClick={() => setTab('salidas')}>Salidas registradas</div>
        {conEntradaManual && <div className={`tab ${tab === 'entradas' ? 'active' : ''}`} onClick={() => setTab('entradas')}>Ingresos registrados</div>}
        {conPrestamos && <div className={`tab ${tab === 'prestamos' ? 'active' : ''}`} onClick={() => setTab('prestamos')}>Préstamos</div>}
        {puedeEliminar && <div className={`tab ${tab === 'eliminados' ? 'active' : ''}`} onClick={() => setTab('eliminados')}>Eliminados</div>}
      </div>

      {tab === 'movimientos' && (
        <div className="table-wrap">
          {movimientos.length === 0 ? <EmptyState text="No hay movimientos todavía." /> : (
            <table className="tabla-compacta">
              <thead>
                <tr><th>N°</th><th>Operación</th><th>Fecha</th><th>Tipo</th><th>{L.s('insumo')}</th><th>{L.s('deposito')}</th><th>Cantidad</th>{conSectores && <th>{L.s('sector')}</th>}<th>Origen / Entregado a</th>{conValores && <th>Gasto</th>}<th>Usuario</th><th>Motivo</th>{puedeAnular && <th></th>}</tr>
                <tr className="filter-row">
                  <th></th>
                  <th>
                    <input placeholder="Código..." value={filtros.operacion} onChange={(e) => setFiltro('operacion', e.target.value)} style={{ minWidth: 90 }} />
                  </th>
                  <th></th>
                  <th>
                    <select value={filtros.tipo} onChange={(e) => setFiltro('tipo', e.target.value)}>
                      <option value="">Todos</option>
                      <option value="entrada">Entradas (todas)</option>
                      <option value="salida">Salidas (todas)</option>
                      {Object.entries(TIPOS_OPERACION)
                        .filter(([k]) => k !== 'reposicion') // no mueve stock
                        .filter(([k]) => (k !== 'compra' || moduloActivo('compras')) && ((k !== 'prestamo' && k !== 'devolucion') || conPrestamos))
                        .map(([k, v]) => <option key={k} value={`op:${k}`}>{v}</option>)}
                    </select>
                  </th>
                  <th>
                    <select value={filtros.insumoId} onChange={(e) => setFiltro('insumoId', e.target.value)}>
                      <option value="">Todos</option>
                      {insumos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
                    </select>
                  </th>
                  <th>
                    <select value={filtros.depositoId} onChange={(e) => setFiltro('depositoId', e.target.value)}>
                      <option value="">Todos</option>
                      {depositosVisiblesList.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                    </select>
                  </th>
                  <th></th>
                  {conSectores && (
                    <th>
                      <select value={filtros.sectorId} onChange={(e) => setFiltro('sectorId', e.target.value)}>
                        <option value="">Todos</option>
                        {sectores.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                      </select>
                    </th>
                  )}
                  <th>
                    <input placeholder="Buscar..." value={filtros.solicitante} onChange={(e) => setFiltro('solicitante', e.target.value)} />
                  </th>
                  {conValores && <th></th>}
                  <th>
                    <input placeholder="Buscar..." value={filtros.usuario} onChange={(e) => setFiltro('usuario', e.target.value)} />
                  </th>
                  <th>
                    <input placeholder="Buscar..." value={filtros.motivo} onChange={(e) => setFiltro('motivo', e.target.value)} />
                  </th>
                  {puedeAnular && <th></th>}
                </tr>
              </thead>
              <tbody>
                {visibles.length === 0 ? (
                  <tr><td colSpan={11 + (puedeAnular ? 1 : 0) + (conValores ? 1 : 0) - (conSectores ? 0 : 1)}><EmptyState text="No hay movimientos que coincidan con los filtros." /></td></tr>
                ) : visibles.map((m) => (
                  <tr key={m.id} style={idsAnulados.has(m.id) ? { opacity: 0.6 } : undefined}>
                    <td className="qty">{m.numero || '-'}</td>
                    <td className="qty" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                      {m.operacionCodigo
                        ? (
                          <React.Fragment>
                            <a href="#" onClick={(e) => { e.preventDefault(); setFiltro('operacion', m.operacionCodigo); }} title="Ver toda la operación">{m.operacionCodigo}</a>
                            {COMPROBANTES[m.operacionTipo] && <BotonComprobante tipo={m.operacionTipo} codigo={m.operacionCodigo} estilo={{ padding: '1px 6px', fontSize: 10.5, marginLeft: 6 }} />}
                          </React.Fragment>
                        )
                        : '-'}
                    </td>
                    <td className="nowrap"><FechaHora valor={m.fecha} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={`bin-tag ${m.tipo === 'salida' ? 'low' : ''}`}>{etiquetaOperacion(m)}</span>
                      {idsAnulados.has(m.id) && <span className="role-badge" style={{ marginLeft: 6 }}>Anulado</span>}
                    </td>
                    <td style={{ minWidth: 150 }}>{m.insumoNombre}</td>
                    <td>{m.depositoNombre}</td>
                    <td className="qty">{m.cantidad}</td>
                    {conSectores && <td>{m.sectorNombre || '-'}</td>}
                    <td>{(m.tipo === 'entrada' ? m.origen : m.solicitante) || '-'}</td>
                    {conValores && <td className="qty">{m.gasto != null ? formatMoneda(m.gasto) : '-'}</td>}
                    <td>{m.usuarioNombre}</td>
                    <td>{m.motivo || '-'}{m.movimientoOriginalId ? ' (ajuste)' : ''}</td>
                    {puedeAnular && (
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {puedeAnularMov && !m.movimientoOriginalId && (!m.prestamoId || (m.operacionTipo === 'prestamo' && !idsPrestamosExistentes.has(m.prestamoId))) && !idsAnulados.has(m.id) && (
                          <button className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 12, marginRight: 6 }} onClick={() => handleAnular(m)}>Anular</button>
                        )}
                        {puedeEliminar && (
                          <button className="btn btn-danger" style={{ padding: '4px 8px', fontSize: 12 }} title="Eliminar la operación completa y corregir el stock" onClick={() => setEliminando(m)}>Eliminar</button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'salidas' && <SalidasRegistradasTabla usuario={usuario} configuracion={configuracion} />}
      {tab === 'entradas' && conEntradaManual && <EntradasRegistradasTabla usuario={usuario} />}
      {tab === 'prestamos' && conPrestamos && <PrestamosTabla usuario={usuario} onDevolver={(p) => setModalDevolucion(p)} />}
      {tab === 'eliminados' && puedeEliminar && <EliminacionesTabla />}

      {eliminando && (
        <EliminarOperacionModal
          movimiento={eliminando} usuario={usuario}
          onClose={(ok) => {
            const desc = eliminando.operacionCodigo || `el movimiento N° ${eliminando.numero || ''}`;
            setEliminando(null);
            if (ok) setAviso(`Se eliminó ${desc} y se corrigió el stock. Queda registrado en la pestaña "Eliminados".`);
          }}
        />
      )}

      {modalPrestamo && (
        <PrestamoForm
          usuario={usuario} insumos={insumos} depositos={depositos} sectores={sectores} stock={stock}
          onClose={(codigo) => { setModalPrestamo(false); if (typeof codigo === 'string') { setAviso(`Préstamo registrado con el código ${codigo}.`, { tipo: 'prestamo', codigo }); setTab('prestamos'); } }}
        />
      )}
      {modalDevolucion && (
        <DevolucionForm
          usuario={usuario} depositos={depositos} prestamosAbiertos={prestamosAbiertos}
          prestamoInicial={modalDevolucion === true ? null : modalDevolucion}
          onClose={(codigo) => { setModalDevolucion(null); if (typeof codigo === 'string') setAviso(`Devolución registrada con el código ${codigo}.`, { tipo: 'devolucion', codigo }); }}
        />
      )}

      {modalEntrada && (
        <RegistrarEntradaForm
          usuario={usuario}
          insumos={insumos}
          proveedores={proveedores}
          depositos={depositos.filter((d) => puedeOperarDeposito(usuario, d.id))}
          onClose={(codigo) => { setModalEntrada(false); if (typeof codigo === 'string') setAviso(`Ingreso registrado con el código ${codigo}.`, { tipo: 'ingreso', codigo }); }}
        />
      )}

      {modalSalida && (
        <RegistrarSalidaForm
          usuario={usuario}
          insumos={insumos}
          depositos={depositos.filter((d) => puedeOperarDeposito(usuario, d.id))}
          sectores={sectores}
          onClose={(codigo) => { setModalSalida(false); if (typeof codigo === 'string') setAviso(`Salida registrada con el código ${codigo}.`, { tipo: 'salida', codigo }); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compras (factura de compra: cabecera + detalle -> genera entradas de stock)
// ---------------------------------------------------------------------------

function RegistrarFacturaCompraForm({ usuario, insumos, depositos, proveedores, onClose }) {
  const depositosOperables = depositos.filter((d) => puedeOperarDeposito(usuario, d.id));
  const [cabecera, setCabecera] = useState({
    proveedorId: '', numeroFactura: '', timbrado: '', fecha: hoyISO(),
    depositoId: depositosOperables[0]?.id || '',
  });
  // Cada línea guarda lo que el usuario escribió (insumoTexto) y, si coincide con
  // un insumo existente, insumoId ya resuelto para no tener que buscarlo de nuevo.
  const [lineas, setLineas] = useState([{ key: Math.random().toString(36).slice(2), insumoTexto: '', cantidad: '', precioUnitario: '' }]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  function actualizarLinea(key, campo, valor) {
    setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, [campo]: valor } : l)));
  }

  function agregarLinea() {
    setLineas((ls) => [...ls, { key: Math.random().toString(36).slice(2), insumoTexto: '', cantidad: '', precioUnitario: '' }]);
  }

  function quitarLinea(key) {
    setLineas((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
  }

  function insumoPorNombre(texto) {
    const t = texto.trim().toLowerCase();
    return insumos.find((i) => i.nombre.trim().toLowerCase() === t);
  }

  const total = lineas.reduce((acc, l) => acc + (Number(l.cantidad) || 0) * (Number(l.precioUnitario) || 0), 0);

  async function guardar(e) {
    e.preventDefault();
    setError('');

    const proveedor = proveedores.find((p) => p.id === cabecera.proveedorId);
    const deposito = depositos.find((d) => d.id === cabecera.depositoId);

    if (!proveedor || !deposito || !cabecera.numeroFactura) {
      setError(`Completá ${L.sl('proveedor')}, ${L.sl('deposito')} y número de factura.`);
      return;
    }

    const lineasValidas = lineas.filter((l) => l.insumoTexto.trim() && Number(l.cantidad) > 0 && Number(l.precioUnitario) >= 0);
    if (lineasValidas.length === 0) {
      setError(`Agregá al menos una línea de detalle válida (${L.sl('insumo')}, cantidad y precio).`);
      return;
    }

    // Las reglas solo dejan crear insumos a quien tiene gestionarInsumos: avisamos
    // antes de empezar, en vez de fallar a mitad de la factura.
    const nuevos = lineasValidas.filter((l) => !insumoPorNombre(l.insumoTexto));
    if (nuevos.length > 0 && !tienePermiso(usuario.rol, 'gestionarInsumos')) {
      setError(`"${nuevos[0].insumoTexto}" no existe en el catálogo y tu rol no puede crear ${L.pl('insumo')}. Elegí una opción de la lista o pedile a un supervisor que l${L.o('insumo')} cargue.`);
      return;
    }

    setGuardando(true);
    try {
      const facturaRef = db.collection('facturasCompra').doc();
      const detalleGuardado = [];
      const codigo = await siguienteCodigoOperacion('compra');

      for (const linea of lineasValidas) {
        let insumo = insumoPorNombre(linea.insumoTexto);

        // Si el nombre escrito no coincide con ningún insumo del catálogo, se crea uno nuevo.
        if (!insumo) {
          const nuevoRef = await db.collection('insumos').add({
            nombre: linea.insumoTexto.trim(),
            categoriaId: '', subcategoria: '', unidadMedida: UNIDAD_POR_DEFECTO, stockMinimo: 0, proveedor: proveedor.nombre, activo: true,
          });
          insumo = { id: nuevoRef.id, nombre: linea.insumoTexto.trim() };
        }

        const cantidad = Number(linea.cantidad);
        const precioUnitario = Number(linea.precioUnitario);

        await registrarMovimiento({
          insumo, deposito, tipo: 'entrada', cantidad, precioUnitario,
          motivo: `Compra factura ${cabecera.numeroFactura} - ${proveedor.nombre}`,
          usuario, proveedorId: proveedor.id, facturaCompraId: facturaRef.id,
          operacionTipo: 'compra', operacionCodigo: codigo,
        });

        detalleGuardado.push({
          insumoId: insumo.id, insumoNombre: insumo.nombre, cantidad, precioUnitario,
          subtotal: Number((cantidad * precioUnitario).toFixed(2)),
        });
      }

      await facturaRef.set({
        codigo,
        proveedorId: proveedor.id, proveedorNombre: proveedor.nombre,
        numeroFactura: cabecera.numeroFactura, timbrado: cabecera.timbrado,
        fecha: cabecera.fecha, depositoId: deposito.id, depositoNombre: deposito.nombre,
        total: Number(total.toFixed(2)),
        detalle: detalleGuardado,
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fechaRegistro: firebase.firestore.FieldValue.serverTimestamp(),
      });

      onClose();
    } catch (err) {
      setError(textoError(err, 'No se pudo registrar la factura de compra.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title="Registrar factura de compra" onClose={onClose} wide>
      <form onSubmit={guardar}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>{L.s('proveedor')}</label>
            <select required value={cabecera.proveedorId} onChange={(e) => setCabecera({ ...cabecera, proveedorId: e.target.value })}>
              <option value="">Seleccioná {L.un('proveedor')}</option>
              {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label>{L.s('deposito')} destino</label>
            <select required value={cabecera.depositoId} onChange={(e) => setCabecera({ ...cabecera, depositoId: e.target.value })}>
              <option value="">Seleccioná {L.un('deposito')}</option>
              {depositosOperables.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="field" style={{ flex: 1 }}>
            <label>N° de factura</label>
            <input required value={cabecera.numeroFactura} onChange={(e) => setCabecera({ ...cabecera, numeroFactura: e.target.value })} placeholder={CONFIG.regional.placeholderFactura} />
          </div>
          {CONFIG.regional.usaTimbrado && (
            <div className="field" style={{ flex: 1 }}>
              <label>Timbrado (opcional)</label>
              <input value={cabecera.timbrado} onChange={(e) => setCabecera({ ...cabecera, timbrado: e.target.value })} />
            </div>
          )}
          <div className="field" style={{ flex: 1 }}>
            <label>Fecha</label>
            <input type="date" required value={cabecera.fecha} onChange={(e) => setCabecera({ ...cabecera, fecha: e.target.value })} />
          </div>
        </div>

        <label style={{ fontSize: 12.5, fontWeight: 500, display: 'block', marginBottom: 6 }}>Detalle de {L.pl('insumo')}</label>

        <datalist id="lista-insumos-catalogo">
          {insumos.map((i) => <option key={i.id} value={i.nombre} />)}
        </datalist>

        <table className="detalle-table">
          <thead>
            <tr>
              <th className="col-item">Ítem</th>
              <th>Descripción</th>
              <th className="col-cantidad">Cantidad</th>
              <th className="col-precio">Precio unitario</th>
              <th className="col-subtotal">Subtotal</th>
              <th className="col-quitar"></th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((l, idx) => {
              const subtotal = (Number(l.cantidad) || 0) * (Number(l.precioUnitario) || 0);
              const existe = !!insumoPorNombre(l.insumoTexto);
              return (
                <tr key={l.key}>
                  <td className="col-item">{idx + 1}</td>
                  <td>
                    <input
                      list="lista-insumos-catalogo"
                      placeholder={`Escribí para buscar o crear ${L.un('insumo')}`}
                      value={l.insumoTexto}
                      onChange={(e) => actualizarLinea(l.key, 'insumoTexto', e.target.value)}
                    />
                    {l.insumoTexto.trim() && !existe && (
                      <div className="hint">{L.s('insumo')} nuev{L.o('insumo')}: se va a crear en el catálogo.</div>
                    )}
                  </td>
                  <td className="col-cantidad">
                    <input type="number" min="0.01" step="0.01" value={l.cantidad} onChange={(e) => actualizarLinea(l.key, 'cantidad', e.target.value)} />
                  </td>
                  <td className="col-precio">
                    <input type="number" min="0" step={CONFIG.regional.pasoPrecio} value={l.precioUnitario} onChange={(e) => actualizarLinea(l.key, 'precioUnitario', e.target.value)} />
                  </td>
                  <td className="col-subtotal">{formatMoneda(subtotal)}</td>
                  <td className="col-quitar">
                    <button type="button" className="btn btn-danger" style={{ padding: '5px 8px', fontSize: 12 }} onClick={() => quitarLinea(l.key)}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="btn btn-outline" style={{ marginBottom: 4 }} onClick={agregarLinea}>+ Agregar línea</button>

        <div className="detalle-total-row">
          <span>Total</span>
          <span className="monto">{formatMoneda(total)}</span>
        </div>

        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Registrar factura'}</button>
        </div>
      </form>
    </Modal>
  );
}

function FacturaCompraDetalleModal({ factura, onClose }) {
  return (
    <Modal title={`Factura ${factura.numeroFactura}`} onClose={onClose} wide>
      <div className="filters-row" style={{ marginBottom: 6 }}>
        <div><strong>{L.s('proveedor')}:</strong> {factura.proveedorNombre}</div>
        <div><strong>{L.s('deposito')}:</strong> {factura.depositoNombre}</div>
        <div><strong>Fecha:</strong> {factura.fecha}</div>
      </div>
      {factura.timbrado && <div style={{ marginBottom: 14, fontSize: 13.5 }}><strong>Timbrado:</strong> {factura.timbrado}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{L.s('insumo')}</th><th>Cantidad</th><th>Precio unitario</th><th>Subtotal</th></tr></thead>
          <tbody>
            {(factura.detalle || []).map((d, idx) => (
              <tr key={idx}>
                <td>{d.insumoNombre}</td>
                <td className="qty">{d.cantidad}</td>
                <td className="qty">{formatMoneda(d.precioUnitario)}</td>
                <td className="qty">{formatMoneda(d.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="detalle-total-row">
        <span>Total</span>
        <span className="monto">{formatMoneda(factura.total || 0)}</span>
      </div>
      <div className="modal-actions">
        <BotonComprobante tipo="compra" cabecera={factura} etiqueta="Imprimir comprobante" estilo={{ padding: '8px 14px', fontSize: 13 }} />
        <button className="btn btn-primary" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

function ComprasView({ usuario, insumos, depositos, proveedores }) {
  const [modal, setModal] = useState(false);
  const [verFactura, setVerFactura] = useState(null);
  const [facturas, setFacturas] = useState([]);
  const puedeRegistrar = tienePermiso(usuario.rol, 'registrarCompra');

  useEffect(() => {
    const unsub = db.collection('facturasCompra').orderBy('fechaRegistro', 'desc').limit(100)
      .onSnapshot((snap) => setFacturas(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Compras</h1>
          <p>Registro de facturas de compra: cada línea genera una entrada de stock.</p>
        </div>
        {puedeRegistrar && proveedores.length > 0 && (
          <button className="btn btn-accent" onClick={() => setModal(true)}>+ Registrar factura</button>
        )}
      </div>

      {puedeRegistrar && proveedores.length === 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          {L.ninguno('proveedor')} Andá a "{L.p('proveedor')}" y cargá al menos un{L.o('proveedor')} antes de registrar una factura.
        </div>
      )}

      <div className="table-wrap">
        {facturas.length === 0 ? <EmptyState text="No hay facturas de compra registradas todavía." /> : (
          <table>
            <thead><tr><th>Código</th><th>Fecha</th><th>N° Factura</th><th>{L.s('proveedor')}</th><th>{L.s('deposito')}</th><th>Total</th><th>Registrado por</th><th></th></tr></thead>
            <tbody>
              {facturas.map((f) => (
                <tr key={f.id}>
                  <td className="qty" style={{ fontSize: 12 }}>{f.codigo || '-'}</td>
                  <td className="nowrap">{f.fecha}</td>
                  <td>{f.numeroFactura}</td>
                  <td>{f.proveedorNombre}</td>
                  <td>{f.depositoNombre}</td>
                  <td className="qty">{formatMoneda(f.total || 0)}</td>
                  <td>{f.usuarioNombre}</td>
                  <td className="acciones">
                    <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setVerFactura(f)}>Ver</button>
                    <BotonComprobante tipo="compra" cabecera={f} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {verFactura && <FacturaCompraDetalleModal factura={verFactura} onClose={() => setVerFactura(null)} />}

      {modal && (
        <RegistrarFacturaCompraForm
          usuario={usuario} insumos={insumos}
          depositos={depositos.filter((d) => puedeOperarDeposito(usuario, d.id))}
          proveedores={proveedores}
          onClose={() => setModal(false)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toma de Inventario: planilla imprimible por depósito, para contar en mano.
// ---------------------------------------------------------------------------

function exportarTomaInventarioPDF(deposito, filasInsumos, configuracion) {
  const doc = new jspdf.jsPDF();
  let y = encabezadoPDF(doc, configuracion, `Toma de inventario — ${deposito.nombre}`);
  doc.setFontSize(9);
  doc.text(`Fecha: ${formatFechaCorta()}`, 14, y);
  doc.text('Responsable del conteo: _______________________', 90, y);
  y += 8;

  doc.autoTable({
    startY: y,
    head: [[L.s('insumo'), 'Unidad', 'Stock sistema', 'Cantidad contada', 'Diferencia']],
    body: filasInsumos.map((i) => [i.nombre, i.unidadMedida, i.stockSistema, '', '']),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: colorPDF() },
    columnStyles: {
      3: { cellWidth: 30 },
      4: { cellWidth: 26 },
    },
  });

  const finalY = doc.lastAutoTable.finalY + 16;
  doc.setFontSize(9);
  doc.text('Firma del responsable: _______________________', 14, finalY);

  doc.save(`Toma_inventario_${slugArchivo(deposito.nombre)}_${hoyISO()}.pdf`);
}

function TomaInventarioView({ usuario, insumos, depositos, stock, configuracion }) {
  const depositosVisiblesList = depositosVisibles(usuario, depositos);
  const [depositoId, setDepositoId] = useState(depositosVisiblesList[0]?.id || '');
  const deposito = depositos.find((d) => d.id === depositoId);

  const filasInsumos = useMemo(() => {
    if (!deposito) return [];
    return insumos
      .map((i) => ({
        id: i.id,
        nombre: i.nombre,
        unidadMedida: i.unidadMedida,
        stockSistema: (stock[stockDocId(i.id, deposito.id)] || {}).cantidad || 0,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [insumos, stock, deposito]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Toma de Inventario</h1>
          <p>Generá la planilla de {L.un('deposito')} para contar físicamente, y descargala en PDF.</p>
        </div>
        {deposito && (
          <button className="btn btn-accent" onClick={() => exportarTomaInventarioPDF(deposito, filasInsumos, configuracion)}>
            Descargar PDF para contar
          </button>
        )}
      </div>

      <div className="filters-row">
        <select value={depositoId} onChange={(e) => setDepositoId(e.target.value)}>
          {depositosVisiblesList.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
        </select>
      </div>

      <div className="table-wrap">
        {filasInsumos.length === 0 ? <EmptyState text={`No hay ${L.pl('insumo')} para ${L.el('deposito')} elegid${L.o('deposito')}.`} /> : (
          <table>
            <thead><tr><th>{L.s('insumo')}</th><th>Unidad</th><th>Stock sistema</th></tr></thead>
            <tbody>
              {filasInsumos.map((i) => (
                <tr key={i.id}>
                  <td>{i.nombre}</td>
                  <td>{i.unidadMedida}</td>
                  <td className="qty">{i.stockSistema}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ajuste de Inventario: corrige el stock del sistema con lo contado en mano.
// Genera movimientos de tipo "ajuste" (no afectan el costo promedio) y deja
// un registro agrupado (cabecera + detalle) para auditoría, igual que
// Compras y Salidas.
// ---------------------------------------------------------------------------

function ConteoCompletoForm({ usuario, insumos, depositos, stock, onClose }) {
  const depositosOperables = depositos.filter((d) => puedeOperarDeposito(usuario, d.id));
  const [depositoId, setDepositoId] = useState(depositosOperables[0]?.id || '');
  const deposito = depositos.find((d) => d.id === depositoId);
  const [contados, setContados] = useState({}); // insumoId -> valor tipeado (string)
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const filas = useMemo(() => {
    if (!deposito) return [];
    return insumos
      .map((i) => ({
        id: i.id,
        nombre: i.nombre,
        unidadMedida: i.unidadMedida,
        stockSistema: (stock[stockDocId(i.id, deposito.id)] || {}).cantidad || 0,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [insumos, stock, deposito]);

  function actualizarContado(insumoId, valor) {
    setContados((c) => ({ ...c, [insumoId]: valor }));
  }

  const filasConDiferencia = filas
    .filter((f) => contados[f.id] !== undefined && contados[f.id] !== '')
    .map((f) => ({ ...f, contado: Number(contados[f.id]), diferencia: Number(contados[f.id]) - f.stockSistema }))
    .filter((f) => f.diferencia !== 0);

  async function guardar(e) {
    e.preventDefault();
    setError('');
    if (!deposito) { setError(`Elegí ${L.un('deposito')}.`); return; }
    if (filasConDiferencia.length === 0) { setError('No cargaste ninguna diferencia para ajustar (todo lo contado coincide con el sistema, o no cargaste nada).'); return; }

    setGuardando(true);
    try {
      const ajusteRef = db.collection('ajustesInventario').doc();
      const detalleGuardado = [];
      const codigo = await siguienteCodigoOperacion('ajuste');

      for (const f of filasConDiferencia) {
        const insumo = { id: f.id, nombre: f.nombre };
        await registrarMovimiento({
          insumo, deposito,
          tipo: f.diferencia > 0 ? 'entrada' : 'salida',
          cantidad: Math.abs(f.diferencia),
          esAjuste: true,
          motivo: 'Ajuste por toma de inventario',
          usuario,
          operacionTipo: 'ajuste', operacionCodigo: codigo,
        });
        detalleGuardado.push({ insumoId: f.id, insumoNombre: f.nombre, stockSistema: f.stockSistema, stockContado: f.contado, diferencia: f.diferencia });
      }

      await ajusteRef.set({
        codigo,
        depositoId: deposito.id, depositoNombre: deposito.nombre,
        tipo: 'conteo_completo',
        detalle: detalleGuardado,
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fecha: firebase.firestore.FieldValue.serverTimestamp(),
      });

      onClose();
    } catch (err) {
      setError(textoError(err, 'No se pudo registrar el ajuste.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title={`Conteo completo de ${L.sl('deposito')}`} onClose={onClose} wide>
      <form onSubmit={guardar}>
        <div className="field">
          <label>{L.s('deposito')}</label>
          <select required value={depositoId} onChange={(e) => { setDepositoId(e.target.value); setContados({}); }}>
            <option value="">Seleccioná {L.un('deposito')}</option>
            {depositosOperables.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
          </select>
        </div>
        <div className="hint" style={{ marginBottom: 10 }}>
          Cargá la cantidad contada solo en {L.los('insumo')} donde encontraste una diferencia. Lo que dejes vacío no se toca.
        </div>

        {deposito && (
          <table className="detalle-table">
            <thead>
              <tr><th>{L.s('insumo')}</th><th className="col-cantidad">Stock sistema</th><th className="col-cantidad">Cantidad contada</th><th className="col-cantidad">Diferencia</th></tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const valor = contados[f.id];
                const diferencia = valor !== undefined && valor !== '' ? Number(valor) - f.stockSistema : null;
                return (
                  <tr key={f.id}>
                    <td>{f.nombre} <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>({f.unidadMedida})</span></td>
                    <td className="col-cantidad" style={{ paddingTop: 9 }}>{f.stockSistema}</td>
                    <td className="col-cantidad">
                      <input type="number" min="0" step="0.01" value={valor === undefined ? '' : valor} onChange={(e) => actualizarContado(f.id, e.target.value)} />
                    </td>
                    <td className="col-cantidad" style={{ paddingTop: 9, color: diferencia > 0 ? 'var(--success)' : diferencia < 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                      {diferencia !== null ? (diferencia > 0 ? `+${diferencia}` : diferencia) : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando || filasConDiferencia.length === 0}>
            {guardando ? 'Guardando...' : `Registrar ${filasConDiferencia.length} ajuste(s)`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AjusteRapidoForm({ usuario, insumos, depositos, stock, onClose }) {
  const depositosOperables = depositos.filter((d) => puedeOperarDeposito(usuario, d.id));
  const [depositoId, setDepositoId] = useState(depositosOperables[0]?.id || '');
  const [insumoTexto, setInsumoTexto] = useState('');
  const [cantidadReal, setCantidadReal] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const deposito = depositos.find((d) => d.id === depositoId);
  const insumo = insumos.find((i) => i.nombre.trim().toLowerCase() === insumoTexto.trim().toLowerCase());
  const stockSistema = insumo && deposito ? ((stock[stockDocId(insumo.id, deposito.id)] || {}).cantidad || 0) : null;
  const diferencia = stockSistema !== null && cantidadReal !== '' ? Number(cantidadReal) - stockSistema : null;

  async function guardar(e) {
    e.preventDefault();
    setError('');
    if (!deposito || !insumo || cantidadReal === '') {
      setError(`Completá ${L.sl('deposito')}, ${L.un('insumo')} que exista en el catálogo, y la cantidad real.`);
      return;
    }
    if (diferencia === 0) {
      setError('La cantidad contada es igual a la del sistema, no hay nada que ajustar.');
      return;
    }
    setGuardando(true);
    try {
      const codigo = await siguienteCodigoOperacion('ajuste');
      await registrarMovimiento({
        insumo, deposito,
        tipo: diferencia > 0 ? 'entrada' : 'salida',
        cantidad: Math.abs(diferencia),
        esAjuste: true,
        motivo: 'Ajuste rápido de inventario',
        usuario,
        operacionTipo: 'ajuste', operacionCodigo: codigo,
      });

      await db.collection('ajustesInventario').add({
        codigo,
        depositoId: deposito.id, depositoNombre: deposito.nombre,
        tipo: 'ajuste_rapido',
        detalle: [{ insumoId: insumo.id, insumoNombre: insumo.nombre, stockSistema, stockContado: Number(cantidadReal), diferencia }],
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fecha: firebase.firestore.FieldValue.serverTimestamp(),
      });

      onClose();
    } catch (err) {
      setError(textoError(err, 'No se pudo registrar el ajuste.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title={`Ajuste rápido de ${L.un('insumo')}`} onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>{L.s('deposito')}</label>
          <select required value={depositoId} onChange={(e) => setDepositoId(e.target.value)}>
            <option value="">Seleccioná {L.un('deposito')}</option>
            {depositosOperables.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
          </select>
        </div>
        <div className="field">
          <label>{L.s('insumo')}</label>
          <datalist id="lista-insumos-ajuste">
            {insumos.map((i) => <option key={i.id} value={i.nombre} />)}
          </datalist>
          <input list="lista-insumos-ajuste" placeholder="Escribí para buscar" value={insumoTexto} onChange={(e) => setInsumoTexto(e.target.value)} />
        </div>
        {stockSistema !== null && (
          <div className="hint" style={{ marginBottom: 10 }}>Stock actual en el sistema: <strong>{stockSistema}</strong></div>
        )}
        <div className="field">
          <label>Cantidad real (contada)</label>
          <input type="number" min="0" step="0.01" value={cantidadReal} onChange={(e) => setCantidadReal(e.target.value)} />
        </div>
        {diferencia !== null && (
          <div className="hint" style={{ marginBottom: 10, color: diferencia > 0 ? 'var(--success)' : diferencia < 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
            Diferencia: {diferencia > 0 ? `+${diferencia}` : diferencia}
          </div>
        )}
        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Registrar ajuste'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AjusteDetalleModal({ ajuste, onClose }) {
  return (
    <Modal title={`Ajuste — ${ajuste.depositoNombre}`} onClose={onClose} wide>
      <div className="filters-row" style={{ marginBottom: 14 }}>
        <div><strong>{L.s('deposito')}:</strong> {ajuste.depositoNombre}</div>
        <div><strong>Tipo:</strong> {ajuste.tipo === 'conteo_completo' ? 'Conteo completo' : 'Ajuste rápido'}</div>
        <div><strong>Registrado por:</strong> {ajuste.usuarioNombre}</div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{L.s('insumo')}</th><th>Stock sistema</th><th>Stock contado</th><th>Diferencia</th></tr></thead>
          <tbody>
            {(ajuste.detalle || []).map((d, idx) => (
              <tr key={idx}>
                <td>{d.insumoNombre}</td>
                <td className="qty">{d.stockSistema}</td>
                <td className="qty">{d.stockContado}</td>
                <td className="qty" style={{ color: d.diferencia > 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {d.diferencia > 0 ? `+${d.diferencia}` : d.diferencia}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="modal-actions">
        <BotonComprobante tipo="ajuste" cabecera={ajuste} etiqueta="Imprimir comprobante" estilo={{ padding: '8px 14px', fontSize: 13 }} />
        <button className="btn btn-primary" onClick={onClose}>Cerrar</button>
      </div>
    </Modal>
  );
}

function AjusteInventarioView({ usuario, insumos, depositos, stock }) {
  const [modalConteo, setModalConteo] = useState(false);
  const [modalRapido, setModalRapido] = useState(false);
  const [ajustes, setAjustes] = useState([]);
  const [verAjuste, setVerAjuste] = useState(null);

  useEffect(() => {
    const unsub = db.collection('ajustesInventario').orderBy('fecha', 'desc').limit(100)
      .onSnapshot((snap) => setAjustes(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  const visibles = ajustes.filter((a) => puedeVerDeposito(usuario, a.depositoId));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Ajuste de Inventario</h1>
          <p>Corregí el stock del sistema según lo contado físicamente. Genera un ajuste auditado{CONFIG.controlValores ? ', sin afectar el costo promedio' : ''}.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={() => setModalRapido(true)}>Ajuste rápido</button>
          <button className="btn btn-accent" onClick={() => setModalConteo(true)}>+ Conteo completo</button>
        </div>
      </div>

      <div className="table-wrap">
        {visibles.length === 0 ? <EmptyState text="No hay ajustes de inventario registrados todavía." /> : (
          <table>
            <thead><tr><th>Código</th><th>Fecha</th><th>{L.s('deposito')}</th><th>Tipo</th><th>Ítems ajustados</th><th>Registrado por</th><th></th></tr></thead>
            <tbody>
              {visibles.map((a) => (
                <tr key={a.id}>
                  <td className="qty" style={{ fontSize: 12 }}>{a.codigo || '-'}</td>
                  <td className="nowrap">{formatFecha(a.fecha)}</td>
                  <td>{a.depositoNombre}</td>
                  <td>{a.tipo === 'conteo_completo' ? 'Conteo completo' : 'Ajuste rápido'}</td>
                  <td className="qty">{(a.detalle || []).length}</td>
                  <td>{a.usuarioNombre}</td>
                  <td className="acciones">
                    <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setVerAjuste(a)}>Ver</button>
                    <BotonComprobante tipo="ajuste" cabecera={a} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalConteo && <ConteoCompletoForm usuario={usuario} insumos={insumos} depositos={depositos} stock={stock} onClose={() => setModalConteo(false)} />}
      {modalRapido && <AjusteRapidoForm usuario={usuario} insumos={insumos} depositos={depositos} stock={stock} onClose={() => setModalRapido(false)} />}
      {verAjuste && <AjusteDetalleModal ajuste={verAjuste} onClose={() => setVerAjuste(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Catálogos de ubicación (Pisos, Racks, Filas, Columnas)
// Colecciones planas con un solo campo "nombre" — se reutiliza el mismo
// formulario/tabla para todas, cambiando solo la colección y la etiqueta.
// Los niveles (y sus nombres) se configuran en CONFIG.ubicaciones.niveles.
// ---------------------------------------------------------------------------

const COLECCION_UBICACION = { piso: 'pisos', rack: 'racks', fila: 'filas', columna: 'columnas' };

function CatalogoSimpleForm({ coleccion, item, clave, placeholder, onClose }) {
  const [nombre, setNombre] = useState(item ? item.nombre : '');
  const [guardando, setGuardando] = useState(false);

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    if (item) {
      await db.collection(coleccion).doc(item.id).update({ nombre });
    } else {
      await db.collection(coleccion).add({ nombre, activo: true });
    }
    setGuardando(false);
    onClose();
  }

  return (
    <Modal title={item ? L.editar(clave) : L.nuevo(clave)} onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Nombre</label>
          <input required value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={placeholder} autoFocus />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function CatalogoSimpleView({ coleccion, clave, placeholder, items, puedeEscribir }) {
  const [modal, setModal] = useState(null);

  async function eliminar(item) {
    if (!confirm(`¿Eliminar "${item.nombre}"? ${L.p('ubicacion')} que ya lo usan conservan el nombre guardado, pero no vas a poder elegirlo de nuevo.`)) return;
    await db.collection(coleccion).doc(item.id).delete();
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{L.p(clave)}</h1>
        </div>
        {puedeEscribir && <button className="btn btn-accent" onClick={() => setModal('nuevo')}>+ {L.nuevo(clave)}</button>}
      </div>

      <div className="table-wrap">
        {items.length === 0 ? <EmptyState text={L.ninguno(clave)} /> : (
          <table>
            <thead><tr><th>Nombre</th>{puedeEscribir && <th></th>}</tr></thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id}>
                  <td>{it.nombre}</td>
                  {puedeEscribir && (
                    <td className="acciones">
                      <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setModal(it)}>Editar</button>
                      <button className="btn btn-danger" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => eliminar(it)}>Eliminar</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modal && (
        <CatalogoSimpleForm
          coleccion={coleccion} clave={clave} placeholder={placeholder}
          item={modal === 'nuevo' ? null : modal}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

function CatalogosUbicacionView({ usuario, pisos, racks, filas, columnas }) {
  const niveles = nivelesUbicacion();
  const [tab, setTab] = useState(niveles[0] ? niveles[0].clave : '');
  const puedeEscribir = tienePermiso(usuario.rol, 'gestionarCatalogosUbicacion');
  const listas = { piso: pisos, rack: racks, fila: filas, columna: columnas };
  const actual = niveles.find((n) => n.clave === tab) || niveles[0];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Catálogos de {L.sl('ubicacion')}</h1>
          <p>
            Lugares físicos ({niveles.map((n) => n.singular).join(' / ') || 'sin niveles'}) que se usan al asignar {L.el('ubicacion')} de {L.un('insumo')}.
            {L.p('deposito')} se administran en su propio menú.
          </p>
        </div>
      </div>
      {niveles.length === 0 ? (
        <EmptyState text="No hay niveles de ubicación habilitados en la configuración de la empresa." />
      ) : (
        <React.Fragment>
          <div className="tabs">
            {niveles.map((n) => (
              <div key={n.clave} className={`tab ${actual.clave === n.clave ? 'active' : ''}`} onClick={() => setTab(n.clave)}>{L.p(n.clave)}</div>
            ))}
          </div>
          <CatalogoSimpleView
            key={actual.clave}
            coleccion={COLECCION_UBICACION[actual.clave]} clave={actual.clave}
            placeholder={actual.ejemplo || ''} items={listas[actual.clave]} puedeEscribir={puedeEscribir}
          />
        </React.Fragment>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ubicaciones: DÓNDE está guardado físicamente cada artículo.
// Cada registro une un artículo del catálogo con un lugar:
//   Depósito → Piso → Rack → Fila → Columna (niveles configurables)
// Un mismo artículo puede tener varias ubicaciones (ej. en dos racks).
// La foto NO se carga acá: es la del artículo.
//
// Colección "ubicaciones" — LECTURA PÚBLICA a propósito, para que la etiqueta
// QR (ubicacion.html) se pueda abrir sin login. Por eso guarda una copia del
// nombre y la miniatura del artículo (se actualizan al editar el artículo).
// ---------------------------------------------------------------------------

function ubicacionHabilitada(clave) {
  const def = CONFIG.ubicaciones.niveles[clave];
  return !!def && def.habilitado !== false;
}

// Pares [etiqueta, valor]: Depósito → Piso → Rack → Fila → Columna
function partesUbicacion(u) {
  const out = [[L.s('deposito'), u.depositoNombre]];
  ['piso', 'rack', 'fila', 'columna'].forEach((k) => {
    if (ubicacionHabilitada(k)) out.push([L.s(k), u[`${k}Nombre`]]);
  });
  return out;
}

// Ubicación legible en dos renglones: depósito (negrita) y debajo el lugar
function UbicacionTexto({ u }) {
  const partes = partesUbicacion(u);
  const deposito = partes[0] ? partes[0][1] : '';
  const lugar = partes.slice(1).map(([, v]) => v).filter(Boolean).join(' · ');
  return (
    <div style={{ lineHeight: 1.35 }}>
      <div style={{ fontWeight: 500 }}>{deposito || '-'}</div>
      {lugar && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{lugar}</div>}
    </div>
  );
}

// Fecha y hora en dos renglones (ocupa la mitad de ancho en tablas con muchas columnas)
function FechaHora({ valor }) {
  if (!valor) return '-';
  const d = valor.toDate ? valor.toDate() : new Date(valor);
  return (
    <div style={{ lineHeight: 1.3 }}>
      <div>{d.toLocaleDateString(CONFIG.regional.locale, { day: '2-digit', month: '2-digit', year: 'numeric' })}</div>
      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{d.toLocaleTimeString(CONFIG.regional.locale, { hour: '2-digit', minute: '2-digit' })}</div>
    </div>
  );
}

function textoUbicacion(u) {
  return partesUbicacion(u).map(([, v]) => v).filter(Boolean).join(' / ');
}

function formatearCodigoUbicacion(numero) {
  const prefijo = CONFIG.ubicaciones.prefijoCodigo || 'UBI';
  const digitos = Number(CONFIG.ubicaciones.digitosCodigo) || 5;
  return `${prefijo}-${String(numero).padStart(digitos, '0')}`;
}

// Devuelve el ancho/alto real de una imagen (dataURL), para poder calcularle
// un tamaño en el PDF que respete la proporción original y no la estire.
function obtenerDimensionesImagen(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 1, height: 1 });
    img.src = dataUrl;
  });
}

// Genera la imagen del QR (PNG base64) en el navegador, sin servicios externos.
function generarQRDataURL(texto, tamano) {
  return new Promise((resolve) => {
    const contenedor = document.createElement('div');
    contenedor.style.position = 'fixed';
    contenedor.style.left = '-9999px';
    document.body.appendChild(contenedor);
    new QRCode(contenedor, { text: texto, width: tamano || 240, height: tamano || 240, correctLevel: QRCode.CorrectLevel.M });
    setTimeout(() => {
      const canvas = contenedor.querySelector('canvas');
      const dataUrl = canvas ? canvas.toDataURL('image/png') : '';
      document.body.removeChild(contenedor);
      resolve(dataUrl);
    }, 80);
  });
}

// URL de la página pública del QR, relativa a donde corre la app (sirve en
// local y en GitHub Pages sin hardcodear el dominio).
function urlFichaUbicacion(id) {
  const base = new URL('ubicacion.html', window.location.href).href.split('?')[0].split('#')[0];
  return `${base}?id=${id}`;
}

async function fotoGrandeArticulo(articuloId) {
  try {
    const snap = await db.collection('insumosFoto').doc(articuloId).get();
    return snap.exists ? snap.data().foto || '' : '';
  } catch (e) {
    return '';
  }
}

async function exportarFichaUbicacionPDF(u, insumo, configuracion) {
  const qrDataUrl = await generarQRDataURL(urlFichaUbicacion(u.id), 300);
  const foto = (await fotoGrandeArticulo(u.articuloId)) || (insumo && insumo.fotoMini) || u.articuloFotoMini || '';

  const doc = new jspdf.jsPDF();
  let y = encabezadoPDF(doc, configuracion, `Ficha de ${L.sl('ubicacion')}`) + 4;
  doc.setFontSize(15);
  doc.text(insumo ? insumo.nombre : u.articuloNombre, 14, y);
  y += 6;
  doc.setFontSize(10);
  doc.setTextColor(120);
  doc.text(u.codigo || '', 14, y);
  doc.setTextColor(0);
  y += 8;

  if (foto) {
    try {
      const dim = await obtenerDimensionesImagen(foto);
      const maxAncho = 120;
      const maxAlto = 70;
      let ancho = maxAncho;
      let alto = (dim.height / dim.width) * ancho;
      if (alto > maxAlto) { alto = maxAlto; ancho = (dim.width / dim.height) * alto; }
      doc.addImage(foto, 'JPEG', 14, y, ancho, alto);
      y += alto + 6;
    } catch (e) { /* foto inválida, seguimos sin ella */ }
  }

  doc.addImage(qrDataUrl, 'PNG', 14, y, 55, 55);
  const xTexto = 78;
  let yTexto = y + 6;
  doc.setFontSize(10);
  const lineas = [
    [L.s('insumo'), insumo ? insumo.nombre : u.articuloNombre],
    ['Cantidad', u.cantidad != null ? `${u.cantidad} ${u.articuloUnidad || ''}` : '-'],
    ...partesUbicacion(u).map(([etiqueta, valor]) => [etiqueta, valor || '-']),
  ];
  lineas.forEach(([label, valor]) => {
    doc.setFont(undefined, 'bold');
    doc.text(`${label}:`, xTexto, yTexto);
    doc.setFont(undefined, 'normal');
    doc.text(doc.splitTextToSize(String(valor), 80), xTexto + 30, yTexto);
    yTexto += 6;
  });

  y += 62;
  if (u.descripcion) {
    doc.setFontSize(9);
    doc.text('Observación:', 14, y);
    const partido = doc.splitTextToSize(u.descripcion, 180);
    doc.text(partido, 14, y + 5);
  }

  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text('Escaneá el código QR para ver esta ficha desde el celular.', 14, 285);
  doc.save(`${slugArchivo(L.s('ubicacion'))}_${u.codigo || ''}_${slugArchivo(u.articuloNombre)}.pdf`);
}

// Plancha de etiquetas QR para imprimir y pegar en los estantes
async function exportarEtiquetasQRPDF(lista, insumosPorId, configuracion) {
  const doc = new jspdf.jsPDF();
  const cols = 3;
  const marginX = 12;
  const marginY = 16;
  const cellW = 62;
  const cellH = 72;
  let col = 0;
  let row = 0;

  doc.setFontSize(12);
  doc.text(`${configuracion.nombreEmpresa || CONFIG.empresa.nombre} — Etiquetas de ${L.pl('ubicacion')}`, marginX, 10);

  for (const u of lista) {
    const qrDataUrl = await generarQRDataURL(urlFichaUbicacion(u.id), 200);
    const ins = insumosPorId[u.articuloId];
    const x = marginX + col * cellW;
    const yPos = marginY + row * cellH;

    doc.setDrawColor(210);
    doc.rect(x, yPos, cellW - 4, cellH - 4);
    doc.addImage(qrDataUrl, 'PNG', x + (cellW - 4 - 38) / 2, yPos + 3, 38, 38);
    doc.setFontSize(8);
    doc.setTextColor(20);
    const nombre = doc.splitTextToSize(ins ? ins.nombre : u.articuloNombre, cellW - 8).slice(0, 2);
    doc.text(nombre, x + 2, yPos + 46);
    doc.setFontSize(7);
    doc.setTextColor(90);
    const lugar = doc.splitTextToSize(textoUbicacion(u), cellW - 8).slice(0, 2);
    doc.text(lugar, x + 2, yPos + 46 + nombre.length * 3.5);
    doc.setTextColor(140);
    doc.text(u.codigo || '', x + 2, yPos + cellH - 7);
    doc.setTextColor(20);

    col++;
    if (col >= cols) {
      col = 0;
      row++;
      if (marginY + (row + 1) * cellH > 285) {
        doc.addPage();
        row = 0;
      }
    }
  }

  doc.save(`Etiquetas_QR_${slugArchivo(L.pl('ubicacion'))}_${hoyISO()}.pdf`);
}

function UbicacionForm({ ubicacion, usuario, insumos, depositos, ubicaciones, pisos, racks, filas, columnas, articuloInicial, onClose }) {
  const depositosOperables = depositos.filter((d) => puedeOperarDeposito(usuario, d.id));
  const insumoInicial = ubicacion
    ? insumos.find((i) => i.id === ubicacion.articuloId)
    : articuloInicial || null;
  const [articuloTexto, setArticuloTexto] = useState(insumoInicial ? insumoInicial.nombre : (ubicacion ? ubicacion.articuloNombre : ''));
  const [form, setForm] = useState(ubicacion ? {
    cantidad: ubicacion.cantidad != null ? String(ubicacion.cantidad) : '',
    descripcion: ubicacion.descripcion || '',
    depositoId: ubicacion.depositoId || '',
    pisoId: ubicacion.pisoId || '', rackId: ubicacion.rackId || '', filaId: ubicacion.filaId || '', columnaId: ubicacion.columnaId || '',
  } : {
    cantidad: '', descripcion: '',
    depositoId: depositosOperables[0]?.id || '', pisoId: '', rackId: '', filaId: '', columnaId: '',
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const articulo = insumos.find((i) => i.nombre.trim().toLowerCase() === articuloTexto.trim().toLowerCase());
  const listas = { piso: pisos, rack: racks, fila: filas, columna: columnas };

  function nombreDe(lista, id) {
    const it = lista.find((x) => x.id === id);
    return it ? it.nombre : '';
  }

  function selector(clave) {
    const campo = `${clave}Id`;
    return (
      <div className="field" style={{ flex: 1, minWidth: 110 }} key={clave}>
        <label>{L.s(clave)}</label>
        <select value={form[campo] || ''} onChange={(e) => setForm({ ...form, [campo]: e.target.value })}>
          <option value="">-</option>
          {listas[clave].map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
      </div>
    );
  }

  async function guardar(e) {
    e.preventDefault();
    setError('');
    if (!articulo) { setError(`Elegí ${L.un('insumo')} de la lista (tiene que existir en el catálogo).`); return; }
    if (!form.depositoId) { setError(`Elegí ${L.el('deposito')}.`); return; }

    // Evita cargar dos veces el mismo artículo en exactamente el mismo lugar
    const mismoLugar = (u) => u.articuloId === articulo.id && u.depositoId === form.depositoId
      && ['piso', 'rack', 'fila', 'columna'].every((k) => (u[`${k}Id`] || '') === (form[`${k}Id`] || ''));
    const duplicada = ubicaciones.find((u) => mismoLugar(u) && (!ubicacion || u.id !== ubicacion.id));
    if (duplicada) {
      setError(`"${articulo.nombre}" ya tiene esa ${L.sl('ubicacion')} (${duplicada.codigo}). Editá esa en lugar de crear otra.`);
      return;
    }

    setGuardando(true);
    try {
      const datos = {
        articuloId: articulo.id,
        articuloNombre: articulo.nombre,
        articuloFotoMini: articulo.fotoMini || '',
        articuloUnidad: articulo.unidadMedida || '',
        cantidad: form.cantidad === '' ? null : Number(form.cantidad),
        descripcion: form.descripcion.trim(),
        depositoId: form.depositoId, depositoNombre: nombreDe(depositos, form.depositoId),
        usuarioId: usuario.uid, usuarioNombre: usuario.nombre || usuario.email,
        fechaActualizacion: firebase.firestore.FieldValue.serverTimestamp(),
      };
      ['piso', 'rack', 'fila', 'columna'].forEach((k) => {
        const id = ubicacionHabilitada(k) ? form[`${k}Id`] || '' : '';
        datos[`${k}Id`] = id;
        datos[`${k}Nombre`] = nombreDe(listas[k], id);
      });

      if (ubicacion) {
        await db.collection('ubicaciones').doc(ubicacion.id).update(datos);
      } else {
        // Código secuencial (UBI-00001...) con contador atómico, igual que la
        // numeración de movimientos: nunca se repite aunque carguen dos a la vez.
        const nuevoRef = db.collection('ubicaciones').doc();
        const contadorRef = db.collection('contadores').doc('ubicaciones');
        await db.runTransaction(async (tx) => {
          const contadorSnap = await tx.get(contadorRef);
          const numero = (contadorSnap.exists ? contadorSnap.data().ultimo : 0) + 1;
          tx.set(contadorRef, { ultimo: numero }, { merge: true });
          tx.set(nuevoRef, { ...datos, codigo: formatearCodigoUbicacion(numero), fechaAlta: firebase.firestore.FieldValue.serverTimestamp() });
        });
      }
      onClose();
    } catch (err) {
      setError(textoError(err, 'No se pudo guardar.'));
    } finally {
      setGuardando(false);
    }
  }

  const faltanCatalogos = nivelesUbicacion().filter((n) => listas[n.clave].length === 0);

  return (
    <Modal title={ubicacion ? `Editar ${L.sl('ubicacion')}` : `Asignar ${L.sl('ubicacion')}`} onClose={onClose} wide>
      <form onSubmit={guardar}>
        {ubicacion ? (
          <div className="hint" style={{ marginBottom: 10, fontFamily: 'var(--font-mono)', fontSize: 13 }}>Código: {ubicacion.codigo || '-'}</div>
        ) : (
          <div className="hint" style={{ marginBottom: 10 }}>El código ({formatearCodigoUbicacion(1)}, etc.) se asigna automáticamente al guardar.</div>
        )}

        <datalist id="lista-articulos-ubicacion">
          {insumos.map((i) => <option key={i.id} value={i.nombre} />)}
        </datalist>
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          <MiniaturaArticulo insumo={articulo} tamano={72} />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <div className="field" style={{ flex: 3 }}>
                <label>{L.s('insumo')}</label>
                <input
                  required list="lista-articulos-ubicacion" autoFocus={!ubicacion && !articuloInicial}
                  placeholder={`Escribí para buscar ${L.un('insumo')} del catálogo`}
                  value={articuloTexto} onChange={(e) => setArticuloTexto(e.target.value)}
                />
                {articuloTexto.trim() && !articulo && <div className="hint" style={{ color: 'var(--danger)' }}>No existe en el catálogo. Primero crealo en "{L.p('insumo')}".</div>}
                {articulo && (
                  <div className="hint">
                    Unidad: {articulo.unidadMedida}
                    {(() => {
                      const otras = ubicaciones.filter((u) => u.articuloId === articulo.id && (!ubicacion || u.id !== ubicacion.id));
                      return otras.length > 0 ? ` · Ya está en: ${otras.map(textoUbicacion).join(' | ')}` : '';
                    })()}
                  </div>
                )}
              </div>
              <div className="field" style={{ flex: 1 }}>
                <label>Cantidad aquí (opcional)</label>
                <input type="number" min="0" step="0.01" value={form.cantidad} onChange={(e) => setForm({ ...form, cantidad: e.target.value })} />
              </div>
            </div>
          </div>
        </div>

        <label style={{ fontSize: 12.5, fontWeight: 500, display: 'block', margin: '4px 0 6px' }}>{L.s('ubicacion')} física</label>
        {faltanCatalogos.length > 0 && (
          <div className="hint" style={{ marginBottom: 8 }}>
            {faltanCatalogos.map((n) => n.plural).join(', ')} todavía sin opciones cargadas — se crean desde el menú "Catálogos de {L.sl('ubicacion')}".
          </div>
        )}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: 1, minWidth: 130 }}>
            <label>{L.s('deposito')}</label>
            <select required value={form.depositoId} onChange={(e) => setForm({ ...form, depositoId: e.target.value })}>
              <option value="">Seleccioná</option>
              {depositosOperables.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </div>
          {['piso', 'rack', 'fila', 'columna'].filter(ubicacionHabilitada).map((k) => selector(k))}
        </div>

        <div className="field">
          <label>Observación (opcional)</label>
          <textarea rows="2" value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} placeholder="Ej: caja azul, segundo estante desde abajo" />
        </div>

        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function QRUbicacionModal({ ubicacion, insumo, configuracion, onClose }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const url = urlFichaUbicacion(ubicacion.id);

  useEffect(() => {
    generarQRDataURL(url, 220).then(setQrDataUrl);
  }, [url]);

  return (
    <Modal title={`QR — ${insumo ? insumo.nombre : ubicacion.articuloNombre}`} onClose={onClose}>
      <div className="hint" style={{ marginBottom: 4, fontFamily: 'var(--font-mono)', fontSize: 13 }}>Código: {ubicacion.codigo || '-'}</div>
      <div className="hint" style={{ marginBottom: 10 }}>{textoUbicacion(ubicacion)}</div>
      <div style={{ textAlign: 'center', marginBottom: 14 }}>
        {qrDataUrl ? <img src={qrDataUrl} alt="QR" style={{ width: 200, height: 200 }} /> : <div style={{ height: 200 }} />}
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 8, wordBreak: 'break-all' }}>{url}</div>
      </div>
      <div className="modal-actions">
        <button className="btn btn-outline" onClick={onClose}>Cerrar</button>
        <button className="btn btn-primary" onClick={() => exportarFichaUbicacionPDF(ubicacion, insumo, configuracion)}>Descargar ficha PDF</button>
      </div>
    </Modal>
  );
}

function UbicacionesView({ usuario, ubicaciones, insumos, depositos, pisos, racks, filas, columnas, configuracion }) {
  const [modal, setModal] = useState(null); // null | 'nuevo' | ubicacion
  const [modalQR, setModalQR] = useState(null);
  const [verFoto, setVerFoto] = useState(null);
  const [seleccionados, setSeleccionados] = useState(new Set());
  const [busqueda, setBusqueda] = useState('');
  const [filtroDeposito, setFiltroDeposito] = useState('');

  const puedeEscribir = tienePermiso(usuario.rol, 'gestionarUbicaciones');
  const puedeEliminar = tienePermiso(usuario.rol, 'eliminarUbicaciones');
  const depositosVisiblesList = depositosVisibles(usuario, depositos);
  const insumosPorId = useMemo(() => Object.fromEntries(insumos.map((i) => [i.id, i])), [insumos]);

  // Se muestra el nombre/foto ACTUAL del artículo (por si lo renombraron)
  const nombreArticulo = (u) => (insumosPorId[u.articuloId] || {}).nombre || u.articuloNombre;

  const visibles = ubicaciones
    .filter((u) => puedeVerDeposito(usuario, u.depositoId))
    .filter((u) => !filtroDeposito || u.depositoId === filtroDeposito)
    .filter((u) => {
      if (!busqueda) return true;
      const t = busqueda.toLowerCase();
      return [nombreArticulo(u), u.codigo, textoUbicacion(u), u.descripcion].some((v) => (v || '').toLowerCase().includes(t));
    })
    .sort((a, b) => nombreArticulo(a).localeCompare(nombreArticulo(b)) || textoUbicacion(a).localeCompare(textoUbicacion(b)));

  function toggleSeleccion(id) {
    setSeleccionados((s) => {
      const nuevo = new Set(s);
      if (nuevo.has(id)) nuevo.delete(id); else nuevo.add(id);
      return nuevo;
    });
  }

  function toggleTodos() {
    setSeleccionados((s) => (s.size === visibles.length ? new Set() : new Set(visibles.map((u) => u.id))));
  }

  async function eliminar(u) {
    if (!confirm(`¿Quitar ${L.el('ubicacion')} ${u.codigo} de "${nombreArticulo(u)}"? El ${L.sl('insumo')} y su stock no se tocan.`)) return;
    await db.collection('ubicaciones').doc(u.id).delete();
  }

  async function imprimirSeleccionados() {
    const lista = visibles.filter((u) => seleccionados.has(u.id));
    if (lista.length === 0) return;
    await exportarEtiquetasQRPDF(lista, insumosPorId, configuracion);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{L.p('ubicacion')}</h1>
          <p>Dónde está guardado físicamente cada {L.sl('insumo')} ({['deposito', ...nivelesUbicacion().map((n) => n.clave)].map((k) => L.s(k)).join(' / ')}), con etiqueta QR.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {seleccionados.size > 0 && (
            <button className="btn btn-outline" onClick={imprimirSeleccionados}>Imprimir QR ({seleccionados.size})</button>
          )}
          {puedeEscribir && <button className="btn btn-accent" onClick={() => setModal('nuevo')}>+ Asignar {L.sl('ubicacion')}</button>}
        </div>
      </div>

      <div className="filters-row">
        <input placeholder={`Buscar ${L.sl('insumo')}, código o lugar...`} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        <select value={filtroDeposito} onChange={(e) => setFiltroDeposito(e.target.value)}>
          <option value="">{L.todos('deposito')}</option>
          {depositosVisiblesList.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
        </select>
      </div>

      <div className="table-wrap">
        {visibles.length === 0 ? (
          <EmptyState text={ubicaciones.length === 0 ? `Todavía no se asignó ninguna ${L.sl('ubicacion')}. Usá "+ Asignar ${L.sl('ubicacion')}" y elegí ${L.un('insumo')} ya creado.` : 'No hay resultados para ese filtro.'} />
        ) : (
          <table>
            <thead>
              <tr>
                <th><input type="checkbox" checked={seleccionados.size > 0 && seleccionados.size === visibles.length} onChange={toggleTodos} title="Seleccionar todas" /></th>
                <th></th><th>Código</th><th>{L.s('insumo')}</th><th>Cantidad</th><th>{L.s('ubicacion')}</th><th>Observación</th><th></th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((u) => {
                const ins = insumosPorId[u.articuloId];
                const paraMiniatura = ins || { nombre: u.articuloNombre, fotoMini: u.articuloFotoMini };
                return (
                  <tr key={u.id}>
                    <td><input type="checkbox" checked={seleccionados.has(u.id)} onChange={() => toggleSeleccion(u.id)} /></td>
                    <td style={{ width: 48 }}>
                      <MiniaturaArticulo insumo={paraMiniatura} onClick={ins && ins.fotoMini ? () => setVerFoto(ins) : undefined} />
                    </td>
                    <td className="qty" style={{ fontSize: 12 }}>{u.codigo || '-'}</td>
                    <td>{nombreArticulo(u)}{!ins && <span className="role-badge" style={{ marginLeft: 6 }}>eliminado del catálogo</span>}</td>
                    <td className="qty">{u.cantidad != null ? `${u.cantidad} ${(ins && ins.unidadMedida) || u.articuloUnidad || ''}` : '-'}</td>
                    <td style={{ fontSize: 12.5, minWidth: 160 }}><UbicacionTexto u={u} /></td>
                    <td style={{ fontSize: 12.5 }}>{u.descripcion || '-'}</td>
                    <td className="acciones">
                      <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setModalQR(u)}>QR</button>
                      {puedeEscribir && puedeOperarDeposito(usuario, u.depositoId) && <button className="btn btn-outline" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => setModal(u)}>Editar</button>}
                      {puedeEliminar && <button className="btn btn-danger" style={{ padding: '5px 9px', fontSize: 12 }} onClick={() => eliminar(u)}>Quitar</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {modal && (
        <UbicacionForm
          ubicacion={modal === 'nuevo' ? null : modal}
          usuario={usuario} insumos={insumos} depositos={depositos} ubicaciones={ubicaciones}
          pisos={pisos} racks={racks} filas={filas} columnas={columnas}
          onClose={() => setModal(null)}
        />
      )}
      {modalQR && <QRUbicacionModal ubicacion={modalQR} insumo={insumosPorId[modalQR.articuloId]} configuracion={configuracion} onClose={() => setModalQR(null)} />}
      {verFoto && <FotoArticuloModal insumo={verFoto} onClose={() => setVerFoto(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Configuración (logo de la empresa)
// ---------------------------------------------------------------------------

// Redimensiona y comprime una imagen en el navegador antes de guardarla como
// base64 en Firestore (no usamos Firebase Storage para no sumar otra pieza
// a configurar). Con esto el logo pesa unos pocos KB, bien lejos del límite
// de 1MB por documento de Firestore.
function redimensionarImagen(file, maxAncho) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const escala = Math.min(1, maxAncho / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = img.width * escala;
        canvas.height = img.height * escala;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function ConfiguracionView({ configuracion }) {
  const [nombreEmpresa, setNombreEmpresa] = useState(configuracion.nombreEmpresaGuardado || '');
  const [logoPreview, setLogoPreview] = useState(configuracion.logoBase64 || '');
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');

  async function manejarArchivo(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      alert('Solo se aceptan imágenes PNG o JPG.');
      return;
    }
    const dataUrl = await redimensionarImagen(file, 300);
    setLogoPreview(dataUrl);
  }

  async function guardar() {
    setGuardando(true);
    setMensaje('');
    try {
      await db.collection('configuracion').doc('empresa').set({
        nombreEmpresa, logoBase64: logoPreview,
      }, { merge: true });
      setMensaje('Guardado.');
    } catch (err) {
      setMensaje(`Error: ${err.message || 'no se pudo guardar. Revisá las reglas de Firestore.'}`);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Configuración</h1>
          <p>Nombre y logo de la empresa, usados en el login, el menú y los reportes.</p>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 420 }}>
        <div className="field">
          <label>Nombre de la empresa</label>
          <input value={nombreEmpresa} onChange={(e) => setNombreEmpresa(e.target.value)} placeholder={CONFIG.empresa.nombre} />
          <div className="hint">Si lo dejás vacío se usa el nombre del archivo de configuración: "{CONFIG.empresa.nombre}".</div>
        </div>
        <div className="field">
          <label>Logo (PNG o JPG)</label>
          <input type="file" accept="image/png, image/jpeg" onChange={manejarArchivo} />
        </div>
        {logoPreview && (
          <div className="field">
            <label>Vista previa</label>
            <img src={logoPreview} alt="Logo" style={{ maxWidth: 160, maxHeight: 80, border: '1px solid var(--border)', borderRadius: 6, padding: 6 }} />
          </div>
        )}
        {mensaje && <div style={{ fontSize: 12.5, color: mensaje.startsWith('Error') ? 'var(--danger)' : 'var(--success)', marginBottom: 10 }}>{mensaje}</div>}
        <button className="btn btn-primary" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
      </div>

      <ResumenConfiguracion />
    </div>
  );
}

// Muestra (solo lectura) lo que viene de config/empresa.config.js, para que el
// Admin pueda confirmar de un vistazo con qué configuración está corriendo.
function ResumenConfiguracion() {
  const modulos = Object.entries(CONFIG.modulos);
  const filas = [
    ['ID de empresa', CONFIG.empresa.id],
    ['Proyecto Firebase', CONFIG.firebase.projectId],
    ['País / formato', `${CONFIG.regional.pais} · ${CONFIG.regional.locale}`],
    ['Control de valores', CONFIG.controlValores ? `Sí — ${CONFIG.regional.moneda.codigo} (${formatMoneda(1234567.891)})` : 'No (solo cantidades)'],
    ['Identificador fiscal', CONFIG.regional.identificadorFiscal],
    ['Ingreso sin factura', CONFIG.movimientos.entradaManual ? 'Sí' : 'No'],
    ['Texto en mayúsculas', CONFIG.formularios.mayusculas ? 'Sí' : 'No'],
    ['Versión de la app', APP_VERSION],
  ];
  return (
    <div className="card" style={{ maxWidth: 560, marginTop: 18 }}>
      <h2 style={{ fontSize: 15, marginTop: 0 }}>Configuración técnica (archivo)</h2>
      <p className="hint" style={{ marginTop: 0 }}>
        Esto se define en <code>config/empresa.config.js</code> del repositorio de la empresa — no se cambia desde acá.
      </p>
      <div className="table-wrap" style={{ border: 'none' }}>
        <table>
          <tbody>
            {filas.map(([k, v]) => <tr key={k}><td style={{ color: 'var(--text-muted)' }}>{k}</td><td>{v}</td></tr>)}
            <tr>
              <td style={{ color: 'var(--text-muted)' }}>Módulos</td>
              <td>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {modulos.map(([id, on]) => (
                    <span key={id} className={`bin-tag ${on ? '' : 'low'}`}>{id}{on ? '' : ' (off)'}</span>
                  ))}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reportes (stock actual + historial), exportables a Excel y PDF
// ---------------------------------------------------------------------------

function ReportesView({ usuario, insumos, depositos, sectores, stock, configuracion }) {
  const [tab, setTab] = useState('stock');
  const conSectores = moduloActivo('sectores');
  const [movimientos, setMovimientos] = useState([]);
  const [filtroDeposito, setFiltroDeposito] = useState('');
  const [filtroInsumo, setFiltroInsumo] = useState('');
  const [filtroSector, setFiltroSector] = useState('');
  const [filtrosStock, setFiltrosStock] = useState({ insumo: '', cantidad: '', minimo: '', alerta: '' });
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  function setFiltroStock(campo, valor) {
    setFiltrosStock((f) => ({ ...f, [campo]: valor }));
  }

  useEffect(() => {
    const unsub = db.collection('movimientos').orderBy('fecha', 'desc').limit(1000)
      .onSnapshot((snap) => setMovimientos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  const depositosVisiblesList = depositosVisibles(usuario, depositos);

  const filasStock = useMemo(() => {
    const out = [];
    insumos.forEach((insumo) => {
      depositosVisiblesList.forEach((dep) => {
        if (filtroDeposito && dep.id !== filtroDeposito) return;
        const s = stock[stockDocId(insumo.id, dep.id)];
        const cantidad = s ? s.cantidad : 0;
        const alerta = cantidad <= insumo.stockMinimo ? 'SI' : 'NO';

        if (filtrosStock.insumo && !insumo.nombre.toLowerCase().includes(filtrosStock.insumo.toLowerCase())) return;
        if (filtrosStock.cantidad !== '' && cantidad !== Number(filtrosStock.cantidad)) return;
        if (filtrosStock.minimo !== '' && insumo.stockMinimo !== Number(filtrosStock.minimo)) return;
        if (filtrosStock.alerta && alerta !== filtrosStock.alerta) return;

        out.push({
          [L.s('insumo')]: insumo.nombre,
          [L.s('deposito')]: dep.nombre,
          Cantidad: cantidad,
          Unidad: insumo.unidadMedida,
          Minimo: insumo.stockMinimo,
          Alerta: alerta,
        });
      });
    });
    return out;
  }, [insumos, depositosVisiblesList, stock, filtroDeposito, filtrosStock]);

  const filasHistorial = useMemo(() => {
    return movimientos
      .filter((m) => puedeVerDeposito(usuario, m.depositoId))
      .filter((m) => !filtroDeposito || m.depositoId === filtroDeposito)
      .filter((m) => !filtroInsumo || m.insumoId === filtroInsumo)
      .filter((m) => !filtroSector || m.sectorId === filtroSector)
      .filter((m) => {
        if (!m.fecha || !m.fecha.toDate) return true;
        const f = m.fecha.toDate();
        if (desde && f < new Date(desde)) return false;
        if (hasta && f > new Date(hasta + 'T23:59:59')) return false;
        return true;
      })
      .map((m) => ({
        Numero: m.numero || '',
        Operacion: m.operacionCodigo || '',
        Fecha: formatFecha(m.fecha),
        Tipo: etiquetaOperacion(m),
        [L.s('insumo')]: m.insumoNombre,
        [L.s('deposito')]: m.depositoNombre,
        [L.s('sector')]: m.sectorNombre || '',
        Cantidad: m.cantidad,
        'Origen / Entregado a': (m.tipo === 'entrada' ? m.origen : m.solicitante) || '',
        ...(CONFIG.controlValores ? { Gasto: m.gasto != null ? m.gasto : '' } : {}),
        Usuario: m.usuarioNombre,
        Motivo: m.motivo || '',
      }));
  }, [movimientos, usuario, filtroDeposito, filtroInsumo, filtroSector, desde, hasta]);

  // Gasto agrupado por sector, solo salidas reales (no ajustes)
  // Sin control de valores: cantidades entregadas por sector y producto
  const filasSalidasPorSector = useMemo(() => {
    const acumulado = {};
    // Las salidas anuladas no cuentan (su anulación es un movimiento aparte)
    const anulados = new Set(movimientos.filter((m) => m.movimientoOriginalId).map((m) => m.movimientoOriginalId));
    movimientos
      .filter((m) => m.tipo === 'salida' && !m.movimientoOriginalId && m.sectorId && !anulados.has(m.id))
      .filter((m) => m.operacionTipo !== 'prestamo') // un préstamo no es consumo
      .filter((m) => puedeVerDeposito(usuario, m.depositoId))
      .filter((m) => !filtroDeposito || m.depositoId === filtroDeposito)
      .filter((m) => !filtroSector || m.sectorId === filtroSector)
      .filter((m) => {
        if (!m.fecha || !m.fecha.toDate) return true;
        const f = m.fecha.toDate();
        if (desde && f < new Date(desde)) return false;
        if (hasta && f > new Date(hasta + 'T23:59:59')) return false;
        return true;
      })
      .forEach((m) => {
        const clave = `${m.sectorId}|${m.insumoId}`;
        if (!acumulado[clave]) {
          const ins = insumos.find((i) => i.id === m.insumoId);
          acumulado[clave] = { [L.s('sector')]: m.sectorNombre, [L.s('insumo')]: m.insumoNombre, Cantidad: 0, Unidad: ins ? ins.unidadMedida : '', Salidas: 0 };
        }
        acumulado[clave].Cantidad += Number(m.cantidad) || 0;
        acumulado[clave].Salidas += 1;
      });
    return Object.values(acumulado).sort((a, b) =>
      String(a[L.s('sector')]).localeCompare(String(b[L.s('sector')])) || b.Cantidad - a.Cantidad);
  }, [movimientos, usuario, insumos, filtroDeposito, filtroSector, desde, hasta]);

  const filasGastoPorSector = useMemo(() => {
    const acumulado = {};
    movimientos
      .filter((m) => m.tipo === 'salida' && m.gasto != null && m.sectorId)
      .filter((m) => puedeVerDeposito(usuario, m.depositoId))
      .filter((m) => !filtroDeposito || m.depositoId === filtroDeposito)
      .filter((m) => !filtroSector || m.sectorId === filtroSector)
      .filter((m) => {
        if (!m.fecha || !m.fecha.toDate) return true;
        const f = m.fecha.toDate();
        if (desde && f < new Date(desde)) return false;
        if (hasta && f > new Date(hasta + 'T23:59:59')) return false;
        return true;
      })
      .forEach((m) => {
        if (!acumulado[m.sectorId]) acumulado[m.sectorId] = { [L.s('sector')]: m.sectorNombre, Movimientos: 0, GastoTotal: 0 };
        acumulado[m.sectorId].Movimientos += 1;
        acumulado[m.sectorId].GastoTotal += m.gasto;
      });
    return Object.values(acumulado)
      .map((f) => ({ ...f, GastoTotal: Number(f.GastoTotal.toFixed(2)) }))
      .sort((a, b) => b.GastoTotal - a.GastoTotal);
  }, [movimientos, usuario, filtroDeposito, filtroSector, desde, hasta]);

  function datosSegunTab() {
    if (tab === 'stock') return filasStock;
    if (tab === 'historial') return filasHistorial;
    return CONFIG.controlValores ? filasGastoPorSector : filasSalidasPorSector;
  }

  function tituloSegunTabId(id) {
    if (id === 'gasto') return CONFIG.controlValores ? `Gasto por ${L.sl('sector')}` : `Salidas por ${L.sl('sector')}`;
    return '';
  }

  function tituloSegunTab() {
    if (tab === 'stock') return 'Reporte de stock actual';
    if (tab === 'historial') return 'Historial de movimientos';
    return CONFIG.controlValores ? `Gasto por ${L.sl('sector')}` : `Salidas por ${L.sl('sector')}`;
  }

  function exportarExcel() {
    const datos = datosSegunTab();
    if (datos.length === 0) { alert('No hay datos para exportar.'); return; }
    const nombreHoja = tituloSegunTab();
    const encabezado = [[configuracion.nombreEmpresa || CONFIG.empresa.nombre], [nombreHoja], [formatFechaHora()], []];
    const ws = XLSX.utils.aoa_to_sheet(encabezado);
    XLSX.utils.sheet_add_json(ws, datos, { origin: -1 });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, nombreHoja.slice(0, 28));
    XLSX.writeFile(wb, `${slugArchivo(nombreHoja)}_${hoyISO()}.xlsx`);
  }

  function exportarPDF() {
    const datos = datosSegunTab();
    if (datos.length === 0) { alert('No hay datos para exportar.'); return; }
    const doc = new jspdf.jsPDF();
    const y = encabezadoPDF(doc, configuracion, tituloSegunTab());
    doc.setFontSize(9);
    doc.text(formatFechaHora(), 14, y);
    doc.autoTable({
      startY: y + 6,
      head: [Object.keys(datos[0])],
      body: datos.map((row) => Object.values(row)),
      styles: { fontSize: 8 },
      headStyles: { fillColor: colorPDF() },
    });
    doc.save(`${slugArchivo(tituloSegunTab())}_${hoyISO()}.pdf`);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Reportes</h1>
          <p>Stock actual, historial de movimientos{conSectores ? ` y ${CONFIG.controlValores ? 'gasto' : 'salidas'} por ${L.sl('sector')}` : ''}.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={exportarExcel}>Exportar Excel</button>
          <button className="btn btn-outline" onClick={exportarPDF}>Exportar PDF</button>
        </div>
      </div>

      <div className="tabs">
        <div className={`tab ${tab === 'stock' ? 'active' : ''}`} onClick={() => setTab('stock')}>Stock actual</div>
        <div className={`tab ${tab === 'historial' ? 'active' : ''}`} onClick={() => setTab('historial')}>Historial de movimientos</div>
        {conSectores && <div className={`tab ${tab === 'gasto' ? 'active' : ''}`} onClick={() => setTab('gasto')}>{tituloSegunTabId('gasto')}</div>}
      </div>

      <div className="filters-row">
        {tab !== 'stock' && (
          <select value={filtroDeposito} onChange={(e) => setFiltroDeposito(e.target.value)}>
            <option value="">{L.todos('deposito')}</option>
            {depositosVisiblesList.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
          </select>
        )}
        {tab === 'historial' && (
          <select value={filtroInsumo} onChange={(e) => setFiltroInsumo(e.target.value)}>
            <option value="">{L.todos('insumo')}</option>
            {insumos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
          </select>
        )}
        {(tab === 'historial' || tab === 'gasto') && (
          <React.Fragment>
            {conSectores && (
              <select value={filtroSector} onChange={(e) => setFiltroSector(e.target.value)}>
                <option value="">{L.todos('sector')}</option>
                {sectores.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            )}
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </React.Fragment>
        )}
      </div>

      <div className="table-wrap">
        {tab === 'stock' && (
          filasStock.length === 0 ? <EmptyState text="No hay datos de stock." /> : (
            <table>
              <thead>
                <tr><th>{L.s('insumo')}</th><th>{L.s('deposito')}</th><th>Cantidad</th><th>Mínimo</th><th>Alerta</th></tr>
                <tr className="filter-row">
                  <th>
                    <input placeholder="Buscar..." value={filtrosStock.insumo} onChange={(e) => setFiltroStock('insumo', e.target.value)} />
                  </th>
                  <th>
                    <select value={filtroDeposito} onChange={(e) => setFiltroDeposito(e.target.value)}>
                      <option value="">Todos</option>
                      {depositosVisiblesList.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                    </select>
                  </th>
                  <th>
                    <input type="number" placeholder="Exacto" value={filtrosStock.cantidad} onChange={(e) => setFiltroStock('cantidad', e.target.value)} />
                  </th>
                  <th>
                    <input type="number" placeholder="Exacto" value={filtrosStock.minimo} onChange={(e) => setFiltroStock('minimo', e.target.value)} />
                  </th>
                  <th>
                    <select value={filtrosStock.alerta} onChange={(e) => setFiltroStock('alerta', e.target.value)}>
                      <option value="">Todos</option>
                      <option value="SI">Sí</option>
                      <option value="NO">No</option>
                    </select>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filasStock.map((f, idx) => (
                  <tr key={idx}>
                    <td>{f[L.s('insumo')]}</td><td>{f[L.s('deposito')]}</td>
                    <td className="qty">{f.Cantidad} {f.Unidad}</td>
                    <td className="qty">{f.Minimo}</td>
                    <td>{f.Alerta === 'SI' ? <span className="bin-tag low">Sí</span> : <span className="bin-tag">No</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
        {tab === 'historial' && (
          filasHistorial.length === 0 ? <EmptyState text="No hay movimientos para este filtro." /> : (
            <table className="tabla-compacta">
              <thead><tr><th>N°</th><th>Operación</th><th>Fecha</th><th>Tipo</th><th>{L.s('insumo')}</th><th>{L.s('deposito')}</th><th>{L.s('sector')}</th><th>Cantidad</th><th>Origen / Entregado a</th>{CONFIG.controlValores && <th>Gasto</th>}<th>Usuario</th><th>Motivo</th></tr></thead>
              <tbody>
                {filasHistorial.map((f, idx) => (
                  <tr key={idx}>
                    <td className="qty">{f.Numero || '-'}</td>
                    <td className="qty" style={{ fontSize: 12 }}>{f.Operacion || '-'}</td>
                    <td className="nowrap">{f.Fecha}</td><td>{f.Tipo}</td><td>{f[L.s('insumo')]}</td><td>{f[L.s('deposito')]}</td><td>{f[L.s('sector')] || '-'}</td>
                    <td className="qty">{f.Cantidad}</td>
                    <td>{f['Origen / Entregado a'] || '-'}</td>
                    {CONFIG.controlValores && <td className="qty">{f.Gasto !== '' ? formatMoneda(f.Gasto) : '-'}</td>}
                    <td>{f.Usuario}</td><td>{f.Motivo || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
        {tab === 'gasto' && !CONFIG.controlValores && (
          filasSalidasPorSector.length === 0 ? <EmptyState text="No hay salidas para este filtro." /> : (
            <table>
              <thead><tr><th>{L.s('sector')}</th><th>{L.s('insumo')}</th><th>Cantidad entregada</th><th>Salidas</th></tr></thead>
              <tbody>
                {filasSalidasPorSector.map((f, idx) => (
                  <tr key={idx}>
                    <td>{f[L.s('sector')]}</td>
                    <td>{f[L.s('insumo')]}</td>
                    <td className="qty">{f.Cantidad} {f.Unidad}</td>
                    <td className="qty">{f.Salidas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
        {tab === 'gasto' && CONFIG.controlValores && (
          filasGastoPorSector.length === 0 ? <EmptyState text="No hay gasto registrado para este filtro." /> : (
            <table>
              <thead><tr><th>{L.s('sector')}</th><th>Movimientos</th><th>Gasto total</th></tr></thead>
              <tbody>
                {filasGastoPorSector.map((f, idx) => (
                  <tr key={idx}>
                    <td>{f[L.s('sector')]}</td>
                    <td className="qty">{f.Movimientos}</td>
                    <td className="qty">{formatMoneda(f.GastoTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Usuarios (solo Admin): alta de usuarios, rol y depósitos asignados
// ---------------------------------------------------------------------------

function NuevoUsuarioForm({ depositos, onClose }) {
  const [form, setForm] = useState({ nombre: '', email: '', password: '', rol: ROLES.CONSULTA, depositosAsignados: [] });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  function toggleDeposito(id) {
    setForm((f) => ({
      ...f,
      depositosAsignados: f.depositosAsignados.includes(id)
        ? f.depositosAsignados.filter((x) => x !== id)
        : [...f.depositosAsignados, id],
    }));
  }

  async function guardar(e) {
    e.preventDefault();
    setError('');
    if (form.password.length < 6) { setError('La contraseña provisoria debe tener al menos 6 caracteres.'); return; }
    setGuardando(true);
    try {
      // Se crea con la app "secundaria" para no cerrar la sesión del Admin actual.
      const cred = await secondaryAuth.createUserWithEmailAndPassword(form.email, form.password);
      const uid = cred.user.uid;
      await db.collection('usuarios').doc(uid).set({
        nombre: form.nombre,
        email: form.email,
        rol: form.rol,
        depositosAsignados: form.rol === ROLES.ENCARGADO ? form.depositosAsignados : [],
        activo: true,
      });
      await secondaryAuth.signOut();
      onClose();
    } catch (err) {
      setError(textoError(err, 'No se pudo crear el usuario.'));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal title="Nuevo usuario" onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Nombre</label>
          <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        </div>
        <div className="field">
          <label>Email</label>
          <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="field">
          <label>Contraseña provisoria</label>
          <input type="text" data-sin-mayusculas required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <div className="hint">Compartila con la persona; después la puede cambiar ella misma desde "Mi cuenta" → Cambiar contraseña.</div>
        </div>
        <div className="field">
          <label>Rol</label>
          <select value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value })}>
            {Object.values(ROLES).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </div>
        {form.rol === ROLES.ENCARGADO && (
          <div className="field">
            <label>{L.p('deposito')} asignad{L.o('deposito')}s</label>
            {depositos.map((d) => (
              <label key={d.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400, fontSize: 13, marginBottom: 4 }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={form.depositosAsignados.includes(d.id)} onChange={() => toggleDeposito(d.id)} />
                {d.nombre}
              </label>
            ))}
          </div>
        )}
        {error && <div className="error-text">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Creando...' : 'Crear usuario'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditarUsuarioForm({ usuario, depositos, onClose }) {
  const [form, setForm] = useState({
    nombre: usuario.nombre || '',
    rol: usuario.rol,
    depositosAsignados: usuario.depositosAsignados || [],
  });
  const [guardando, setGuardando] = useState(false);

  function toggleDeposito(id) {
    setForm((f) => ({
      ...f,
      depositosAsignados: f.depositosAsignados.includes(id)
        ? f.depositosAsignados.filter((x) => x !== id)
        : [...f.depositosAsignados, id],
    }));
  }

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    await db.collection('usuarios').doc(usuario.id).update({
      nombre: form.nombre,
      rol: form.rol,
      depositosAsignados: form.rol === ROLES.ENCARGADO ? form.depositosAsignados : [],
    });
    setGuardando(false);
    onClose();
  }

  return (
    <Modal title="Editar usuario" onClose={onClose}>
      <form onSubmit={guardar}>
        <div className="field">
          <label>Email</label>
          <input value={usuario.email} disabled style={{ background: '#F5F6F8', color: 'var(--text-muted)' }} />
          <div className="hint">El email no se puede cambiar desde acá (es la identidad de acceso en Firebase Authentication).</div>
        </div>
        <div className="field">
          <label>Nombre</label>
          <input required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        </div>
        <div className="field">
          <label>Rol</label>
          <select value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value })}>
            {Object.values(ROLES).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </div>
        {form.rol === ROLES.ENCARGADO && (
          <div className="field">
            <label>{L.p('deposito')} asignad{L.o('deposito')}s</label>
            {depositos.map((d) => (
              <label key={d.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400, fontSize: 13, marginBottom: 4 }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={form.depositosAsignados.includes(d.id)} onChange={() => toggleDeposito(d.id)} />
                {d.nombre}
              </label>
            ))}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function UsuariosView({ depositos }) {
  const [usuarios, setUsuarios] = useState([]);
  const [modalNuevo, setModalNuevo] = useState(false);
  const [modalEditar, setModalEditar] = useState(null);

  useEffect(() => {
    const unsub = db.collection('usuarios').onSnapshot((snap) => setUsuarios(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  async function toggleActivo(u) {
    await db.collection('usuarios').doc(u.id).update({ activo: !u.activo });
  }

  function nombreDeposito(id) {
    return (depositos.find((d) => d.id === id) || {}).nombre || id;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Usuarios</h1>
          <p>Alta de usuarios y asignación de roles y {L.pl('deposito')}.</p>
        </div>
        <button className="btn btn-accent" onClick={() => setModalNuevo(true)}>+ Nuevo usuario</button>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Nombre</th><th>Email</th><th>Rol</th><th>{L.p('deposito')}</th><th>Activo</th><th></th></tr></thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td>{u.nombre}</td>
                <td>{u.email}</td>
                <td>{ROLE_LABELS[u.rol] || u.rol}</td>
                <td style={{ fontSize: 12.5 }}>
                  {u.rol === ROLES.ENCARGADO ? (u.depositosAsignados || []).map(nombreDeposito).join(', ') || '-' : L.todos('deposito').split(' ')[0]}
                </td>
                <td>{u.activo ? 'Sí' : 'No'}</td>
                <td className="acciones">
                  <button className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => setModalEditar(u)}>Editar</button>
                  <button className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => toggleActivo(u)}>
                    {u.activo ? 'Desactivar' : 'Activar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalNuevo && <NuevoUsuarioForm depositos={depositos} onClose={() => setModalNuevo(false)} />}
      {modalEditar && <EditarUsuarioForm usuario={modalEditar} depositos={depositos} onClose={() => setModalEditar(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// App raíz: autenticación, carga de datos en tiempo real y ruteo por rol
// ---------------------------------------------------------------------------

function AppShell({ authUser, configuracion }) {
  const [usuario, setUsuario] = useState(null);
  const [cargandoPerfil, setCargandoPerfil] = useState(true);
  const [vista, setVistaInterna] = useState('dashboard');
  const [tabMovimientos, setTabMovimientos] = useState(null);
  const [prestamosAbiertos, setPrestamosAbiertos] = useState([]);
  function setVista(v) {
    setTabMovimientos(null);
    setVistaInterna(v);
  }
  // La clave lleva el id de la empresa: si alguien usa dos empresas en el mismo
  // navegador (mismo dominio github.io), cada una recuerda lo suyo.
  const claveSidebar = `sidebarColapsado:${CONFIG.empresa.id}`;
  const [sidebarColapsado, setSidebarColapsado] = useState(() => {
    try { return localStorage.getItem(claveSidebar) === '1'; } catch (e) { return false; }
  });

  function toggleSidebar() {
    setSidebarColapsado((actual) => {
      const nuevo = !actual;
      try { localStorage.setItem(claveSidebar, nuevo ? '1' : '0'); } catch (e) { /* sin acceso a localStorage, no pasa nada */ }
      return nuevo;
    });
  }

  const [insumos, setInsumos] = useState([]);
  const [depositos, setDepositos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [sectores, setSectores] = useState([]);
  const [ubicaciones, setUbicaciones] = useState([]);
  const [pisos, setPisos] = useState([]);
  const [racks, setRacks] = useState([]);
  const [filas, setFilas] = useState([]);
  const [columnas, setColumnas] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [stock, setStock] = useState({});

  // Perfil del usuario (rol, depósitos asignados)
  useEffect(() => {
    const unsub = db.collection('usuarios').doc(authUser.uid).onSnapshot((snap) => {
      if (snap.exists) {
        setUsuario({ uid: authUser.uid, email: authUser.email, ...snap.data() });
      } else {
        setUsuario(null);
      }
      setCargandoPerfil(false);
    });
    return unsub;
  }, [authUser.uid]);

  useEffect(() => {
    const unsub = db.collection('insumos').orderBy('nombre').onSnapshot((snap) => setInsumos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = db.collection('depositos').orderBy('nombre').onSnapshot((snap) => setDepositos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = db.collection('categorias').orderBy('nombre').onSnapshot((snap) => setCategorias(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    if (!moduloActivo('sectores')) return undefined;
    const unsub = db.collection('sectores').orderBy('nombre').onSnapshot((snap) => setSectores(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    if (!moduloActivo('proveedores')) return undefined;
    const unsub = db.collection('proveedores').orderBy('nombre').onSnapshot((snap) => setProveedores(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    if (!moduloActivo('ubicaciones')) return undefined;
    const unsub = db.collection('ubicaciones').onSnapshot((snap) => setUbicaciones(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  // Préstamos sin devolver (para el Panel general y el formulario de devolución)
  useEffect(() => {
    if (!moduloActivo('prestamos')) return undefined;
    const unsub = db.collection('prestamos').where('abierto', '==', true)
      .onSnapshot((snap) => setPrestamosAbiertos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    if (!moduloActivo('ubicaciones')) return undefined;
    const unsub = db.collection('pisos').orderBy('nombre').onSnapshot((snap) => setPisos(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    if (!moduloActivo('ubicaciones')) return undefined;
    const unsub = db.collection('racks').orderBy('nombre').onSnapshot((snap) => setRacks(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    if (!moduloActivo('ubicaciones')) return undefined;
    const unsub = db.collection('filas').orderBy('nombre').onSnapshot((snap) => setFilas(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    if (!moduloActivo('ubicaciones')) return undefined;
    const unsub = db.collection('columnas').orderBy('nombre').onSnapshot((snap) => setColumnas(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = db.collection('stock').onSnapshot((snap) => {
      const map = {};
      snap.docs.forEach((d) => { map[d.id] = d.data(); });
      setStock(map);
    });
    return unsub;
  }, []);

  if (cargandoPerfil) {
    return <div className="loading-screen">Cargando...</div>;
  }

  if (!usuario) {
    return (
      <div className="loading-screen" style={{ flexDirection: 'column', gap: 10 }}>
        <div>Tu cuenta no tiene un perfil asignado todavía.</div>
        <div>Pedile a un administrador que te dé de alta en "Usuarios", o creá el primer perfil de Admin manualmente en Firestore (colección "usuarios", documento con id = <code>{authUser.uid}</code>). Ver docs/NUEVA-EMPRESA.md.</div>
        <button className="btn btn-outline" onClick={() => auth.signOut()} style={{ marginTop: 10 }}>Cerrar sesión</button>
      </div>
    );
  }

  if (usuario.activo === false) {
    return (
      <div className="loading-screen" style={{ flexDirection: 'column', gap: 10 }}>
        <div>Tu cuenta está desactivada. Contactá a un administrador.</div>
        <button className="btn btn-outline" onClick={() => auth.signOut()} style={{ marginTop: 10 }}>Cerrar sesión</button>
      </div>
    );
  }

  // Ruteo: solo se abre una vista si el módulo está habilitado para la empresa
  // y el rol del usuario tiene permiso (ver NAV_ITEMS / vistaPermitida).
  const vistaActual = vistaPermitida(vista, usuario) ? vista : 'dashboard';
  const props = { usuario, insumos, depositos, sectores, proveedores, categorias, stock, configuracion, ubicaciones, prestamosAbiertos };
  function irAPrestamos() {
    setVistaInterna('movimientos');
    setTabMovimientos('prestamos');
  }
  const ubicacionesProps = { pisos, racks, filas, columnas };

  let contenido;
  switch (vistaActual) {
    case 'movimientos': contenido = <MovimientosView key={tabMovimientos || 'mov'} {...props} tabInicial={tabMovimientos} />; break;
    case 'compras': contenido = <ComprasView {...props} />; break;
    case 'insumos': contenido = <InsumosView {...props} />; break;
    case 'reposicion': contenido = <ReposicionView {...props} />; break;
    case 'depositos': contenido = <DepositosView {...props} />; break;
    case 'sectores': contenido = <SectoresView {...props} />; break;
    case 'proveedores': contenido = <ProveedoresView {...props} />; break;
    case 'reportes': contenido = <ReportesView {...props} />; break;
    case 'tomaInventario': contenido = <TomaInventarioView {...props} />; break;
    case 'ajusteInventario': contenido = <AjusteInventarioView {...props} />; break;
    case 'ubicaciones': contenido = <UbicacionesView {...props} {...ubicacionesProps} />; break;
    case 'catalogosUbicacion': contenido = <CatalogosUbicacionView {...props} {...ubicacionesProps} />; break;
    case 'usuarios': contenido = <UsuariosView depositos={depositos} />; break;
    case 'configuracion': contenido = <ConfiguracionView configuracion={configuracion} />; break;
    case 'miCuenta': contenido = <MiCuentaView usuario={usuario} depositos={depositos} />; break;
    default: contenido = <DashboardView {...props} onIrAPrestamos={irAPrestamos} onIrAReposicion={() => setVista('reposicion')} />;
  }

  return (
    <div className="app-shell">
      <Sidebar
        vista={vistaActual} setVista={setVista} usuario={usuario} configuracion={configuracion}
        colapsado={sidebarColapsado} onToggleColapso={toggleSidebar}
      />
      <div className="main">{contenido}</div>
    </div>
  );
}

function App() {
  const [authUser, setAuthUser] = useState(undefined); // undefined = cargando, null = sin sesión
  const [configuracion, setConfiguracion] = useState({ nombreEmpresa: CONFIG.empresa.nombre });

  useEffect(() => {
    const unsub = auth.onAuthStateChanged((user) => setAuthUser(user || null));
    return unsub;
  }, []);

  // Se carga a nivel raíz porque el logo debe verse incluso en la pantalla de login,
  // antes de que haya una sesión iniciada (por eso la regla de Firestore permite lectura pública).
  useEffect(() => {
    // El nombre/logo guardado por el Admin en Firestore tiene prioridad; si no
    // hay nada guardado, se usa el nombre de config/empresa.config.js.
    const unsub = db.collection('configuracion').doc('empresa').onSnapshot(
      (snap) => {
        const data = snap.exists ? snap.data() : {};
        setConfiguracion({
          ...data,
          nombreEmpresaGuardado: data.nombreEmpresa || '',
          nombreEmpresa: data.nombreEmpresa || CONFIG.empresa.nombre,
        });
      },
      () => setConfiguracion({ nombreEmpresa: CONFIG.empresa.nombre }),
    );
    return unsub;
  }, []);

  useEffect(() => { CONFIGURACION_EMPRESA = configuracion; }, [configuracion]);

  if (authUser === undefined) return <div className="loading-screen">Cargando...</div>;
  if (authUser === null) return <LoginScreen configuracion={configuracion} />;
  return <AppShell authUser={authUser} configuracion={configuracion} />;
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
