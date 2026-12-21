require('dotenv').config();
const { Pool } = require('pg');
const p = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
});
p.query("ALTER USER postgres WITH PASSWORD '123456'")
  .then(() => console.log('OK: Da dong bo mat khau 123456'))
  .catch(e => console.error('LOI:', e.message))
  .finally(() => p.end());
