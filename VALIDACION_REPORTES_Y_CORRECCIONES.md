# Verificación de reportes, corrección de errores y validación — Sistema de Aseguramiento en Salud

Alcaldía de Sapuyes · Secretaría de Salud · Portal de Aseguramiento
Fecha de elaboración: 08/12/2026

Este documento reúne cinco actividades:

1. Verificar que los reportes presenten información correcta y coincidente con los registros.
2. Identificar y documentar errores o inconsistencias encontrados durante las pruebas.
3. Corregir los errores identificados en los mecanismos de validación y generación de reportes.
4. Realizar pruebas finales para comprobar las correcciones y el funcionamiento general.
5. Validar con el Área de Aseguramiento los mecanismos de control y los reportes implementados.

---

## 1. Verificación de los reportes frente a los registros

### 1.1 Reportes verificados

| Reporte | Dónde se genera | Contenido |
|---------|-----------------|-----------|
| Excel (.xlsx) | Botón "Exportar" (panel, módulos y menú lateral) | Encabezado institucional, filtros aplicados, total de registros y una fila por proceso con 18 columnas. |
| CSV (.csv) | Mismo formulario, formato CSV | Las mismas 18 columnas, separadas por punto y coma, en UTF-8. |

Los reportes se generan en el servidor a partir de PostgreSQL (`/api/procesos/exportar`). Si el servidor no responde, el navegador los genera con los datos que tiene en memoria.

### 1.2 Método

- **Comparación campo por campo.** Se generaron los dos reportes a partir de registros conocidos y se leyeron con herramientas independientes del sistema: Python con sus módulos `zipfile` (que comprueba la integridad del archivo Excel), `xml` y `csv`. Cada celda se comparó con el registro de origen.
- **Casos difíciles incluidos a propósito:** tildes y eñes, comillas, punto y coma, saltos de línea, los símbolos `<` y `&`, un documento con cero inicial (`0098765432`), un pasaporte con letras, una fecha de expedición vacía y textos que empiezan por `=`, `+`, `-` y `@`.
- **Consistencia entre la consulta y el reporte.** Se comprobó que, con los mismos filtros (tipo, estado y rango de fechas), el reporte usa exactamente la misma consulta SQL y los mismos parámetros que el listado de procesos.
- **Encabezado del reporte.** Se revisaron el período, el módulo, el estado, el total de registros, el usuario emisor y el nombre del archivo descargado.

### 1.3 Resultado

| Verificación | Resultado |
|--------------|-----------|
| Número de filas igual al número de registros | ✅ Coincide |
| Radicado, módulo, estado, nombres, apellidos, tipo y número de documento, celular, dirección, EPS y descripción | ✅ Coinciden exactamente, incluidos tildes, comillas, saltos de línea y ceros iniciales |
| Archivo Excel íntegro (control CRC de todas sus partes) | ✅ Sin errores |
| Mismo filtro SQL en el listado y en la exportación | ✅ Idénticos |
| Total de registros del encabezado | ✅ Coincide con las filas |
| Formato de fechas igual al de la aplicación | ❌ No coincidía (ver I-01) |
| Protección del CSV contra fórmulas | ❌ No existía (ver I-02) |
| Nombre del archivo del módulo Afiliaciones | ❌ Llegaba dañado (ver I-03) |
| Encabezado del reporte con filtros no válidos | ❌ Mostraba filtros que no se aplicaban (ver I-04) |
| Indicación de la fuente de los datos | ❌ No se indicaba (ver I-05) |

---

## 2. Errores e inconsistencias encontrados

Gravedad: **Alta** afecta la seguridad o la exactitud de los datos; **Media** produce resultados incorrectos o errores visibles; **Baja** es de presentación.

### 2.1 Reportes

