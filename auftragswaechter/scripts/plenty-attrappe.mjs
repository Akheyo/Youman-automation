// Nachgebautes Plenty mit erfundenen Aufträgen, nur zum Ausprobieren ohne echtes System.
// Start: npm run plenty-attrappe, dann PLENTY_BASE_URL=http://localhost:4010
import { createServer } from 'node:http';

const MANDANTEN = [14443, 14616, 15933, 24971, 99999];
const STATUS = [3, 3.2, 3.3, 3.4, 4, 5, 5.1, 5.5, 5.6, 5.7, 5.8, 5.9, 6, 6.2, 6.3, 6.5, 7, 7.1];
const auftraege = Array.from({ length: 620 }, (_, i) => ({
  id: 1000 + i,
  typeId: i % 97 === 0 ? 7 : 1,
  statusId: STATUS[(i * 7) % STATUS.length],
  plentyId: MANDANTEN[i % 50 === 0 ? 4 : i % 4],
}));
// Erfundener Versand: 6 Wochen Warenausgänge an Werktagen und offene Aufträge für den Bildschirm.
const TAG = 86_400_000;
const versendet = [];
for (let t = 42; t >= 0; t--) {
  const tag = new Date(Date.now() - t * TAG);
  if ([0, 6].includes(tag.getDay())) continue;
  const n = 14 + ((t * 5) % 9);
  for (let i = 0; i < n; i++) {
    const wa = new Date(tag).setHours(7, 30 + Math.round((i * 510) / n) + (t % 7), 0, 0);
    if (wa <= Date.now()) versendet.push({ id: 5000 + versendet.length, typeId: 1, statusId: 7, plentyId: 14616, wa });
  }
}
const OFFEN = { 5.5: 5, 5.6: 25, 5.8: 15, 5.9: 1, 6: 10, 6.2: 2 };
const versandOffen = Object.entries(OFFEN)
  .flatMap(([status, n]) => Array.from({ length: n }, () => Number(status)))
  .map((statusId, i) => ({ id: 84000 + i, typeId: 1, statusId, plentyId: i % 5 ? 14616 : 14443 }));
const HERKUNFT = [2.06, 0, 1, 14, 4.01, 102.01];
const mitFeldern = ({ wa, ...a }) => ({
  ...a,
  referrerId: HERKUNFT[a.id % 6],
  properties: [{ typeId: 2, value: a.statusId === 5.6 ? (a.id % 3 ? '7' : '8') : '6' }, { typeId: 4, value: 'fullyPaid' }],
  dates: [
    { typeId: 3, date: new Date((wa ?? Date.now()) - ((a.id * 3) % 11) * TAG * (wa ? 0.3 : 0.4)).toISOString() },
    ...(wa ? [{ typeId: 5, date: new Date(wa).toISOString() }] : []),
  ],
});
let drosseln = true;

createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const q = u.searchParams;
  const sende = (code, body, kopf = {}) => {
    res.writeHead(code, { 'Content-Type': 'application/json', ...kopf });
    res.end(JSON.stringify(body));
  };
  const seite = (liste, extra = (x) => x) => {
    const n = Number(q.get('itemsPerPage') ?? 50);
    const p = Number(q.get('page') ?? 1);
    sende(200, {
      page: p,
      totalsCount: liste.length,
      isLastPage: p * n >= liste.length,
      itemsPerPage: n,
      entries: liste.slice((p - 1) * n, p * n).map(extra),
    });
  };
  if (u.pathname === '/rest/login' && req.method === 'POST') return sende(200, { access_token: 'attrappe', expires_in: 86400 });
  if (req.method !== 'GET') return sende(405, {});
  if (drosseln) {
    drosseln = false; // Der erste Abruf läuft absichtlich ins Limit.
    return sende(429, {}, { 'Retry-After': '1' });
  }
  if (u.pathname === '/rest/orders/search') {
    const s = q.get('statusId');
    const [von, bis] = s.startsWith('between:') ? s.slice(8).split(',').map(Number) : [Number(s), Number(s)];
    const liste = auftraege.filter((a) => a.typeId === Number(q.get('orderTypeId')) && a.statusId >= von && a.statusId <= bis);
    return seite(liste, (a) =>
      q.get('lazyLoaded') === 'false'
        ? { ...a, amounts: [{ invoiceTotal: 10 }], properties: [{ typeId: 2, value: '6' }, { typeId: 4, value: 'fullyPaid' }], dates: a.id % 3 ? [] : [{ typeId: 8, date: '2026-01-01' }] }
        : a,
    );
  }
  if (u.pathname === '/rest/orders' && q.has('outgoingItemsBookedAtFrom')) {
    const von = Date.parse(q.get('outgoingItemsBookedAtFrom'));
    const bis = Date.parse(q.get('outgoingItemsBookedAtTo') ?? '2999-01-01');
    return seite(versendet.filter((a) => a.wa >= von && a.wa <= bis), mitFeldern);
  }
  if (u.pathname === '/rest/orders/referrers') return sende(200, [{ id: 14, backendName: 'Maschinensucher' }]);
  if (u.pathname === '/rest/orders/shipping/presets') return sende(200, [{ id: 6, backendName: 'Beispiel-Paket' }, { id: 7, backendName: 'Beispiel-Spedition' }, { id: 8, backendName: 'Selbstabholung' }]);
  if (u.pathname === '/rest/orders' && q.get('statusFrom') === '5.5')
    return seite(versandOffen.filter((a) => a.statusId <= Number(q.get('statusTo'))), mitFeldern);
  if (u.pathname === '/rest/orders')
    return seite(auftraege.filter((a) => a.typeId === Number(q.get('orderType')) && a.statusId >= Number(q.get('statusFrom')) && a.statusId <= Number(q.get('statusTo'))));
  if (u.pathname === '/rest/orders/statuses') return seite(STATUS.map((s) => ({ statusId: s, names: { de: `Beispielstatus ${s}` } })));
  const h = u.pathname.match(/^\/rest\/orders\/(\d+)\/status-history$/);
  if (h) return sende(200, [{ statusId: auftraege.find((a) => a.id === Number(h[1])).statusId, createdAt: '2026-01-02T08:00:00+01:00' }]);
  if (u.pathname === '/rest/stockmanagement/stock') return sende(403, {});
  sende(404, {});
}).listen(4010, () => console.log('Plenty-Attrappe auf http://localhost:4010'));
