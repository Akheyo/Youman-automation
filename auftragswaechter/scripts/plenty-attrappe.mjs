// Nachgebautes Plenty mit erfundenen Aufträgen, nur zum Ausprobieren ohne echtes System.
// Start: npm run plenty-attrappe, dann PLENTY_BASE_URL=http://localhost:4010
// LEER=1 liefert keine Auffälligkeiten, ALT=1 lässt die neue Suche ohne Details antworten.
import { createServer } from 'node:http';

const TAG = 86_400_000;
const vor = (tage) => new Date(Date.now() - tage * TAG).toISOString();
const ANZAHL = { 3: 84, 3.3: 8, 3.4: 3, 5.5: 5, 5.6: 25, 5.8: 15, 5.9: 1, 6: 10, 6.2: 2, 6.3: 1, 6.4: 10, 6.5: 3, 6.7: 1, 7: 33, 7.1: 10 };
const NAMEN = { 3: 'Warten auf Zahlung', 3.3: 'Drohung rechtliche Schritte', 3.4: 'Überbezahlt', 5.5: 'Paket', 5.6: 'Spedition / Selbstabholung', 5.8: 'Kommissionierung Fehler', 5.9: 'Angezahlt, nicht versenden', 6: 'Gerade im Versand', 6.2: 'Spedition anmelden', 6.3: 'Spedition angemeldet', 6.4: 'Selbstabholung', 6.5: 'Paketdienst DHL/GLS/UPS', 7.1: 'Warenausgang gebucht, unbezahlt' };
const auftraege = [];
let id = 480100;
for (const [s, n] of Object.entries(process.env.LEER ? { 6.4: 12, 3: 5 } : ANZAHL))
  for (let i = 0; i < n; i++) {
    const status = Number(s);
    const alter = process.env.LEER ? 1 : (i * 7) % 30;
    const summe = 49 + ((id * 37) % 900);
    const bezahlt = status === 3 ? (i === 4 ? summe : 0) : status === 3.4 ? summe + 20 : status === 7.1 || status === 3.3 ? 0 : status === 5.9 ? 30 : summe;
    auftraege.push({
      id: id++, typeId: status === 5.5 && i === 0 ? 7 : 1, statusId: status, plentyId: i % 9 ? 14616 : 14443, referrerId: i % 3 ? 1 : 2.01,
      createdAt: vor(alter + 1), updatedAt: vor(alter), _seit: vor(alter),
      amounts: [{ isSystemCurrency: true, currency: 'EUR', invoiceTotal: summe, paidAmount: bezahlt }],
      properties: [{ typeId: 2, value: '6' }, ...(i % 11 === 3 ? [] : [{ typeId: 11, value: '900' }])],
      dates: i % 3 || i % 2 ? [] : [{ typeId: 8, date: vor(i ? -3 : -0.5) }],
      addresses: [{ id: 1, name1: i % 2 ? `Beispielfirma ${i} GmbH` : '', name2: 'Erika', name3: 'Muster', pivot: { typeId: 1 } }],
      orderItems: [{ typeId: 1, itemVariationId: 500 + (i % 12), quantity: 1, warehouseId: 1, orderItemName: `Palettenregal Typ ${i % 12}`, variation: { weightG: i % 11 === 3 ? 0 : 900, stockLimitation: 1 } }],
    });
  }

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
    sende(200, { page: p, totalsCount: liste.length, isLastPage: p * n >= liste.length, itemsPerPage: n, entries: liste.slice((p - 1) * n, p * n).map(extra) });
  };
  const nurKopf = ({ id, typeId, statusId, plentyId, createdAt, updatedAt }) => ({ id, typeId, statusId, plentyId, createdAt, updatedAt });
  console.log(req.method, u.pathname);
  if (u.pathname === '/rest/login' && req.method === 'POST') return sende(200, { access_token: 'attrappe', expires_in: 86400 });
  if (req.method !== 'GET') return sende(405, {});
  if (u.pathname === '/rest/orders/search') {
    const s = q.get('statusId');
    const [von, bis] = s.startsWith('between:') ? s.slice(8).split(',').map(Number) : [Number(s), Number(s)];
    const voll = !process.env.ALT && (q.getAll('with[]').length > 0 || q.get('lazyLoaded') === 'false');
    return seite(auftraege.filter((a) => a.typeId === Number(q.get('orderTypeId')) && a.statusId >= von && a.statusId <= bis), voll ? undefined : nurKopf);
  }
  if (u.pathname === '/rest/orders')
    return seite(auftraege.filter((a) => a.typeId === Number(q.get('orderType')) && a.statusId >= Number(q.get('statusFrom')) && a.statusId <= Number(q.get('statusTo'))));
  if (u.pathname === '/rest/orders/statuses') return seite(Object.entries(NAMEN).map(([s, n]) => ({ statusId: Number(s), names: { de: `[${s}] ${n}` } })));
  if (u.pathname === '/rest/orders/referrers') return sende(200, [{ id: 1, backendName: 'Webshop' }, { id: 2, backendName: 'eBay' }]);
  const h = u.pathname.match(/^\/rest\/orders\/(\d+)\/status-history$/);
  if (h) {
    const a = auftraege.find((x) => x.id === Number(h[1]));
    return sende(200, [{ id: 2, statusId: a.statusId, createdAt: a._seit }, { id: 1, statusId: 1, createdAt: a.createdAt }]);
  }
  if (u.pathname === '/rest/stockmanagement/stock') {
    const v = Number(q.get('variationId'));
    return seite([{ variationId: v, warehouseId: 1, stockPhysical: v === 507 ? 0 : 40, stockNet: 1 }]);
  }
  sende(404, {});
}).listen(Number(process.env.PORT ?? 4010), () => console.log('Plenty-Attrappe läuft'));