| ID | Inconsistencia | Evidencia | Gravedad |
|----|----------------|-----------|----------|
| I-01 | Las fechas del reporte salían como AAAA-MM-DD (`2026-10-16`), mientras que la aplicación las muestra como DD/MM/AAAA (`16/10/2026`). También el período y la vigencia de las portabilidades. | Lectura del Excel generado. | Baja |
| I-02 | En el CSV, un dato que empieza por `=`, `+`, `-` o `@` (por ejemplo un nombre `=HYPERLINK(...)`) se ejecuta como fórmula al abrir el archivo en Excel. Esto permite alterar el contenido mostrado o ejecutar enlaces. | Comparación del CSV: 4 celdas detectadas como fórmula. | Alta |
| I-03 | El archivo del módulo Afiliaciones se descargaba como `Afiliaciýn_….xlsx`: la tilde se dañaba en la cabecera de la descarga. | Cabecera `Content-Disposition` devuelta por el servidor. | Media |
| I-04 | Si la exportación recibía un tipo, un estado o una fecha no válidos, la consulta los ignoraba, pero el encabezado del reporte los mostraba como si se hubieran aplicado. Un rango con la fecha inicial posterior a la final generaba un reporte vacío sin avisar. | Prueba del endpoint de exportación. | Media |
| I-05 | Si el servidor fallaba, el navegador generaba el reporte con sus datos locales (que pueden estar desactualizados) sin indicarlo en el archivo. | Revisión del flujo de exportación en `app.js`. | Media |

### 2.2 Mecanismos de validación

| ID | Inconsistencia | Evidencia | Gravedad |
|----|----------------|-----------|----------|
| I-06 | El servidor aceptaba un número de documento con letras, un celular con letras y un tipo de documento inventado. La validación existía solo en el navegador y se podía saltar. | Registro aceptado con código 201. | Alta |
| I-07 | Una fecha inexistente (`2026-02-31`) o un nombre de más de 100 caracteres producían un error interno 500 en lugar de un mensaje claro. | Respuesta 500 "Error al registrar en la base de datos". | Media |
| I-08 | Se aceptaba una fecha de nacimiento o de expedición posterior a la fecha actual. | Registro aceptado con nacimiento en 2099. | Media |
| I-09 | No se podía registrar a una persona con pasaporte: el formulario exigía solo dígitos, aunque el pasaporte lleva letras. Además, la búsqueda no encontraba documentos con letras mayúsculas. | Validación del formulario y consulta SQL. | Media |
| I-10 | El formulario de edición no validaba el documento, el celular ni las fechas con las mismas reglas que el de registro. | Revisión de `app.js`. | Media |
| I-11 | Las fechas de los campos propios de cada módulo (inicio y fin de la portabilidad) no se validaban como fechas reales. | Registro de portabilidad con fecha `2026-13-01`. | Baja |

### 2.3 Encontrados en la revisión general previa (03/12/2026)

| ID | Inconsistencia | Gravedad |
|----|----------------|----------|
| I-12 | Al recargar la página con la sesión iniciada, el sistema dejaba de responder (error de inicialización en `app.js`). | Alta |
| I-13 | La fecha del proceso salía un día adelantada después de las 7:00 p. m. (se calculaba en hora UTC). | Media |
| I-14 | El servidor publicaba su propio código fuente (`server.js`, `db.js`, `schema.sql`), con contraseñas incluidas. | Alta |
| I-15 | La API no exigía iniciar sesión y las contraseñas estaban escritas en el código del navegador y guardadas sin cifrar. | Alta |

---

## 3. Correcciones aplicadas

