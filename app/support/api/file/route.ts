import { NextRequest, NextResponse } from 'next/server'
import { get } from '@vercel/blob'
import { canAccessTicket, findTicket, getCurrentUser, getUserFilePrefix } from '@/lib/support'
import { getRedis } from '@/lib/redis'

export const runtime = 'nodejs'
export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Требуется вход в аккаунт' }, { status: 401 })
  const pathname = request.nextUrl.searchParams.get('pathname') || ''
  const match = pathname.match(/^users\/([a-f0-9]{64})\/tickets\/([a-f0-9-]{36})\/([a-zA-Z0-9._-]{1,120})$/i)
  if (!match) return new NextResponse('Файл не найден', { status: 404 })
  const ticket = await findTicket(match[2])
  if (!ticket || !(await canAccessTicket(user, ticket))) return new NextResponse('Файл не найден', { status: 404 })
  const author = await getRedis().get<{ id: string }>(`user:${ticket.author}`)
  if (!author?.id || !pathname.startsWith(getUserFilePrefix(author.id))) return new NextResponse('Файл не найден', { status: 404 })
  const file = await get(pathname, { access: 'private', ifNoneMatch: request.headers.get('if-none-match') ?? undefined })
  if (!file) return new NextResponse('Файл не найден', { status: 404 })
  if (file.statusCode === 304) return new NextResponse(null, { status: 304, headers: { ETag: file.blob.etag, 'Cache-Control': 'private, no-cache' } })
  const headers = new Headers({ 'Content-Type': file.blob.contentType, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", ETag: file.blob.etag, 'Cache-Control': 'private, no-cache', 'Content-Disposition': `attachment; filename="${match[3]}"` })
  return new NextResponse(file.stream, { headers })
}
