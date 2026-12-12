/**
 * SISTEMA DE GESTIÓN Y ASEGURAMIENTO EN SALUD — Alcaldía de Sapuyes
 * Lógica interactiva del frontend:
 * - Autenticación (Administrador / Coordinador) contra la API.
 * - Módulos de Novedades, Afiliaciones, Movilidades y Portabilidades con campos propios (ACT 45-54).
 * - Búsqueda y filtros por estado y rango de fechas (ACT 55-56).
 * - Seguimiento de procesos con diagrama de estados e historial (ACT 57).
 * - Integración de módulos sobre una sola fuente de datos sincronizada con PostgreSQL (ACT 58).
 */

document.addEventListener('DOMContentLoaded', () => {

  // =========================================================================
  // 1. CONFIGURACIÓN, CREDENCIALES Y CATÁLOGOS
  // =========================================================================
  // Alias de usuario para resaltar la pestaña de rol en el login.
  // Las contraseñas NO están en el navegador: se validan únicamente en el servidor.
  const USUARIOS_CONFIG = {
    administrador: { alias: ['admin', 'administrador'] },
    coordinador: { alias: ['coordinador', 'cordinador'] }
  };

  const STORAGE_KEY_PROCESOS = 'aseguramiento_procesos_v3';
  const STORAGE_KEY_SESION = 'aseguramiento_sesion_activa';
  const STORAGE_KEY_USUARIO = 'aseguramiento_usuario_activo';
  const STORAGE_KEY_TOKEN = 'aseguramiento_token';

  function tokenSesion() {
    return sessionStorage.getItem(STORAGE_KEY_TOKEN);
  }

  function cabecerasAuth() {
    const t = tokenSesion();
    return t ? { Authorization: `Bearer ${t}` } : {};
  }

  // Catálogo por defecto (espejo de estados.js del backend). Se reemplaza con /api/catalogos si hay conexión.
  let CATALOGO = {
    tipos: ['Novedad', 'Afiliación', 'Movilidad', 'Portabilidad'],
    estados: ['Pendiente', 'En Trámite', 'Aprobado', 'Completado', 'Rechazado'],
    transiciones: {
      'Pendiente': ['En Trámite', 'Rechazado'],
      'En Trámite': ['Aprobado', 'Rechazado'],
      'Aprobado': ['Completado', 'Rechazado'],
      'Completado': [],
      'Rechazado': ['En Trámite']
    },
    estadosFinales: ['Completado', 'Rechazado'],
    camposPorTipo: {
      'Novedad': [
        { key: 'tipoNovedad', label: 'Tipo de Novedad', tipo: 'select', requerido: true,
          opciones: ['Actualización de datos básicos', 'Inclusión de beneficiario', 'Exclusión de beneficiario',
                     'Corrección de documento', 'Cambio de IPS primaria', 'Reporte de fallecimiento', 'Otra'] },
        { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
        { key: 'soporte', label: 'Soporte radicado', tipo: 'text', requerido: false }
      ],
      'Afiliación': [
        { key: 'regimen', label: 'Régimen', tipo: 'select', requerido: true, opciones: ['Subsidiado', 'Contributivo'] },
        { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
        { key: 'tipoAfiliado', label: 'Tipo de afiliado', tipo: 'select', requerido: true,
          opciones: ['Cabeza de familia', 'Cotizante', 'Beneficiario', 'Recién nacido'] },
        { key: 'grupoSisben', label: 'Grupo Sisbén IV', tipo: 'text', requerido: false }
      ],
      'Movilidad': [
        { key: 'regimenOrigen', label: 'Régimen de origen', tipo: 'select', requerido: true, opciones: ['Subsidiado', 'Contributivo'] },
        { key: 'regimenDestino', label: 'Régimen de destino', tipo: 'select', requerido: true, opciones: ['Contributivo', 'Subsidiado'] },
        { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
        { key: 'motivo', label: 'Motivo de la movilidad', tipo: 'select', requerido: true,
          opciones: ['Vinculación laboral', 'Pérdida de capacidad de pago', 'Pensión', 'Otro'] }
      ],
      'Portabilidad': [
        { key: 'municipioOrigen', label: 'Municipio de origen', tipo: 'text', requerido: true },
        { key: 'municipioReceptor', label: 'Municipio receptor', tipo: 'text', requerido: true },
        { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
        { key: 'fechaInicio', label: 'Inicio de la portabilidad', tipo: 'date', requerido: true },
        { key: 'fechaFin', label: 'Fin de la portabilidad', tipo: 'date', requerido: false },
        { key: 'motivo', label: 'Motivo', tipo: 'select', requerido: true, opciones: ['Laboral', 'Estudio', 'Familiar', 'Salud', 'Otro'] }
      ]
    }
  };

  // Columnas específicas que se muestran en la tabla de cada módulo
  const COLUMNAS_MODULO = {
    'Novedad':      [{ label: 'Tipo de novedad', key: 'tipoNovedad' }, { label: 'EPS', key: 'eps' }],
    'Afiliación':   [{ label: 'Régimen', key: 'regimen' }, { label: 'EPS', key: 'eps' }, { label: 'Tipo afiliado', key: 'tipoAfiliado' }],
    'Movilidad':    [{ label: 'Movilidad', render: d => `${d.regimenOrigen || '?'} → ${d.regimenDestino || '?'}` }, { label: 'EPS', key: 'eps' }, { label: 'Motivo', key: 'motivo' }],
    'Portabilidad': [{ label: 'Trayecto', render: d => `${d.municipioOrigen || '?'} → ${d.municipioReceptor || '?'}` }, { label: 'EPS', key: 'eps' }, { label: 'Vigencia', render: d => d.fechaInicio ? `${formatearFecha(d.fechaInicio)} – ${d.fechaFin ? formatearFecha(d.fechaFin) : 'indefinida'}` : '--' }]
  };

  // Datos iniciales de demostración (contingencia sin PostgreSQL)
  const DATOS_INICIALES = [
    { id: 'RAD-2026-001', tipo: 'Novedad', nombre: 'Carlos Eduardo', apellidos: 'Ramírez Soto', tipoDoc: 'CC', numeroDoc: '1023456789', celular: '3104567890', direccion: 'Calle 45 # 12-34 Barrio El Prado', fechaNacimiento: '1988-06-14', fechaExpedicion: '2006-07-20', fechaProceso: '2026-10-16', estado: 'Completado', descripcion: 'Actualización de datos básicos de contacto e inclusión de nuevo beneficiario en el grupo familiar.', detalle: { tipoNovedad: 'Inclusión de beneficiario', eps: 'Emssanar EPS', soporte: 'Registro civil del beneficiario' } },
    { id: 'RAD-2026-002', tipo: 'Afiliación', nombre: 'Laura Sofía', apellidos: 'Gómez Restrepo', tipoDoc: 'CC', numeroDoc: '1098765432', celular: '3209876543', direccion: 'Carrera 7 # 82-15 Apto 302', fechaNacimiento: '1996-03-22', fechaExpedicion: '2014-04-10', fechaProceso: '2026-10-15', estado: 'Aprobado', descripcion: 'Afiliación inicial al Régimen Subsidiado mediante validación y focalización en Sisbén IV Grupo A3.', detalle: { regimen: 'Subsidiado', eps: 'Emssanar EPS', tipoAfiliado: 'Cabeza de familia', grupoSisben: 'A3' } },
    { id: 'RAD-2026-003', tipo: 'Movilidad', nombre: 'Valeria', apellidos: 'Martínez Pérez', tipoDoc: 'TI', numeroDoc: '1088997766', celular: '3157891234', direccion: 'Avenida 19 # 104-50', fechaNacimiento: '2009-11-05', fechaExpedicion: '2016-12-01', fechaProceso: '2026-10-14', estado: 'Completado', descripcion: 'Movilidad del Régimen Subsidiado al Régimen Contributivo por vinculación laboral activa del cotizante principal.', detalle: { regimenOrigen: 'Subsidiado', regimenDestino: 'Contributivo', eps: 'Nueva EPS', motivo: 'Vinculación laboral' } },
    { id: 'RAD-2026-004', tipo: 'Portabilidad', nombre: 'Andrés Felipe', apellidos: 'Morales Díaz', tipoDoc: 'CC', numeroDoc: '1054321987', celular: '3112345678', direccion: 'Circular 4 # 73-18 Laureles', fechaNacimiento: '1992-08-30', fechaExpedicion: '2010-09-15', fechaProceso: '2026-10-13', estado: 'En Trámite', descripcion: 'Solicitud de portabilidad temporal hacia la ciudad de Medellín por motivos laborales y de estudio.', detalle: { municipioOrigen: 'Sapuyes', municipioReceptor: 'Medellín', eps: 'Sanitas EPS', fechaInicio: '2026-11-01', fechaFin: '2027-04-30', motivo: 'Laboral' } },
    { id: 'RAD-2026-005', tipo: 'Afiliación', nombre: 'Mateo', apellidos: 'Cardona Ospina', tipoDoc: 'RC', numeroDoc: '1122334455', celular: '3183456789', direccion: 'Transversal 28 # 54-10', fechaNacimiento: '2025-09-10', fechaExpedicion: '2025-09-18', fechaProceso: '2026-10-12', estado: 'Completado', descripcion: 'Afiliación oficiosa de recién nacido en IPS de atención de parto.', detalle: { regimen: 'Subsidiado', eps: 'Emssanar EPS', tipoAfiliado: 'Recién nacido' } },
    { id: 'RAD-2026-006', tipo: 'Novedad', nombre: 'Gloria Patricia', apellidos: 'Herrera Vivas', tipoDoc: 'CC', numeroDoc: '52897456', celular: '3001234567', direccion: 'Calle 134 # 58-42', fechaNacimiento: '1974-12-03', fechaExpedicion: '1992-12-15', fechaProceso: '2026-10-11', estado: 'Completado', descripcion: 'Corrección ortográfica en apellido materno y actualización de correo electrónico institucional.', detalle: { tipoNovedad: 'Corrección de documento', eps: 'Nueva EPS' } }
  ];

  // =========================================================================
  // 2. REFERENCIAS A ELEMENTOS DEL DOM
  // =========================================================================
  const vistaLogin = document.getElementById('loginView');
  const vistaDashboard = document.getElementById('dashboardView');
  const authCard = document.getElementById('authCard');

  const formLogin = document.getElementById('loginForm');
  const inputUsuario = document.getElementById('username');
  const inputContrasena = document.getElementById('password');
  const btnSubmit = document.getElementById('submitBtn');
  const btnTogglePassword = document.getElementById('togglePassword');
  const iconoOjoAbierto = document.getElementById('eyeOpenIcon');
  const iconoOjoCerrado = document.getElementById('eyeClosedIcon');
  const alertBox = document.getElementById('alertBox');
  const alertMessage = document.getElementById('alertMessage');

  const btnLogout = document.getElementById('btnLogout');
  const loginTimestamp = document.getElementById('loginTimestamp');

  const countNovedades = document.getElementById('countNovedades');
  const countAfiliaciones = document.getElementById('countAfiliaciones');
  const countMovilidades = document.getElementById('countMovilidades');
  const countPortabilidades = document.getElementById('countPortabilidades');
  const totalBadge = document.getElementById('totalBadge');

  const searchInput = document.getElementById('searchInput');
  const dashboardEstado = document.getElementById('dashboardEstado');
  const filterPills = document.querySelectorAll('.filter-pill');
  const tableBody = document.getElementById('processTableBody');
  const emptyState = document.getElementById('emptyState');

  const btnOpenModal = document.getElementById('btnOpenModal');
  const processModal = document.getElementById('processModal');
  const btnCloseModal = document.getElementById('btnCloseModal');
  const btnCancelModal = document.getElementById('btnCancelModal');
  const modalProcessForm = document.getElementById('modalProcessForm');

  const btnToggleInlineForm = document.getElementById('btnToggleInlineForm');
  const toggleFormText = document.getElementById('toggleFormText');
  const inlineRegisterContainer = document.getElementById('inlineRegisterContainer');
  const btnCloseInlineForm = document.getElementById('btnCloseInlineForm');
  const inlineProcessForm = document.getElementById('inlineProcessForm');

  const detailModal = document.getElementById('detailModal');
  const btnCloseDetailModal = document.getElementById('btnCloseDetailModal');
  const btnCloseDetail = document.getElementById('btnCloseDetail');
  const detailTitle = document.getElementById('detailTitle');
  const detailSubtitle = document.getElementById('detailSubtitle');
  const detailBody = document.getElementById('detailBody');

  const dbStatusBadge = document.getElementById('dbStatusBadge');
  const dbStatusText = document.getElementById('dbStatusText');
  const currentUserName = document.getElementById('currentUserName');

  // =========================================================================
  // 3. ESTADO GLOBAL Y SINCRONIZACIÓN CON POSTGRESQL
  // =========================================================================
  let procesos = cargarCacheLocal();
  let filtroActual = 'all';
  let filtroEstadoDashboard = 'all';
  let terminoBusqueda = '';
  let postgresConectado = false;
  let procesoEnDetalle = null;
  let procesoEnEdicion = null;
  let procesoEnSeguimiento = null;
  let usuarioActual = null;
  const filtrosSeccion = {}; // { Novedad: { q, estado, desde, hasta }, ... }

  // Fecha local AAAA-MM-DD (toISOString usa UTC: en Colombia, después de las 7 p. m. daría el día siguiente)
  function fechaLocalISO(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const hoyStr = fechaLocalISO();
  const modalFechaProceso = document.getElementById('modalFechaProceso');
  const inlineFechaProceso = document.getElementById('inlineFechaProceso');
  if (modalFechaProceso) modalFechaProceso.value = hoyStr;
  if (inlineFechaProceso) inlineFechaProceso.value = hoyStr;

  // Utilidad: evitar inyección de HTML al pintar datos en la interfaz
  function escapeHtml(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function nombreUsuarioActual() {
    return usuarioActual ? usuarioActual.username : 'sistema';
  }

  // Petición JSON a la API con manejo uniforme de errores
  async function api(ruta, opciones = {}) {
    const res = await fetch(ruta, {
      cache: 'no-store',
      ...opciones,
      headers: { 'Content-Type': 'application/json', ...cabecerasAuth(), ...(opciones.headers || {}) }
    });
    let json = null;
    try { json = await res.json(); } catch (e) { /* respuesta sin cuerpo */ }
    if (res.status === 401 && tokenSesion()) {
      // La sesión venció o el servidor se reinició: volver al inicio de sesión
      forzarCierreSesion('Su sesión venció. Inicie sesión nuevamente.');
    }
    if (!res.ok || !json || json.ok === false) {
      const error = new Error((json && json.error) || `Error HTTP ${res.status}`);
      error.status = res.status;
      error.payload = json;
      throw error;
    }
    return json;
  }

  function actualizarIndicadorDB(estado) {
    if (!dbStatusBadge || !dbStatusText) return;
    dbStatusBadge.classList.remove('status-online', 'status-offline', 'status-checking');

    if (estado && estado.ok) {
      postgresConectado = true;
      dbStatusBadge.classList.add('status-online');
      dbStatusText.textContent = `PostgreSQL: Conectado (${estado.database || 'aseguramiento_db'})`;
      dbStatusBadge.title = `Conectado exitosamente a PostgreSQL.\nBase de datos: ${estado.database}\nHora DB: ${estado.timestamp || 'N/A'}`;
    } else {
      postgresConectado = false;
      dbStatusBadge.classList.add('status-offline');
      const errCorto = estado && estado.error ? String(estado.error).split('\n')[0].slice(0, 60) : 'Sin conexión al servidor';
      dbStatusText.textContent = 'PostgreSQL: Desconectado';
      dbStatusBadge.title = `PostgreSQL no disponible (${errCorto}).\nOperando con datos locales.`;
    }
  }

  async function cargarCatalogos() {
    try {
      const json = await api('/api/catalogos');
      if (json.camposPorTipo) CATALOGO = { ...CATALOGO, ...json };
    } catch (e) {
      // Se mantiene el catálogo local
    }
  }

  async function sincronizarConPostgres() {
    try {
      if (dbStatusBadge) {
        dbStatusBadge.className = 'db-status-badge status-checking';
        dbStatusText.textContent = 'Comprobando PostgreSQL...';
      }

      const statusRes = await fetch('/api/status', { cache: 'no-store' });
      if (statusRes.ok) {
        const statusJson = await statusRes.json();
        actualizarIndicadorDB(statusJson.postgres);

        if (statusJson.postgres && statusJson.postgres.ok) {
          await cargarCatalogos();
          if (!tokenSesion()) return; // Sin sesión no se consultan datos de ciudadanos
          const json = await api('/api/procesos');
          if (Array.isArray(json.data)) {
            procesos = json.data.map(normalizarProceso);
            guardarEnCacheLocal();
            actualizarDashboard();
            return;
          }
        }
      } else {
        actualizarIndicadorDB({ ok: false, error: 'Servidor respondió con código ' + statusRes.status });
      }
    } catch (e) {
      if (e.status === 401) return; // forzarCierreSesion ya devolvió al login
      actualizarIndicadorDB({ ok: false, error: 'No se puede contactar al servidor Backend en /api' });
    }

    procesos = cargarCacheLocal();
    actualizarDashboard();
  }

  function normalizarProceso(p) {
    return { ...p, detalle: p.detalle && typeof p.detalle === 'object' ? p.detalle : {}, historial: p.historial || [] };
  }

  sincronizarConPostgres();

  // =========================================================================
  // 4. AUTENTICACIÓN
  // =========================================================================
  const roleTabAdmin = document.getElementById('roleTabAdmin');
  const roleTabCoord = document.getElementById('roleTabCoord');
  const submitBtnText = document.getElementById('submitBtnText');
  const userBadgeWrapper = document.getElementById('userBadgeWrapper');
  let rolSeleccionado = 'administrador';

  function cambiarRolLogin(rol) {
    rolSeleccionado = rol;
    const esAdmin = rol === 'administrador';
    roleTabAdmin?.classList.toggle('active', esAdmin);
    roleTabAdmin?.setAttribute('aria-selected', String(esAdmin));
    roleTabCoord?.classList.toggle('active', !esAdmin);
    roleTabCoord?.setAttribute('aria-selected', String(!esAdmin));
    if (inputUsuario) inputUsuario.value = esAdmin ? 'administrador' : 'coordinador';
    if (submitBtnText) submitBtnText.textContent = esAdmin ? 'Iniciar Sesión como Administrador' : 'Iniciar Sesión como Coordinador';
    if (inputContrasena) {
      inputContrasena.value = '';
      inputContrasena.focus();
    }
    alertBox?.classList.remove('show');
  }

  if (roleTabAdmin) roleTabAdmin.addEventListener('click', () => cambiarRolLogin('administrador'));
  if (roleTabCoord) roleTabCoord.addEventListener('click', () => cambiarRolLogin('coordinador'));

  if (inputUsuario) {
    inputUsuario.addEventListener('input', () => {
      const u = inputUsuario.value.trim().toLowerCase();
      if (USUARIOS_CONFIG.administrador.alias.includes(u) || USUARIOS_CONFIG.coordinador.alias.includes(u)) {
        const esAdmin = USUARIOS_CONFIG.administrador.alias.includes(u);
        rolSeleccionado = esAdmin ? 'administrador' : 'coordinador';
        roleTabAdmin?.classList.toggle('active', esAdmin);
        roleTabAdmin?.setAttribute('aria-selected', String(esAdmin));
        roleTabCoord?.classList.toggle('active', !esAdmin);
        roleTabCoord?.setAttribute('aria-selected', String(!esAdmin));
        if (submitBtnText) submitBtnText.textContent = esAdmin ? 'Iniciar Sesión como Administrador' : 'Iniciar Sesión como Coordinador';
      }
    });
  }

  // La restauración de sesión (al recargar la página) se hace al final del archivo,
  // cuando todas las constantes que usa actualizarDashboard() ya están inicializadas.

  function aplicarVisualizacionRol(usuario) {
    if (!usuario) return;
    if (currentUserName) {
      currentUserName.textContent = usuario.badgeText || `${usuario.username} (${usuario.rol || 'Operador Activo'})`;
    }
    const badgeWrapper = userBadgeWrapper || document.getElementById('userBadgeWrapper');
    if (badgeWrapper) {
      badgeWrapper.classList.remove('role-admin', 'role-coord');
      if (usuario.badgeClass) badgeWrapper.classList.add(usuario.badgeClass);
      else if (usuario.rol && usuario.rol.toLowerCase().includes('admin')) badgeWrapper.classList.add('role-admin');
      else if (usuario.rol && usuario.rol.toLowerCase().includes('coord')) badgeWrapper.classList.add('role-coord');
    }
  }

  function aplicarSesionUsuario(usuarioData, hora, token) {
    usuarioActual = usuarioData;
    sessionStorage.setItem(STORAGE_KEY_TOKEN, token);
    sessionStorage.setItem(STORAGE_KEY_SESION, 'true');
    sessionStorage.setItem('hora_ingreso', hora);
    sessionStorage.setItem(STORAGE_KEY_USUARIO, JSON.stringify(usuarioData));
    aplicarVisualizacionRol(usuarioData);
    iniciarSesionVisual(hora);
    sincronizarConPostgres();
  }

  btnTogglePassword.addEventListener('click', () => {
    const esPassword = inputContrasena.getAttribute('type') === 'password';
    inputContrasena.setAttribute('type', esPassword ? 'text' : 'password');
    iconoOjoAbierto.classList.toggle('hidden', esPassword);
    iconoOjoCerrado.classList.toggle('hidden', !esPassword);
  });

  formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = inputUsuario.value.trim();
    const pass = inputContrasena.value;

    if (!pass) {
      mostrarAlerta('Por favor ingresa la contraseña para continuar.', 'error');
      inputContrasena.focus();
      return;
    }

    btnSubmit.classList.add('loading');
    btnSubmit.disabled = true;

    let mensajeError = 'No se puede contactar al servidor. Verifique que el sistema esté en ejecución e intente de nuevo.';
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user || rolSeleccionado, password: pass })
      });
      const resData = await res.json().catch(() => ({}));
      if (res.ok && resData.ok && resData.usuario && resData.token) {
        aplicarSesionUsuario(resData.usuario, obtenerHoraActual(), resData.token);
        return;
      }
      mensajeError = resData.error || `Error del servidor (${res.status}).`;
    } catch (err) {
      console.warn('API no disponible para autenticación:', err);
    }

    btnSubmit.classList.remove('loading');
    btnSubmit.disabled = false;
    mostrarAlerta(mensajeError, 'error');
    inputContrasena.value = '';
    inputContrasena.focus();
  });

  [inputUsuario, inputContrasena].forEach(input => {
    input.addEventListener('input', () => alertBox.classList.remove('show'));
  });

  function mostrarAlerta(msg, tipo = 'error') {
    alertMessage.textContent = msg;
    alertBox.className = `alert-box show ${tipo}`;
    if (tipo === 'error' && authCard) {
      authCard.classList.remove('shake');
      void authCard.offsetWidth;
      authCard.classList.add('shake');
      setTimeout(() => authCard.classList.remove('shake'), 500);
    }
  }

  function iniciarSesionVisual(hora) {
    if (loginTimestamp) loginTimestamp.textContent = hora;
    vistaLogin.classList.add('hidden');
    vistaDashboard.classList.remove('hidden');
    btnSubmit.classList.remove('loading');
    btnSubmit.disabled = false;
    alertBox.classList.remove('show');
    actualizarDashboard();
  }

  // Cierra la sesión en el navegador y borra los datos de ciudadanos guardados localmente
  function forzarCierreSesion(mensaje) {
    sessionStorage.removeItem(STORAGE_KEY_SESION);
    sessionStorage.removeItem('hora_ingreso');
    sessionStorage.removeItem(STORAGE_KEY_USUARIO);
    sessionStorage.removeItem(STORAGE_KEY_TOKEN);
    localStorage.removeItem(STORAGE_KEY_PROCESOS);
    usuarioActual = null;
    vistaDashboard.classList.add('hidden');
    vistaLogin.classList.remove('hidden');
    inputContrasena.value = '';
    alertBox.classList.remove('show');
    cambiarRolLogin('administrador');
    if (mensaje) mostrarAlerta(mensaje, 'error');
  }

  btnLogout.addEventListener('click', () => {
    const token = tokenSesion();
    if (token) {
      fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    forzarCierreSesion();
  });

  // =========================================================================
  // 5. CACHÉ LOCAL Y OPERACIONES SOBRE PROCESOS
  // =========================================================================
  function cargarCacheLocal() {
    const data = localStorage.getItem(STORAGE_KEY_PROCESOS);
    if (data) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(normalizarProceso);
      } catch (e) {
        console.error('Error leyendo procesos guardados en caché:', e);
      }
    }
    localStorage.setItem(STORAGE_KEY_PROCESOS, JSON.stringify(DATOS_INICIALES));
    return DATOS_INICIALES.map(normalizarProceso);
  }

  function guardarEnCacheLocal() {
    localStorage.setItem(STORAGE_KEY_PROCESOS, JSON.stringify(procesos));
  }

  // Un registro solo se da por guardado cuando PostgreSQL lo confirma. No se guardan copias
  // "solo locales": nunca llegarían a la base de datos y se perderían al cerrar sesión.
  function mensajeSinGuardar(e, accion) {
    if (e.status && e.status < 500) return e.message; // validación o permisos: mensaje del servidor
    return `No se pudo ${accion}: el servidor o la base de datos no responden. No se hizo ningún cambio; intente de nuevo.`;
  }

  async function procesarNuevoRegistro(datos) {
    try {
      const json = await api('/api/procesos', { method: 'POST', body: JSON.stringify({ ...datos, usuario: nombreUsuarioActual() }) });
      procesos.unshift(normalizarProceso(json.data));
      guardarEnCacheLocal();
      actualizarDashboard();
      return { ok: true, proceso: json.data };
    } catch (e) {
      console.warn('No se pudo registrar el proceso:', e.message);
      return { ok: false, error: mensajeSinGuardar(e, 'registrar el trámite') };
    }
  }

  // =========================================================================
  // 6. CAMPOS PROPIOS DE CADA MÓDULO (formularios dinámicos)
  // =========================================================================
  function renderizarCamposTipo(prefix, tipo, valores = {}) {
    const contenedor = document.getElementById(`${prefix}CamposTipo`);
    if (!contenedor) return;
    const campos = CATALOGO.camposPorTipo[tipo] || [];
    if (!campos.length) { contenedor.innerHTML = ''; contenedor.classList.add('hidden'); return; }
    contenedor.classList.remove('hidden');

    let html = `<legend>Datos específicos de ${escapeHtml(tipo)}</legend><div class="campos-tipo-grid">`;
    campos.forEach(c => {
      const id = `${prefix}Det_${c.key}`;
      const valor = valores[c.key] || '';
      html += `<div class="form-group"><label for="${id}" class="form-label">${escapeHtml(c.label)}${c.requerido ? ' *' : ''}</label>`;
      if (c.tipo === 'select') {
        html += `<select id="${id}" class="form-select campo-detalle" data-key="${c.key}" ${c.requerido ? 'required' : ''}>`;
        html += `<option value="">Seleccione...</option>`;
        c.opciones.forEach(op => {
          html += `<option value="${escapeHtml(op)}" ${op === valor ? 'selected' : ''}>${escapeHtml(op)}</option>`;
        });
        html += `</select>`;
      } else {
        html += `<input type="${c.tipo === 'date' ? 'date' : 'text'}" id="${id}" class="form-control campo-detalle" data-key="${c.key}" value="${escapeHtml(valor)}" ${c.requerido ? 'required' : ''} />`;
      }
      html += `</div>`;
    });
    html += `</div>`;
    contenedor.innerHTML = html;
  }

  function leerCamposTipo(prefix) {
    const contenedor = document.getElementById(`${prefix}CamposTipo`);
    const detalle = {};
    if (!contenedor) return detalle;
    contenedor.querySelectorAll('.campo-detalle').forEach(el => {
      const v = el.value.trim();
      if (v) detalle[el.getAttribute('data-key')] = v;
    });
    return detalle;
  }

  // Validación en el navegador (espejo de validarDetalle en el backend)
  function validarDetalleLocal(tipo, detalle) {
    const errores = [];
    (CATALOGO.camposPorTipo[tipo] || []).forEach(c => {
      if (c.requerido && !detalle[c.key]) errores.push(`El campo "${c.label}" es obligatorio para ${tipo}.`);
    });
    if (tipo === 'Movilidad' && detalle.regimenOrigen && detalle.regimenOrigen === detalle.regimenDestino) {
      errores.push('El régimen de origen y el de destino deben ser diferentes.');
    }
    if (tipo === 'Portabilidad' && detalle.fechaInicio && detalle.fechaFin && detalle.fechaFin < detalle.fechaInicio) {
      errores.push('La fecha de fin de la portabilidad no puede ser anterior a la de inicio.');
    }
    return errores;
  }

  // Al cambiar el tipo en cualquiera de los tres formularios, regenerar los campos
  ['modal', 'inline', 'edit'].forEach(prefix => {
    const select = document.getElementById(`${prefix}ProcessType`);
    if (!select) return;
    select.addEventListener('change', () => renderizarCamposTipo(prefix, select.value));
    renderizarCamposTipo(prefix, select.value);
  });

  function resumenDetalle(proc) {
    const d = proc.detalle || {};
    const campos = CATALOGO.camposPorTipo[proc.tipo] || [];
    return campos.filter(c => d[c.key]).map(c => ({ label: c.label, valor: c.tipo === 'date' ? formatearFecha(d[c.key]) : d[c.key] }));
  }

  // =========================================================================
  // 7. FORMULARIOS DE REGISTRO (MODAL Y EN LÍNEA)
  // =========================================================================
  function abrirModalRegistro(tipo) {
    const modalSelect = document.getElementById('modalProcessType');
    if (modalSelect && tipo) {
      modalSelect.value = tipo;
      renderizarCamposTipo('modal', tipo);
    }
    processModal.classList.remove('hidden');
    document.getElementById('modalNombre').focus();
  }

  btnOpenModal.addEventListener('click', () => abrirModalRegistro());

  function cerrarModal() {
    processModal.classList.add('hidden');
    modalProcessForm.reset();
    if (modalFechaProceso) modalFechaProceso.value = hoyStr;
    renderizarCamposTipo('modal', document.getElementById('modalProcessType').value);
  }

  btnCloseModal.addEventListener('click', cerrarModal);
  btnCancelModal.addEventListener('click', cerrarModal);
  processModal.addEventListener('click', (e) => { if (e.target === processModal) cerrarModal(); });

  function leerFormularioRegistro(prefix) {
    const g = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const tipo = g(`${prefix}ProcessType`);
    const datos = {
      tipo,
      nombre: g(`${prefix}Nombre`),
      apellidos: g(`${prefix}Apellidos`),
      tipoDoc: g(`${prefix}TipoDoc`),
      numeroDoc: g(`${prefix}NumeroDoc`),
      celular: g(`${prefix}Celular`),
      direccion: g(`${prefix}Direccion`),
      fechaNacimiento: g(`${prefix}FechaNacimiento`),
      fechaExpedicion: g(`${prefix}FechaExpedicion`),
      fechaProceso: g(`${prefix}FechaProceso`),
      estado: g(`${prefix}Estado`),
      descripcion: g(`${prefix}Descripcion`),
      detalle: leerCamposTipo(prefix)
    };

    const errores = [];
    if (!datos.nombre || !datos.apellidos || !datos.numeroDoc || !datos.celular || !datos.direccion ||
        !datos.fechaNacimiento || !datos.fechaProceso || !datos.descripcion) {
      errores.push('Por favor completa todos los campos obligatorios del ciudadano y del trámite.');
    }
    errores.push(...validarDatosBasicosLocal(datos));
    errores.push(...validarDetalleLocal(tipo, datos.detalle));
    return { datos, errores };
  }

  // Espejo de validarDatosBasicos (estados.js): las mismas reglas en el navegador y en el servidor
  function esFechaReal(valor) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(valor || ''))) return false;
    const [y, m, d] = valor.split('-').map(Number);
    const f = new Date(Date.UTC(y, m - 1, d));
    return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
  }

  function validarDatosBasicosLocal(datos) {
    const errores = [];
    const hoy = fechaLocalISO();
    if (datos.numeroDoc) {
      const okDoc = datos.tipoDoc === 'PAS' ? /^[A-Za-z0-9]{5,15}$/.test(datos.numeroDoc) : /^\d{6,15}$/.test(datos.numeroDoc);
      if (!okDoc) {
        errores.push(datos.tipoDoc === 'PAS'
          ? 'El número de pasaporte debe tener de 5 a 15 letras o dígitos.'
          : 'El número de documento debe contener solo dígitos (6 a 15).');
      }
    }
    if (datos.celular && !/^\d{7,12}$/.test(datos.celular)) errores.push('El número de celular debe contener solo dígitos (7 a 12).');
    const limites = { nombre: 100, apellidos: 100, direccion: 200, descripcion: 2000 };
    Object.entries(limites).forEach(([campo, max]) => {
      if (datos[campo] && datos[campo].length > max) errores.push(`El campo "${campo}" admite como máximo ${max} caracteres.`);
    });
    const nombres = { fechaNacimiento: 'fecha de nacimiento', fechaExpedicion: 'fecha de expedición', fechaProceso: 'fecha del proceso' };
    Object.entries(nombres).forEach(([campo, nombre]) => {
      if (datos[campo] && !esFechaReal(datos[campo])) errores.push(`La ${nombre} no es una fecha válida.`);
    });
    if (datos.fechaNacimiento && datos.fechaNacimiento > hoy) errores.push('La fecha de nacimiento no puede ser posterior a hoy.');
    if (datos.fechaExpedicion && datos.fechaExpedicion > hoy) errores.push('La fecha de expedición no puede ser posterior a hoy.');
    if (datos.fechaNacimiento && datos.fechaExpedicion && datos.fechaExpedicion < datos.fechaNacimiento) {
      errores.push('La fecha de expedición no puede ser anterior a la fecha de nacimiento.');
    }
    return errores;
  }

  modalProcessForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { datos, errores } = leerFormularioRegistro('modal');
    if (errores.length) { mostrarToast(errores.join(' '), 'error'); return; }

    const btn = document.getElementById('btnSaveModal');
    btn.disabled = true;
    const r = await procesarNuevoRegistro(datos);
    btn.disabled = false;
    if (!r.ok) { mostrarToast(r.error, 'error'); return; }

    cerrarModal();
    mostrarToast(`${datos.tipo} ${r.proceso.id} registrada en PostgreSQL.`, 'success');
    btnOpenModal.innerHTML = '✓ ¡Proceso Registrado!';
    btnOpenModal.style.backgroundColor = 'var(--afiliacion)';
    setTimeout(() => {
      btnOpenModal.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 5v14M5 12h14" />
        </svg> Registrar Proceso`;
      btnOpenModal.style.backgroundColor = '';
    }, 1800);
  });

  btnToggleInlineForm.addEventListener('click', () => {
    const estaOculto = inlineRegisterContainer.classList.contains('hidden');
    inlineRegisterContainer.classList.toggle('hidden', !estaOculto);
    toggleFormText.textContent = estaOculto ? 'Ocultar Formulario' : 'Abrir Formulario Rápido';
    if (estaOculto) document.getElementById('inlineNombre').focus();
  });

  btnCloseInlineForm.addEventListener('click', () => {
    inlineRegisterContainer.classList.add('hidden');
    toggleFormText.textContent = 'Abrir Formulario Rápido';
  });

  inlineProcessForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { datos, errores } = leerFormularioRegistro('inline');
    if (errores.length) { mostrarToast(errores.join(' '), 'error'); return; }

    const r = await procesarNuevoRegistro(datos);
    if (!r.ok) { mostrarToast(r.error, 'error'); return; }

    inlineProcessForm.reset();
    if (inlineFechaProceso) inlineFechaProceso.value = hoyStr;
    renderizarCamposTipo('inline', document.getElementById('inlineProcessType').value);
    inlineRegisterContainer.classList.add('hidden');
    toggleFormText.textContent = 'Abrir Formulario Rápido';
    mostrarToast(`${datos.tipo} ${r.proceso.id} registrada correctamente.`, 'success');
  });

  // =========================================================================
  // 8. FILTRADO COMPARTIDO (búsqueda + estado + rango de fechas)
  // =========================================================================
  function coincideTexto(p, q) {
    if (!q) return true;
    const d = p.detalle || {};
    const campos = [
      p.nombre, p.apellidos, `${p.nombre} ${p.apellidos}`, p.numeroDoc, p.celular, p.direccion, p.id, p.descripcion,
      ...Object.values(d)
    ];
    return campos.some(v => v && String(v).toLowerCase().includes(q));
  }

  function filtrarProcesos(lista, { tipo = 'all', estado = 'all', q = '', desde = '', hasta = '' } = {}) {
    const qq = (q || '').toLowerCase().trim();
    return lista.filter(p => {
      if (tipo !== 'all' && tipo && p.tipo !== tipo) return false;
      if (estado === 'abiertos') { if (CATALOGO.estadosFinales.includes(p.estado)) return false; }
      else if (estado !== 'all' && estado && p.estado !== estado) return false;
      if (desde && p.fechaProceso < desde) return false;
      if (hasta && p.fechaProceso > hasta) return false;
      return coincideTexto(p, qq);
    });
  }

  function claseEstado(estado) {
    switch (estado) {
      case 'En Trámite': return 'status-tramite';
      case 'Aprobado': return 'status-aprobado';
      case 'Pendiente': return 'status-pendiente';
      case 'Rechazado': return 'status-rechazado';
      default: return 'status-completado';
    }
  }

  function claseTipo(tipo) {
    switch (tipo) {
      case 'Afiliación': return 'badge-afiliacion';
      case 'Movilidad': return 'badge-movilidad';
      case 'Portabilidad': return 'badge-portabilidad';
      default: return 'badge-novedad';
    }
  }

  function botonesAccion(incluirEliminar = true) {
    return `
      <div class="actions-cell">
        <button type="button" class="btn-icon-action btn-view" title="Ver ficha completa">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
          </svg>
        </button>
        <button type="button" class="btn-icon-action btn-estado" title="Cambiar estado / seguimiento">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
          </svg>
        </button>
        <button type="button" class="btn-icon-action btn-edit" title="Editar proceso">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
        </button>
        ${incluirEliminar ? `
        <button type="button" class="btn-icon-action btn-delete" title="Eliminar registro">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          </svg>
        </button>` : ''}
      </div>`;
  }

  function enlazarAccionesFila(tr, proc) {
    tr.querySelector('.btn-view')?.addEventListener('click', () => mostrarDetalle(proc));
    tr.querySelector('.cell-desc')?.addEventListener('click', () => mostrarDetalle(proc));
    tr.querySelector('.btn-estado')?.addEventListener('click', () => abrirCambioEstado(proc));
    tr.querySelector('.btn-edit')?.addEventListener('click', () => abrirEdicion(proc));
    tr.querySelector('.btn-delete')?.addEventListener('click', () => eliminarProceso(proc.id, `${proc.nombre} ${proc.apellidos}`));
  }

  // =========================================================================
  // 9. PANEL PRINCIPAL (CUADRO GENERAL)
  // =========================================================================
  function actualizarContadores() {
    const c = { Novedad: 0, 'Afiliación': 0, Movilidad: 0, Portabilidad: 0 };
    procesos.forEach(p => { if (c[p.tipo] !== undefined) c[p.tipo]++; });
    if (countNovedades) countNovedades.textContent = c.Novedad;
    if (countAfiliaciones) countAfiliaciones.textContent = c['Afiliación'];
    if (countMovilidades) countMovilidades.textContent = c.Movilidad;
    if (countPortabilidades) countPortabilidades.textContent = c.Portabilidad;
    if (totalBadge) totalBadge.textContent = procesos.length;

    const badgeMap = { Novedad: 'sidebarBadgeNovedad', 'Afiliación': 'sidebarBadgeAfiliacion', Movilidad: 'sidebarBadgeMovilidad', Portabilidad: 'sidebarBadgePortabilidad' };
    Object.entries(badgeMap).forEach(([tipo, id]) => { const el = document.getElementById(id); if (el) el.textContent = c[tipo]; });
    const abiertos = procesos.filter(p => !CATALOGO.estadosFinales.includes(p.estado)).length;
    const badgeSeg = document.getElementById('sidebarBadgeSeguimiento');
    if (badgeSeg) badgeSeg.textContent = abiertos;
  }

  function renderizarTabla() {
    tableBody.innerHTML = '';
    const filtrados = filtrarProcesos(procesos, { tipo: filtroActual, estado: filtroEstadoDashboard, q: terminoBusqueda });

    if (filtrados.length === 0) { emptyState.classList.remove('hidden'); return; }
    emptyState.classList.add('hidden');

    filtrados.forEach(proc => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="badge ${claseTipo(proc.tipo)}">${escapeHtml(proc.tipo)}</span><div class="cell-radicado">${escapeHtml(proc.id)}</div></td>
        <td class="cell-nombre">${escapeHtml(proc.nombre)}</td>
        <td class="cell-nombre">${escapeHtml(proc.apellidos)}</td>
        <td><span class="badge" style="background:#f1f5f9; color:#334155;">${escapeHtml(proc.tipoDoc)}</span></td>
        <td class="cell-doc">${escapeHtml(proc.numeroDoc)}</td>
        <td class="cell-doc">${escapeHtml(proc.celular || '--')}</td>
        <td class="cell-direccion" title="${escapeHtml(proc.direccion || '')}">${escapeHtml(proc.direccion || '--')}</td>
        <td class="cell-date">${formatearFecha(proc.fechaNacimiento)}</td>
        <td class="cell-date">${formatearFecha(proc.fechaExpedicion)}</td>
        <td class="cell-date" style="font-weight:600; color:#0f172a;">${formatearFecha(proc.fechaProceso)}</td>
        <td><span class="status-pill ${claseEstado(proc.estado)}">${escapeHtml(proc.estado)}</span></td>
        <td class="cell-desc" title="Clic para ver detalle completo">${escapeHtml(proc.descripcion)}</td>
        <td>${botonesAccion(true)}</td>`;
      enlazarAccionesFila(tr, proc);
      tableBody.appendChild(tr);
    });
  }

  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      filtroActual = pill.getAttribute('data-filter');
      renderizarTabla();
    });
  });

  searchInput.addEventListener('input', (e) => { terminoBusqueda = e.target.value.trim(); renderizarTabla(); });
  if (dashboardEstado) dashboardEstado.addEventListener('change', () => { filtroEstadoDashboard = dashboardEstado.value; renderizarTabla(); });

  // =========================================================================
  // 10. FICHA DE DETALLE
  // =========================================================================
  function mostrarDetalle(proc) {
    procesoEnDetalle = proc;
    detailTitle.textContent = `Ficha de ${proc.tipo}: ${proc.nombre} ${proc.apellidos}`;
    detailSubtitle.textContent = `Radicado: ${proc.id} · Estado: ${proc.estado}`;

    const extras = resumenDetalle(proc).map(c => `
      <div class="detail-item">
        <div class="detail-label">${escapeHtml(c.label)}</div>
        <div class="detail-value">${escapeHtml(c.valor)}</div>
      </div>`).join('');

    detailBody.innerHTML = `
      <div class="detail-item"><div class="detail-label">Nombres y Apellidos</div><div class="detail-value">${escapeHtml(proc.nombre)} ${escapeHtml(proc.apellidos)}</div></div>
      <div class="detail-item"><div class="detail-label">Documento de Identidad</div><div class="detail-value">${escapeHtml(proc.tipoDoc)} - ${escapeHtml(proc.numeroDoc)}</div></div>
      <div class="detail-item"><div class="detail-label">Número de Celular</div><div class="detail-value">${escapeHtml(proc.celular || 'No registrado')}</div></div>
      <div class="detail-item"><div class="detail-label">Dirección de Residencia</div><div class="detail-value">${escapeHtml(proc.direccion || 'No registrada')}</div></div>
      <div class="detail-item"><div class="detail-label">Fecha de Nacimiento</div><div class="detail-value">${formatearFecha(proc.fechaNacimiento)}</div></div>
      <div class="detail-item"><div class="detail-label">Fecha de Expedición</div><div class="detail-value">${formatearFecha(proc.fechaExpedicion)}</div></div>
      <div class="detail-item"><div class="detail-label">Fecha del Proceso</div><div class="detail-value">${formatearFecha(proc.fechaProceso)}</div></div>
      <div class="detail-item"><div class="detail-label">Tipo de Proceso y Estado</div><div class="detail-value">${escapeHtml(proc.tipo)} <span class="status-pill ${claseEstado(proc.estado)}">${escapeHtml(proc.estado)}</span></div></div>
      ${extras ? `<div class="detail-item full-width detail-subhead">Datos específicos de ${escapeHtml(proc.tipo)}</div>${extras}` : ''}
      <div class="detail-item full-width">
        <div class="detail-label">Descripción Completa del Trámite</div>
        <div class="detail-value" style="font-weight: 400; line-height: 1.6; margin-top: 0.35rem;">${escapeHtml(proc.descripcion)}</div>
      </div>
      ${proc.registradoPor ? `<div class="detail-item full-width"><div class="detail-label">Radicado por</div><div class="detail-value">${escapeHtml(proc.registradoPor)}</div></div>` : ''}`;

    detailModal.classList.remove('hidden');
  }

  function cerrarDetalle() { detailModal.classList.add('hidden'); }
  btnCloseDetailModal.addEventListener('click', cerrarDetalle);
  btnCloseDetail.addEventListener('click', cerrarDetalle);
  detailModal.addEventListener('click', (e) => { if (e.target === detailModal) cerrarDetalle(); });
  document.getElementById('btnEstadoFromDetail')?.addEventListener('click', () => {
    if (procesoEnDetalle) { cerrarDetalle(); abrirCambioEstado(procesoEnDetalle); }
  });

  async function eliminarProceso(id, ciudadano) {
    if (!confirm(`¿Estás seguro de que deseas eliminar el proceso ${id} correspondiente a ${ciudadano}?`)) return;
    try {
      await api(`/api/procesos/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (e) {
      if (e.status !== 404) { // 404: ya no existe en la base de datos
        console.warn('No se pudo eliminar:', e.message);
        mostrarToast(mensajeSinGuardar(e, 'eliminar el trámite'), 'error');
        return;
      }
    }
    procesos = procesos.filter(p => p.id !== id);
    guardarEnCacheLocal();
    actualizarDashboard();
    mostrarToast(`Proceso ${id} eliminado.`, 'success');
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { cerrarModal(); cerrarDetalle(); cerrarEdicion(); cerrarCambioEstado(); }
  });

  // =========================================================================
  // 11. NAVEGACIÓN POR SIDEBAR
  // =========================================================================
  const sidebar = document.getElementById('appSidebar');
  const btnToggleSidebar = document.getElementById('btnToggleSidebar');
  const sidebarItems = document.querySelectorAll('.sidebar-item');
  const contentSections = document.querySelectorAll('.content-section');

  btnToggleSidebar.addEventListener('click', () => sidebar.classList.toggle('collapsed'));

  const TIPO_POR_SECCION = { novedades: 'Novedad', afiliaciones: 'Afiliación', movilidades: 'Movilidad', portabilidades: 'Portabilidad' };

  function navegarA(seccion) {
    if (!seccion) return;
    sidebarItems.forEach(item => item.classList.toggle('active', item.getAttribute('data-section') === seccion));
    contentSections.forEach(sec => {
      sec.classList.toggle('active', sec.id === `section${seccion.charAt(0).toUpperCase() + seccion.slice(1)}`);
    });
    if (TIPO_POR_SECCION[seccion]) renderizarSeccion(TIPO_POR_SECCION[seccion]);
    if (seccion === 'seguimiento') cargarSeguimiento();
  }

  sidebarItems.forEach(item => {
    const sec = item.getAttribute('data-section');
    if (sec) {
      item.addEventListener('click', () => navegarA(sec));
    }
  });
  document.querySelectorAll('.process-card[data-nav]').forEach(card => {
    card.addEventListener('click', () => navegarA(card.getAttribute('data-nav')));
  });

  // =========================================================================
  // 12. TABLAS POR MÓDULO (Novedades, Afiliaciones, Movilidades, Portabilidades)
  // =========================================================================
  function obtenerFiltrosSeccion(tipo) {
    if (!filtrosSeccion[tipo]) filtrosSeccion[tipo] = { q: '', estado: 'all', desde: '', hasta: '' };
    return filtrosSeccion[tipo];
  }

  function renderizarSeccion(tipo) {
    const thead = document.querySelector(`.section-table-head[data-tipo="${tipo}"]`);
    const tbody = document.querySelector(`.section-table-body[data-tipo="${tipo}"]`);
    const empty = document.querySelector(`.section-empty[data-tipo="${tipo}"]`);
    const contador = document.querySelector(`.filter-result-count[data-target="${tipo}"]`);
    if (!tbody) return;

    const columnasExtra = COLUMNAS_MODULO[tipo] || [];
    if (thead) {
      thead.innerHTML = `<tr><th>Radicado</th><th>Ciudadano</th><th>Documento</th>` +
        columnasExtra.map(c => `<th>${escapeHtml(c.label)}</th>`).join('') +
        `<th>F. Proceso</th><th>Estado</th><th>Descripción</th><th style="text-align:right">Acciones</th></tr>`;
    }

    const f = obtenerFiltrosSeccion(tipo);
    const filtrados = filtrarProcesos(procesos, { tipo, estado: f.estado, q: f.q, desde: f.desde, hasta: f.hasta });
    const totalTipo = procesos.filter(p => p.tipo === tipo).length;
    if (contador) contador.textContent = `${filtrados.length} de ${totalTipo} registro(s)`;

    tbody.innerHTML = '';
    if (filtrados.length === 0) { empty && empty.classList.remove('hidden'); return; }
    empty && empty.classList.add('hidden');

    filtrados.forEach(proc => {
      const d = proc.detalle || {};
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="cell-doc" style="font-weight:600; color:var(--text-dark);">${escapeHtml(proc.id)}</td>
        <td class="cell-nombre">${escapeHtml(proc.nombre)} ${escapeHtml(proc.apellidos)}<div class="cell-sub">${escapeHtml(proc.celular || '')}</div></td>
        <td class="cell-doc">${escapeHtml(proc.tipoDoc)} ${escapeHtml(proc.numeroDoc)}</td>
        ${columnasExtra.map(c => `<td class="cell-extra">${escapeHtml(c.render ? c.render(d) : (d[c.key] || '--'))}</td>`).join('')}
        <td class="cell-date">${formatearFecha(proc.fechaProceso)}</td>
        <td><span class="status-pill ${claseEstado(proc.estado)}">${escapeHtml(proc.estado)}</span></td>
        <td class="cell-desc" title="${escapeHtml(proc.descripcion)}">${escapeHtml(proc.descripcion)}</td>
        <td>${botonesAccion(true)}</td>`;
      enlazarAccionesFila(tr, proc);
      tbody.appendChild(tr);
    });
  }

  document.querySelectorAll('.section-search').forEach(input => {
    input.addEventListener('input', () => {
      const tipo = input.getAttribute('data-target');
      obtenerFiltrosSeccion(tipo).q = input.value.trim();
      renderizarSeccion(tipo);
    });
  });
  document.querySelectorAll('.section-filter-estado').forEach(sel => {
    sel.addEventListener('change', () => {
      const tipo = sel.getAttribute('data-target');
      obtenerFiltrosSeccion(tipo).estado = sel.value;
      renderizarSeccion(tipo);
    });
  });
  document.querySelectorAll('.section-filter-desde, .section-filter-hasta').forEach(inp => {
    inp.addEventListener('change', () => {
      const tipo = inp.getAttribute('data-target');
      const f = obtenerFiltrosSeccion(tipo);
      if (inp.classList.contains('section-filter-desde')) f.desde = inp.value; else f.hasta = inp.value;
      renderizarSeccion(tipo);
    });
  });
  document.querySelectorAll('.section-clear-filters').forEach(btn => {
    btn.addEventListener('click', () => {
      const tipo = btn.getAttribute('data-target');
      filtrosSeccion[tipo] = { q: '', estado: 'all', desde: '', hasta: '' };
      const wrap = document.querySelector(`.section-filters[data-tipo="${tipo}"]`);
      wrap?.querySelectorAll('input').forEach(i => { i.value = ''; });
      wrap?.querySelectorAll('select').forEach(s => { s.value = 'all'; });
      renderizarSeccion(tipo);
    });
  });

  document.querySelectorAll('.btn-new-process').forEach(btn => {
    btn.addEventListener('click', () => abrirModalRegistro(btn.getAttribute('data-tipo')));
  });

  // =========================================================================
  // 13. SECCIÓN CONSULTA (búsqueda y filtros contra PostgreSQL)
  // =========================================================================
  const consultaInput = document.getElementById('consultaInput');
  const consultaTipo = document.getElementById('consultaTipo');
  const consultaEstado = document.getElementById('consultaEstado');
  const consultaDesde = document.getElementById('consultaDesde');
  const consultaHasta = document.getElementById('consultaHasta');
  const btnConsultar = document.getElementById('btnConsultar');
  const consultaResults = document.getElementById('consultaResults');

  async function ejecutarConsulta() {
    const filtros = {
      q: consultaInput ? consultaInput.value.trim() : '',
      tipo: consultaTipo && consultaTipo.value ? consultaTipo.value : 'all',
      estado: consultaEstado && consultaEstado.value ? consultaEstado.value : 'all',
      desde: consultaDesde ? consultaDesde.value : '',
      hasta: consultaHasta ? consultaHasta.value : ''
    };

    let filtrados = null;
    let origen = 'local';
    if (postgresConectado) {
      try {
        const params = new URLSearchParams();
        if (filtros.q) params.set('search', filtros.q);
        if (filtros.tipo !== 'all') params.set('tipo', filtros.tipo);
        if (filtros.estado !== 'all') params.set('estado', filtros.estado);
        if (filtros.desde) params.set('desde', filtros.desde);
        if (filtros.hasta) params.set('hasta', filtros.hasta);
        const json = await api(`/api/procesos?${params.toString()}`);
        filtrados = json.data.map(normalizarProceso);
        origen = 'postgres';
        // Mantener la caché local alineada con lo consultado
        filtrados.forEach(p => { const i = procesos.findIndex(x => x.id === p.id); if (i !== -1) procesos[i] = { ...procesos[i], ...p }; });
      } catch (e) {
        console.warn('Consulta en PostgreSQL falló, usando datos locales:', e.message);
      }
    }
    if (!filtrados) filtrados = filtrarProcesos(procesos, filtros);

    if (!consultaResults) return;
    if (filtrados.length === 0) {
      consultaResults.innerHTML = `
        <div class="consulta-placeholder">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <p>No se encontraron resultados para los criterios indicados.</p>
        </div>`;
      return;
    }

    consultaResults.innerHTML = `
      <div class="consulta-meta">${filtrados.length} resultado(s) · fuente: ${origen === 'postgres' ? 'PostgreSQL' : 'datos locales'}</div>
      <table class="process-table">
        <thead><tr>
          <th>Radicado</th><th>Tipo</th><th>Ciudadano</th><th>Documento</th><th>EPS</th><th>Fecha Proceso</th><th>Estado</th><th>Descripción</th><th style="text-align:right">Acciones</th>
        </tr></thead><tbody id="consultaTableBody"></tbody>
      </table>`;
    const tbody = consultaResults.querySelector('#consultaTableBody');
    filtrados.forEach(proc => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="cell-doc" style="font-weight:600;">${escapeHtml(proc.id)}</td>
        <td><span class="badge ${claseTipo(proc.tipo)}">${escapeHtml(proc.tipo)}</span></td>
        <td class="cell-nombre">${escapeHtml(proc.nombre)} ${escapeHtml(proc.apellidos)}</td>
        <td class="cell-doc">${escapeHtml(proc.tipoDoc)} ${escapeHtml(proc.numeroDoc)}</td>
        <td class="cell-extra">${escapeHtml((proc.detalle || {}).eps || '--')}</td>
        <td class="cell-date">${formatearFecha(proc.fechaProceso)}</td>
        <td><span class="status-pill ${claseEstado(proc.estado)}">${escapeHtml(proc.estado)}</span></td>
        <td class="cell-desc" title="${escapeHtml(proc.descripcion)}">${escapeHtml(proc.descripcion)}</td>
        <td>${botonesAccion(false)}</td>`;
      enlazarAccionesFila(tr, proc);
      tbody.appendChild(tr);
    });
  }

  if (btnConsultar) btnConsultar.addEventListener('click', ejecutarConsulta);
  if (consultaInput) consultaInput.addEventListener('keydown', e => { if (e.key === 'Enter') ejecutarConsulta(); });

  // =========================================================================
  // 14. MODAL DE EDICIÓN (actualización de registros por módulo)
  // =========================================================================
  const editModal = document.getElementById('editModal');
  const editProcessForm = document.getElementById('editProcessForm');
  const btnCloseEditModal = document.getElementById('btnCloseEditModal');
  const btnCancelEdit = document.getElementById('btnCancelEdit');
  const btnEditFromDetail = document.getElementById('btnEditFromDetail');
  const editModalSubtitle = document.getElementById('editModalSubtitle');

  function abrirEdicion(proc) {
    procesoEnEdicion = proc.id;
    if (editModalSubtitle) editModalSubtitle.textContent = `Radicado: ${proc.id} · ${proc.tipo}`;

    const sel = (id, val) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = val || '';
    };
    sel('editProcessType', proc.tipo);
    renderizarCamposTipo('edit', proc.tipo, proc.detalle || {});
    sel('editNombre', proc.nombre);
    sel('editApellidos', proc.apellidos);
    sel('editTipoDoc', proc.tipoDoc);
    sel('editNumeroDoc', proc.numeroDoc);
    sel('editCelular', proc.celular);
    sel('editDireccion', proc.direccion);
    sel('editFechaNacimiento', proc.fechaNacimiento);
    sel('editFechaExpedicion', proc.fechaExpedicion);
    sel('editFechaProceso', proc.fechaProceso);
    sel('editDescripcion', proc.descripcion);
    sel('editEstado', proc.estado);
    const pill = document.getElementById('editEstadoPill');
    if (pill) { pill.textContent = proc.estado; pill.className = `status-pill ${claseEstado(proc.estado)}`; }

    detailModal.classList.add('hidden');
    editModal.classList.remove('hidden');
    document.getElementById('editNombre').focus();
  }

  function cerrarEdicion() {
    editModal.classList.add('hidden');
    editProcessForm.reset();
    procesoEnEdicion = null;
  }

  btnCloseEditModal.addEventListener('click', cerrarEdicion);
  btnCancelEdit.addEventListener('click', cerrarEdicion);
  editModal.addEventListener('click', e => { if (e.target === editModal) cerrarEdicion(); });
  btnEditFromDetail.addEventListener('click', () => { if (procesoEnDetalle) abrirEdicion(procesoEnDetalle); });
  document.getElementById('btnCambiarEstadoDesdeEdicion')?.addEventListener('click', () => {
    const proc = procesos.find(p => p.id === procesoEnEdicion);
    if (proc) { cerrarEdicion(); abrirCambioEstado(proc); }
  });

  editProcessForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!procesoEnEdicion) return;
    const id = procesoEnEdicion;

    const get = campo => { const el = document.getElementById(campo); return el ? el.value.trim() : ''; };
    const datos = {
      tipo: get('editProcessType'),
      nombre: get('editNombre'),
      apellidos: get('editApellidos'),
      tipoDoc: get('editTipoDoc'),
      numeroDoc: get('editNumeroDoc'),
      celular: get('editCelular'),
      direccion: get('editDireccion'),
      fechaNacimiento: get('editFechaNacimiento'),
      fechaExpedicion: get('editFechaExpedicion'),
      fechaProceso: get('editFechaProceso'),
      descripcion: get('editDescripcion'),
      detalle: leerCamposTipo('edit'),
      usuario: nombreUsuarioActual()
    };

    const errores = [];
    if (!datos.nombre || !datos.apellidos || !datos.numeroDoc || !datos.celular || !datos.descripcion ||
        !datos.fechaNacimiento || !datos.fechaProceso) {
      errores.push('Por favor completa todos los campos obligatorios.');
    }
    errores.push(...validarDatosBasicosLocal(datos));
    errores.push(...validarDetalleLocal(datos.tipo, datos.detalle));
    if (errores.length) { mostrarToast(errores.join(' '), 'error'); return; }

    let actualizado = null;
    try {
      const json = await api(`/api/procesos/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(datos) });
      actualizado = normalizarProceso(json.data);
    } catch (err) {
      console.warn('No se pudo actualizar:', err.message);
      mostrarToast(mensajeSinGuardar(err, 'actualizar el trámite'), 'error');
      return;
    }

    const idx = procesos.findIndex(p => p.id === id);
    if (idx !== -1) {
      procesos[idx] = { ...procesos[idx], ...actualizado };
      guardarEnCacheLocal();
      actualizarDashboard();
    }
    cerrarEdicion();
    mostrarToast(`Proceso de ${datos.nombre} ${datos.apellidos} actualizado correctamente.`, 'success');
  });

  // =========================================================================
  // 15. SEGUIMIENTO: CAMBIO DE ESTADO CON HISTORIAL (ACT 57)
  // =========================================================================
  const estadoModal = document.getElementById('estadoModal');
  const estadoForm = document.getElementById('estadoForm');
  const estadoNuevo = document.getElementById('estadoNuevo');
  const estadoObservacion = document.getElementById('estadoObservacion');
  const estadoHistorial = document.getElementById('estadoHistorial');
  const estadoActualPill = document.getElementById('estadoActualPill');
  const estadoAyuda = document.getElementById('estadoAyuda');
  const btnGuardarEstado = document.getElementById('btnGuardarEstado');

  function renderizarTimeline(contenedor, historial, conProceso = false) {
    if (!contenedor) return;
    if (!historial || historial.length === 0) {
      contenedor.innerHTML = '<li class="timeline-empty">Sin movimientos registrados.</li>';
      return;
    }
    contenedor.innerHTML = historial.map(h => `
      <li class="timeline-item">
        <span class="timeline-dot ${claseEstado(h.estadoNuevo)}"></span>
        <div class="timeline-body">
          <div class="timeline-head">
            ${conProceso ? `<strong>${escapeHtml(h.procesoId)}</strong> · ${escapeHtml(h.nombre || '')} ${escapeHtml(h.apellidos || '')} · ` : ''}
            ${h.estadoAnterior ? `<span class="status-pill ${claseEstado(h.estadoAnterior)}">${escapeHtml(h.estadoAnterior)}</span> → ` : ''}
            <span class="status-pill ${claseEstado(h.estadoNuevo)}">${escapeHtml(h.estadoNuevo)}</span>
          </div>
          ${h.observacion ? `<div class="timeline-obs">${escapeHtml(h.observacion)}</div>` : ''}
          <div class="timeline-meta">${formatearFechaHora(h.fecha)} · ${escapeHtml(h.usuario || 'sistema')}</div>
        </div>
      </li>`).join('');
  }

  async function abrirCambioEstado(proc) {
    procesoEnSeguimiento = proc;
    document.getElementById('estadoModalSubtitle').textContent = `Radicado: ${proc.id} · ${proc.tipo} · ${proc.nombre} ${proc.apellidos}`;
    estadoActualPill.textContent = proc.estado;
    estadoActualPill.className = `status-pill ${claseEstado(proc.estado)}`;
    estadoObservacion.value = '';

    let historial = proc.historial || [];
    let siguientes = CATALOGO.transiciones[proc.estado] || [];
    if (postgresConectado) {
      try {
        const json = await api(`/api/procesos/${encodeURIComponent(proc.id)}/historial`);
        historial = json.data;
        siguientes = json.estadosSiguientes;
        proc.historial = historial;
      } catch (e) {
        console.warn('No se pudo cargar el historial desde PostgreSQL:', e.message);
      }
    }

    estadoNuevo.innerHTML = siguientes.length
      ? siguientes.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')
      : '<option value="">Sin transiciones disponibles</option>';
    estadoNuevo.disabled = siguientes.length === 0;
    btnGuardarEstado.disabled = siguientes.length === 0;
    estadoAyuda.textContent = siguientes.length
      ? `Desde "${proc.estado}" el proceso puede pasar a: ${siguientes.join(', ')}.`
      : `"${proc.estado}" es un estado final; el proceso no admite más cambios.`;

    renderizarTimeline(estadoHistorial, historial);
    estadoModal.classList.remove('hidden');
  }

  function cerrarCambioEstado() {
    estadoModal.classList.add('hidden');
    procesoEnSeguimiento = null;
  }

  document.getElementById('btnCloseEstadoModal').addEventListener('click', cerrarCambioEstado);
  document.getElementById('btnCancelEstado').addEventListener('click', cerrarCambioEstado);
  estadoModal.addEventListener('click', e => { if (e.target === estadoModal) cerrarCambioEstado(); });

  estadoForm.addEventListener('submit', async e => {
    e.preventDefault();
    const proc = procesoEnSeguimiento;
    if (!proc) return;
    const nuevo = estadoNuevo.value;
    const observacion = estadoObservacion.value.trim();
    if (!nuevo) return;
    if (nuevo === 'Rechazado' && !observacion) { mostrarToast('Para rechazar un proceso debe indicar el motivo en la observación.', 'error'); return; }
    if (!(CATALOGO.transiciones[proc.estado] || []).includes(nuevo)) { mostrarToast(`Transición no permitida de "${proc.estado}" a "${nuevo}".`, 'error'); return; }

    btnGuardarEstado.disabled = true;
    let movimiento = null;
    try {
      const json = await api(`/api/procesos/${encodeURIComponent(proc.id)}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estado: nuevo, observacion, usuario: nombreUsuarioActual() })
      });
      movimiento = json.movimiento;
    } catch (err) {
      console.warn('No se pudo cambiar el estado:', err.message);
      mostrarToast(mensajeSinGuardar(err, 'cambiar el estado'), 'error');
      btnGuardarEstado.disabled = false;
      return;
    }

    const idx = procesos.findIndex(p => p.id === proc.id);
    if (idx !== -1) {
      procesos[idx] = {
        ...procesos[idx], estado: nuevo,
        historial: [...(procesos[idx].historial || []), movimiento],
        ultimaObservacion: movimiento.observacion, ultimaFecha: movimiento.fecha, ultimoUsuario: movimiento.usuario
      };
      guardarEnCacheLocal();
      actualizarDashboard();
    }
    btnGuardarEstado.disabled = false;
    cerrarCambioEstado();
    mostrarToast(`${proc.id} pasó a "${nuevo}" (registrado en PostgreSQL).`, 'success');
    if (document.getElementById('sectionSeguimiento')?.classList.contains('active')) cargarSeguimiento();
  });

  // =========================================================================
  // 16. SECCIÓN SEGUIMIENTO: resumen, procesos abiertos y movimientos recientes
  // =========================================================================
  const seguimientoBuscar = document.getElementById('seguimientoBuscar');
  const seguimientoTipo = document.getElementById('seguimientoTipo');
  const seguimientoEstado = document.getElementById('seguimientoEstado');
  const seguimientoTableBody = document.getElementById('seguimientoTableBody');
  const seguimientoEmpty = document.getElementById('seguimientoEmpty');
  const seguimientoCount = document.getElementById('seguimientoCount');
  const estadoCardsGrid = document.getElementById('estadoCardsGrid');
  const movimientosRecientes = document.getElementById('movimientosRecientes');
  let resumenSeguimiento = null;

  function diasDesde(fechaStr) {
    if (!fechaStr) return 0;
    const f = new Date(fechaStr + 'T00:00:00');
    return Math.max(0, Math.floor((Date.now() - f.getTime()) / 86400000));
  }

  async function cargarSeguimiento() {
    resumenSeguimiento = null;
    if (postgresConectado) {
      try {
        const json = await api('/api/seguimiento/resumen');
        resumenSeguimiento = json;
        // Sincronizar estados actuales de los procesos abiertos
        json.abiertos.forEach(p => { const i = procesos.findIndex(x => x.id === p.id); if (i !== -1) procesos[i] = { ...procesos[i], ...normalizarProceso(p), historial: procesos[i].historial }; });
      } catch (e) {
        console.warn('Resumen de seguimiento no disponible en PostgreSQL, calculando localmente:', e.message);
      }
    }
    renderizarSeguimiento();
  }

  function renderizarSeguimiento() {
    // Tarjetas por estado
    const porEstado = {};
    CATALOGO.estados.forEach(s => { porEstado[s] = 0; });
    if (resumenSeguimiento) Object.assign(porEstado, resumenSeguimiento.porEstado);
    else procesos.forEach(p => { if (porEstado[p.estado] !== undefined) porEstado[p.estado]++; });

    if (estadoCardsGrid) {
      estadoCardsGrid.innerHTML = CATALOGO.estados.map(s => `
        <button type="button" class="estado-card ${claseEstado(s)}" data-estado="${escapeHtml(s)}">
          <span class="estado-card-count">${porEstado[s] || 0}</span>
          <span class="estado-card-label">${escapeHtml(s)}</span>
        </button>`).join('');
      estadoCardsGrid.querySelectorAll('.estado-card').forEach(card => {
        card.addEventListener('click', () => { seguimientoEstado.value = card.getAttribute('data-estado'); renderizarSeguimiento(); });
      });
    }

    // Tabla de procesos según filtro
    const filtrados = filtrarProcesos(procesos, {
      tipo: seguimientoTipo.value, estado: seguimientoEstado.value, q: seguimientoBuscar.value
    }).sort((a, b) => (a.fechaProceso || '').localeCompare(b.fechaProceso || ''));

    seguimientoCount.textContent = `${filtrados.length} proceso(s)`;
    seguimientoTableBody.innerHTML = '';
    if (filtrados.length === 0) seguimientoEmpty.classList.remove('hidden');
    else seguimientoEmpty.classList.add('hidden');

    filtrados.forEach(proc => {
      const dias = diasDesde(proc.fechaProceso);
      const abierto = !CATALOGO.estadosFinales.includes(proc.estado);
      const ultimo = (proc.historial && proc.historial.length)
        ? proc.historial[proc.historial.length - 1]
        : (proc.ultimaFecha ? { observacion: proc.ultimaObservacion, fecha: proc.ultimaFecha, usuario: proc.ultimoUsuario } : null);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="cell-doc" style="font-weight:600; color:var(--text-dark);">${escapeHtml(proc.id)}</td>
        <td><span class="badge ${claseTipo(proc.tipo)}">${escapeHtml(proc.tipo)}</span></td>
        <td class="cell-nombre">${escapeHtml(proc.nombre)} ${escapeHtml(proc.apellidos)}</td>
        <td class="cell-doc">${escapeHtml(proc.tipoDoc)} ${escapeHtml(proc.numeroDoc)}</td>
        <td class="cell-date">${formatearFecha(proc.fechaProceso)}</td>
        <td class="cell-dias ${abierto && dias > 15 ? 'dias-alerta' : ''}" title="Días transcurridos desde la fecha del proceso">${dias}</td>
        <td><span class="status-pill ${claseEstado(proc.estado)}">${escapeHtml(proc.estado)}</span></td>
        <td class="cell-extra">${ultimo ? `${escapeHtml(ultimo.observacion || '—')}<div class="cell-sub">${formatearFechaHora(ultimo.fecha)} · ${escapeHtml(ultimo.usuario || '')}</div>` : '<span class="cell-sub">Sin movimientos</span>'}</td>
        <td>${botonesAccion(false)}</td>`;
      enlazarAccionesFila(tr, proc);
      seguimientoTableBody.appendChild(tr);
    });

    // Movimientos recientes
    let recientes = [];
    if (resumenSeguimiento) recientes = resumenSeguimiento.movimientosRecientes;
    else {
      procesos.forEach(p => (p.historial || []).forEach(h => recientes.push({ ...h, procesoId: p.id, nombre: p.nombre, apellidos: p.apellidos })));
      recientes.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
      recientes = recientes.slice(0, 15);
    }
    renderizarTimeline(movimientosRecientes, recientes, true);
  }

  [seguimientoBuscar].forEach(el => el && el.addEventListener('input', renderizarSeguimiento));
  [seguimientoTipo, seguimientoEstado].forEach(el => el && el.addEventListener('change', renderizarSeguimiento));
  document.getElementById('btnRefrescarSeguimiento')?.addEventListener('click', async () => { await sincronizarConPostgres(); cargarSeguimiento(); });

  // =========================================================================
  // 17. ACTUALIZACIÓN GLOBAL DEL DASHBOARD (integración de módulos)
  // =========================================================================
  function actualizarDashboard() {
    actualizarContadores();
    renderizarTabla();
    Object.values(TIPO_POR_SECCION).forEach(tipo => {
      const sec = document.getElementById(`section${tipo === 'Novedad' ? 'Novedades' : tipo === 'Afiliación' ? 'Afiliaciones' : tipo === 'Movilidad' ? 'Movilidades' : 'Portabilidades'}`);
      if (sec && sec.classList.contains('active')) renderizarSeccion(tipo);
    });
    if (document.getElementById('sectionSeguimiento')?.classList.contains('active')) renderizarSeguimiento();
    if (exportModal && !exportModal.classList.contains('hidden')) actualizarPreviewExportacion();
  }

  // =========================================================================
  // 18. EXPORTACIÓN A EXCEL Y CSV CON FILTRO DE FECHAS (DE QUÉ FECHA A QUÉ FECHA)
  // =========================================================================
  const exportModal = document.getElementById('exportModal');
  const btnCloseExportModal = document.getElementById('btnCloseExportModal');
  const btnCancelExport = document.getElementById('btnCancelExport');
  const exportModalForm = document.getElementById('exportModalForm');
  const btnOpenExportModal = document.getElementById('btnOpenExportModal');
  const btnExportFromToolbar = document.getElementById('btnExportFromToolbar');
  const sidebarBtnExport = document.getElementById('sidebarBtnExport');
  const exportFechaDesde = document.getElementById('exportFechaDesde');
  const exportFechaHasta = document.getElementById('exportFechaHasta');
  const exportTipo = document.getElementById('exportTipo');
  const exportEstado = document.getElementById('exportEstado');
  const exportPreviewBox = document.getElementById('exportPreviewBox');
  const exportPreviewCount = document.getElementById('exportPreviewCount');
  const exportPreviewInfo = document.getElementById('exportPreviewInfo');
  const btnSubmitExport = document.getElementById('btnSubmitExport');
  const btnSubmitExportText = document.getElementById('btnSubmitExportText');
  const quickDateButtons = document.querySelectorAll('.btn-quick-date');
  const formatCards = document.querySelectorAll('.format-option-card');
  const formatRadios = document.querySelectorAll('input[name="exportFormat"]');

  function fijarRangoRapido(rango) {
    const hoy = new Date();
    const formatYMD = d => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    let desdeVal = '';
    let hastaVal = '';

    if (rango === 'today') {
      desdeVal = formatYMD(hoy);
      hastaVal = formatYMD(hoy);
    } else if (rango === 'week') {
      const diaSemana = (hoy.getDay() + 6) % 7; // Lunes = 0
      const lunes = new Date(hoy);
      lunes.setDate(hoy.getDate() - diaSemana);
      desdeVal = formatYMD(lunes);
      hastaVal = formatYMD(hoy);
    } else if (rango === 'month') {
      const primerDia = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
      const ultimoDia = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
      desdeVal = formatYMD(primerDia);
      hastaVal = formatYMD(ultimoDia);
    } else if (rango === 'year') {
      desdeVal = `${hoy.getFullYear()}-01-01`;
      hastaVal = `${hoy.getFullYear()}-12-31`;
    } else if (rango === 'all') {
      desdeVal = '';
      hastaVal = '';
    }

    if (exportFechaDesde) exportFechaDesde.value = desdeVal;
    if (exportFechaHasta) exportFechaHasta.value = hastaVal;

    quickDateButtons.forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-range') === rango);
    });

    actualizarPreviewExportacion();
  }

  function actualizarPreviewExportacion() {
    if (!exportPreviewBox || !exportPreviewCount || !exportPreviewInfo) return;

    const desde = exportFechaDesde ? (exportFechaDesde.value || '').trim() : '';
    const hasta = exportFechaHasta ? (exportFechaHasta.value || '').trim() : '';
    const tipo = exportTipo ? exportTipo.value : 'all';
    const estado = exportEstado ? exportEstado.value : 'all';

    // Validación: la fecha inicial no puede ser posterior a la fecha final
    if (desde && hasta && desde > hasta) {
      exportPreviewBox.className = 'export-preview-box preview-empty';
      exportPreviewCount.textContent = 'Rango inválido: la fecha inicial no puede ser posterior a la final';
      exportPreviewInfo.textContent = 'Ajusta el rango para habilitar la descarga.';
      if (btnSubmitExport) btnSubmitExport.disabled = true;
      return;
    }

    // Filtrar colección en memoria para conteo previo
    const filtrados = procesos.filter(p => {
      if (tipo && tipo !== 'all' && p.tipo !== tipo) return false;
      if (estado && estado !== 'all' && p.estado !== estado) return false;
      const fp = (p.fechaProceso || '').slice(0, 10);
      if (desde && fp && fp < desde) return false;
      if (hasta && fp && fp > hasta) return false;
      return true;
    });

    let periodo = 'Histórico Completo';
    if (desde && hasta) periodo = `Del ${formatearFecha(desde)} al ${formatearFecha(hasta)}`;
    else if (desde) periodo = `Desde el ${formatearFecha(desde)}`;
    else if (hasta) periodo = `Hasta el ${formatearFecha(hasta)}`;

    const modTxt = (tipo && tipo !== 'all') ? tipo : 'Todos los módulos';
    const estTxt = (estado && estado !== 'all') ? estado : 'Todos los estados';

    exportPreviewInfo.textContent = `Período: ${periodo} · Módulo: ${modTxt} · Estado: ${estTxt}`;

    if (filtrados.length === 0) {
      exportPreviewBox.className = 'export-preview-box preview-empty';
      exportPreviewCount.textContent = 'No se encontraron procesos para las fechas y filtros indicados';
      if (btnSubmitExport) btnSubmitExport.disabled = true;
    } else {
      exportPreviewBox.className = 'export-preview-box';
      exportPreviewCount.textContent = `${filtrados.length} ${filtrados.length === 1 ? 'proceso listo para exportar' : 'procesos listos para exportar'}`;
      if (btnSubmitExport) btnSubmitExport.disabled = false;
    }
  }

  function actualizarFormatoSeleccionado() {
    const radio = document.querySelector('input[name="exportFormat"]:checked');
    const fmt = radio ? radio.value : 'xlsx';
    formatCards.forEach(card => {
      const r = card.querySelector('input[type="radio"]');
      card.classList.toggle('active', r && r.value === fmt);
    });
    if (btnSubmitExportText) {
      btnSubmitExportText.textContent = fmt === 'csv'
        ? 'Descargar Reporte CSV (.csv)'
        : 'Descargar Reporte Excel (.xlsx)';
    }
  }

  function abrirModalExportar(opciones = {}) {
    if (!exportModal) return;

    if (exportTipo) exportTipo.value = opciones.tipo || 'all';
    if (exportEstado) exportEstado.value = opciones.estado || 'all';
    if (exportFechaDesde) exportFechaDesde.value = opciones.desde || '';
    if (exportFechaHasta) exportFechaHasta.value = opciones.hasta || '';

    // Marcar botón rápido correspondiente
    let matchRange = 'all';
    if (opciones.desde || opciones.hasta) {
      const hoy = fechaLocalISO();
      if (opciones.desde === hoy && opciones.hasta === hoy) matchRange = 'today';
      else matchRange = '';
    }
    quickDateButtons.forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-range') === matchRange);
    });

    const radioXlsx = document.getElementById('formatXlsx');
    if (radioXlsx) radioXlsx.checked = true;
    actualizarFormatoSeleccionado();

    actualizarPreviewExportacion();
    exportModal.classList.remove('hidden');
  }

  function cerrarModalExportar() {
    if (!exportModal) return;
    exportModal.classList.add('hidden');
  }

  // Event Listeners del Modal de Exportación
  if (btnOpenExportModal) btnOpenExportModal.addEventListener('click', () => abrirModalExportar());
  if (btnExportFromToolbar) {
    btnExportFromToolbar.addEventListener('click', () => {
      abrirModalExportar({
        tipo: filtroActual,
        estado: filtroEstadoDashboard
      });
    });
  }
  if (sidebarBtnExport) {
    sidebarBtnExport.addEventListener('click', () => abrirModalExportar());
  }

  document.querySelectorAll('.btn-export-section').forEach(btn => {
    btn.addEventListener('click', () => {
      const tipo = btn.getAttribute('data-tipo') || 'all';
      const f = (typeof obtenerFiltrosSeccion === 'function' ? obtenerFiltrosSeccion(tipo) : {}) || {};
      abrirModalExportar({
        tipo: tipo,
        estado: f.estado || 'all',
        desde: f.desde || '',
        hasta: f.hasta || ''
      });
    });
  });

  if (btnCloseExportModal) btnCloseExportModal.addEventListener('click', cerrarModalExportar);
  if (btnCancelExport) btnCancelExport.addEventListener('click', cerrarModalExportar);
  if (exportModal) {
    exportModal.addEventListener('click', e => {
      if (e.target === exportModal) cerrarModalExportar();
    });
  }

  quickDateButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const r = btn.getAttribute('data-range');
      if (r) fijarRangoRapido(r);
    });
  });

  if (exportFechaDesde) {
    ['input', 'change'].forEach(ev => exportFechaDesde.addEventListener(ev, () => {
      quickDateButtons.forEach(b => b.classList.remove('active'));
      actualizarPreviewExportacion();
    }));
  }
  if (exportFechaHasta) {
    ['input', 'change'].forEach(ev => exportFechaHasta.addEventListener(ev, () => {
      quickDateButtons.forEach(b => b.classList.remove('active'));
      actualizarPreviewExportacion();
    }));
  }
  if (exportTipo) exportTipo.addEventListener('change', actualizarPreviewExportacion);
  if (exportEstado) exportEstado.addEventListener('change', actualizarPreviewExportacion);

  formatRadios.forEach(radio => {
    radio.addEventListener('change', actualizarFormatoSeleccionado);
  });
  formatCards.forEach(card => {
    card.addEventListener('click', () => {
      const radio = card.querySelector('input[type="radio"]');
      if (radio) {
        radio.checked = true;
        actualizarFormatoSeleccionado();
      }
    });
  });

  // Envío y descarga del archivo
  if (exportModalForm) {
    exportModalForm.addEventListener('submit', async e => {
      e.preventDefault();

      const desde = exportFechaDesde ? (exportFechaDesde.value || '').trim() : '';
      const hasta = exportFechaHasta ? (exportFechaHasta.value || '').trim() : '';
      const tipo = exportTipo ? exportTipo.value : 'all';
      const estado = exportEstado ? exportEstado.value : 'all';
      const radio = document.querySelector('input[name="exportFormat"]:checked');
      const formato = (radio ? radio.value : 'xlsx').toLowerCase();

      if (desde && hasta && desde > hasta) {
        mostrarToast('La fecha inicial no puede ser posterior a la fecha final.', 'error');
        return;
      }

      const originalBtnText = btnSubmitExportText ? btnSubmitExportText.textContent : 'Descargar Reporte';
      if (btnSubmitExport) btnSubmitExport.disabled = true;
      if (btnSubmitExportText) btnSubmitExportText.textContent = 'Generando archivo...';

      try {
        let blob = null;
        let filename = '';

        // 1. Si hay conexión con PostgreSQL, intentar descarga desde la API
        if (postgresConectado) {
          try {
            const params = new URLSearchParams();
            if (desde) params.set('desde', desde);
            if (hasta) params.set('hasta', hasta);
            if (tipo && tipo !== 'all') params.set('tipo', tipo);
            if (estado && estado !== 'all') params.set('estado', estado);
            params.set('formato', formato);

            const resp = await fetch(`/api/procesos/exportar?${params.toString()}`, { headers: cabecerasAuth() });
            if (resp.status === 401) {
              forzarCierreSesion('Su sesión venció. Inicie sesión nuevamente.');
              return;
            }
            if (resp.status === 400) {
              const j = await resp.json().catch(() => ({}));
              const errVal = new Error(j.error || 'Filtros de exportación no válidos.');
              errVal.esValidacion = true;
              throw errVal;
            }
            if (resp.ok) {
              const disp = resp.headers.get('Content-Disposition') || '';
              // Preferir filename* (UTF-8, conserva tildes); si no está, usar filename
              const utf8 = disp.match(/filename\*=UTF-8''([^;]+)/i);
              const simple = disp.match(/filename="?([^";]+)"?/i);
              if (utf8) filename = decodeURIComponent(utf8[1].trim());
              else if (simple) filename = simple[1].trim();
              blob = await resp.blob();
            }
          } catch (fetchErr) {
            if (fetchErr.esValidacion) throw fetchErr;
            console.warn('API no disponible, generando exportación con el motor local:', fetchErr);
          }
        }

        // 2. Generación local si no hay conexión o si la API falló
        if (!blob && window.ExcelExporter) {
          const datosFiltrados = procesos.filter(p => {
            if (tipo && tipo !== 'all' && p.tipo !== tipo) return false;
            if (estado && estado !== 'all' && p.estado !== estado) return false;
            const fp = (p.fechaProceso || '').slice(0, 10);
            if (desde && fp && fp < desde) return false;
            if (hasta && fp && fp > hasta) return false;
            return true;
          });

          const exportData = window.ExcelExporter.buildExportData(datosFiltrados, {
            desde,
            hasta,
            tipo,
            estado,
            usuario: usuarioActual ? (usuarioActual.nombreCompleto || usuarioActual.username) : 'Usuario Activo',
            fuente: 'Datos locales del navegador (sin conexión con la base de datos)'
          });

          const timestamp = fechaLocalISO();
          const moduloPrefix = (tipo && tipo !== 'all') ? tipo.replace(/\s+/g, '_') : 'Procesos_Aseguramiento';
          let nombreRango = '';
          if (desde && hasta) nombreRango = `_${desde}_a_${hasta}`;
          else if (desde) nombreRango = `_desde_${desde}`;
          else if (hasta) nombreRango = `_hasta_${hasta}`;
          else nombreRango = `_${timestamp}`;

          if (formato === 'csv') {
            const csvContent = window.ExcelExporter.generateCsv(exportData);
            blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            filename = `${moduloPrefix}${nombreRango}.csv`;
          } else {
            const xlsxBytes = window.ExcelExporter.generateXlsx(exportData);
            blob = new Blob([xlsxBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            filename = `${moduloPrefix}${nombreRango}.xlsx`;
          }
        }

        if (!blob) {
          throw new Error('No fue posible generar el archivo de exportación.');
        }

        // Descarga del Blob en el navegador
        const blobUrl = URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = blobUrl;
        enlace.download = filename || `Reporte_Aseguramiento_${Date.now()}.${formato}`;
        document.body.appendChild(enlace);
        enlace.click();

        setTimeout(() => {
          document.body.removeChild(enlace);
          URL.revokeObjectURL(blobUrl);
        }, 300);

        mostrarToast(`Reporte ${formato.toUpperCase()} descargado exitosamente.`, 'success');
        cerrarModalExportar();
      } catch (err) {
        console.error('Error al exportar:', err);
        mostrarToast(`Error al exportar: ${err.message || 'Intente nuevamente'}`, 'error');
      } finally {
        if (btnSubmitExport) btnSubmitExport.disabled = false;
        if (btnSubmitExportText) btnSubmitExportText.textContent = originalBtnText;
      }
    });
  }

  // =========================================================================
  // 19. UTILIDADES
  // =========================================================================
  function obtenerHoraActual() {
    return new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  }

  function formatearFecha(fechaStr) {
    if (!fechaStr) return '--/--/----';
    const s = String(fechaStr);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      const [y, m, d] = s.slice(0, 10).split('-');
      return `${d}/${m}/${y}`;
    }
    return s;
  }

  function formatearFechaHora(valor) {
    if (!valor) return '--';
    const d = new Date(valor);
    if (isNaN(d.getTime())) return String(valor);
    return d.toLocaleString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  }

  function mostrarToast(mensaje, tipo = 'success') {
    const toast = document.createElement('div');
    toast.className = `edit-toast toast-${tipo}`;
    toast.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        ${tipo === 'error' ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>' : '<polyline points="20 6 9 17 4 12"/>'}
      </svg><span>${escapeHtml(mensaje)}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), tipo === 'error' ? 5000 : 3500);
  }

  // Restaurar la sesión activa al recargar la página
  if (sessionStorage.getItem(STORAGE_KEY_SESION) === 'true' && tokenSesion()) {
    const sesionUsuarioRaw = sessionStorage.getItem(STORAGE_KEY_USUARIO);
    if (sesionUsuarioRaw) {
      try {
        const u = JSON.parse(sesionUsuarioRaw);
        usuarioActual = u;
        aplicarVisualizacionRol(u);
      } catch (err) {
        console.warn('Error al restaurar sesión de usuario:', err);
      }
    }
    iniciarSesionVisual(sessionStorage.getItem('hora_ingreso') || obtenerHoraActual());
  }

  actualizarDashboard();
});