| ID | Corrección | Archivo |
|----|------------|---------|
| I-01 | Las fechas del reporte (proceso, nacimiento, expedición, período y vigencia) se muestran como DD/MM/AAAA, igual que en pantalla. | `excel-exporter.js` |
| I-02 | En el CSV se antepone un apóstrofo a los datos que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno: Excel los muestra como texto y no los ejecuta. | `excel-exporter.js` |
| I-03 | El nombre del archivo se envía también en UTF-8 (`filename*`) y el navegador lo usa, así que conserva las tildes. Se mantiene una versión sin tildes como respaldo. | `server.js`, `app.js` |
| I-04 | La exportación usa y muestra solo los filtros válidos. Un rango de fechas invertido se rechaza con un mensaje. Si hay una búsqueda por texto, aparece en el encabezado. | `server.js`, `excel-exporter.js`, `app.js` |
| I-05 | El encabezado del reporte indica la fuente: "Base de datos PostgreSQL" o "Datos locales del navegador (sin conexión con la base de datos)". | `server.js`, `app.js` |
| I-06 a I-08 | Nueva función `validarDatosBasicos` en el servidor. Valida el tipo de documento (CC, TI, RC, CE, PPT, PAS), el número de documento, el celular, la longitud máxima de los textos, que las fechas existan en el calendario y que el nacimiento y la expedición no sean futuros. Los errores se responden con un mensaje claro (código 400). | `estados.js`, `server.js` |
| I-09 | El pasaporte admite de 5 a 15 letras o dígitos. La búsqueda compara el documento sin distinguir mayúsculas y minúsculas. | `estados.js`, `app.js`, `server.js` |
| I-10 | Los formularios de registro y de edición usan la misma regla, que es la misma del servidor. En la edición también se compara la nueva fecha de expedición con el nacimiento ya guardado. | `app.js`, `server.js` |
| I-11 | Los campos de fecha de cada módulo se validan como fechas reales y los de texto tienen un máximo de 150 caracteres. | `estados.js` |
| I-12 | La restauración de la sesión se ejecuta cuando todo el código ya está cargado. | `app.js` |
| I-13 | Las fechas por defecto usan la fecha local. | `app.js`, `server.js` |
| I-14 | El servidor publica solo los archivos de la página (HTML, CSS, JS del navegador e imágenes). | `server.js` |
| I-15 | Autenticación con sesión obligatoria en la API, contraseñas cifradas (scrypt), bloqueo tras 5 intentos fallidos y la inicialización de la base de datos restringida al Administrador. | `auth.js`, `server.js`, `db.js`, `app.js` |

---

## 4. Pruebas finales

### 4.1 Pruebas ejecutadas el 08/12/2026

Se ejecutaron sobre el código corregido con una base de datos simulada, sin escribir en la base de datos real.

| Grupo | Casos | Resultado |
|-------|-------|-----------|
| Reporte Excel y CSV frente a los registros (lectura independiente con Python) | 4 registros × 11 campos, 3 fechas por registro, encabezado e integridad del archivo | ✅ Sin diferencias |
| Exportación: mismos filtros que la consulta, nombre con tildes, rango invertido y filtros no válidos | 4 | ✅ 4/4 |
| Validación al registrar: dato válido, documento con letras, celular con letras, tipo de documento inventado, fecha inexistente, nacimiento futuro, nombre largo, pasaporte, expedición vacía y fecha de portabilidad inexistente | 10 | ✅ 10/10 (los inválidos se rechazan con 400 y los válidos se guardan) |
| Validación al editar: documento con letras, expedición anterior al nacimiento guardado y edición válida | 3 | ✅ 3/3 |
| Autenticación y control de acceso: API sin sesión, sesión vencida o inventada, cierre de sesión, contraseñas cifradas, bloqueo por intentos y permisos de Administrador | 16 | ✅ 16/16 |
| Sintaxis de todos los archivos JavaScript | 8 archivos | ✅ Sin errores |

### 4.2 Pruebas pendientes (requieren el servidor con la base de datos real o de pruebas)

- **Suite automatizada `npm test`.** Ahora tiene 44 casos. Se agregaron los de autenticación, validación de datos básicos, pasaporte y reportes (el reporte coincide con la consulta, el nombre conserva las tildes, el rango invertido se rechaza y el CSV queda protegido). Ejecutarla con `TEST_ADMIN_PASSWORD` definido y, de preferencia, contra una base de datos de pruebas, porque crea y elimina registros.
- **Lista de verificación de interfaz en el navegador:**

