import 'server-only'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { cookies } from 'next/headers'
import { getRedis, SESSION_TTL } from '@/lib/redis'

const scryptAsync = promisify(scrypt)
export type Role = 'user' | 'operator' | 'admin'
export type User = { id: string; username: string; role: Role }
export type Ticket = { id: string; author: string; assignedTo: string | null; title: string; category: string; description: string; problemType?: string; device?: string; status: string; line: 1 | 2; rating: number | null; feedback: string; createdAt: number; updatedAt: number }
export type Message = { id: string; sender: string; senderRole: string; text: string; attachmentPath?: string; attachmentName?: string; timestamp: number; actions?: { action: 'problem-type' | 'device' | 'request-operator'; label: string; topic?: string; device?: string }[] }

export function safeUsername(value: unknown) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{3,24}$/.test(value) ? value.toLowerCase() : null
}
export function isOperator(user: User) { return user.role === 'operator' || user.role === 'admin' }
export function isTrustedOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return false
  const allowed = new Set<string>(['http://localhost:3000', 'http://127.0.0.1:3000', 'https://lyrame.is-a.dev', 'https://lyrame.vercel.app', 'https://lyrame-support-portal-build-1b0ee03697be414a.v0.build'])
  for (const candidate of [process.env.APP_URL, process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined]) {
    if (candidate) { try { allowed.add(new URL(candidate).origin) } catch {} }
  }
  return allowed.has(origin)
}
export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get('lyrame_session')?.value
  if (!token) return null
  try {
    const session = await getRedis().get<User>(`session:${token}`)
    if (!session || !session.id || !session.username) return null
    return session
  } catch { return null }
}
export async function createSession(user: User) {
  const token = randomBytes(32).toString('base64url')
  await getRedis().set(`session:${token}`, user, { ex: SESSION_TTL })
  return token
}
export async function setSessionCookie(token: string) {
  (await cookies()).set('lyrame_session', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: SESSION_TTL })
}
export async function clearSessionCookie() {
  const jar = await cookies()
  const token = jar.get('lyrame_session')?.value
  if (token) await getRedis().del(`session:${token}`)
  jar.set('lyrame_session', '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 })
}
export async function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  const derived = await scryptAsync(password, salt, 64) as Buffer
  return { salt, passwordHash: derived.toString('hex') }
}
export async function verifyPassword(password: string, salt: string, hash: string) {
  const actual = await hashPassword(password, salt)
  return safeCompare(actual.passwordHash, hash)
}
function safeCompare(a: string, b: string) {
  const left = Buffer.from(a, 'hex')
  const right = Buffer.from(b, 'hex')
  return left.length === right.length && timingSafeEqual(left, right)
}
export function getUserFilePrefix(userId: string) { return `users/${createHash('sha256').update(userId).digest('hex')}/` }
export function normalizeTicket(ticket: Ticket): Ticket {
  const statusMap: Record<string, string> = { 'Открыт': 'Ожидает оператора', 'Передан на 2-ю линию': 'В работе', 'Решён / Закрыт': 'Закрыт' }
  const status = statusMap[ticket.status]
  return status ? { ...ticket, status } : ticket
}
export async function findTicket(ticketId: string) {
  const ticket = await getRedis().get<Ticket>(`ticket:${ticketId}`)
  return ticket ? normalizeTicket(ticket) : null
}
export async function canAccessTicket(user: User, ticket: Ticket) { return isOperator(user) || ticket.author === user.username }
export const categories = ['Браузер / ПК', 'Игры', 'Сайты и соцсети', 'Другой сервис']
export const statuses = ['Бот', 'Ожидает оператора', 'В работе', 'Закрыт']
