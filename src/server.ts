import express from 'express';
import client from 'prom-client';
import { env, routes } from './config.ts';
import { allow } from './limiter.ts';
import { forward, breakers } from './proxy.ts';
import { findClient, createClient, log, stats } from './db.ts';

client.collectDefaultMetrics();
const requests = new client.Counter({ name: 'gateway_requests_total', help: 'Requests', labelNames: ['service', 'status'] });
const latency = new client.Histogram({ name: 'gateway_latency_seconds', help: 'Latency', labelNames: ['service'],
  buckets: [.005, .01, .025, .05, .1, .25, .5, 1, 2.5] });
new client.Gauge({ name: 'gateway_breaker_open', help: 'Breaker open', labelNames: ['upstream'],
  collect() { for (const [u, b] of breakers) this.set({ upstream: u }, b.state === 'closed' ? 0 : 1); } });

const app = express();
app.use(express.static('public'));
app.get('/health', (_q, res) => { res.json({ ok: true, gateway: env.id }); });
app.get('/metrics', async (_q, res) => { res.type(client.register.contentType).send(await client.register.metrics()); });

app.use('/admin', express.json(), (req, res, next) => {
  if (req.header('x-admin-key') !== env.adminKey) { res.status(401).json({ error: 'bad admin key' }); return; }
  next();
});
app.post('/admin/clients', async (req, res, next) => {
  try {
    const { name, algorithm = 'token_bucket', limit = 100, windowMs = 60000 } = req.body ?? {};
    if (!name || !['token_bucket', 'sliding_window'].includes(algorithm) ||
        ![limit, windowMs].every(n => Number.isInteger(n) && n > 0))
      { res.status(400).json({ error: 'invalid input' }); return; }
    res.status(201).json({ apiKey: await createClient(name, algorithm, limit, windowMs) });
  } catch (e) { next(e); }
});
app.get('/admin/stats', async (_q, res, next) => {
  try {
    res.json({ gateway: env.id, clients: await stats(),
      breakers: [...breakers].map(([url, b]) => ({ url, state: b.state })) });
  } catch (e) { next(e); }
});

app.use('/api/:service', express.raw({ type: '*/*', limit: '1mb' }), async (req, res, next) => {
  const start = performance.now();
  const service = req.params.service;
  try {
    if (!Object.hasOwn(routes, service)) { res.status(404).json({ error: 'unknown service' }); return; }
    const c = await findClient(req.header('x-api-key') ?? '');
    if (!c) { res.status(401).json({ error: 'invalid API key' }); return; }
    res.on('finish', () => {
      const ms = performance.now() - start;
      requests.inc({ service, status: res.statusCode });
      latency.observe({ service }, ms / 1000);
      log(c.id, service, res.statusCode, ms);
    });
    res.set('x-gateway', env.id);
    try {
      const r = await allow(c.id, c.algorithm, c.rate_limit, c.window_ms);
      res.set({ 'x-ratelimit-limit': String(c.rate_limit), 'x-ratelimit-remaining': String(r.remaining) });
      if (!r.ok) {
        res.set('retry-after', String(Math.ceil(r.retryMs / 1000))).status(429).json({ error: 'rate limited' });
        return;
      }
    } catch (e) {
      if (!env.failOpen) { res.status(503).json({ error: 'rate limiter unavailable' }); return; }
    }
    const out = await forward(service, req.method, req.url, req.header('content-type'), req.body);
    if (out.type) res.type(out.type);
    res.status(out.status).send(out.data);
  } catch (e) { next(e); }
});

app.use((e: Error, _q: express.Request, res: express.Response, _n: express.NextFunction) => {
  console.error(e.message);
  res.status((e as any).status ?? 500).json({ error: 'request failed' });
});
app.listen(env.port, () => console.log(`gateway ${env.id} on ${env.port}`));
