import type { Punkt, Tempo } from '@/lib/versand/berechnung';
import s from './versand.module.css';

const B = 1500;
const H = 520;
const RAND = { links: 62, rechts: 130, oben: 24, unten: 46 };
const uhr = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

/** Glatte Achsenschritte: 1, 2, 5, 10, 20, 50 ... mit höchstens fünf Linien. */
function schritt(max: number): number {
  for (let zehner = 1; ; zehner *= 10) for (const f of [1, 2, 5]) if (max / (f * zehner) <= 5) return f * zehner;
}

export function Tempokurve({ tempo, gut }: { tempo: Tempo; gut: boolean }) {
  const { heute, ueblich } = tempo;
  const von = 450;
  const bis = 960;
  const sch = schritt(Math.max(4, ...heute.map((p) => p.wert), ...ueblich.map((p) => p.wert)));
  const max = Math.ceil(Math.max(4, ...heute.map((p) => p.wert), ...ueblich.map((p) => p.wert)) / sch) * sch;
  const x = (m: number) => RAND.links + ((m - von) / (bis - von)) * (B - RAND.links - RAND.rechts);
  const y = (w: number) => H - RAND.unten - (w / max) * (H - RAND.oben - RAND.unten);
  const pfad = (l: Punkt[]) => l.map((p, i) => `${i ? 'L' : 'M'}${x(p.minute).toFixed(1)},${y(p.wert).toFixed(1)}`).join('');
  const letzterHeute = heute[heute.length - 1];
  const letzterUeblich = ueblich[ueblich.length - 1];
  const yU = letzterUeblich ? y(letzterUeblich.wert) : 0;
  // Enden beide Linien rechts dicht beieinander, rücken die Beschriftungen auseinander.
  let yH = letzterHeute ? y(letzterHeute.wert) : 0;
  const amRand = letzterHeute && letzterHeute.minute > bis - 90;
  if (letzterUeblich && amRand && Math.abs(yH - yU) < 34) yH = yU + (yH <= yU ? -34 : 34);
  const farbe = gut ? 'var(--gruen)' : 'var(--rot)';
  return (
    <svg className={s.kurve} viewBox={`0 0 ${B} ${H}`} role="img" aria-label="Verschickte Pakete heute im Vergleich zum üblichen Tag">
      {Array.from({ length: max / sch + 1 }, (_, i) => i * sch).map((w) => (
        <g key={w}>
          <line x1={RAND.links} x2={B - RAND.rechts} y1={y(w)} y2={y(w)} stroke="#dbe1ea" strokeWidth="1.5" />
          <text x={RAND.links - 14} y={y(w) + 9} textAnchor="end">{w}</text>
        </g>
      ))}
      {[450, 540, 660, 780, 900, 960].map((m) => (
        <text key={m} x={x(m)} y={H - 8} textAnchor="middle">{uhr(m)}</text>
      ))}
      <path d={pfad(ueblich)} fill="none" stroke="#64748b" strokeWidth="5" strokeDasharray="14 10" />
      <path d={pfad(heute)} fill="none" stroke={farbe} strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
      {letzterUeblich && <text className={s.name} x={x(bis) + 16} y={yU + 9}>Üblich</text>}
      {letzterHeute && (
        <>
          <circle cx={x(letzterHeute.minute)} cy={y(letzterHeute.wert)} r="12" fill={farbe} stroke="#fff" strokeWidth="4" />
          <text className={s.name} x={x(letzterHeute.minute) + 20} y={(amRand ? yH : yH + 30) + 9}>Heute</text>
        </>
      )}
    </svg>
  );
}
