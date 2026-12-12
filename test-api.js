/**
 * PRUEBAS PRELIMINARES DE FUNCIONAMIENTO (ACT 59)
 * Ejecutar con el servidor en marcha (npm start) y PostgreSQL conectado:
 *   npm test
 *
 * Opcional: BASE_URL=http://localhost:3000 npm test
 * Genera el archivo RESULTADOS_PRUEBAS.md con el detalle de cada caso.
 */
const fs = require('fs');
const path = require('path');
const { ESTADOS, TRANSICIONES, puedeTransitar, validarDetalle } = require('./estados');

require('dotenv').config();
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
// Contraseña del administrador para las pruebas (no se escribe en el código)
const ADMIN_PASSWORD = process.env.TEST_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;
const resultados = [];
let contador = 0;
let token = null;

async function http(metodo, ruta, cuerpo, { sinToken = false } = {}) {
  const res = await fetch(BASE_URL + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token && !sinToken ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* sin cuerpo */ }
  return { status: res.status, json };
}

async function prueba(modulo, nombre, fn) {
  contador++;
  const id = `PR-${String(contador).padStart(2, '0')}`;
  try {
    const detalle = await fn();
    resultados.push({ id, modulo, nombre, resultado: 'APROBADA', detalle: detalle || '' });
    console.log(`✅ ${id} [${modulo}] ${nombre}`);
  } catch (err) {
    resultados.push({ id, modulo, nombre, resultado: 'FALLIDA', detalle: err.message });
    console.log(`❌ ${id} [${modulo}] ${nombre}\n     → ${err.message}`);
  }
}

