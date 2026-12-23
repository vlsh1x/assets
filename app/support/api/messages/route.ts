import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { getRedis } from '@/lib/redis'
import { canAccessTicket, findTicket, getCurrentUser, isOperator, isTrustedOrigin, type Message, type Ticket } from '@/lib/support'

export const runtime = 'nodejs'
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
const problemTypes = ['Ошибка / баг', 'Не запускается / не работает', 'Настройка / вопрос']
const devices = ['ПК (Windows / macOS)', 'Телефон (Android / iOS)', 'Браузер']
async function readMessages(ticketId: string, after?: string | null): Promise<Message[]> {
  const redis = getRedis()
  const listKey = `ticket:${ticketId}:messages`
  let start: number | null = null
  if (after) {
    const serialized = await redis.get<string>(`ticket:${ticketId}:message:${after}`)
    if (serialized) {
      const position = await redis.lpos(listKey, serialized)
      if (position !== null) start = Number(position) + 1
    }
  }
  const raw = start === null ? await redis.lrange(listKey, -500, -1) : await redis.lrange(listKey, start, -1)
  return raw.map((item) => typeof item === 'string' ? JSON.parse(item) as Message : item as Message)
}
async function appendMessage(ticket: Ticket, message: Message, patch: Partial<Ticket> = {}) {
  const redis = getRedis()
  const serialized = JSON.stringify(message)
  await redis.rpush(`ticket:${ticket.id}:messages`, serialized)
  await redis.set(`ticket:${ticket.id}:message:${message.id}`, serialized, { ex: 604800 })
  await redis.ltrim(`ticket:${ticket.id}:messages`, -500, -1)
  const updated = { ...ticket, ...patch, updatedAt: message.timestamp }
  await redis.set(`ticket:${ticket.id}`, updated)
  await redis.zadd('tickets:all', { score: updated.updatedAt, member: ticket.id })
  return updated
}
function botMessage(text: string, actions?: Message['actions']): Message {
  return { id: randomUUID(), sender: 'Помощник поддержки', senderRole: 'Бот', text, actions, timestamp: Date.now() }
}
export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return fail('Требуется вход в аккаунт', 401)
  const ticketId = request.nextUrl.searchParams.get('ticketId') || ''
  const ticket = await findTicket(ticketId)
  if (!ticket || !(await canAccessTicket(user, ticket))) return fail('Обращение не найдено', 404)
  const after = request.nextUrl.searchParams.get('after')
  const messages = await readMessages(ticketId, after)
  return NextResponse.json({ messages, ticket }, { headers: { 'Cache-Control': 'no-store' } })
}
export async function POST(request: NextRequest) {
  if (!isTrustedOrigin(request)) return fail('Источник запроса не разрешён', 403)
  const user = await getCurrentUser()
  if (!user) return fail('Требуется вход в аккаунт', 401)
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return fail('Некорректный запрос') }
  const ticketId = typeof body.ticketId === 'string' ? body.ticketId : ''
  const ticket = await findTicket(ticketId)
  if (!ticket || !(await canAccessTicket(user, ticket))) return fail('Обращение не найдено', 404)
  if (ticket.status === 'Закрыт') return fail('Закрытое обращение нельзя дополнять', 409)

  if (body.action === 'problem-type') {
    if (isOperator(user) || ticket.author !== user.username) return fail('Недостаточно прав', 403)
    if (ticket.status !== 'Бот' || ticket.problemType) return fail('Шаг выбора проблемы уже завершён', 409)
    const problemType = typeof body.topic === 'string' ? body.topic : ''
    if (!problemTypes.includes(problemType)) return fail('Выберите тип проблемы из списка')
    const reply = botMessage('Шаг 2 из 2 · На каком устройстве возникла проблема?', devices.map((device) => ({ action: 'device' as const, device, label: device })))
    const updated = await appendMessage(ticket, reply, { problemType })
    return NextResponse.json({ message: reply, ticket: updated }, { status: 201 })
  }
  if (body.action === 'device') {
    if (isOperator(user) || ticket.author !== user.username) return fail('Недостаточно прав', 403)
    if (ticket.status !== 'Бот' || !ticket.problemType || ticket.device) return fail('Сначала выберите тип проблемы', 409)
    const device = typeof body.device === 'string' ? body.device : ''
    if (!devices.includes(device)) return fail('Выберите устройство из списка')
    const reply = botMessage('Спасибо, теперь прикрепите скриншот скрепкой, если он поможет. Когда будете готовы, нажмите «Позвать помощника».', [{ action: 'request-operator', label: 'Позвать помощника' }])
    const updated = await appendMessage(ticket, reply, { device })
    return NextResponse.json({ message: reply, ticket: updated }, { status: 201 })
  }
  if (body.action === 'request-operator') {
    if (isOperator(user) || ticket.author !== user.username) return fail('Недостаточно прав', 403)
    if (ticket.status !== 'Бот' && ticket.status !== 'Ожидает оператора') return fail('К обращению уже подключён специалист', 409)
    if (ticket.status === 'Ожидает оператора') return fail('Специалист уже получил это обращение', 409)
    const reply = botMessage('Хорошо, передал обращение помощникам. Вы в очереди — специалист подключится к чату.')
    const updated = await appendMessage(ticket, reply, { status: 'Ожидает оператора', assignedTo: null })
    return NextResponse.json({ message: reply, ticket: updated }, { status: 201 })
  }

  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const attachmentPath = typeof body.attachmentPath === 'string' ? body.attachmentPath : undefined
  const attachmentName = typeof body.attachmentName === 'string' ? body.attachmentName.slice(0, 120) : undefined
  if (!text && !attachmentPath) return fail('Введите сообщение или прикрепите файл')
  if (text.length > 6000) return fail('Сообщение слишком длинное')
  if (isOperator(user) && ticket.assignedTo !== user.username) return fail('Сначала подключитесь к обращению', 403)
  if (attachmentPath) {
    const { getUserFilePrefix } = await import('@/lib/support')
    const author = await getRedis().get<{ id: string }>(`user:${ticket.author}`)
    const ownerPrefix = author?.id ? getUserFilePrefix(author.id) : ''
    if (!ownerPrefix || !attachmentPath.startsWith(`${ownerPrefix}tickets/${ticketId}/`)) return fail('Вложение недоступно', 403)
  }
  const senderRole = user.role === 'admin' ? 'Администратор' : isOperator(user) ? 'Специалист поддержки' : 'Пользователь'
  const message: Message = { id: randomUUID(), sender: user.username, senderRole, text, attachmentPath, attachmentName, timestamp: Date.now() }
  await appendMessage(ticket, message)
  return NextResponse.json({ message }, { status: 201 })
}
