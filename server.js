const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();
// Los servidores en la nube usan hora universal; las fechas del sistema deben ser las de Colombia
process.env.TZ = 'America/Bogota';

const { pool, probarConexion, inicializarTablas } = require('./db');
const {
  ESTADOS, TRANSICIONES, ESTADOS_FINALES, TIPOS_PROCESO, CAMPOS_POR_TIPO,
  esEstadoValido, puedeTransitar, validarDetalle, validarDatosBasicos, esFechaReal
} = require('./estados');
const { generateXlsx, generateCsv, buildExportData } = require('./excel-exporter');
const {
  hashPassword, esHash, verificarPassword, crearSesion, cerrarSesion, tokenDeLaPeticion,
  requiereSesion, requiereAdmin, ipBloqueada, registrarIntentoFallido, limpiarIntentos
} = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;

// Detrás del proxy de un hosting (p. ej. Render) se usa la IP real del cliente para el límite de intentos
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Servir SOLO los archivos del frontend (HTML, CSS, JS, imágenes).
// No se publica toda la carpeta: server.js, db.js, schema.sql, test-api.js, etc. quedan privados.
const ARCHIVOS_PUBLICOS = new Set([
  '/index.html', '/styles.css', '/app.js', '/excel-exporter.js',
  '/logo.png', '/logo-alcaldia.png', '/escudo-sapuyes.jpg'
]);
app.use((req, res, next) => {
  if (ARCHIVOS_PUBLICOS.has(req.path)) return res.sendFile(path.join(__dirname, req.path));
  next();
});

// =============================================================================
// RUTAS DE LA API REST
// =============================================================================

/**
 * 1. Estado y diagnóstico de la base de datos
 */
app.get('/api/status', async (req, res) => {
  const estadoDb = await probarConexion();
  res.json({
    servidor: 'Activo',
    puerto: PORT,
    timestamp: new Date().toISOString(),
    // No se expone la versión del motor ni el detalle técnico a usuarios no autenticados
    postgres: { ok: estadoDb.ok, database: estadoDb.database, timestamp: estadoDb.timestamp, error: estadoDb.ok ? undefined : 'No disponible' }
  });
});

