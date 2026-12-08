import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { databaseUrl } from '../config/environment';

async function migrate(): Promise<void> {
  const sql = await readFile(resolve(__dirname, '../../db/001_create_bets.sql'), 'utf8');
  const pool = new Pool({ connectionString: databaseUrl(), connectionTimeoutMillis: 5000 });
  try {
    await pool.query(sql);
    console.log('Tournament schema is ready');
  } finally {
    await pool.end();
  }
}

migrate().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
