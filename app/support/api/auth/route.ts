import { NextRequest, NextResponse } from 'next/server'
import { createHash, randomUUID } from 'node:crypto'
import { getRedis } from '@/lib/redis'
import { createSession, hashPassword, safeUsername, setSessionCookie, verifyPassword, type Role, type User, isTrustedOrigin } from '@/lib/support'

export const runtime = 'nodejs'
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
export async function POST(request: NextRequest) {
  if (!isTrustedOrigin(request)) return fail('Источник запроса не разрешён', 403)
  let body: { action?: string; username?: unknown; password?: unknown }
  try { body = await request.json() } catch { return fail('Некорректный запрос') }
  const username = safeUsername(body.username)
  const password = typeof body.password === 'string' ? body.password : ''
  if (!username || password.length < 10 || password.length > 128) return fail('Имя должно содержать 3–24 символа, пароль — не менее 10 символов')
  const redis = getRedis()
  const userKey = `user:${username}`
  const ip = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const attemptKey = `auth:attempts:${createHash('sha256').update(ip).digest('hex')}`
  const attempts = await redis.incr(attemptKey)
  if (attempts === 1) await redis.expire(attemptKey, 900)
  if (attempts > 30) return fail('Слишком много попыток. Повторите позже.', 429)

  if (body.action === 'register') {
    const { salt, passwordHash } = await hashPassword(password)
    const configuredAdmins = (process.env.ADMIN_USERS || '').split(',').map((name) => name.trim().toLowerCase()).filter(Boolean)
    const role: Role = configuredAdmins.includes(username) ? 'admin' : 'user'
    const user: User & { passwordHash: string; salt: string; createdAt: number } = { id: randomUUID(), username, role, passwordHash, salt, createdAt: Date.now() }
    const created = await redis.set(userKey, user, { nx: true })
    if (!created) return fail('Это имя пользователя уже занято', 409)
    await redis.del(attemptKey)
    await redis.sadd('users:all', username)
    const token = await createSession({ id: user.id, username, role })
    const response = NextResponse.json({ user: { id: user.id, username, role } }, { status: 201 })
    response.cookies.set('lyrame_session', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 604800 })
    return response
  }

  if (body.action === 'login') {
    const stored = await redis.get<{ id: string; username: string; role: Role; passwordHash: string; salt: string }>(userKey)
    if (!stored || !(await verifyPassword(password, stored.salt, stored.passwordHash))) return fail('Неверное имя пользователя или пароль', 401)
    await redis.del(attemptKey)
    const token = await createSession({ id: stored.id, username, role: stored.role })
    const response = NextResponse.json({ user: { id: stored.id, username, role: stored.role } })
    response.cookies.set('lyrame_session', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 604800 })
    return response
  }
  return fail('Неизвестное действие')
}
export async function GET() {
  const { getCurrentUser } = await import('@/lib/support')
  const user = await getCurrentUser()
  return NextResponse.json({ user })
}
export async function DELETE(request: NextRequest) {
  if (!isTrustedOrigin(request)) return fail('Источник запроса не разрешён', 403)
  const { clearSessionCookie } = await import('@/lib/support')
  await clearSessionCookie()
  return NextResponse.json({ ok: true })
}
