// Needs the Docker stack running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const base = process.env.BASE_URL ?? 'http://localhost:8080';

for (const algorithm of ['token_bucket', 'sliding_window']) {
  test(`${algorithm} holds its limit across two gateways`, { skip: !process.env.INTEGRATION }, async () => {
    const made = await fetch(`${base}/admin/clients`, { method: 'POST',
      headers: { 'x-admin-key': 'admin-secret', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'test', algorithm, limit: 20, windowMs: 3_600_000 }) });
    const { apiKey } = await made.json() as { apiKey: string };
    const codes = await Promise.all(Array.from({ length: 50 }, () =>
      fetch(`${base}/api/users`, { headers: { 'x-api-key': apiKey } }).then(r => r.status)));
    console.log(codes.join()); assert.equal(codes.filter(c => c === 200).length, 20);
    assert.equal(codes.filter(c => c === 429).length, 30);
  });
}
