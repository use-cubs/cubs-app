/** Small facts the site keeps across a restart (db/032_telegram_alerts.sql), one JSON value per key. */
import type { Pool, PoolClient } from "pg";

export async function readState<T>(pool: Pool, key: string): Promise<{ value: T; at: number } | null> {
  const r = await pool.query<{ value: T; updated_at: Date }>(`SELECT value, updated_at FROM site_state WHERE key = $1`, [key]);
  return r.rows[0] ? { value: r.rows[0].value, at: r.rows[0].updated_at.getTime() } : null;
}

export async function writeState(pool: Pool | PoolClient, key: string, value: unknown): Promise<void> {
  await pool.query(
    `INSERT INTO site_state (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
}
