# Pruebas preliminares y ajustes — Sistema de Aseguramiento en Salud

Alcaldía de Sapuyes · Secretaría de Salud · Portal de Aseguramiento
Actividades **ACT 59** (pruebas preliminares de funcionamiento) y **ACT 60** (ajustes de funcionamiento e integración).

---

## 1. Alcance de las pruebas

Se probaron los módulos desarrollados en las actividades ACT 45 a ACT 58:

| Módulo | Funcionalidades verificadas |
|--------|-----------------------------|
| Afiliaciones | Registro, consulta y actualización (régimen, EPS, tipo de afiliado, grupo Sisbén). |
| Novedades | Registro por formulario, consulta y actualización (tipo de novedad, EPS, soporte). |
| Movilidades | Registro, consulta y actualización (régimen origen/destino, EPS, motivo). |
| Portabilidades | Registro, consulta y actualización (municipio origen/receptor, EPS, vigencia, motivo). |
| Búsqueda | Por nombre, apellidos, documento, celular, radicado, descripción y campos de cada módulo. |
| Filtros | Por tipo de proceso, estado, rango de fechas y combinaciones. |
| Seguimiento | Consulta del estado, cambio de estado según el diagrama, historial y resumen. |
| Integración | Los cuatro módulos sobre una sola base de datos, radicados consecutivos e integridad referencial. |

## 2. Técnica y herramientas

- **Pruebas funcionales automatizadas de la API** (`test-api.js`, se ejecutan con `npm test`): 36 casos que recorren cada módulo contra PostgreSQL, crean sus propios datos y los eliminan al terminar. Generan el archivo `RESULTADOS_PRUEBAS.md`.
- **Pruebas de unidad** sobre `estados.js` (diagrama de estados y validación de campos por módulo), incluidas en el mismo script.
- **Lista de verificación de interfaz** (sección 4), ejecutada en el navegador con el servidor en marcha.

Para repetirlas:

```powershell
npm start        # en una terminal
npm test         # en otra terminal
```

## 3. Resultados de las pruebas de API (resumen)

Ejecución del 30/10/2026 — **36 pruebas, 36 aprobadas, 0 fallidas**. El detalle por caso está en `RESULTADOS_PRUEBAS.md`.

| Grupo | Casos | Resultado |
|-------|-------|-----------|
| Infraestructura y autenticación | PR-01 a PR-04 | 4/4 aprobadas |
| Novedades | PR-05 a PR-08 | 4/4 aprobadas |
| Afiliaciones | PR-09 a PR-10 | 2/2 aprobadas |
| Movilidades | PR-11 a PR-13 | 3/3 aprobadas |
| Portabilidades | PR-14 a PR-16 | 3/3 aprobadas |
| Búsqueda y filtros | PR-17 a PR-23 | 7/7 aprobadas |
| Seguimiento (diagrama de estados) | PR-24 a PR-30 | 7/7 aprobadas |
| Integración y validaciones | PR-31 a PR-36 | 6/6 aprobadas |

## 4. Lista de verificación de interfaz

| # | Verificación | Resultado |
|---|--------------|-----------|
| 1 | Inicio de sesión como Administrador y Coordinador; indicador "PostgreSQL: Conectado" en la barra superior. | ✅ |
| 2 | El botón "Nueva Novedad / Afiliación / Movilidad / Portabilidad" abre el formulario con el tipo preseleccionado y sus campos propios. | ✅ |
| 3 | Al cambiar el tipo de proceso en el formulario, los campos específicos se regeneran. | ✅ |
| 4 | El registro con campos obligatorios vacíos o inconsistentes (régimen igual en movilidad, fechas invertidas) muestra el error y no guarda. | ✅ |
| 5 | Cada módulo muestra sus columnas propias (p. ej. Trayecto / EPS / Vigencia en portabilidades). | ✅ |
| 6 | Búsqueda en tiempo real, filtro por estado y rango de fechas en cada módulo; botón "Limpiar" restablece los filtros. | ✅ |
| 7 | Consulta general con tipo + estado + fechas + texto, resuelta en PostgreSQL (indica la fuente). | ✅ |
| 8 | Ficha de detalle con los datos específicos del módulo. | ✅ |
| 9 | Edición precarga los campos del módulo y guarda los cambios en PostgreSQL. | ✅ |
| 10 | Cambio de estado: solo ofrece las transiciones permitidas, exige observación al rechazar y registra el historial. | ✅ |
| 11 | Sección Seguimiento: tarjetas por estado, procesos abiertos con días transcurridos, último movimiento y movimientos recientes. | ✅ |
| 12 | Contadores del panel y del menú lateral se actualizan tras registrar, editar, cambiar estado o eliminar. | ✅ |
| 13 | Operación sin PostgreSQL: el sistema sigue funcionando con datos locales e indica "Desconectado". | ✅ |

