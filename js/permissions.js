// js/permissions.js
// Define los roles del sistema y qué puede hacer cada uno.
// Se carga después de config-loader.js y ANTES que app.js; expone todo como globales.
//
// IMPORTANTE: esta matriz es solo para la interfaz (mostrar/ocultar botones).
// La seguridad real está en firestore.rules. Si cambiás un permiso acá, cambialo
// también allá. Los NOMBRES de los roles se pueden personalizar por empresa en
// config/empresa.config.js → roles.etiquetas (eso no afecta la seguridad).

const ROLES = {
  ADMIN: 'admin',
  SUPERVISOR: 'supervisor',
  ENCARGADO: 'encargado',
  CONSULTA: 'consulta',
};

const ROLE_LABELS = Object.assign({
  [ROLES.ADMIN]: 'Administrador',
  [ROLES.SUPERVISOR]: 'Supervisor',
  [ROLES.ENCARGADO]: `Encargado de ${L.s('deposito')}`,
  [ROLES.CONSULTA]: 'Consulta',
}, (CONFIG.roles && CONFIG.roles.etiquetas) || {});

// Matriz de permisos: acción -> lista de roles habilitados
const PERMISSIONS = {
  gestionarInsumos: [ROLES.ADMIN, ROLES.SUPERVISOR],
  gestionarDepositos: [ROLES.ADMIN, ROLES.SUPERVISOR],
  eliminarDepositos: [ROLES.ADMIN],
  gestionarCategorias: [ROLES.ADMIN, ROLES.SUPERVISOR],
  registrarMovimiento: [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ENCARGADO],
  anularMovimiento: [ROLES.ADMIN],
  // Borra la operación completa y revierte el stock (queda registro en "eliminaciones")
  eliminarMovimientos: [ROLES.ADMIN],
  exportarReportes: [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.CONSULTA],
  gestionarUsuarios: [ROLES.ADMIN],
  configurarMinimos: [ROLES.ADMIN, ROLES.SUPERVISOR],
  gestionarProveedores: [ROLES.ADMIN, ROLES.SUPERVISOR],
  gestionarSectores: [ROLES.ADMIN, ROLES.SUPERVISOR],
  registrarCompra: [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ENCARGADO],
  gestionarConfiguracion: [ROLES.ADMIN],
  imprimirTomaInventario: [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ENCARGADO],
  ajustarInventario: [ROLES.ADMIN, ROLES.SUPERVISOR],
  gestionarUbicaciones: [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.ENCARGADO],
  eliminarUbicaciones: [ROLES.ADMIN, ROLES.SUPERVISOR],
  gestionarCatalogosUbicacion: [ROLES.ADMIN, ROLES.SUPERVISOR],
};

function tienePermiso(rolUsuario, permiso) {
  if (!rolUsuario) return false;
  return (PERMISSIONS[permiso] || []).includes(rolUsuario);
}

// Roles que ven y operan TODOS los depósitos sin restricción
const ROLES_ACCESO_TOTAL_DEPOSITOS = [ROLES.ADMIN, ROLES.SUPERVISOR, ROLES.CONSULTA];

function puedeVerDeposito(usuario, depositoId) {
  if (!usuario) return false;
  if (ROLES_ACCESO_TOTAL_DEPOSITOS.includes(usuario.rol)) return true;
  return (usuario.depositosAsignados || []).includes(depositoId);
}

function puedeOperarDeposito(usuario, depositoId) {
  if (!usuario) return false;
  if (usuario.rol === ROLES.ADMIN || usuario.rol === ROLES.SUPERVISOR) return true;
  if (usuario.rol === ROLES.ENCARGADO) {
    return (usuario.depositosAsignados || []).includes(depositoId);
  }
  return false;
}

function depositosVisibles(usuario, todosLosDepositos) {
  if (!usuario) return [];
  if (ROLES_ACCESO_TOTAL_DEPOSITOS.includes(usuario.rol)) return todosLosDepositos;
  return todosLosDepositos.filter((d) => (usuario.depositosAsignados || []).includes(d.id));
}
