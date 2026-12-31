import { konfig } from '@/lib/konfig';
import Dashboard from './Dashboard';

export default function Seite() {
  return (
    <Dashboard
      regeln={konfig.regeln.filter((r) => r.aktiv).map(({ id, titel, stufe, zustaendig }) => ({ id, titel, stufe, zustaendig }))}
      personen={konfig.zustaendige.map((z) => z.name)}
      intervall={konfig.abruf.intervallSekunden}
      ausfallNach={konfig.abruf.alsAusfallNachSekunden}
    />
  );
}