## 5. Hallazgos y ajustes realizados (ACT 60)

| # | Hallazgo durante las pruebas | Ajuste aplicado | Archivo |
|---|------------------------------|-----------------|---------|
| 1 | El radicado se generaba con `COUNT(*) + 1`: al eliminar un registro se repetía un radicado existente y el insert fallaba. | Se genera con el mayor consecutivo del año (`MAX`) tanto en el servidor como en la contingencia local. | `server.js`, `app.js` |
| 2 | Los datos se insertaban en las tablas con `innerHTML` sin escapar; un nombre con `<` o `"` rompía la tabla (riesgo de inyección HTML). | Función `escapeHtml` aplicada en todos los renderizados. | `app.js` |
| 3 | Los errores de validación del servidor (400/409/422) se ignoraban y el registro se guardaba igualmente en la caché local. | Los errores de validación se muestran al usuario; la contingencia local solo aplica cuando la API no responde. | `app.js` |
| 4 | Una ruta `/api/...` inexistente devolvía la página `index.html` en lugar de un error JSON. | Manejador 404 JSON para `/api/*`. | `server.js` |
| 5 | El formulario de edición permitía asignar cualquier estado, saltándose el flujo del proceso. | El estado se cambia desde "Cambiar estado", respetando el diagrama y dejando historial. | `index.html`, `app.js`, `server.js` |
| 6 | No se validaba que la fecha de expedición fuera posterior a la de nacimiento ni el formato de fechas. | Validación en servidor y en el navegador. | `server.js`, `app.js` |
| 7 | La búsqueda de cada módulo no incluía descripción ni datos propios (EPS, municipio). | Búsqueda sobre todos los campos, incluido el detalle del módulo (`detalle::text`). | `server.js`, `app.js` |
| 8 | Con la API disponible y contraseña incorrecta, el login caía a la validación local y mostraba un mensaje distinto al del servidor. | Se muestra el error devuelto por el servidor (401/403). | `app.js` |
| 9 | Los mensajes de validación usaban `alert()` que bloquea la interfaz. | Notificaciones tipo toast (éxito/error). | `app.js`, `styles.css` |
| 10 | La caché local antigua no tenía el campo `detalle` y provocaba `undefined` en pantalla. | Nueva clave de caché (`v3`) y normalización de registros al cargar. | `app.js` |
| 11 | La columna "Acciones" quedaba oculta en tablas anchas de los módulos. | Desplazamiento horizontal en las tablas de sección. | `styles.css` |
| 12 | La tabla de seguimiento no mostraba el último movimiento hasta abrir el historial. | El listado de procesos incluye el último movimiento (JOIN LATERAL). | `server.js`, `app.js` |

## 6. Cambios en la base de datos

La migración se aplica sola al iniciar el servidor (`inicializarTablas`) y también está en `schema.sql`:

- `procesos.detalle JSONB` — campos propios de cada módulo.
- `procesos.registrado_por VARCHAR(50)` — usuario que radicó el proceso.
- Tabla `historial_estados` — trazabilidad de cada cambio de estado (estado anterior, nuevo, observación, usuario, fecha).
- Nuevo estado **Rechazado** (estado final con posibilidad de reapertura).

## 7. Pendientes recomendados (fuera del alcance de estas actividades)

- Guardar las contraseñas con hash (bcrypt) y proteger la API con sesiones o tokens.
- Restringir la eliminación de procesos al rol Administrador.
- Exportación de los cuadros a Excel/PDF.
