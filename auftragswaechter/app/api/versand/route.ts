import { NextResponse } from 'next/server';
import { PlentyFehler } from '@/lib/plenty/client';
import { versandDaten } from '@/lib/versand/abruf';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    return NextResponse.json({ ...(await versandDaten()), version: process.env.VERCEL_GIT_COMMIT_SHA ?? '' }, { headers });
  } catch (e) {
    if (!(e instanceof PlentyFehler)) console.error(e);
    const fehler = e instanceof PlentyFehler ? e.message : 'Unerwarteter Fehler im Server';
    return NextResponse.json({ fehler }, { status: 502, headers });
  }
}
