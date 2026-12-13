# Registro de pruebas preliminares — Sistema de Aseguramiento en Salud

- **Fecha de ejecución:** 12/12/2026, 10:13:14 p. m.
- **Servidor:** http://127.0.0.1:53765
- **Total:** 44 · **Aprobadas:** 44 · **Fallidas:** 0

| ID | Módulo | Caso de prueba | Resultado | Observación |
|----|--------|----------------|-----------|-------------|
| PR-01 | Infraestructura | El servidor responde y PostgreSQL está conectado | ✅ Aprobada | BD: aseguramiento_db |
| PR-02 | Infraestructura | El catálogo expone tipos, estados, transiciones y campos por módulo | ✅ Aprobada | 4 tipos, 5 estados |
| PR-03 | Autenticación | Login con contraseña incorrecta es rechazado | ✅ Aprobada |  |
| PR-04 | Autenticación | Login de administrador con credenciales válidas entrega un token | ✅ Aprobada |  |
| PR-05 | Autenticación | La API rechaza consultas sin sesión (401) | ✅ Aprobada |  |
| PR-06 | Autenticación | El código del servidor no se publica como archivo estático | ✅ Aprobada |  |
| PR-07 | Novedades | Registro de novedad con campos propios (tipo de novedad, EPS) | ✅ Aprobada | RAD-2026-007 |
| PR-08 | Novedades | Registro de novedad sin EPS es rechazado (validación de módulo) | ✅ Aprobada | El campo "EPS" es obligatorio para Novedad. |
| PR-09 | Novedades | Consulta de novedades filtra solo registros de ese módulo | ✅ Aprobada | 3 novedades |
| PR-10 | Novedades | Actualización de una novedad conserva y modifica los campos propios | ✅ Aprobada |  |
| PR-11 | Afiliaciones | Registro de afiliación con régimen, EPS y tipo de afiliado | ✅ Aprobada | RAD-2026-008 |
| PR-12 | Afiliaciones | Actualización de información de afiliación (cambio de régimen y datos de contacto) | ✅ Aprobada |  |
| PR-13 | Movilidades | Registro de movilidad Subsidiado → Contributivo | ✅ Aprobada | RAD-2026-009 |
| PR-14 | Movilidades | Movilidad con el mismo régimen de origen y destino es rechazada | ✅ Aprobada | El régimen de origen y el de destino deben ser diferentes. |
| PR-15 | Movilidades | Consulta y actualización del registro de movilidad | ✅ Aprobada |  |
| PR-16 | Portabilidades | Registro de portabilidad con municipios, vigencia y motivo | ✅ Aprobada | RAD-2026-010 |
| PR-17 | Portabilidades | Portabilidad con fecha de fin anterior al inicio es rechazada | ✅ Aprobada | La fecha de fin de la portabilidad no puede ser anterior a la de inicio. |
| PR-18 | Portabilidades | Consulta y actualización del registro de portabilidad (municipio receptor) | ✅ Aprobada |  |
| PR-19 | Búsqueda | Búsqueda por número de documento | ✅ Aprobada |  |
| PR-20 | Búsqueda | Búsqueda por nombre y apellido combinados | ✅ Aprobada |  |
| PR-21 | Búsqueda | Búsqueda por radicado | ✅ Aprobada |  |
| PR-22 | Filtros | Filtro por estado | ✅ Aprobada |  |
| PR-23 | Filtros | Filtro por rango de fechas del proceso | ✅ Aprobada |  |
| PR-24 | Filtros | Filtros combinados (tipo + estado + texto) | ✅ Aprobada |  |
| PR-25 | Filtros | Un estado inválido en el filtro se ignora y no rompe la consulta | ✅ Aprobada |  |
| PR-26 | Seguimiento | El diagrama de estados es coherente (unidad) | ✅ Aprobada |  |
| PR-27 | Seguimiento | Cambio de estado válido Pendiente → En Trámite registra historial | ✅ Aprobada | estadosSiguientes: Aprobado, Rechazado |
| PR-28 | Seguimiento | Transición no permitida (En Trámite → Completado) es rechazada con 422 | ✅ Aprobada | Transición no permitida: de "En Trámite" solo se puede pasar a: Aprobado, Rechazado. |
| PR-29 | Seguimiento | Rechazar sin observación es rechazado; con observación se registra | ✅ Aprobada |  |
| PR-30 | Seguimiento | Reapertura de un proceso rechazado (Rechazado → En Trámite) | ✅ Aprobada |  |
| PR-31 | Seguimiento | Flujo completo hasta Completado y estado final sin transiciones | ✅ Aprobada |  |
| PR-32 | Seguimiento | El resumen de seguimiento cuenta por estado y lista procesos abiertos | ✅ Aprobada | abiertos: 5 |
| PR-33 | Integración | Los cuatro módulos conviven en una sola fuente de datos con radicados consecutivos | ✅ Aprobada |  |
| PR-34 | Integración | El radicado no se repite después de eliminar un registro | ✅ Aprobada | RAD-2026-011 |
| PR-35 | Integración | Al eliminar un proceso se elimina su historial (integridad referencial) | ✅ Aprobada |  |
| PR-36 | Integración | Una ruta /api inexistente devuelve JSON 404 y no la página HTML | ✅ Aprobada |  |
| PR-37 | Validación | Fecha de expedición anterior al nacimiento es rechazada | ✅ Aprobada |  |
| PR-38 | Validación | Datos básicos inválidos son rechazados con 400 (no error 500) | ✅ Aprobada | 6 casos rechazados |
| PR-39 | Validación | Pasaporte alfanumérico se acepta y se encuentra por búsqueda | ✅ Aprobada |  |
| PR-40 | Reportes | El reporte trae los mismos registros que la consulta con los mismos filtros | ✅ Aprobada | 2 registros coinciden |
| PR-41 | Reportes | El nombre del archivo conserva las tildes del módulo | ✅ Aprobada |  |
| PR-42 | Reportes | Rango de fechas invertido en la exportación es rechazado | ✅ Aprobada |  |
| PR-43 | Reportes | Un dato que empieza por "=" no se exporta como fórmula en el CSV (unidad) | ✅ Aprobada |  |
| PR-44 | Validación | validarDetalle normaliza y detecta campos faltantes (unidad) | ✅ Aprobada |  |
