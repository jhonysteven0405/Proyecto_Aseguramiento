const { Pool } = require('pg');
require('dotenv').config();
const { hashPassword } = require('./auth');

// Configuración de conexión flexible: admite DATABASE_URL (para servicios en la nube como Neon, Supabase, Render)
// o variables individuales (para PostgreSQL local o servidor corporativo)
const poolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false }
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: process.env.DB_NAME || 'aseguramiento_db',
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
    };

const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('⚠️ Error inesperado en el pool de PostgreSQL:', err.message);
});

/**
 * Función para probar la conexión con PostgreSQL
 */
async function probarConexion() {
  try {
    const client = await pool.connect();
    const res = await client.query('SELECT NOW() as now, current_database() as db_name, version() as version;');
    client.release();
    return {
      ok: true,
      timestamp: res.rows[0].now,
      database: res.rows[0].db_name,
      version: res.rows[0].version
    };
  } catch (error) {
    return {
      ok: false,
      error: error.message,
      code: error.code
    };
  }
}

/**
 * Inicializa automáticamente las tablas y los datos base si no existen en la base de datos
 */
async function inicializarTablas() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Tabla de Usuarios
    await client.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        nombre_completo VARCHAR(150) NOT NULL,
        rol VARCHAR(50) DEFAULT 'Operador Activo',
        activo BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 2. Tabla de Procesos
    await client.query(`
      CREATE TABLE IF NOT EXISTS procesos (
        id VARCHAR(50) PRIMARY KEY,
        tipo VARCHAR(50) NOT NULL,
        nombre VARCHAR(100) NOT NULL,
        apellidos VARCHAR(100) NOT NULL,
        tipo_doc VARCHAR(10) NOT NULL,
        numero_doc VARCHAR(30) NOT NULL,
        celular VARCHAR(30),
        direccion VARCHAR(200),
        fecha_nacimiento DATE NOT NULL,
        fecha_expedicion DATE,
        fecha_proceso DATE NOT NULL DEFAULT CURRENT_DATE,
        estado VARCHAR(50) NOT NULL DEFAULT 'En Trámite',
        descripcion TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Migración automática: asegurar que las columnas nuevas existan si la tabla ya existía
    await client.query(`
      ALTER TABLE procesos ADD COLUMN IF NOT EXISTS celular VARCHAR(30);
      ALTER TABLE procesos ADD COLUMN IF NOT EXISTS direccion VARCHAR(200);
      ALTER TABLE procesos ADD COLUMN IF NOT EXISTS detalle JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE procesos ADD COLUMN IF NOT EXISTS registrado_por VARCHAR(50);
      ALTER TABLE procesos ALTER COLUMN fecha_expedicion DROP NOT NULL;
    `);

    // 2b. Tabla de historial de estados (módulo de seguimiento)
    await client.query(`
      CREATE TABLE IF NOT EXISTS historial_estados (
        id SERIAL PRIMARY KEY,
        proceso_id VARCHAR(50) NOT NULL REFERENCES procesos(id) ON DELETE CASCADE,
        estado_anterior VARCHAR(50),
        estado_nuevo VARCHAR(50) NOT NULL,
        observacion TEXT,
        usuario VARCHAR(50),
        fecha TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_historial_proceso ON historial_estados(proceso_id, fecha DESC);
    `);

    // 3. Índices
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_procesos_tipo ON procesos(tipo);
      CREATE INDEX IF NOT EXISTS idx_procesos_numero_doc ON procesos(numero_doc);
      CREATE INDEX IF NOT EXISTS idx_procesos_estado ON procesos(estado);
      CREATE INDEX IF NOT EXISTS idx_procesos_fecha_proceso ON procesos(fecha_proceso DESC);
    `);

    // 4. Usuarios
    // 4a. Migrar contraseñas antiguas guardadas en texto plano a hash scrypt
    const planos = await client.query(`SELECT id, password_hash FROM usuarios WHERE password_hash NOT LIKE 'scrypt$%';`);
    for (const u of planos.rows) {
      await client.query('UPDATE usuarios SET password_hash = $1 WHERE id = $2;', [hashPassword(u.password_hash), u.id]);
    }
    if (planos.rows.length) console.log(`🔐 ${planos.rows.length} contraseña(s) migradas de texto plano a hash.`);

    // 4b. Usuarios iniciales: solo se crean si no existen y si sus contraseñas están definidas en .env
    //     (ADMIN_PASSWORD y COORD_PASSWORD). Nunca se sobrescribe una contraseña existente.
    const usuariosIniciales = [
      { username: 'administrador', password: process.env.ADMIN_PASSWORD, nombre: 'Administrador del Sistema', rol: 'Administrador' },
      { username: 'coordinador', password: process.env.COORD_PASSWORD, nombre: 'Coordinador de Aseguramiento', rol: 'Coordinador' }
    ];
    for (const u of usuariosIniciales) {
      const existe = await client.query('SELECT 1 FROM usuarios WHERE rol = $1 LIMIT 1;', [u.rol]);
      if (existe.rows.length) continue;
      if (!u.password) {
        console.warn(`⚠️ No existe usuario con rol ${u.rol}. Defina ${u.rol === 'Administrador' ? 'ADMIN_PASSWORD' : 'COORD_PASSWORD'} en .env para crearlo.`);
        continue;
      }
      await client.query(
        `INSERT INTO usuarios (username, password_hash, nombre_completo, rol) VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO NOTHING;`,
        [u.username, hashPassword(u.password), u.nombre, u.rol]
      );
      console.log(`✅ Usuario inicial "${u.username}" creado.`);
    }

    // 5. Semilla inicial de procesos si la tabla está vacía
    const countRes = await client.query('SELECT COUNT(*) FROM procesos;');
    if (parseInt(countRes.rows[0].count, 10) === 0) {
      await client.query(`
        INSERT INTO procesos (id, tipo, nombre, apellidos, tipo_doc, numero_doc, celular, direccion, fecha_nacimiento, fecha_expedicion, fecha_proceso, estado, descripcion, detalle, registrado_por)
        VALUES 
          ('RAD-2026-001', 'Novedad', 'Carlos Eduardo', 'Ramírez Soto', 'CC', '1023456789', '3104567890', 'Calle 45 # 12-34 Barrio El Prado', '1988-06-14', '2006-07-20', '2026-10-16', 'Completado', 'Actualización de datos básicos de contacto e inclusión de nuevo beneficiario en el grupo familiar.',
            '{"tipoNovedad":"Inclusión de beneficiario","eps":"Emssanar EPS","soporte":"Registro civil del beneficiario"}', 'admin'),
          ('RAD-2026-002', 'Afiliación', 'Laura Sofía', 'Gómez Restrepo', 'CC', '1098765432', '3209876543', 'Carrera 7 # 82-15 Apto 302', '1996-03-22', '2014-04-10', '2026-10-15', 'Aprobado', 'Afiliación inicial al Régimen Subsidiado mediante validación y focalización en Sisbén IV Grupo A3.',
            '{"regimen":"Subsidiado","eps":"Emssanar EPS","tipoAfiliado":"Cabeza de familia","grupoSisben":"A3"}', 'admin'),
          ('RAD-2026-003', 'Movilidad', 'Valeria', 'Martínez Pérez', 'TI', '1088997766', '3157891234', 'Avenida 19 # 104-50', '2009-11-05', '2016-12-01', '2026-10-14', 'Completado', 'Movilidad del Régimen Subsidiado al Régimen Contributivo por vinculación laboral activa del cotizante principal.',
            '{"regimenOrigen":"Subsidiado","regimenDestino":"Contributivo","eps":"Nueva EPS","motivo":"Vinculación laboral"}', 'coordinador'),
          ('RAD-2026-004', 'Portabilidad', 'Andrés Felipe', 'Morales Díaz', 'CC', '1054321987', '3112345678', 'Circular 4 # 73-18 Laureles', '1992-08-30', '2010-09-15', '2026-10-13', 'En Trámite', 'Solicitud de portabilidad temporal hacia la ciudad de Medellín por motivos laborales y de estudio.',
            '{"municipioOrigen":"Sapuyes","municipioReceptor":"Medellín","eps":"Sanitas EPS","fechaInicio":"2026-11-01","fechaFin":"2027-04-30","motivo":"Laboral"}', 'coordinador'),
          ('RAD-2026-005', 'Afiliación', 'Mateo', 'Cardona Ospina', 'RC', '1122334455', '3183456789', 'Transversal 28 # 54-10', '2025-09-10', '2025-09-18', '2026-10-12', 'Completado', 'Afiliación oficiosa de recién nacido en IPS de atención de parto.',
            '{"regimen":"Subsidiado","eps":"Emssanar EPS","tipoAfiliado":"Recién nacido"}', 'admin'),
          ('RAD-2026-006', 'Novedad', 'Gloria Patricia', 'Herrera Vivas', 'CC', '52897456', '3001234567', 'Calle 134 # 58-42', '1974-12-03', '1992-12-15', '2026-10-11', 'Completado', 'Corrección ortográfica en apellido materno y actualización de correo electrónico institucional.',
            '{"tipoNovedad":"Corrección de documento","eps":"Nueva EPS"}', 'admin')
        ON CONFLICT (id) DO NOTHING;
      `);
      console.log('✅ Datos iniciales de demostración insertados en PostgreSQL.');
    }

    // 5b. Registros de demostración creados con la versión anterior: completar sus campos de módulo si están vacíos
    await client.query(`
      UPDATE procesos p SET detalle = d.detalle::jsonb
      FROM (VALUES
        ('RAD-2026-001', '{"tipoNovedad":"Inclusión de beneficiario","eps":"Emssanar EPS","soporte":"Registro civil del beneficiario"}'),
        ('RAD-2026-002', '{"regimen":"Subsidiado","eps":"Emssanar EPS","tipoAfiliado":"Cabeza de familia","grupoSisben":"A3"}'),
        ('RAD-2026-003', '{"regimenOrigen":"Subsidiado","regimenDestino":"Contributivo","eps":"Nueva EPS","motivo":"Vinculación laboral"}'),
        ('RAD-2026-004', '{"municipioOrigen":"Sapuyes","municipioReceptor":"Medellín","eps":"Sanitas EPS","fechaInicio":"2026-11-01","fechaFin":"2027-04-30","motivo":"Laboral"}'),
        ('RAD-2026-005', '{"regimen":"Subsidiado","eps":"Emssanar EPS","tipoAfiliado":"Recién nacido"}'),
        ('RAD-2026-006', '{"tipoNovedad":"Corrección de documento","eps":"Nueva EPS"}')
      ) AS d(id, detalle)
      WHERE p.id = d.id AND (p.detalle IS NULL OR p.detalle = '{}'::jsonb);
    `);

    // 6. Historial inicial: todo proceso sin historial recibe su registro de apertura
    await client.query(`
      INSERT INTO historial_estados (proceso_id, estado_anterior, estado_nuevo, observacion, usuario, fecha)
      SELECT p.id, NULL, p.estado, 'Registro inicial del proceso', COALESCE(p.registrado_por, 'sistema'), p.created_at
      FROM procesos p
      WHERE NOT EXISTS (SELECT 1 FROM historial_estados h WHERE h.proceso_id = p.id);
    `);

    // 7. Último radicado entregado por año (no retrocede al eliminar procesos)
    await client.query(`
      CREATE TABLE IF NOT EXISTS consecutivos (anio INTEGER PRIMARY KEY, ultimo INTEGER NOT NULL);
      INSERT INTO consecutivos (anio, ultimo)
      SELECT CAST(SUBSTRING(id FROM 5 FOR 4) AS INTEGER), MAX(CAST(SUBSTRING(id FROM 10) AS INTEGER))
      FROM procesos WHERE id ~ '^RAD-[0-9]{4}-[0-9]+$'
      GROUP BY 1
      ON CONFLICT (anio) DO UPDATE SET ultimo = GREATEST(consecutivos.ultimo, EXCLUDED.ultimo);
    `);

    await client.query('COMMIT');
    console.log('✅ Estructura de base de datos PostgreSQL verificada e inicializada correctamente.');
    return { ok: true };
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Error al inicializar tablas en PostgreSQL:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  probarConexion,
  inicializarTablas
};