/**
 * 2. Autenticación de usuarios (Administrador y Coordinador)
 */
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body || {};
  const ip = req.ip;

  if (ipBloqueada(ip)) {
    return res.status(429).json({ ok: false, error: 'Demasiados intentos fallidos. Espere 15 minutos e intente de nuevo.' });
  }
  if (!username || !String(username).trim() || !password) {
    return res.status(400).json({ ok: false, error: 'Usuario y contraseña son obligatorios.' });
  }

  const userClean = String(username).trim().toLowerCase();
  const passClean = String(password).trim();

  try {
    // Usuarios candidatos (se admiten los alias admin/administrador y coordinador/cordinador)
    const result = await pool.query(
      `SELECT id, username, nombre_completo, rol, activo, password_hash
       FROM usuarios
       WHERE LOWER(username) = $1
          OR ($1 IN ('admin', 'administrador') AND LOWER(username) IN ('admin', 'administrador'))
          OR ($1 IN ('coordinador', 'cordinador') AND LOWER(username) IN ('coordinador', 'cordinador'))
       ORDER BY (LOWER(username) = $1) DESC;`,
      [userClean]
    );

    const usuario = result.rows.find(u => verificarPassword(passClean, u.password_hash));
    if (!usuario) {
      registrarIntentoFallido(ip);
      return res.status(401).json({ ok: false, error: 'Credenciales inválidas.' });
    }
    if (!usuario.activo) {
      return res.status(403).json({ ok: false, error: 'Este usuario se encuentra inactivo.' });
    }
    limpiarIntentos(ip);

    // Si la contraseña aún estaba en texto plano, guardarla con hash
    if (!esHash(usuario.password_hash)) {
      await pool.query('UPDATE usuarios SET password_hash = $1 WHERE id = $2;', [hashPassword(passClean), usuario.id]);
    }

    const esAdmin = usuario.rol.toLowerCase().includes('admin');
    const datosUsuario = {
      id: usuario.id,
      username: usuario.username,
      nombreCompleto: usuario.nombre_completo,
      rol: usuario.rol,
      badgeText: esAdmin ? 'Administrador (Acceso Total)' : 'Coordinador (Gestión de Aseguramiento)',
      badgeClass: esAdmin ? 'role-admin' : 'role-coord'
    };
    const token = crearSesion(datosUsuario);
    return res.json({ ok: true, token, usuario: datosUsuario });
  } catch (err) {
    console.error('Error en login contra PostgreSQL:', err.message);
    res.status(503).json({ ok: false, error: 'No fue posible validar las credenciales: la base de datos no está disponible.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  cerrarSesion(tokenDeLaPeticion(req));
  res.json({ ok: true });
});

app.get('/api/auth/sesion', requiereSesion, (req, res) => {
  res.json({ ok: true, usuario: req.usuario });
});

// =============================================================================
// UTILIDADES COMUNES PARA PROCESOS
// =============================================================================

// Columnas devueltas al frontend (nombres en camelCase)
const COLUMNAS_PROCESO = `
  id,
  tipo,
  nombre,
  apellidos,
  tipo_doc AS "tipoDoc",
  numero_doc AS "numeroDoc",
  celular,
  direccion,
  TO_CHAR(fecha_nacimiento, 'YYYY-MM-DD') AS "fechaNacimiento",
  TO_CHAR(fecha_expedicion, 'YYYY-MM-DD') AS "fechaExpedicion",
  TO_CHAR(fecha_proceso, 'YYYY-MM-DD') AS "fechaProceso",
  estado,
  descripcion,
  detalle,
  registrado_por AS "registradoPor",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

// Último movimiento del historial, incorporado a los listados para el módulo de seguimiento
const JOIN_ULTIMO_MOVIMIENTO = `
  LEFT JOIN LATERAL (
    SELECT observacion AS ultima_observacion, fecha AS ultima_fecha, usuario AS ultimo_usuario, estado_anterior AS ultimo_estado_anterior
    FROM historial_estados he WHERE he.proceso_id = procesos.id ORDER BY he.fecha DESC, he.id DESC LIMIT 1
  ) um ON TRUE`;
const COLUMNAS_ULTIMO_MOVIMIENTO = `
  um.ultima_observacion AS "ultimaObservacion",
  um.ultima_fecha AS "ultimaFecha",
  um.ultimo_usuario AS "ultimoUsuario",
  um.ultimo_estado_anterior AS "ultimoEstadoAnterior"`;

const REGEX_FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Fecha local AAAA-MM-DD (toISOString usa UTC y después de las 7 p. m. en Colombia daría el día siguiente)
function fechaLocalISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Construye la cláusula WHERE a partir de los filtros de consulta (ACT 55 y 56):
 *  - tipo:   Novedad | Afiliación | Movilidad | Portabilidad
 *  - estado: cualquiera de los estados definidos en estados.js
 *  - search: texto libre (nombre, apellidos, documento, celular, dirección, radicado, descripción y detalle)
 *  - desde / hasta: rango de fecha_proceso (YYYY-MM-DD)
 *  - numeroDoc: coincidencia exacta de documento
 */
function construirFiltros(query) {
  const condiciones = [];
  const params = [];
  const { tipo, estado, search, desde, hasta, numeroDoc } = query;

  if (tipo && tipo !== 'all' && TIPOS_PROCESO.includes(tipo)) {
    params.push(tipo);
    condiciones.push(`tipo = $${params.length}`);
  }

  if (estado && estado !== 'all' && esEstadoValido(estado)) {
    params.push(estado);
    condiciones.push(`estado = $${params.length}`);
  }

  if (numeroDoc && String(numeroDoc).trim()) {
    params.push(String(numeroDoc).trim());
    condiciones.push(`numero_doc = $${params.length}`);
  }

  if (desde && REGEX_FECHA.test(desde)) {
    params.push(desde);
    condiciones.push(`fecha_proceso >= $${params.length}`);
  }

  if (hasta && REGEX_FECHA.test(hasta)) {
    params.push(hasta);
    condiciones.push(`fecha_proceso <= $${params.length}`);
  }

  if (search && String(search).trim()) {
    params.push(`%${String(search).trim().toLowerCase()}%`);
    const p = params.length;
    condiciones.push(`(
      LOWER(nombre) LIKE $${p} OR
      LOWER(apellidos) LIKE $${p} OR
      LOWER(nombre || ' ' || apellidos) LIKE $${p} OR
      LOWER(numero_doc) LIKE $${p} OR
      COALESCE(celular, '') LIKE $${p} OR
      LOWER(COALESCE(direccion, '')) LIKE $${p} OR
      LOWER(id) LIKE $${p} OR
      LOWER(descripcion) LIKE $${p} OR
      LOWER(detalle::text) LIKE $${p}
    )`);
  }

  return {
    where: condiciones.length ? ' WHERE ' + condiciones.join(' AND ') : '',
    params
  };
}

/**
 * Genera el siguiente radicado del año: RAD-AAAA-NNN.
 * El último número entregado se guarda en "consecutivos", así un radicado eliminado no se vuelve a asignar.
 * La fila queda bloqueada hasta el COMMIT, por lo que dos registros simultáneos no reciben el mismo número.
 */
async function generarRadicado(client) {
  const year = new Date().getFullYear();
  const prefijo = `RAD-${year}-`;
  const r = await client.query(
    `INSERT INTO consecutivos (anio, ultimo)
     SELECT $1, COALESCE(MAX(CAST(SUBSTRING(id FROM ${prefijo.length + 1}) AS INTEGER)), 0) + 1
     FROM procesos WHERE id LIKE $2 AND SUBSTRING(id FROM ${prefijo.length + 1}) ~ '^[0-9]+$'
     ON CONFLICT (anio) DO UPDATE SET ultimo = GREATEST(consecutivos.ultimo + 1, EXCLUDED.ultimo)
     RETURNING ultimo;`,
    [year, `${prefijo}%`]
  );
  return `${prefijo}${String(r.rows[0].ultimo).padStart(3, '0')}`;
}

/**
 * Cabecera Content-Disposition que conserva tildes en el nombre del archivo (RFC 6266 / 5987):
 * "filename" lleva una versión ASCII de respaldo y "filename*" el nombre exacto en UTF-8.
 */
function contentDisposition(nombre) {
  const ascii = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
}

// =============================================================================
// 3. CATÁLOGOS: estados, transiciones y campos por módulo
// =============================================================================
app.get('/api/catalogos', (req, res) => {
  res.json({
    ok: true,
    tipos: TIPOS_PROCESO,
    estados: ESTADOS,
    transiciones: TRANSICIONES,
    estadosFinales: ESTADOS_FINALES,
    camposPorTipo: CAMPOS_POR_TIPO
  });
});

// =============================================================================
// A PARTIR DE AQUÍ, TODA RUTA /api EXIGE SESIÓN INICIADA
// (públicas solo: /api/status, /api/auth/login, /api/auth/logout y /api/catalogos)
// =============================================================================
app.use('/api', requiereSesion);

// =============================================================================
// 4. LISTAR PROCESOS CON BÚSQUEDA Y FILTROS (ACT 48, 51, 54, 55, 56)
// =============================================================================
app.get('/api/procesos', async (req, res) => {
  try {
    const { where, params } = construirFiltros(req.query);
    const query = `SELECT ${COLUMNAS_PROCESO}, ${COLUMNAS_ULTIMO_MOVIMIENTO} FROM procesos ${JOIN_ULTIMO_MOVIMIENTO}${where} ORDER BY fecha_proceso DESC, created_at DESC;`;
    const result = await pool.query(query, params);
    res.json({ ok: true, data: result.rows, total: result.rows.length });
  } catch (err) {
    console.error('Error al consultar procesos en PostgreSQL:', err.message);
    res.status(500).json({ ok: false, error: 'Error al leer los procesos desde PostgreSQL', detalle: err.message });
  }
});

// =============================================================================
// 4.1 EXPORTAR PROCESOS A EXCEL (.XLSX) O CSV CON FILTRO DE FECHAS
// =============================================================================
app.get('/api/procesos/exportar', async (req, res) => {
  try {
    const { formato = 'xlsx' } = req.query;
    // Solo se usan (y se muestran en el encabezado del reporte) los filtros válidos,
    // los mismos que construirFiltros aplica realmente en la consulta.
    const tipo = TIPOS_PROCESO.includes(req.query.tipo) ? req.query.tipo : 'all';
    const estado = esEstadoValido(req.query.estado) ? req.query.estado : 'all';
    const desde = esFechaReal(req.query.desde) ? req.query.desde : '';
    const hasta = esFechaReal(req.query.hasta) ? req.query.hasta : '';
    const busqueda = req.query.search ? String(req.query.search).trim() : '';
    if (desde && hasta && desde > hasta) {
      return res.status(400).json({ ok: false, error: 'La fecha inicial no puede ser posterior a la fecha final.' });
    }
    const usuario = req.usuario.nombreCompleto || req.usuario.username;
    const { where, params } = construirFiltros({ tipo, estado, desde, hasta, search: busqueda });
    const query = `SELECT ${COLUMNAS_PROCESO}, ${COLUMNAS_ULTIMO_MOVIMIENTO} FROM procesos ${JOIN_ULTIMO_MOVIMIENTO}${where} ORDER BY fecha_proceso DESC, created_at DESC;`;
    const result = await pool.query(query, params);
    const procesos = result.rows;

    const exportData = buildExportData(procesos, {
      desde,
      hasta,
      tipo,
      estado,
      busqueda,
      usuario,
      fuente: 'Base de datos PostgreSQL'
    });

    const timestamp = fechaLocalISO();
    const moduloPrefix = tipo !== 'all' ? tipo.replace(/\s+/g, '_') : 'Procesos_Aseguramiento';
    let nombreRango = '';
    if (desde && hasta) nombreRango = `_${desde}_a_${hasta}`;
    else if (desde) nombreRango = `_desde_${desde}`;
    else if (hasta) nombreRango = `_hasta_${hasta}`;
    else nombreRango = `_${timestamp}`;

    if (formato.toLowerCase() === 'csv') {
      const csvContent = generateCsv(exportData);
      const filename = `${moduloPrefix}${nombreRango}.csv`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', contentDisposition(filename));
      return res.send(Buffer.from(csvContent, 'utf8'));
    }

    const xlsxBytes = generateXlsx(exportData);
    const filename = `${moduloPrefix}${nombreRango}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', contentDisposition(filename));
    return res.send(Buffer.from(xlsxBytes));
  } catch (err) {
    console.error('Error al exportar procesos desde PostgreSQL:', err.message);
    res.status(500).json({ ok: false, error: 'Error al generar la exportación de procesos', detalle: err.message });
  }
});

