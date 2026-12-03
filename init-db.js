/**
 * Script de inicialización manual y diagnóstico de PostgreSQL
 * Ejecutar con: npm run init-db
 */
require('dotenv').config();
const { probarConexion, inicializarTablas, pool } = require('./db');

async function main() {
  console.log('\n🔍 Probando conexión a PostgreSQL con las variables de entorno actuales...');
  
  if (process.env.DATABASE_URL) {
    console.log('📌 Usando DATABASE_URL:', process.env.DATABASE_URL.replace(/:[^:@]+@/, ':****@'));
  } else {
    console.log(`📌 Host: ${process.env.DB_HOST || 'localhost'}`);
    console.log(`📌 Puerto: ${process.env.DB_PORT || 5432}`);
    console.log(`📌 Usuario: ${process.env.DB_USER || 'postgres'}`);
    console.log(`📌 Base de Datos: ${process.env.DB_NAME || 'aseguramiento_db'}`);
  }

  const res = await probarConexion();

  if (!res.ok) {
    console.error('\n❌ No se pudo conectar a PostgreSQL.');
    console.error(`Motivo: ${res.error}`);
    console.error(`Código de error: ${res.code || 'N/A'}`);
    console.log('\n💡 Sugerencias:');
    console.log('1. Si usas PostgreSQL local, asegúrate de que el servicio esté iniciado y que la base de datos exista:');
    console.log('   CREATE DATABASE aseguramiento_db;');
    console.log('2. Verifica usuario y contraseña en el archivo .env.');
    console.log('3. Si prefieres no instalar nada en tu PC, puedes crear una base de datos gratuita en 1 minuto en https://neon.tech o https://supabase.com y copiar la DATABASE_URL en el archivo .env.\n');
    process.exit(1);
  }

  console.log('\n✅ ¡Conexión exitosa a PostgreSQL!');
  console.log(`📦 Base de Datos: ${res.database}`);
  console.log(`⏱️ Hora en Servidor DB: ${res.timestamp}`);
  console.log(`ℹ️ Versión: ${res.version.split(' on ')[0]}`);

  console.log('\n⚙️ Verificando y creando tablas e índices si no existen...');
  try {
    await inicializarTablas();
    console.log('✨ ¡Base de datos completamente lista y sincronizada con el sistema!\n');
  } catch (e) {
    console.error('❌ Error al inicializar tablas:', e.message);
  } finally {
    await pool.end();
  }
}

main();
