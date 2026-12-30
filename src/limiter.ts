import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { env } from './config.ts';

export const redis = new Redis(env.redis, { maxRetriesPerRequest: 1, commandTimeout: 500 });
redis.on('error', e => console.error('redis:', e.message));

// Lua runs atomically in Redis, so gateway instances cannot race each other.
const tokenBucket = `
local cap, win = tonumber(ARGV[1]), tonumber(ARGV[2])
local t = redis.call('TIME')
local now = t[1]*1000 + math.floor(t[2]/1000)
local s = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(s[1]) or cap
local ts = tonumber(s[2]) or now
tokens = math.min(cap, tokens + (now-ts)*cap/win)
local ok = 0
if tokens >= 1 then tokens = tokens-1; ok = 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], win)
local retry = 0
if ok == 0 then retry = math.ceil((1-tokens)*win/cap) end
return {ok, math.floor(tokens), retry}`;

const slidingWindow = `
local cap, win = tonumber(ARGV[1]), tonumber(ARGV[2])
local t = redis.call('TIME')
local now = t[1]*1000 + math.floor(t[2]/1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now-win)
local n = redis.call('ZCARD', KEYS[1])
if n < cap then
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], win)
  return {1, cap-n-1, 0}
end
local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
return {0, 0, math.max(1, tonumber(first[2])+win-now)}`;

export async function allow(id: number, algo: string, limit: number, windowMs: number) {
  const script = algo === 'sliding_window' ? slidingWindow : tokenBucket;
  const [ok, remaining, retryMs] = await redis.eval(
    script, 1, `rl:${algo}:${id}`, limit, windowMs, randomUUID()) as number[];
  return { ok: ok === 1, remaining, retryMs };
}
