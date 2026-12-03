/**
 * DIAGRAMA DE ESTADOS DE LOS PROCESOS DE ASEGURAMIENTO (ACT 57)
 *
 *   Pendiente ──► En Trámite ──► Aprobado ──► Completado
 *       │              │             │
 *       └──────────────┴─────────────┴──► Rechazado ──► En Trámite (reapertura)
 *
 * - Pendiente:   radicado recibido, sin gestión iniciada.
 * - En Trámite:  en revisión / validación de documentos ante la EPS o el ente territorial.
 * - Aprobado:    validado; pendiente de cargue/activación en BDUA o en el sistema de la EPS.
 * - Completado:  estado final exitoso.
 * - Rechazado:   estado final negativo; puede reabrirse a "En Trámite" si se subsanan las causas.
 */

const ESTADOS = ['Pendiente', 'En Trámite', 'Aprobado', 'Completado', 'Rechazado'];

const TRANSICIONES = {
  'Pendiente': ['En Trámite', 'Rechazado'],
  'En Trámite': ['Aprobado', 'Rechazado'],
  'Aprobado': ['Completado', 'Rechazado'],
  'Completado': [],
  'Rechazado': ['En Trámite']
};

const ESTADOS_FINALES = ['Completado', 'Rechazado'];

const TIPOS_PROCESO = ['Novedad', 'Afiliación', 'Movilidad', 'Portabilidad'];

/**
 * Definición de los campos propios de cada módulo (se guardan en la columna JSONB `detalle`).
 * Esta misma definición se usa en el frontend (app.js) para construir los formularios.
 * Probando
 */
const CAMPOS_POR_TIPO = {
  'Novedad': [
    {
      key: 'tipoNovedad', label: 'Tipo de Novedad', tipo: 'select', requerido: true,
      opciones: ['Actualización de datos básicos', 'Inclusión de beneficiario', 'Exclusión de beneficiario',
        'Corrección de documento', 'Cambio de IPS primaria', 'Reporte de fallecimiento', 'Otra']
    },
    { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
    { key: 'soporte', label: 'Soporte radicado', tipo: 'text', requerido: false }
  ],
  'Afiliación': [
    { key: 'regimen', label: 'Régimen', tipo: 'select', requerido: true, opciones: ['Subsidiado', 'Contributivo'] },
    { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
    {
      key: 'tipoAfiliado', label: 'Tipo de afiliado', tipo: 'select', requerido: true,
      opciones: ['Cabeza de familia', 'Cotizante', 'Beneficiario', 'Recién nacido']
    },
    { key: 'grupoSisben', label: 'Grupo Sisbén IV', tipo: 'text', requerido: false }
  ],
  'Movilidad': [
    { key: 'regimenOrigen', label: 'Régimen de origen', tipo: 'select', requerido: true, opciones: ['Subsidiado', 'Contributivo'] },
    { key: 'regimenDestino', label: 'Régimen de destino', tipo: 'select', requerido: true, opciones: ['Contributivo', 'Subsidiado'] },
    { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
    {
      key: 'motivo', label: 'Motivo de la movilidad', tipo: 'select', requerido: true,
      opciones: ['Vinculación laboral', 'Pérdida de capacidad de pago', 'Pensión', 'Otro']
    }
  ],
  'Portabilidad': [
    { key: 'municipioOrigen', label: 'Municipio de origen', tipo: 'text', requerido: true },
    { key: 'municipioReceptor', label: 'Municipio receptor', tipo: 'text', requerido: true },
    { key: 'eps', label: 'EPS', tipo: 'text', requerido: true },
    { key: 'fechaInicio', label: 'Inicio de la portabilidad', tipo: 'date', requerido: true },
    { key: 'fechaFin', label: 'Fin de la portabilidad', tipo: 'date', requerido: false },
    { key: 'motivo', label: 'Motivo', tipo: 'select', requerido: true, opciones: ['Laboral', 'Estudio', 'Familiar', 'Salud', 'Otro'] }
  ]
};

function esEstadoValido(estado) {
  return ESTADOS.includes(estado);
}

function puedeTransitar(desde, hacia) {
  if (!esEstadoValido(desde) || !esEstadoValido(hacia)) return false;
  return TRANSICIONES[desde].includes(hacia);
}

/**
 * Valida y normaliza el objeto `detalle` según el tipo de proceso.
 * Devuelve { ok, detalle, errores }.
 */
function validarDetalle(tipo, detalle) {
  const campos = CAMPOS_POR_TIPO[tipo] || [];
  const entrada = detalle && typeof detalle === 'object' ? detalle : {};
  const salida = {};
  const errores = [];

  for (const campo of campos) {
    let valor = entrada[campo.key];
    if (valor !== undefined && valor !== null) valor = String(valor).trim();
    if (!valor) {
      if (campo.requerido) errores.push(`El campo "${campo.label}" es obligatorio para ${tipo}.`);
      continue;
    }
    if (campo.tipo === 'select' && !campo.opciones.includes(valor)) {
      errores.push(`Valor no válido para "${campo.label}".`);
      continue;
    }
    salida[campo.key] = valor;
  }

  if (tipo === 'Movilidad' && salida.regimenOrigen && salida.regimenOrigen === salida.regimenDestino) {
    errores.push('El régimen de origen y el de destino deben ser diferentes.');
  }
  if (tipo === 'Portabilidad' && salida.fechaInicio && salida.fechaFin && salida.fechaFin < salida.fechaInicio) {
    errores.push('La fecha de fin de la portabilidad no puede ser anterior a la de inicio.');
  }

  return { ok: errores.length === 0, detalle: salida, errores };
}

module.exports = {
  ESTADOS,
  TRANSICIONES,
  ESTADOS_FINALES,
  TIPOS_PROCESO,
  CAMPOS_POR_TIPO,
  esEstadoValido,
  puedeTransitar,
  validarDetalle
};
