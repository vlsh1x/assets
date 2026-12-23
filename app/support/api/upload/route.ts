import { NextRequest, NextResponse } from 'next/server'
import { put } from '@vercel/blob'
import { getCurrentUser, getUserFilePrefix, findTicket, canAccessTicket, isTrustedOrigin } from '@/lib/support'
import { getRedis } from '@/lib/redis'

export const runtime = 'nodejs'
const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain', 'application/zip'])
export async function POST(request: NextRequest) {
  if (!isTrustedOrigin(request)) return NextResponse.json({ error: 'Источник запроса не разрешён' }, { status: 403 })
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Требуется вход в аккаунт' }, { status: 401 })
  const form = await request.formData()
  const file = form.get('file')
  const ticketId = form.get('ticketId')
  if (!(file instanceof File) || typeof ticketId !== 'string' || !/^[a-f0-9-]{36}$/i.test(ticketId) || !allowed.has(file.type) || file.size < 1 || file.size > 4 * 1024 * 1024) return NextResponse.json({ error: 'Допустимы изображения, PDF, TXT и ZIP размером до 4 МБ' }, { status: 400 })
  const ticket = await findTicket(ticketId)
  if (!ticket || !(await canAccessTicket(user, ticket))) return NextResponse.json({ error: 'Обращение не найдено' }, { status: 404 })
  const filename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100).replace(/^\.+/, '') || 'file'
  const author = await getRedis().get<{ id: string }>(`user:${ticket.author}`)
  if (!author?.id) return NextResponse.json({ error: 'Профиль владельца обращения не найден' }, { status: 404 })
  const blob = await put(`${getUserFilePrefix(author.id)}tickets/${ticketId}/${filename}`, file, { access: 'private', addRandomSuffix: true, allowOverwrite: false, contentType: file.type })
  return NextResponse.json({ pathname: blob.pathname, name: filename })
}
