import { NextRequest, NextResponse } from 'next/server'
import { getRedis } from '@/lib/redis'
import { findTicket, getCurrentUser, isOperator, isTrustedOrigin, statuses, type Ticket } from '@/lib/support'

export const runtime = 'nodejs'
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
export async function PATCH(request: NextRequest, context: { params: Promise<{ ticketId: string }> }) {
  if (!isTrustedOrigin(request)) return fail('Источник запроса не разрешён', 403)
  const user = await getCurrentUser()
  if (!user) return fail('Требуется вход в аккаунт', 401)
  const { ticketId } = await context.params
  const ticket = await findTicket(ticketId)
  if (!ticket) return fail('Обращение не найдено', 404)
  let body: Record<string, unknown>
  try { body = await request.json() } catch { return fail('Некорректный запрос') }
  const updated: Ticket = { ...ticket, updatedAt: Date.now() }
  if (isOperator(user)) {
    if (body.action === 'claim') {
      if (ticket.status !== 'Ожидает оператора' && ticket.assignedTo !== user.username) return fail('Обращение уже назначено другому специалисту', 409)
      updated.assignedTo = user.username
      updated.status = 'В работе'
    } else if (body.action === 'status') {
      if (!statuses.includes(String(body.status))) return fail('Недопустимый статус')
      updated.status = String(body.status)
      if (updated.status === 'В работе' && !updated.assignedTo) updated.assignedTo = user.username
      if (updated.status === 'Закрыт') updated.assignedTo = ticket.assignedTo
    } else return fail('Недопустимое действие')
  } else {
    if (ticket.author !== user.username) return fail('Недостаточно прав', 403)
    if (body.action === 'close' && ticket.status !== 'Закрыт') {
      updated.status = 'Закрыт'
    } else if (body.action === 'rate' && ticket.status === 'Закрыт') {
    const rating = Number(body.rating)
    const feedback = typeof body.feedback === 'string' ? body.feedback.trim().slice(0, 1200) : ''
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail('Оценка должна быть от 1 до 5')
    updated.rating = rating
    updated.feedback = feedback
    } else return fail('Недостаточно прав', 403)
  }
  const redis = getRedis()
  await redis.set(`ticket:${ticketId}`, updated)
  await redis.zadd('tickets:all', { score: updated.updatedAt, member: ticketId })
  return NextResponse.json({ ticket: updated })
}
