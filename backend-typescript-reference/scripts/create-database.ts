import 'dotenv/config';
import pg from 'pg';

const raw = process.env.DATABASE_URL;
if (!raw) throw new Error('DATABASE_URL is required');
const url = new URL(raw);
const database = url.pathname.slice(1);
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(database)) throw new Error('Unsafe database name');
url.pathname = '/postgres';

const client = new pg.Client({ connectionString: url.toString() });
await client.connect();
const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
if (!exists.rowCount) {
  await client.query(`CREATE DATABASE "${database}"`);
  process.stdout.write(`Created database ${database}\n`);
} else {
  process.stdout.write(`Database ${database} already exists\n`);
}
await client.end();

