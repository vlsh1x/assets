import { Redis } from '@upstash/redis'

let client: Redis | undefined

export function getRedis() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) throw new Error('Redis is not configured')
  client ??= new Redis({ url, token })
  return client
}

export const SESSION_TTL = 60 * 60 * 24 * 7
