import { NextResponse } from 'next/server'

export async function GET() {
  return NextResponse.json({ assets: [] }, { headers: { 'Cache-Control': 'public, max-age=60' } })
}
