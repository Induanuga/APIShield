# APIShield
Distributed API gateway: API key auth, token bucket and sliding window rate limiting (Redis + Lua),
round-robin load balancing, retries, circuit breakers, usage analytics, Prometheus and Grafana.

## Architecture
```mermaid
flowchart LR
  C[Client] --> N[Nginx] --> G[Gateway x2]
  G --> R[(Redis: limits)]
  G --> P[(Postgres: keys, logs)]
  G --> S[users x2, orders]
  M[Prometheus] --> G
  F[Grafana] --> M
```

## Run
    docker compose up -d --build
Dashboard http://localhost:8080 (admin key `admin-secret`), Grafana http://localhost:3000 (admin/admin).

## Design decisions
- Lua scripts make each limit check atomic across instances.
- Token bucket allows bursts in O(1) memory. Sliding window log is exact but costs O(limit) memory.
- Redis failure: requests are rejected (set FAIL_OPEN=true to allow them).
- Breaker state is per gateway instance, a tradeoff that avoids an extra Redis round trip.

## Limitations
Demo credentials, no TLS, and request logs have no retention policy.

## Benchmarks
Local run (all containers and k6 on one laptop), token bucket, 50 VUs, 30 s:
664 req/s, P95 157.9 ms, 20,039 requests, 0 failures.