function esperar(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

const persona = (extra = {}) => ({
  nombre: 'Prueba', apellidos: 'Automática', tipoDoc: 'CC', numeroDoc: '9000000001',
  celular: '3000000000', direccion: 'Calle de prueba # 1-1',
  fechaNacimiento: '1995-01-15', fechaExpedicion: '2013-01-20', fechaProceso: '2026-10-30',
  descripcion: 'Registro creado por las pruebas preliminares automatizadas.', usuario: 'pruebas', ...extra
});

async function main() {
  console.log(`\n🧪 Pruebas preliminares contra ${BASE_URL}\n`);
  const creados = [];

  // ---------------------------------------------------------------- Infraestructura
  await prueba('Infraestructura', 'El servidor responde y PostgreSQL está conectado', async () => {
    const r = await http('GET', '/api/status');
    esperar(r.status === 200 && r.json.postgres && r.json.postgres.ok, 'PostgreSQL no está conectado: ' + JSON.stringify(r.json && r.json.postgres));
    return `BD: ${r.json.postgres.database}`;
  });

  await prueba('Infraestructura', 'El catálogo expone tipos, estados, transiciones y campos por módulo', async () => {
    const r = await http('GET', '/api/catalogos');
    esperar(r.status === 200 && r.json.tipos.length === 4 && r.json.estados.length === ESTADOS.length, 'Catálogo incompleto');
    esperar(Object.keys(r.json.camposPorTipo).length === 4, 'Faltan campos por tipo');
    return `${r.json.tipos.length} tipos, ${r.json.estados.length} estados`;
  });

  await prueba('Autenticación', 'Login con contraseña incorrecta es rechazado', async () => {
    const r = await http('POST', '/api/auth/login', { username: 'admin', password: 'incorrecta' });
    esperar(r.status === 401, `Se esperaba 401 y se obtuvo ${r.status}`);
  });

  await prueba('Autenticación', 'Login de administrador con credenciales válidas entrega un token', async () => {
    esperar(ADMIN_PASSWORD, 'Defina TEST_ADMIN_PASSWORD (o ADMIN_PASSWORD) en el entorno para ejecutar las pruebas');
    const r = await http('POST', '/api/auth/login', { username: 'admin', password: ADMIN_PASSWORD });
    esperar(r.status === 200 && r.json.ok && r.json.usuario.rol === 'Administrador' && r.json.token, 'Login fallido');
    token = r.json.token;
  });

  await prueba('Autenticación', 'La API rechaza consultas sin sesión (401)', async () => {
    const r = await http('GET', '/api/procesos', null, { sinToken: true });
    esperar(r.status === 401, `Se esperaba 401 y se obtuvo ${r.status}`);
    const b = await http('DELETE', '/api/procesos/RAD-0000-000', null, { sinToken: true });
    esperar(b.status === 401, `Eliminar sin sesión debía dar 401 y dio ${b.status}`);
  });

  await prueba('Autenticación', 'El código del servidor no se publica como archivo estático', async () => {
    const res = await fetch(BASE_URL + '/server.js');
    const texto = await res.text();
    esperar(!texto.includes('require('), 'server.js es accesible desde el navegador');
  });

  if (!token) {
    console.log('\n⛔ Sin token de sesión no es posible continuar con las pruebas de la API.');
    process.exit(1);
  }

  // ---------------------------------------------------------------- Novedades (ACT 46-48)
  await prueba('Novedades', 'Registro de novedad con campos propios (tipo de novedad, EPS)', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Novedad', detalle: { tipoNovedad: 'Cambio de IPS primaria', eps: 'Emssanar EPS' } }));
    esperar(r.status === 201 && r.json.ok, 'No se creó: ' + JSON.stringify(r.json));
    esperar(r.json.data.detalle.eps === 'Emssanar EPS', 'El detalle no se guardó');
    esperar(r.json.data.estado === 'Pendiente', 'El estado inicial debe ser Pendiente');
    creados.push(r.json.data.id);
    return r.json.data.id;
  });

  await prueba('Novedades', 'Registro de novedad sin EPS es rechazado (validación de módulo)', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Novedad', detalle: { tipoNovedad: 'Otra' } }));
    esperar(r.status === 400, `Se esperaba 400 y se obtuvo ${r.status}`);
    return r.json.error;
  });

  await prueba('Novedades', 'Consulta de novedades filtra solo registros de ese módulo', async () => {
    const r = await http('GET', '/api/procesos?tipo=Novedad');
    esperar(r.status === 200 && r.json.data.length > 0 && r.json.data.every(p => p.tipo === 'Novedad'), 'Filtro por tipo incorrecto');
    return `${r.json.total} novedades`;
  });

  await prueba('Novedades', 'Actualización de una novedad conserva y modifica los campos propios', async () => {
    const id = creados[0];
    const r = await http('PUT', `/api/procesos/${id}`, { celular: '3111111111', detalle: { tipoNovedad: 'Cambio de IPS primaria', eps: 'Nueva EPS', soporte: 'Carta de solicitud' } });
    esperar(r.status === 200 && r.json.data.celular === '3111111111', 'No actualizó el celular');
    esperar(r.json.data.detalle.eps === 'Nueva EPS' && r.json.data.detalle.soporte === 'Carta de solicitud', 'No actualizó el detalle');
  });

  // ---------------------------------------------------------------- Afiliaciones (ACT 45)
  await prueba('Afiliaciones', 'Registro de afiliación con régimen, EPS y tipo de afiliado', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Afiliación', numeroDoc: '9000000002', detalle: { regimen: 'Subsidiado', eps: 'Emssanar EPS', tipoAfiliado: 'Beneficiario', grupoSisben: 'B2' } }));
    esperar(r.status === 201, 'No se creó: ' + JSON.stringify(r.json));
    creados.push(r.json.data.id);
    return r.json.data.id;
  });

  await prueba('Afiliaciones', 'Actualización de información de afiliación (cambio de régimen y datos de contacto)', async () => {
    const id = creados[1];
    const r = await http('PUT', `/api/procesos/${id}`, { direccion: 'Carrera 9 # 10-11', detalle: { regimen: 'Contributivo', eps: 'Sanitas EPS', tipoAfiliado: 'Cotizante' } });
    esperar(r.status === 200 && r.json.data.detalle.regimen === 'Contributivo' && r.json.data.direccion === 'Carrera 9 # 10-11', 'No actualizó');
  });

  // ---------------------------------------------------------------- Movilidades (ACT 49-51)
  await prueba('Movilidades', 'Registro de movilidad Subsidiado → Contributivo', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Movilidad', numeroDoc: '9000000003', detalle: { regimenOrigen: 'Subsidiado', regimenDestino: 'Contributivo', eps: 'Nueva EPS', motivo: 'Vinculación laboral' } }));
    esperar(r.status === 201, 'No se creó: ' + JSON.stringify(r.json));
    creados.push(r.json.data.id);
    return r.json.data.id;
  });

  await prueba('Movilidades', 'Movilidad con el mismo régimen de origen y destino es rechazada', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Movilidad', detalle: { regimenOrigen: 'Subsidiado', regimenDestino: 'Subsidiado', eps: 'X', motivo: 'Otro' } }));
    esperar(r.status === 400, `Se esperaba 400 y se obtuvo ${r.status}`);
    return r.json.error;
  });

  await prueba('Movilidades', 'Consulta y actualización del registro de movilidad', async () => {
    const id = creados[2];
    const g = await http('GET', `/api/procesos/${id}`);
    esperar(g.status === 200 && g.json.data.historial.length === 1, 'Debe tener historial inicial');
    const u = await http('PUT', `/api/procesos/${id}`, { detalle: { regimenOrigen: 'Subsidiado', regimenDestino: 'Contributivo', eps: 'Nueva EPS', motivo: 'Pensión' } });
    esperar(u.status === 200 && u.json.data.detalle.motivo === 'Pensión', 'No actualizó el motivo');
  });

  // ---------------------------------------------------------------- Portabilidades (ACT 52-54)
  await prueba('Portabilidades', 'Registro de portabilidad con municipios, vigencia y motivo', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Portabilidad', numeroDoc: '9000000004', detalle: { municipioOrigen: 'Sapuyes', municipioReceptor: 'Pasto', eps: 'Emssanar EPS', fechaInicio: '2026-11-01', fechaFin: '2027-01-31', motivo: 'Estudio' } }));
    esperar(r.status === 201, 'No se creó: ' + JSON.stringify(r.json));
    creados.push(r.json.data.id);
    return r.json.data.id;
  });

  await prueba('Portabilidades', 'Portabilidad con fecha de fin anterior al inicio es rechazada', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Portabilidad', detalle: { municipioOrigen: 'A', municipioReceptor: 'B', eps: 'X', fechaInicio: '2026-12-01', fechaFin: '2026-11-01', motivo: 'Otro' } }));
    esperar(r.status === 400, `Se esperaba 400 y se obtuvo ${r.status}`);
    return r.json.error;
  });

  await prueba('Portabilidades', 'Consulta y actualización del registro de portabilidad (municipio receptor)', async () => {
    const id = creados[3];
    const u = await http('PUT', `/api/procesos/${id}`, { detalle: { municipioOrigen: 'Sapuyes', municipioReceptor: 'Ipiales', eps: 'Emssanar EPS', fechaInicio: '2026-11-01', motivo: 'Estudio' } });
    esperar(u.status === 200 && u.json.data.detalle.municipioReceptor === 'Ipiales', 'No actualizó');
    const g = await http('GET', `/api/procesos?tipo=Portabilidad&search=ipiales`);
    esperar(g.json.data.some(p => p.id === id), 'La búsqueda no encuentra por campo del módulo');
  });

  // ---------------------------------------------------------------- Búsqueda y filtros (ACT 55-56)
  await prueba('Búsqueda', 'Búsqueda por número de documento', async () => {
    const r = await http('GET', '/api/procesos?search=9000000003');
    esperar(r.json.total >= 1 && r.json.data.every(p => p.numeroDoc.includes('9000000003')), 'Búsqueda por documento incorrecta');
  });

  await prueba('Búsqueda', 'Búsqueda por nombre y apellido combinados', async () => {
    const r = await http('GET', '/api/procesos?search=' + encodeURIComponent('prueba autom'));
    esperar(r.json.total >= 4, `Se esperaban al menos 4 resultados y hubo ${r.json.total}`);
  });

  await prueba('Búsqueda', 'Búsqueda por radicado', async () => {
    const r = await http('GET', '/api/procesos?search=' + creados[0]);
    esperar(r.json.total === 1 && r.json.data[0].id === creados[0], 'Búsqueda por radicado incorrecta');
  });

  await prueba('Filtros', 'Filtro por estado', async () => {
    const r = await http('GET', '/api/procesos?estado=Pendiente');
    esperar(r.json.data.length >= 4 && r.json.data.every(p => p.estado === 'Pendiente'), 'Filtro por estado incorrecto');
  });

  await prueba('Filtros', 'Filtro por rango de fechas del proceso', async () => {
    const r = await http('GET', '/api/procesos?desde=2026-10-30&hasta=2026-10-30');
    esperar(r.json.data.length >= 4 && r.json.data.every(p => p.fechaProceso === '2026-10-30'), 'Filtro por fechas incorrecto');
    const vacio = await http('GET', '/api/procesos?desde=2030-01-01');
    esperar(vacio.json.total === 0, 'Un rango futuro debería estar vacío');
  });

  await prueba('Filtros', 'Filtros combinados (tipo + estado + texto)', async () => {
    const r = await http('GET', '/api/procesos?tipo=Movilidad&estado=Pendiente&search=prueba');
    esperar(r.json.total === 1 && r.json.data[0].id === creados[2], 'Combinación de filtros incorrecta');
  });

  await prueba('Filtros', 'Un estado inválido en el filtro se ignora y no rompe la consulta', async () => {
    const r = await http('GET', '/api/procesos?estado=Inventado');
    esperar(r.status === 200, 'La consulta falló');
  });

  // ---------------------------------------------------------------- Seguimiento (ACT 57)
  await prueba('Seguimiento', 'El diagrama de estados es coherente (unidad)', async () => {
    esperar(puedeTransitar('Pendiente', 'En Trámite') && puedeTransitar('En Trámite', 'Aprobado') && puedeTransitar('Aprobado', 'Completado'), 'Flujo principal roto');
    esperar(!puedeTransitar('Pendiente', 'Completado') && !puedeTransitar('Completado', 'Pendiente'), 'Permite saltos no válidos');
    esperar(puedeTransitar('Rechazado', 'En Trámite') && TRANSICIONES['Completado'].length === 0, 'Reapertura o estado final incorrecto');
  });

  await prueba('Seguimiento', 'Cambio de estado válido Pendiente → En Trámite registra historial', async () => {
    const id = creados[3];
    const r = await http('PATCH', `/api/procesos/${id}/estado`, { estado: 'En Trámite', observacion: 'Documentos verificados', usuario: 'pruebas' });
    esperar(r.status === 200 && r.json.data.estado === 'En Trámite', 'No cambió el estado: ' + JSON.stringify(r.json));
    const h = await http('GET', `/api/procesos/${id}/historial`);
    esperar(h.json.data.length === 2 && h.json.data[1].estadoNuevo === 'En Trámite' && h.json.data[1].observacion === 'Documentos verificados', 'Historial incompleto');
    return `estadosSiguientes: ${h.json.estadosSiguientes.join(', ')}`;
  });

  await prueba('Seguimiento', 'Transición no permitida (En Trámite → Completado) es rechazada con 422', async () => {
    const r = await http('PATCH', `/api/procesos/${creados[3]}/estado`, { estado: 'Completado' });
    esperar(r.status === 422, `Se esperaba 422 y se obtuvo ${r.status}`);
    return r.json.error;
  });

  await prueba('Seguimiento', 'Rechazar sin observación es rechazado; con observación se registra', async () => {
    const id = creados[2];
    const sin = await http('PATCH', `/api/procesos/${id}/estado`, { estado: 'Rechazado' });
    esperar(sin.status === 400, 'Debe exigir observación');
    const con = await http('PATCH', `/api/procesos/${id}/estado`, { estado: 'Rechazado', observacion: 'Falta soporte laboral', usuario: 'pruebas' });
    esperar(con.status === 200 && con.json.data.estado === 'Rechazado', 'No se rechazó');
  });

  await prueba('Seguimiento', 'Reapertura de un proceso rechazado (Rechazado → En Trámite)', async () => {
    const r = await http('PATCH', `/api/procesos/${creados[2]}/estado`, { estado: 'En Trámite', observacion: 'Soporte subsanado', usuario: 'pruebas' });
    esperar(r.status === 200 && r.json.data.estado === 'En Trámite', 'No reabrió');
  });

  await prueba('Seguimiento', 'Flujo completo hasta Completado y estado final sin transiciones', async () => {
    const id = creados[0];
    for (const e of ['En Trámite', 'Aprobado', 'Completado']) {
      const r = await http('PATCH', `/api/procesos/${id}/estado`, { estado: e, usuario: 'pruebas' });
      esperar(r.status === 200, `Falló al pasar a ${e}: ` + JSON.stringify(r.json));
    }
    const h = await http('GET', `/api/procesos/${id}/historial`);
    esperar(h.json.data.length === 4 && h.json.estadosSiguientes.length === 0, 'El historial debe tener 4 movimientos y ningún estado siguiente');
  });

  await prueba('Seguimiento', 'El resumen de seguimiento cuenta por estado y lista procesos abiertos', async () => {
    const r = await http('GET', '/api/seguimiento/resumen');
    esperar(r.status === 200 && typeof r.json.porEstado.Pendiente === 'number', 'Resumen inválido');
    esperar(r.json.abiertos.every(p => !['Completado', 'Rechazado'].includes(p.estado)), 'Los abiertos incluyen estados finales');
    esperar(r.json.movimientosRecientes.length > 0 && r.json.movimientosRecientes[0].procesoId, 'Sin movimientos recientes');
    return `abiertos: ${r.json.abiertos.length}`;
  });

  // ---------------------------------------------------------------- Integración (ACT 58)
  await prueba('Integración', 'Los cuatro módulos conviven en una sola fuente de datos con radicados consecutivos', async () => {
    const r = await http('GET', '/api/procesos');
    const tipos = new Set(r.json.data.map(p => p.tipo));
    esperar(['Novedad', 'Afiliación', 'Movilidad', 'Portabilidad'].every(t => tipos.has(t)), 'Falta algún módulo');
    const ids = r.json.data.map(p => p.id);
    esperar(new Set(ids).size === ids.length, 'Radicados duplicados');
    const nums = creados.map(id => parseInt(id.split('-')[2], 10));
    esperar(nums.every((n, i) => i === 0 || n === nums[i - 1] + 1), 'Los radicados creados no son consecutivos: ' + creados.join(', '));
  });

  await prueba('Integración', 'El radicado no se repite después de eliminar un registro', async () => {
    const d = await http('DELETE', `/api/procesos/${creados[1]}`);
    esperar(d.status === 200, 'No eliminó');
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Afiliación', numeroDoc: '9000000005', detalle: { regimen: 'Subsidiado', eps: 'Emssanar EPS', tipoAfiliado: 'Beneficiario' } }));
    esperar(r.status === 201 && !creados.includes(r.json.data.id), 'Se repitió un radicado: ' + r.json.data.id);
    creados.push(r.json.data.id);
    return r.json.data.id;
  });

  await prueba('Integración', 'Al eliminar un proceso se elimina su historial (integridad referencial)', async () => {
    const id = creados[creados.length - 1];
    await http('PATCH', `/api/procesos/${id}/estado`, { estado: 'En Trámite' });
    await http('DELETE', `/api/procesos/${id}`);
    const h = await http('GET', `/api/procesos/${id}/historial`);
    esperar(h.status === 404, 'El proceso eliminado aún responde historial');
  });

  await prueba('Integración', 'Una ruta /api inexistente devuelve JSON 404 y no la página HTML', async () => {
    const r = await http('GET', '/api/no-existe');
    esperar(r.status === 404 && r.json && r.json.ok === false, 'Respuesta incorrecta');
  });

  await prueba('Validación', 'Fecha de expedición anterior al nacimiento es rechazada', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Novedad', fechaExpedicion: '1990-01-01', detalle: { tipoNovedad: 'Otra', eps: 'X' } }));
    esperar(r.status === 400, `Se esperaba 400 y se obtuvo ${r.status}`);
  });

  await prueba('Validación', 'Datos básicos inválidos son rechazados con 400 (no error 500)', async () => {
    const casos = [
      { numeroDoc: 'ABC123' }, { celular: 'llamar' }, { tipoDoc: 'ZZZ' },
      { fechaProceso: '2026-02-31' }, { fechaNacimiento: '2099-01-01' }, { nombre: 'a'.repeat(150) }
    ];
    for (const extra of casos) {
      const r = await http('POST', '/api/procesos', persona({ tipo: 'Novedad', detalle: { tipoNovedad: 'Otra', eps: 'X' }, ...extra }));
      esperar(r.status === 400, `${JSON.stringify(extra).slice(0, 40)} → se esperaba 400 y se obtuvo ${r.status}`);
    }
    return `${casos.length} casos rechazados`;
  });

  await prueba('Validación', 'Pasaporte alfanumérico se acepta y se encuentra por búsqueda', async () => {
    const r = await http('POST', '/api/procesos', persona({ tipo: 'Novedad', tipoDoc: 'PAS', numeroDoc: 'ZX998877', detalle: { tipoNovedad: 'Otra', eps: 'X' } }));
    esperar(r.status === 201, 'No se registró el pasaporte: ' + JSON.stringify(r.json));
    creados.push(r.json.data.id);
    const b = await http('GET', '/api/procesos?search=zx9988');
    esperar(b.json.data.some(p => p.id === r.json.data.id), 'La búsqueda no encuentra el pasaporte');
  });

  // ---------------------------------------------------------------- Reportes
  await prueba('Reportes', 'El reporte trae los mismos registros que la consulta con los mismos filtros', async () => {
    const filtros = 'tipo=Novedad&desde=2026-10-30&hasta=2026-10-30';
    const lista = await http('GET', `/api/procesos?${filtros}`);
    const res = await fetch(`${BASE_URL}/api/procesos/exportar?${filtros}&formato=csv`, { headers: { Authorization: `Bearer ${token}` } });
    esperar(res.status === 200, `Exportación respondió ${res.status}`);
    const lineas = (await res.text()).replace(/^﻿/, '').split('\r\n');
    const radicados = lineas.slice(1).map(l => l.split(';')[1].replace(/"/g, ''));
    const esperados = lista.json.data.map(p => p.id);
    esperar(radicados.length === esperados.length && esperados.every((id, i) => id === radicados[i]),
      `Reporte: ${radicados.join(',')} · Consulta: ${esperados.join(',')}`);
    return `${radicados.length} registros coinciden`;
  });

  await prueba('Reportes', 'El nombre del archivo conserva las tildes del módulo', async () => {
    const res = await fetch(`${BASE_URL}/api/procesos/exportar?tipo=${encodeURIComponent('Afiliación')}`, { headers: { Authorization: `Bearer ${token}` } });
    const disp = res.headers.get('content-disposition') || '';
    const m = disp.match(/filename\*=UTF-8''([^;]+)/);
    esperar(m && decodeURIComponent(m[1]).startsWith('Afiliación_'), 'Nombre de archivo incorrecto: ' + disp);
  });

  await prueba('Reportes', 'Rango de fechas invertido en la exportación es rechazado', async () => {
    const res = await fetch(`${BASE_URL}/api/procesos/exportar?desde=2026-12-01&hasta=2026-01-01`, { headers: { Authorization: `Bearer ${token}` } });
    esperar(res.status === 400, `Se esperaba 400 y se obtuvo ${res.status}`);
  });

  await prueba('Reportes', 'Un dato que empieza por "=" no se exporta como fórmula en el CSV (unidad)', async () => {
    const X = require('./excel-exporter');
    const d = X.buildExportData([{ id: 'R', tipo: 'Novedad', nombre: '=1+1', apellidos: 'x', detalle: {} }], {});
    esperar(X.generateCsv(d).includes(`"'=1+1"`), 'La celda no quedó protegida');
  });

  await prueba('Validación', 'validarDetalle normaliza y detecta campos faltantes (unidad)', async () => {
    const v = validarDetalle('Afiliación', { regimen: 'Subsidiado', eps: '  Emssanar  ' });
    esperar(!v.ok && v.errores.length === 1 && v.detalle.eps === 'Emssanar', 'Validación de detalle incorrecta');
  });

  // ---------------------------------------------------------------- Limpieza
  for (const id of creados) await http('DELETE', `/api/procesos/${id}`);
  await http('POST', '/api/auth/logout');

  // ---------------------------------------------------------------- Informe
  const aprobadas = resultados.filter(r => r.resultado === 'APROBADA').length;
  const fallidas = resultados.length - aprobadas;
  console.log(`\n📊 Resultado: ${aprobadas} aprobadas, ${fallidas} fallidas de ${resultados.length} pruebas.\n`);

  const fecha = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  let md = `# Registro de pruebas preliminares — Sistema de Aseguramiento en Salud\n\n`;
  md += `- **Fecha de ejecución:** ${fecha}\n- **Servidor:** ${BASE_URL}\n- **Total:** ${resultados.length} · **Aprobadas:** ${aprobadas} · **Fallidas:** ${fallidas}\n\n`;
  md += `| ID | Módulo | Caso de prueba | Resultado | Observación |\n|----|--------|----------------|-----------|-------------|\n`;
  resultados.forEach(r => {
    md += `| ${r.id} | ${r.modulo} | ${r.nombre} | ${r.resultado === 'APROBADA' ? '✅ Aprobada' : '❌ Fallida'} | ${String(r.detalle).replace(/\|/g, '/')} |\n`;
  });
  fs.writeFileSync(path.join(__dirname, 'RESULTADOS_PRUEBAS.md'), md, 'utf8');
  console.log('📝 Informe guardado en RESULTADOS_PRUEBAS.md');
  process.exit(fallidas ? 1 : 0);
}

main().catch(err => {
  console.error('Error inesperado en las pruebas:', err);
  process.exit(1);
});