| # | Verificación | Resultado |
|---|--------------|-----------|
| 1 | Iniciar sesión como Administrador y como Coordinador; una contraseña incorrecta muestra el error. | ☐ |
| 2 | Recargar la página (F5) con la sesión iniciada: el sistema sigue funcionando. | ☐ |
| 3 | Registrar un proceso con pasaporte alfanumérico; el documento con letras en CC se rechaza. | ☐ |
| 4 | Editar un proceso y comprobar que se aplican las mismas validaciones. | ☐ |
| 5 | Exportar Afiliaciones a Excel: el archivo se llama `Afiliación_….xlsx` y muestra fechas DD/MM/AAAA y la fuente. | ☐ |
| 6 | Exportar a CSV y abrirlo en Excel: tildes correctas y ninguna celda convertida en fórmula. | ☐ |
| 7 | El total de registros del reporte coincide con el conteo de la vista previa y con la tabla filtrada. | ☐ |
| 8 | Cerrar sesión: vuelve al ingreso y la API ya no responde datos. | ☐ |

---

## 5. Validación con el Área de Aseguramiento

Esta sección es el acta para validar los mecanismos de control y los reportes con el Área de Aseguramiento. Se diligencia en la reunión de validación.

**Fecha de la reunión:** ____ / ____ / ________    **Lugar:** ______________________________

### 5.1 Mecanismos de control presentados

| # | Mecanismo | ¿Validado? | Observaciones |
|---|-----------|------------|---------------|
| 1 | Ingreso con usuario y contraseña; perfiles Administrador y Coordinador; bloqueo tras 5 intentos fallidos; sesión de 8 horas. | ☐ Sí ☐ No | |
| 2 | Validación de datos del ciudadano: tipo y número de documento, celular, fechas reales y no futuras, expedición posterior al nacimiento. | ☐ Sí ☐ No | |
| 3 | Validación de los campos propios de cada módulo (EPS, régimen, municipios, vigencia, motivo). | ☐ Sí ☐ No | |
| 4 | Diagrama de estados: Pendiente → En Trámite → Aprobado → Completado; rechazo con observación obligatoria; reapertura. | ☐ Sí ☐ No | |
| 5 | Historial de cambios de estado con usuario, fecha y observación (trazabilidad). | ☐ Sí ☐ No | |
| 6 | Radicado consecutivo por año que no se repite tras eliminar un registro. | ☐ Sí ☐ No | |

### 5.2 Reportes presentados

| # | Reporte | ¿Información correcta y completa? | Observaciones |
|---|---------|-----------------------------------|---------------|
| 1 | Reporte general en Excel (todos los módulos, por rango de fechas). | ☐ Sí ☐ No | |
| 2 | Reporte por módulo (Novedades, Afiliaciones, Movilidades, Portabilidades). | ☐ Sí ☐ No | |
| 3 | Reporte por estado (por ejemplo, procesos pendientes o rechazados). | ☐ Sí ☐ No | |
| 4 | Exportación CSV. | ☐ Sí ☐ No | |
| 5 | Cuadro de seguimiento: procesos abiertos, días transcurridos y movimientos recientes. | ☐ Sí ☐ No | |

### 5.3 Ajustes solicitados por el Área

| # | Ajuste solicitado | Responsable | Fecha compromiso |
|---|-------------------|-------------|------------------|
| 1 | | | |
| 2 | | | |
| 3 | | | |

### 5.4 Concepto

☐ Se aprueban los mecanismos de control y los reportes sin ajustes.
☐ Se aprueban con los ajustes indicados en 5.3.
☐ No se aprueban; se requiere una nueva revisión.

### 5.5 Firmas

| Nombre | Cargo | Firma |
|--------|-------|-------|
| | Área de Aseguramiento | |
| | Secretaría de Salud | |
| | Desarrollador del sistema | |
