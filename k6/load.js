import http from 'k6/http';
import { check } from 'k6';
export const options = { vus: 50, duration: '30s' };
const base = __ENV.BASE_URL || 'http://localhost:8080';
export function setup() {
  const r = http.post(`${base}/admin/clients`,
    JSON.stringify({ name: 'load', limit: 1000000, windowMs: 1000 }),
    { headers: { 'x-admin-key': 'admin-secret', 'content-type': 'application/json' } });
  return { key: r.json('apiKey') };
}
export default function (d) {
  const r = http.get(`${base}/api/users`, { headers: { 'x-api-key': d.key } });
  check(r, { ok: x => x.status === 200 });
}
