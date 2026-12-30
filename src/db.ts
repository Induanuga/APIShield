import pg from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { env, routes } from './config.ts';

export const pool = new pg.Pool({ connectionString: env.db });
pool.on('error', e => console.error('postgres:', e.message));
const hash = (k: string) => createHash('sha256').update(k).digest('hex');

export type Client = { id: number; name: string; algorithm: string; rate_limit: number; window_ms: number };
const cache = new Map<string, { client: Client; expires: number }>();

export async function findClient(key: string): Promise<Client | undefined> {
  const h = hash(key);
  const hit = cache.get(h);
  if (hit && hit.expires > Date.now()) return hit.client;
  const { rows } = await pool.query('SELECT * FROM clients WHERE key_hash=$1', [h]);
  if (rows[0]) cache.set(h, { client: rows[0], expires: Date.now() + 10_000 });
  return rows[0];
}

export async function createClient(name: string, algorithm: string, limit: number, windowMs: number) {
  const key = 'sk_' + randomBytes(24).toString('hex');
  await pool.query('INSERT INTO clients(name,key_hash,algorithm,rate_limit,window_ms) VALUES($1,$2,$3,$4,$5)',
    [name, hash(key), algorithm, limit, windowMs]);
  return key;
}

// Logs are written in batches so requests never wait on Postgres.
let queue: [number, string, number, number][] = [];
export function log(clientId: number, service: string, status: number, ms: number) {
  if (queue.length < 50_000 && service in routes) queue.push([clientId, service, status, ms]);
}
setInterval(async () => {
  const batch = queue.splice(0, 5000);
  if (!batch.length) return;
  const cols = [0, 1, 2, 3].map(i => batch.map(r => r[i]));
  await pool.query(`INSERT INTO request_logs(client_id,service,status,latency_ms)
    SELECT * FROM unnest($1::int[],$2::text[],$3::int[],$4::real[])`, cols)
    .catch(e => console.error('log flush:', e.message));
}, 500);

export const stats = async () => (await pool.query(`
  SELECT c.name, c.algorithm, c.rate_limit, c.window_ms,
    count(l.*)::int AS total,
    count(l.*) FILTER (WHERE l.status=429)::int AS limited,
    count(l.*) FILTER (WHERE l.status>=500)::int AS errors,
    round(percentile_cont(0.95) WITHIN GROUP (ORDER BY l.latency_ms)::numeric,1) AS p95
  FROM clients c LEFT JOIN request_logs l
    ON l.client_id=c.id AND l.created_at > now() - interval '1 hour'
  GROUP BY c.id ORDER BY total DESC LIMIT 100`)).rows;
