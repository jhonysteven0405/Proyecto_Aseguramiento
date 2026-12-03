# Registro de pruebas preliminares — Sistema de Aseguramiento en Salud

- **Fecha de ejecución:** 2/11/2026, 7:58:53 p. m.
- **Servidor:** http://localhost:3000
- **Total:** 36 · **Aprobadas:** 2 · **Fallidas:** 34

| ID | Módulo | Caso de prueba | Resultado | Observación |
|----|--------|----------------|-----------|-------------|
| PR-01 | Infraestructura | El servidor responde y PostgreSQL está conectado | ❌ Fallida | fetch failed |
| PR-02 | Infraestructura | El catálogo expone tipos, estados, transiciones y campos por módulo | ❌ Fallida | fetch failed |
| PR-03 | Autenticación | Login de administrador con credenciales válidas | ❌ Fallida | fetch failed |
| PR-04 | Autenticación | Login con contraseña incorrecta es rechazado | ❌ Fallida | fetch failed |
| PR-05 | Novedades | Registro de novedad con campos propios (tipo de novedad, EPS) | ❌ Fallida | fetch failed |
| PR-06 | Novedades | Registro de novedad sin EPS es rechazado (validación de módulo) | ❌ Fallida | fetch failed |
| PR-07 | Novedades | Consulta de novedades filtra solo registros de ese módulo | ❌ Fallida | fetch failed |
| PR-08 | Novedades | Actualización de una novedad conserva y modifica los campos propios | ❌ Fallida | fetch failed |
| PR-09 | Afiliaciones | Registro de afiliación con régimen, EPS y tipo de afiliado | ❌ Fallida | fetch failed |
| PR-10 | Afiliaciones | Actualización de información de afiliación (cambio de régimen y datos de contacto) | ❌ Fallida | fetch failed |
| PR-11 | Movilidades | Registro de movilidad Subsidiado → Contributivo | ❌ Fallida | fetch failed |
| PR-12 | Movilidades | Movilidad con el mismo régimen de origen y destino es rechazada | ❌ Fallida | fetch failed |
| PR-13 | Movilidades | Consulta y actualización del registro de movilidad | ❌ Fallida | fetch failed |
| PR-14 | Portabilidades | Registro de portabilidad con municipios, vigencia y motivo | ❌ Fallida | fetch failed |
| PR-15 | Portabilidades | Portabilidad con fecha de fin anterior al inicio es rechazada | ❌ Fallida | fetch failed |
| PR-16 | Portabilidades | Consulta y actualización del registro de portabilidad (municipio receptor) | ❌ Fallida | fetch failed |
| PR-17 | Búsqueda | Búsqueda por número de documento | ❌ Fallida | fetch failed |
| PR-18 | Búsqueda | Búsqueda por nombre y apellido combinados | ❌ Fallida | fetch failed |
| PR-19 | Búsqueda | Búsqueda por radicado | ❌ Fallida | fetch failed |
| PR-20 | Filtros | Filtro por estado | ❌ Fallida | fetch failed |
| PR-21 | Filtros | Filtro por rango de fechas del proceso | ❌ Fallida | fetch failed |
| PR-22 | Filtros | Filtros combinados (tipo + estado + texto) | ❌ Fallida | fetch failed |
| PR-23 | Filtros | Un estado inválido en el filtro se ignora y no rompe la consulta | ❌ Fallida | fetch failed |
| PR-24 | Seguimiento | El diagrama de estados es coherente (unidad) | ✅ Aprobada |  |
| PR-25 | Seguimiento | Cambio de estado válido Pendiente → En Trámite registra historial | ❌ Fallida | fetch failed |
| PR-26 | Seguimiento | Transición no permitida (En Trámite → Completado) es rechazada con 422 | ❌ Fallida | fetch failed |
| PR-27 | Seguimiento | Rechazar sin observación es rechazado; con observación se registra | ❌ Fallida | fetch failed |
| PR-28 | Seguimiento | Reapertura de un proceso rechazado (Rechazado → En Trámite) | ❌ Fallida | fetch failed |
| PR-29 | Seguimiento | Flujo completo hasta Completado y estado final sin transiciones | ❌ Fallida | fetch failed |
| PR-30 | Seguimiento | El resumen de seguimiento cuenta por estado y lista procesos abiertos | ❌ Fallida | fetch failed |
| PR-31 | Integración | Los cuatro módulos conviven en una sola fuente de datos con radicados consecutivos | ❌ Fallida | fetch failed |
| PR-32 | Integración | El radicado no se repite después de eliminar un registro | ❌ Fallida | fetch failed |
| PR-33 | Integración | Al eliminar un proceso se elimina su historial (integridad referencial) | ❌ Fallida | fetch failed |
| PR-34 | Integración | Una ruta /api inexistente devuelve JSON 404 y no la página HTML | ❌ Fallida | fetch failed |
| PR-35 | Validación | Fecha de expedición anterior al nacimiento es rechazada | ❌ Fallida | fetch failed |
| PR-36 | Validación | validarDetalle normaliza y detecta campos faltantes (unidad) | ✅ Aprobada |  |
