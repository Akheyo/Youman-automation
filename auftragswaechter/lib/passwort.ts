/** Prüft einen Basic-Auth-Header. Der Benutzername ist egal, nur das Passwort zählt. */
export function passwortStimmt(header: string | null, erwartet: string): boolean {
  if (!erwartet || !header?.startsWith('Basic ')) return false;
  let klar: string;
  try {
    klar = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0)));
  } catch {
    return false;
  }
  const trenner = klar.indexOf(':');
  if (trenner < 0) return false;
  const a = new TextEncoder().encode(klar.slice(trenner + 1));
  const b = new TextEncoder().encode(erwartet);
  // Immer die volle Länge vergleichen, damit die Antwortzeit nichts verrät.
  let abweichung = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) abweichung |= (a[i] ?? 0) ^ b[i];
  return abweichung === 0;
}
