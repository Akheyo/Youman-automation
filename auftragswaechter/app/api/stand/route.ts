import { holeStand } from '@/lib/dienst';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  const a = await holeStand();
  return Response.json(a, { status: 'fehler' in a ? 502 : 200, headers: { 'Cache-Control': 'no-store' } });
}
