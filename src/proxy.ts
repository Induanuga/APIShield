import { Breaker } from './breaker.ts';
import { routes } from './config.ts';

export const breakers = new Map<string, Breaker>();
const cursor: Record<string, number> = {};
const getBreaker = (url: string) => {
  if (!breakers.has(url)) breakers.set(url, new Breaker());
  return breakers.get(url)!;
};

export async function forward(service: string, method: string, path: string,
                              contentType: string | undefined, body?: Buffer) {
  const targets = routes[service];
  // Only idempotent methods are retried, to avoid duplicate writes.
  const attempts = ['GET', 'HEAD', 'PUT', 'DELETE'].includes(method) ? 3 : 1;
  let tried = 0;
  for (let i = 0; i < targets.length * attempts && tried < attempts; i++) {
    cursor[service] = ((cursor[service] ?? -1) + 1) % targets.length;
    const base = targets[cursor[service]];
    const breaker = getBreaker(base);
    if (!breaker.tryAcquire()) continue;
    if (tried++) await new Promise(r => setTimeout(r, 50 * 2 ** tried));
    try {
      const res = await fetch(base + path, {
        method, signal: AbortSignal.timeout(2000),
        headers: contentType ? { 'content-type': contentType } : {},
        body: ['GET', 'HEAD'].includes(method) || !Buffer.isBuffer(body) ? undefined : new Uint8Array(body),
      });
      const data = Buffer.from(await res.arrayBuffer());
      if (res.status >= 500) {
        breaker.failure();
        if (tried < attempts) continue;
      } else breaker.success();
      return { status: res.status, type: res.headers.get('content-type'), data };
    } catch {
      breaker.failure();
    }
  }
  return { status: tried ? 502 : 503, type: 'application/json',
    data: Buffer.from(JSON.stringify({ error: tried ? 'upstream failed' : 'circuit open' })) };
}
