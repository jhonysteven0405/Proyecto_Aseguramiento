/**
 * AUTENTICACIÓN Y SESIONES
 * - Contraseñas guardadas con hash scrypt (formato: scrypt$<sal>$<hash>), nunca en texto plano.
 * - Sesiones con token aleatorio enviado en la cabecera "Authorization: Bearer <token>".
 * - Las sesiones viven en memoria: al reiniciar el servidor los usuarios deben volver a iniciar sesión.
 * - Límite de intentos fallidos de inicio de sesión por IP.
 */
const crypto = require('crypto');

const PREFIJO_HASH = 'scrypt$';
const DURACION_SESION_MS = 8 * 60 * 60 * 1000;      // 8 horas (jornada laboral)
const MAX_INTENTOS_FALLIDOS = 5;
const VENTANA_INTENTOS_MS = 15 * 60 * 1000;          // 15 minutos

// ----------------------------------------------------------------------------- Contraseñas
function hashPassword(password) {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), sal, 64).toString('hex');
  return `${PREFIJO_HASH}${sal}$${hash}`;
}

function esHash(valor) {
  return typeof valor === 'string' && valor.startsWith(PREFIJO_HASH);
}

/**
 * Compara una contraseña con lo guardado en la base de datos.
 * Acepta también contraseñas antiguas en texto plano (para migrarlas al primer ingreso).
 */
function verificarPassword(password, guardado) {
  if (!guardado) return false;
  const entrada = String(password);
  if (!esHash(guardado)) {
    const a = Buffer.from(entrada);
    const b = Buffer.from(String(guardado));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const [, sal, hashHex] = guardado.split('$');
  if (!sal || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = crypto.scryptSync(entrada, sal, esperado.length);
  return calculado.length === esperado.length && crypto.timingSafeEqual(calculado, esperado);
}

// ----------------------------------------------------------------------------- Sesiones
const sesiones = new Map(); // token -> { usuario, expira }

function crearSesion(usuario) {
  const token = crypto.randomBytes(32).toString('hex');
  sesiones.set(token, { usuario, expira: Date.now() + DURACION_SESION_MS });
  return token;
}

function obtenerSesion(token) {
  if (!token) return null;
  const sesion = sesiones.get(token);
  if (!sesion) return null;
  if (sesion.expira < Date.now()) {
    sesiones.delete(token);
    return null;
  }
  return sesion;
}

function cerrarSesion(token) {
  if (token) sesiones.delete(token);
}

function tokenDeLaPeticion(req) {
  const cabecera = req.headers.authorization || '';
  const m = cabecera.match(/^Bearer\s+([a-f0-9]{64})$/i);
  return m ? m[1] : null;
}

// Limpieza periódica de sesiones vencidas
setInterval(() => {
  const ahora = Date.now();
  for (const [token, s] of sesiones) if (s.expira < ahora) sesiones.delete(token);
  for (const [ip, r] of intentosFallidos) if (r.desde + VENTANA_INTENTOS_MS < ahora) intentosFallidos.delete(ip);
}, 10 * 60 * 1000).unref();

// ----------------------------------------------------------------------------- Middleware
/** Exige una sesión válida. Deja el usuario autenticado en req.usuario. */
function requiereSesion(req, res, next) {
  const token = tokenDeLaPeticion(req);
  const sesion = obtenerSesion(token);
  if (!sesion) {
    return res.status(401).json({ ok: false, error: 'Sesión no válida o vencida. Inicie sesión nuevamente.' });
  }
  req.token = token;
  req.usuario = sesion.usuario;
  next();
}

/** Exige que el usuario autenticado sea Administrador. Usar después de requiereSesion. */
function requiereAdmin(req, res, next) {
  if (!req.usuario || !String(req.usuario.rol || '').toLowerCase().includes('admin')) {
    return res.status(403).json({ ok: false, error: 'Esta acción requiere perfil de Administrador.' });
  }
  next();
}

// ----------------------------------------------------------------------------- Límite de intentos
const intentosFallidos = new Map(); // ip -> { cantidad, desde }

function ipBloqueada(ip) {
  const r = intentosFallidos.get(ip);
  if (!r) return false;
  if (r.desde + VENTANA_INTENTOS_MS < Date.now()) {
    intentosFallidos.delete(ip);
    return false;
  }
  return r.cantidad >= MAX_INTENTOS_FALLIDOS;
}

function registrarIntentoFallido(ip) {
  const r = intentosFallidos.get(ip);
  if (!r || r.desde + VENTANA_INTENTOS_MS < Date.now()) intentosFallidos.set(ip, { cantidad: 1, desde: Date.now() });
  else r.cantidad++;
}

function limpiarIntentos(ip) {
  intentosFallidos.delete(ip);
}

module.exports = {
  hashPassword,
  esHash,
  verificarPassword,
  crearSesion,
  cerrarSesion,
  tokenDeLaPeticion,
  requiereSesion,
  requiereAdmin,
  ipBloqueada,
  registrarIntentoFallido,
  limpiarIntentos
};