// =============================================================================
// 5. SEGUIMIENTO: resumen por estado y tipo (ACT 57)
// =============================================================================
app.get('/api/seguimiento/resumen', async (req, res) => {
  try {
    const porEstado = await pool.query(`SELECT estado, COUNT(*)::int AS total FROM procesos GROUP BY estado;`);
    const porTipoEstado = await pool.query(`SELECT tipo, estado, COUNT(*)::int AS total FROM procesos GROUP BY tipo, estado;`);
    const abiertos = await pool.query(
      `SELECT ${COLUMNAS_PROCESO}, ${COLUMNAS_ULTIMO_MOVIMIENTO},
              (CURRENT_DATE - fecha_proceso)::int AS "diasAbierto"
       FROM procesos ${JOIN_ULTIMO_MOVIMIENTO} WHERE estado <> ALL($1::text[])
       ORDER BY fecha_proceso ASC;`,
      [ESTADOS_FINALES]
    );
    const recientes = await pool.query(
      `SELECT h.id, h.proceso_id AS "procesoId", h.estado_anterior AS "estadoAnterior", h.estado_nuevo AS "estadoNuevo",
              h.observacion, h.usuario, h.fecha, p.nombre, p.apellidos, p.tipo
       FROM historial_estados h JOIN procesos p ON p.id = h.proceso_id
       ORDER BY h.fecha DESC LIMIT 15;`
    );

    const resumenEstados = {};
    ESTADOS.forEach(e => { resumenEstados[e] = 0; });
    porEstado.rows.forEach(r => { resumenEstados[r.estado] = r.total; });

    res.json({
      ok: true,
      porEstado: resumenEstados,
      porTipoEstado: porTipoEstado.rows,
      abiertos: abiertos.rows,
      movimientosRecientes: recientes.rows
    });
  } catch (err) {
    console.error('Error en resumen de seguimiento:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// =============================================================================
// 6. OBTENER UN PROCESO POR RADICADO (incluye historial)
// =============================================================================
app.get('/api/procesos/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(`SELECT ${COLUMNAS_PROCESO} FROM procesos WHERE id = $1;`, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Proceso no encontrado.' });
    }
    const historial = await pool.query(
      `SELECT id, estado_anterior AS "estadoAnterior", estado_nuevo AS "estadoNuevo", observacion, usuario, fecha
       FROM historial_estados WHERE proceso_id = $1 ORDER BY fecha ASC, id ASC;`,
      [id]
    );
    const proceso = result.rows[0];
    proceso.historial = historial.rows;
    proceso.estadosSiguientes = TRANSICIONES[proceso.estado] || [];
    res.json({ ok: true, data: proceso });
  } catch (err) {
    console.error('Error al obtener proceso:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// =============================================================================
// 7. HISTORIAL DE ESTADOS DE UN PROCESO (ACT 57)
// =============================================================================
app.get('/api/procesos/:id/historial', async (req, res) => {
  try {
    const { id } = req.params;
    const existe = await pool.query('SELECT id, estado FROM procesos WHERE id = $1;', [id]);
    if (existe.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Proceso no encontrado.' });
    }
    const historial = await pool.query(
      `SELECT id, estado_anterior AS "estadoAnterior", estado_nuevo AS "estadoNuevo", observacion, usuario, fecha
       FROM historial_estados WHERE proceso_id = $1 ORDER BY fecha ASC, id ASC;`,
      [id]
    );
    res.json({
      ok: true,
      data: historial.rows,
      estadoActual: existe.rows[0].estado,
      estadosSiguientes: TRANSICIONES[existe.rows[0].estado] || []
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// =============================================================================
// 8. REGISTRAR UN NUEVO PROCESO (ACT 46-47, 49-50, 52-53)
// =============================================================================
app.post('/api/procesos', async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      tipo, nombre, apellidos, tipoDoc, numeroDoc, celular, direccion,
      fechaNacimiento, fechaExpedicion, fechaProceso, estado, descripcion,
      detalle, id: customId
    } = req.body;
    // El usuario siempre es el de la sesión (no se acepta el que envíe el cliente)
    const usuario = req.usuario.username;

    if (!tipo || !nombre || !apellidos || !tipoDoc || !numeroDoc || !fechaNacimiento || !descripcion) {
      return res.status(400).json({ ok: false, error: 'Todos los campos marcados como obligatorios deben ser diligenciados.' });
    }
    if (!TIPOS_PROCESO.includes(tipo)) {
      return res.status(400).json({ ok: false, error: `Tipo de proceso no válido. Use: ${TIPOS_PROCESO.join(', ')}.` });
    }
    const estadoInicial = estado || 'Pendiente';
    if (!esEstadoValido(estadoInicial)) {
      return res.status(400).json({ ok: false, error: `Estado no válido. Use: ${ESTADOS.join(', ')}.` });
    }

    const erroresDatos = validarDatosBasicos(
      { nombre, apellidos, tipoDoc, numeroDoc, celular, direccion, fechaNacimiento, fechaExpedicion, fechaProceso, descripcion },
      { hoy: fechaLocalISO() }
    );
    if (erroresDatos.length) {
      return res.status(400).json({ ok: false, error: erroresDatos.join(' '), errores: erroresDatos });
    }

    // Validar campos propios del módulo (novedades, afiliaciones, movilidades, portabilidades)
    const val = validarDetalle(tipo, detalle);
    if (!val.ok) {
      return res.status(400).json({ ok: false, error: val.errores.join(' '), errores: val.errores });
    }

    await client.query('BEGIN');

    const radicado = customId ? String(customId).trim() : await generarRadicado(client);

    const insertQuery = `
      INSERT INTO procesos (
        id, tipo, nombre, apellidos, tipo_doc, numero_doc, celular, direccion,
        fecha_nacimiento, fecha_expedicion, fecha_proceso, estado, descripcion, detalle, registrado_por
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING ${COLUMNAS_PROCESO};
    `;
    const values = [
      radicado, tipo, nombre.trim(), apellidos.trim(), tipoDoc, String(numeroDoc).trim(),
      celular ? String(celular).trim() : null,
      direccion ? String(direccion).trim() : null,
      fechaNacimiento, fechaExpedicion ? String(fechaExpedicion).trim() : null,
      fechaProceso || fechaLocalISO(),
      estadoInicial, descripcion.trim(), JSON.stringify(val.detalle),
      usuario
    ];
    const result = await client.query(insertQuery, values);

    await client.query(
      `INSERT INTO historial_estados (proceso_id, estado_anterior, estado_nuevo, observacion, usuario)
       VALUES ($1, NULL, $2, 'Registro inicial del proceso', $3);`,
      [radicado, estadoInicial, usuario]
    );

    await client.query('COMMIT');

    res.status(201).json({ ok: true, mensaje: 'Proceso guardado exitosamente en PostgreSQL', data: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ ok: false, error: 'Ya existe un proceso con ese radicado.' });
    }
    console.error('Error al registrar proceso en PostgreSQL:', err.message);
    res.status(500).json({ ok: false, error: 'Error al registrar en la base de datos', detalle: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 9. ACTUALIZAR UN PROCESO (ACT 45, 48, 51, 54)
// =============================================================================
app.put('/api/procesos/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const {
      tipo, nombre, apellidos, tipoDoc, numeroDoc, celular, direccion,
      fechaNacimiento, fechaExpedicion, fechaProceso, estado, descripcion, detalle, observacion
    } = req.body;
    const usuario = req.usuario.username;

    const actual = await client.query(
      `SELECT tipo, estado, detalle, fecha_expedicion, tipo_doc,
              TO_CHAR(fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento
       FROM procesos WHERE id = $1;`, [id]);
    if (actual.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Proceso no encontrado para actualizar.' });
    }
    const previo = actual.rows[0];
    const tipoFinal = tipo || previo.tipo;
    const fechaExpedicionFinal = fechaExpedicion === undefined
      ? previo.fecha_expedicion
      : (fechaExpedicion ? String(fechaExpedicion).trim() : null);

    if (!TIPOS_PROCESO.includes(tipoFinal)) {
      return res.status(400).json({ ok: false, error: 'Tipo de proceso no válido.' });
    }
    if (estado && !esEstadoValido(estado)) {
      return res.status(400).json({ ok: false, error: `Estado no válido. Use: ${ESTADOS.join(', ')}.` });
    }
    // Edición parcial: se validan los campos que llegan; el documento se valida contra su tipo
    // (el nuevo o el que ya tenía) y la expedición contra el nacimiento vigente.
    const erroresDatos = validarDatosBasicos({
      nombre, apellidos, celular, direccion, fechaProceso, descripcion, fechaExpedicion,
      tipoDoc: tipoDoc !== undefined ? tipoDoc : previo.tipo_doc,
      numeroDoc,
      fechaNacimiento: fechaNacimiento !== undefined ? fechaNacimiento : (fechaExpedicion ? previo.fecha_nacimiento : undefined)
    }, { parcial: true, hoy: fechaLocalISO() });
    if (erroresDatos.length) {
      return res.status(400).json({ ok: false, error: erroresDatos.join(' '), errores: erroresDatos });
    }

    // Si viene detalle (o cambió el tipo), validar los campos propios del módulo
    let detalleFinal = previo.detalle || {};
    if (detalle !== undefined || tipoFinal !== previo.tipo) {
      const val = validarDetalle(tipoFinal, detalle !== undefined ? detalle : previo.detalle);
      if (!val.ok) {
        return res.status(400).json({ ok: false, error: val.errores.join(' '), errores: val.errores });
      }
      detalleFinal = val.detalle;
    }

    await client.query('BEGIN');

    const updateQuery = `
      UPDATE procesos
      SET
        tipo = $1,
        nombre = COALESCE($2, nombre),
        apellidos = COALESCE($3, apellidos),
        tipo_doc = COALESCE($4, tipo_doc),
        numero_doc = COALESCE($5, numero_doc),
        celular = COALESCE($6, celular),
        direccion = COALESCE($7, direccion),
        fecha_nacimiento = COALESCE($8, fecha_nacimiento),
        fecha_expedicion = $9,
        fecha_proceso = COALESCE($10, fecha_proceso),
        estado = COALESCE($11, estado),
        descripcion = COALESCE($12, descripcion),
        detalle = $13,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $14
      RETURNING ${COLUMNAS_PROCESO};
    `;
    const result = await client.query(updateQuery, [
      tipoFinal, nombre, apellidos, tipoDoc, numeroDoc, celular, direccion,
      fechaNacimiento, fechaExpedicionFinal, fechaProceso, estado, descripcion,
      JSON.stringify(detalleFinal), id
    ]);

    // Si el estado cambió por edición directa, dejar rastro en el historial
    if (estado && estado !== previo.estado) {
      await client.query(
        `INSERT INTO historial_estados (proceso_id, estado_anterior, estado_nuevo, observacion, usuario)
         VALUES ($1, $2, $3, $4, $5);`,
        [id, previo.estado, estado, observacion || 'Estado modificado desde el formulario de edición', usuario]
      );
    }

    await client.query('COMMIT');
    res.json({ ok: true, mensaje: 'Proceso actualizado en PostgreSQL', data: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error al actualizar proceso:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 10. CAMBIAR EL ESTADO DE UN PROCESO SEGÚN EL DIAGRAMA DE ESTADOS (ACT 57)
// =============================================================================
app.patch('/api/procesos/:id/estado', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { estado, observacion } = req.body;
    const usuario = req.usuario.username;

    if (!estado || !esEstadoValido(estado)) {
      return res.status(400).json({ ok: false, error: `Estado no válido. Use: ${ESTADOS.join(', ')}.` });
    }

    const actual = await client.query('SELECT estado FROM procesos WHERE id = $1;', [id]);
    if (actual.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Proceso no encontrado.' });
    }
    const estadoActual = actual.rows[0].estado;

    if (estadoActual === estado) {
      return res.status(400).json({ ok: false, error: `El proceso ya se encuentra en estado "${estado}".` });
    }
    if (!puedeTransitar(estadoActual, estado)) {
      return res.status(422).json({
        ok: false,
        error: `Transición no permitida: de "${estadoActual}" solo se puede pasar a: ${(TRANSICIONES[estadoActual] || []).join(', ') || 'ninguno (estado final)'}.`,
        estadosSiguientes: TRANSICIONES[estadoActual] || []
      });
    }
    if (estado === 'Rechazado' && !(observacion && String(observacion).trim())) {
      return res.status(400).json({ ok: false, error: 'Para rechazar un proceso debe indicar la observación con el motivo.' });
    }

    await client.query('BEGIN');
    const upd = await client.query(
      `UPDATE procesos SET estado = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING ${COLUMNAS_PROCESO};`,
      [estado, id]
    );
    const hist = await client.query(
      `INSERT INTO historial_estados (proceso_id, estado_anterior, estado_nuevo, observacion, usuario)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, estado_anterior AS "estadoAnterior", estado_nuevo AS "estadoNuevo", observacion, usuario, fecha;`,
      [id, estadoActual, estado, observacion ? String(observacion).trim() : null, usuario]
    );
    await client.query('COMMIT');

    res.json({
      ok: true,
      mensaje: `Proceso ${id} pasó de "${estadoActual}" a "${estado}".`,
      data: upd.rows[0],
      movimiento: hist.rows[0],
      estadosSiguientes: TRANSICIONES[estado] || []
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error al cambiar estado:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

// =============================================================================
// 11. ELIMINAR UN PROCESO
// =============================================================================
app.delete('/api/procesos/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM procesos WHERE id = $1 RETURNING id;', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'El proceso especificado no existe.' });
    }
    res.json({ ok: true, mensaje: `Proceso ${id} eliminado de PostgreSQL exitosamente.` });
  } catch (err) {
    console.error('Error al eliminar proceso:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// =============================================================================
// 12. INICIALIZAR MANUALMENTE LA BASE DE DATOS
// =============================================================================
app.post('/api/init-db', requiereAdmin, async (req, res) => {
  try {
    await inicializarTablas();
    res.json({ ok: true, mensaje: 'Base de datos inicializada con éxito.' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Cualquier otra ruta /api inexistente responde JSON (no el index.html)
app.all('/api/*', (req, res) => {
  res.status(404).json({ ok: false, error: `Ruta ${req.method} ${req.originalUrl} no existe.` });
});

// Redirigir cualquier otra petición a index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// =============================================================================
// INICIAR SERVIDOR Y CONEXIÓN
// =============================================================================
if (require.main === module) {
app.listen(PORT, async () => {
  console.log(`\n======================================================`);
  console.log(`🚀 Servidor ejecutándose en http://localhost:${PORT}`);
  console.log(`📡 Probando conexión con PostgreSQL...`);

  const prueba = await probarConexion();
  if (prueba.ok) {
    console.log(`✅ ¡Conexión con PostgreSQL EXITOSA!`);
    console.log(`🗄️  Base de Datos: ${prueba.database}`);
    try {
      await inicializarTablas();
    } catch (e) {
      console.warn('⚠️ Nota sobre inicialización:', e.message);
    }
  } else {
    console.log(`⚠️ PostgreSQL no está conectado todavía: ${prueba.error}`);
    console.log(`ℹ️ Configura tus credenciales en el archivo .env (DATABASE_URL o DB_USER/DB_PASSWORD/DB_NAME)`);
  }
  console.log(`======================================================\n`);
});
}

module.exports = app;
