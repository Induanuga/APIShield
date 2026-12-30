export const env = {
  port: Number(process.env.PORT ?? 8000),
  redis: process.env.REDIS_URL ?? 'redis://localhost:6379',
  db: process.env.DATABASE_URL ?? 'postgres://shield:shield@localhost:5432/shield',
  adminKey: process.env.ADMIN_KEY ?? 'admin-secret',
  failOpen: process.env.FAIL_OPEN === 'true',
  id: process.env.GATEWAY_ID ?? 'local',
};
export const routes: Record<string, string[]> = {
  users: (process.env.USERS_URLS ?? 'http://localhost:9001').split(','),
  orders: (process.env.ORDERS_URLS ?? 'http://localhost:9002').split(','),
};
