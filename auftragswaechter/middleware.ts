import { NextResponse, type NextRequest } from 'next/server';
import { passwortStimmt } from '@/lib/passwort';

export function middleware(request: NextRequest) {
  const erwartet = process.env.DASHBOARD_PASSWORT ?? '';
  // Ohne gesetztes Passwort bleibt die Seite zu, statt offen im Netz zu stehen.
  if (!erwartet) return new NextResponse('DASHBOARD_PASSWORT ist nicht gesetzt.', { status: 503 });
  if (passwortStimmt(request.headers.get('authorization'), erwartet)) return NextResponse.next();
  return new NextResponse('Passwort erforderlich', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Auftragswaechter", charset="UTF-8"' },
  });
}

export const config = { matcher: ['/((?!_next/static|favicon.ico).*)'] };
