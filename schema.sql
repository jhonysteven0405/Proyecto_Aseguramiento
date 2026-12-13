-- =============================================================================
-- SISTEMA DE GESTIÓN Y ASEGURAMIENTO EN SALUD
-- Esquema de Base de Datos PostgreSQL
-- =============================================================================

-- 1. Tabla de Usuarios / Operadores del Sistema
CREATE TABLE IF NOT EXISTS usuarios (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    nombre_completo VARCHAR(150) NOT NULL,
    rol VARCHAR(50) DEFAULT 'Operador Activo',
    activo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Tabla Principal de Procesos de Aseguramiento
-- Tipos de Proceso: Novedad, Afiliación, Movilidad, Portabilidad
-- Estados: Pendiente, En Trámite, Aprobado, Completado, Rechazado (ver estados.js)
CREATE TABLE IF NOT EXISTS procesos (
    id VARCHAR(50) PRIMARY KEY, -- Radicado, ej: 'RAD-2026-001'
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
    detalle JSONB NOT NULL DEFAULT '{}'::jsonb,   -- Campos propios de cada módulo (EPS, régimen, municipio, etc.)
    registrado_por VARCHAR(50),                    -- Usuario que radicó el proceso
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2b. Historial de estados (módulo de seguimiento)
-- Diagrama: Pendiente -> En Trámite -> Aprobado -> Completado ; cualquiera (no final) -> Rechazado ; Rechazado -> En Trámite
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

-- 3. Índices para Optimización de Búsquedas Frecuentes
CREATE INDEX IF NOT EXISTS idx_procesos_tipo ON procesos(tipo);
CREATE INDEX IF NOT EXISTS idx_procesos_numero_doc ON procesos(numero_doc);
CREATE INDEX IF NOT EXISTS idx_procesos_estado ON procesos(estado);
CREATE INDEX IF NOT EXISTS idx_procesos_fecha_proceso ON procesos(fecha_proceso DESC);

-- 4. Usuarios: no se crean aquí. Al iniciar el servidor (o con "npm run init-db") se crean
--    el Administrador y el Coordinador con contraseñas con hash, tomadas de ADMIN_PASSWORD
--    y COORD_PASSWORD en el archivo .env.

-- 5. Registros Iniciales de Demostración
INSERT INTO procesos (id, tipo, nombre, apellidos, tipo_doc, numero_doc, celular, direccion, fecha_nacimiento, fecha_expedicion, fecha_proceso, estado, descripcion, detalle)
VALUES 
    (
        'RAD-2026-001',
        'Novedad',
        'Carlos Eduardo',
        'Ramírez Soto',
        'CC',
        '1023456789',
        '3104567890',
        'Calle 45 # 12-34 Barrio El Prado',
        '1988-06-14',
        '2006-07-20',
        '2026-10-16',
        'Completado',
        'Actualización de datos básicos de contacto e inclusión de nuevo beneficiario en el grupo familiar.',
        '{"tipoNovedad":"Inclusión de beneficiario","eps":"Emssanar EPS","soporte":"Registro civil del beneficiario"}'
    ),
    (
        'RAD-2026-002',
        'Afiliación',
        'Laura Sofía',
        'Gómez Restrepo',
        'CC',
        '1098765432',
        '3209876543',
        'Carrera 7 # 82-15 Apto 302',
        '1996-03-22',
        '2014-04-10',
        '2026-10-15',
        'Aprobado',
        'Afiliación inicial al Régimen Subsidiado mediante validación y focalización en Sisbén IV Grupo A3.',
        '{"regimen":"Subsidiado","eps":"Emssanar EPS","tipoAfiliado":"Cabeza de familia","grupoSisben":"A3"}'
    ),
    (
        'RAD-2026-003',
        'Movilidad',
        'Valeria',
        'Martínez Pérez',
        'TI',
        '1088997766',
        '3157891234',
        'Avenida 19 # 104-50',
        '2009-11-05',
        '2016-12-01',
        '2026-10-14',
        'Completado',
        'Movilidad del Régimen Subsidiado al Régimen Contributivo por vinculación laboral activa del cotizante principal.',
        '{"regimenOrigen":"Subsidiado","regimenDestino":"Contributivo","eps":"Nueva EPS","motivo":"Vinculación laboral"}'
    ),
    (
        'RAD-2026-004',
        'Portabilidad',
        'Andrés Felipe',
        'Morales Díaz',
        'CC',
        '1054321987',
        '3112345678',
        'Circular 4 # 73-18 Laureles',
        '1992-08-30',
        '2010-09-15',
        '2026-10-13',
        'En Trámite',
        'Solicitud de portabilidad temporal hacia la ciudad de Medellín por motivos laborales y de estudio.',
        '{"municipioOrigen":"Sapuyes","municipioReceptor":"Medellín","eps":"Sanitas EPS","fechaInicio":"2026-11-01","fechaFin":"2027-04-30","motivo":"Laboral"}'
    ),
    (
        'RAD-2026-005',
        'Afiliación',
        'Mateo',
        'Cardona Ospina',
        'RC',
        '1122334455',
        '3183456789',
        'Transversal 28 # 54-10',
        '2025-09-10',
        '2025-09-18',
        '2026-10-12',
        'Completado',
        'Afiliación oficiosa de recién nacido en IPS de atención de parto.',
        '{"regimen":"Subsidiado","eps":"Emssanar EPS","tipoAfiliado":"Recién nacido"}'
    ),
    (
        'RAD-2026-006',
        'Novedad',
        'Gloria Patricia',
        'Herrera Vivas',
        'CC',
        '52897456',
        '3001234567',
        'Calle 134 # 58-42',
        '1974-12-03',
        '1992-12-15',
        '2026-10-11',
        'Completado',
        'Corrección ortográfica en apellido materno y actualización de correo electrónico institucional.',
        '{"tipoNovedad":"Corrección de documento","eps":"Nueva EPS"}'
    )
ON CONFLICT (id) DO NOTHING;

-- 6. Historial inicial para los registros de demostración
INSERT INTO historial_estados (proceso_id, estado_anterior, estado_nuevo, observacion, usuario, fecha)
SELECT p.id, NULL, p.estado, 'Registro inicial del proceso', 'sistema', p.created_at
FROM procesos p
WHERE NOT EXISTS (SELECT 1 FROM historial_estados h WHERE h.proceso_id = p.id);

-- Último radicado entregado por año (un radicado eliminado no se reutiliza)
CREATE TABLE IF NOT EXISTS consecutivos (anio INTEGER PRIMARY KEY, ultimo INTEGER NOT NULL);
