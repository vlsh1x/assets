import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { getRedis } from '@/lib/redis'
import { categories, getCurrentUser, isOperator, isTrustedOrigin, normalizeTicket, type Message, type Ticket } from '@/lib/support'

export const runtime = 'nodejs'
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return fail('Требуется вход в аккаунт', 401)
  const redis = getRedis()
  let tickets: Ticket[]
  if (isOperator(user)) {
    const ids = await redis.zrange('tickets:all', 0, 99, { rev: true }) as string[]
    tickets = (await Promise.all(ids.map((id) => redis.get<Ticket>(`ticket:${id}`)))).filter((ticket): ticket is Ticket => Boolean(ticket))
  } else {
    const ids = await redis.smembers(`user:${user.username}:tickets`) as string[]
    tickets = (await Promise.all(ids.map((id) => redis.get<Ticket>(`ticket:${id}`)))).filter((ticket): ticket is Ticket => Boolean(ticket))
  }
  tickets = tickets.map(normalizeTicket)
  const view = request.nextUrl.searchParams.get('view')
  if (isOperator(user) && view === 'queue') tickets = tickets.filter((ticket) => ticket.status === 'Ожидает оператора')
  else if (isOperator(user) && view === 'mine') tickets = tickets.filter((ticket) => ticket.assignedTo === user.username && ticket.status !== 'Закрыт')
  else if (isOperator(user) && view === 'closed') tickets = tickets.filter((ticket) => ticket.status === 'Закрыт')
  tickets.sort((a, b) => b.updatedAt - a.updatedAt)
  const withPreview = await Promise.all(tickets.map(async (ticket) => {
    const latest = await redis.lrange(`ticket:${ticket.id}:messages`, -1, -1) as (string | Message)[]
    const raw = latest[0]
    const message = typeof raw === 'string' ? JSON.parse(raw) as Message : raw
    return { ...ticket, preview: message?.text || (message?.attachmentName ? `Вложение: ${message.attachmentName}` : '') }
  }))
  return NextResponse.json({ tickets: withPreview, isOperator: isOperator(user) }, { headers: { 'Cache-Control': 'no-store' } })
}
export async function POST(request: NextRequest) {
  if (!isTrustedOrigin(request)) return fail('Источник запроса не разрешён', 403)
  const user = await getCurrentUser()
  if (!user) return fail('Требуется вход в аккаунт', 401)
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return fail('Некорректный запрос') }
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const category = typeof body.category === 'string' ? body.category : ''
  if (title.length < 2 || title.length > 120 || description.length < 10 || description.length > 6000 || !categories.includes(category)) return fail('Укажите сервис и опишите проблему (от 10 символов)')
  const now = Date.now()
  const id = randomUUID()
  const ticket: Ticket = { id, author: user.username, assignedTo: null, title, category, description, status: 'Бот', line: 1, rating: null, feedback: '', createdAt: now, updatedAt: now }
  const redis = getRedis()
  await redis.set(`ticket:${id}`, ticket)
  await redis.zadd('tickets:all', { score: now, member: id })
  await redis.sadd(`user:${user.username}:tickets`, id)
  const firstMessage: Message = { id: randomUUID(), sender: user.username, senderRole: 'Пользователь', text: description, timestamp: now }
  const problemActions: NonNullable<Message['actions']> = ['Ошибка / баг', 'Не запускается / не работает', 'Настройка / вопрос'].map((topic) => ({ action: 'problem-type', topic, label: topic }))
  const greeting: Message = { id: randomUUID(), sender: 'Помощник поддержки', senderRole: 'Бот', text: 'Шаг 1 из 2 · Какой у вас вопрос?', timestamp: now + 1, actions: [...problemActions, { action: 'request-operator', label: 'Позвать помощника сразу' }] }
  for (const message of [firstMessage, greeting]) {
    const serialized = JSON.stringify(message)
    await redis.rpush(`ticket:${id}:messages`, serialized)
    await redis.set(`ticket:${id}:message:${message.id}`, serialized, { ex: 604800 })
  }
  return NextResponse.json({ ticket }, { status: 201 })
}
