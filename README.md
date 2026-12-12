# Sistema de Aseguramiento en Salud — Alcaldía de Sapuyes

Portal web para la gestión de los procesos de aseguramiento del SGSSS: **novedades, afiliaciones, movilidades y portabilidades**, con búsqueda, filtros y **seguimiento de estados**. Construido con **Node.js + Express** y **PostgreSQL** (cliente `pg`), con frontend en HTML, CSS y JavaScript.

---

## 📁 Archivos del proyecto

| Archivo | Descripción |
| :--- | :--- |
| `server.js` | API REST en Express (procesos, catálogos, seguimiento, autenticación) y servidor del frontend. |
| `db.js` | Conexión (Pool) a PostgreSQL y creación/migración automática de tablas y datos de demostración. |
| `estados.js` | Diagrama de estados, transiciones permitidas y definición de los campos propios de cada módulo. |
| `schema.sql` | Script DDL completo (`usuarios`, `procesos`, `historial_estados`, índices y datos de ejemplo). |
| `init-db.js` | Diagnóstico de conexión e inicialización manual de la base de datos (`npm run init-db`). |
| `test-api.js` | Pruebas preliminares automatizadas de todos los módulos (`npm test`). Genera `RESULTADOS_PRUEBAS.md`. |
| `app.js` | Lógica del frontend: módulos, formularios dinámicos, filtros, seguimiento y copia local de solo consulta (los cambios solo se guardan en PostgreSQL). |
| `index.html` / `styles.css` | Interfaz gráfica (login, panel, módulos, consulta, seguimiento y modales). |
| `PRUEBAS_PRELIMINARES.md` | Registro de pruebas, lista de verificación y ajustes realizados (ACT 59 y 60). |
| `.env` | Variables de entorno con las credenciales de PostgreSQL. |

---

## 🧩 Módulos

| Módulo | Campos propios (además de los datos del ciudadano) |
| :--- | :--- |
| Novedades | Tipo de novedad, EPS, soporte radicado. |
| Afiliaciones | Régimen, EPS, tipo de afiliado, grupo Sisbén IV. |
| Movilidades | Régimen de origen, régimen de destino, EPS, motivo. |
| Portabilidades | Municipio de origen, municipio receptor, EPS, fechas de inicio/fin, motivo. |

Los campos propios se guardan en la columna `detalle` (JSONB) y se validan en el servidor según `estados.js`.

### Diagrama de estados (seguimiento)

```
Pendiente → En Trámite → Aprobado → Completado
     └──────────┴───────────┴──→ Rechazado → En Trámite (reapertura)
```

Cada cambio de estado queda registrado en `historial_estados` con usuario, fecha y observación. Las transiciones no permitidas son rechazadas por la API.

---

## 🔌 API REST

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| GET | `/api/status` | Estado del servidor y de PostgreSQL. |
| POST | `/api/auth/login` | Autenticación (Administrador / Coordinador). |
| GET | `/api/catalogos` | Tipos, estados, transiciones y campos por módulo. |
| GET | `/api/procesos` | Lista con filtros: `tipo`, `estado`, `search`, `desde`, `hasta`, `numeroDoc`. |
| GET | `/api/procesos/:id` | Un proceso con su historial y estados siguientes. |
| GET | `/api/procesos/:id/historial` | Historial de estados del proceso. |
| POST | `/api/procesos` | Registrar un proceso (incluye `detalle` del módulo). |
| PUT | `/api/procesos/:id` | Actualizar un proceso. |
| PATCH | `/api/procesos/:id/estado` | Cambiar el estado (`estado`, `observacion`, `usuario`). |
| DELETE | `/api/procesos/:id` | Eliminar un proceso (y su historial). |
| GET | `/api/seguimiento/resumen` | Conteo por estado, procesos abiertos y movimientos recientes. |
| POST | `/api/init-db` | Inicializar/migrar la base de datos manualmente. |

Ejemplo de consulta filtrada:

```
GET /api/procesos?tipo=Portabilidad&estado=En%20Trámite&desde=2026-10-01&search=pasto
```

---

## 🚀 Conexión a PostgreSQL

### Opción 1: PostgreSQL local
1. Crea la base de datos en pgAdmin o en la terminal:
   ```sql
   CREATE DATABASE aseguramiento_db;
   ```
2. Configura `.env`:
   ```env
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=tu_contraseña
   DB_NAME=aseguramiento_db
   DB_SSL=false
   ```

### Opción 2: En la nube (Neon.tech, Supabase, Render)
Pega la cadena de conexión en `.env`:
```env
DATABASE_URL=postgresql://usuario:contraseña@host/neondb?sslmode=require
```

En ambos casos las tablas se crean y migran automáticamente al iniciar el servidor. Si ya tenías la base de datos de la versión anterior, se agregan las columnas y la tabla nuevas sin perder registros.

---

## 🛠️ Comandos

```powershell
npm install        # instalar dependencias (una sola vez)
npm run init-db    # probar la conexión e inicializar tablas
npm start          # iniciar el servidor en http://localhost:3000
npm run dev        # modo desarrollo con recarga automática
npm test           # pruebas preliminares (requiere el servidor en marcha)
```

---

## 🛡️ Acceso y seguridad

| Perfil | Usuario |
| :--- | :--- |
| Administrador | `administrador` (o `admin`) |
| Coordinador | `coordinador` |

- Las contraseñas **no** están en el código: se guardan en la base de datos con hash (scrypt) y solo el servidor las valida.
- Si la base de datos está vacía, los usuarios iniciales se crean con las contraseñas definidas en `.env`:
  ```env
  ADMIN_PASSWORD=una_contraseña_segura
  COORD_PASSWORD=otra_contraseña_segura
  ```
  Si ya existen usuarios, esas variables no cambian sus contraseñas. Las contraseñas antiguas guardadas en texto plano se convierten a hash automáticamente.
- Toda la API (excepto `/api/status`, `/api/catalogos` e inicio/cierre de sesión) exige iniciar sesión. La sesión dura 8 horas; al reiniciar el servidor hay que volver a ingresar.
- Tras 5 intentos fallidos de inicio de sesión desde un mismo equipo, el acceso se bloquea 15 minutos.
- `POST /api/init-db` solo lo puede ejecutar el Administrador.
- Para `npm test` defina `TEST_ADMIN_PASSWORD` (o `ADMIN_PASSWORD`) con la contraseña del administrador. Las pruebas crean y eliminan registros: ejecútelas contra una base de datos de pruebas, no la de producción.
