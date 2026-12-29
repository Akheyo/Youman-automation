import { describe, expect, it, vi } from 'vitest';
import { erstelleClient, zugangAusUmgebung } from './client';

const zugang = { baseUrl: 'https://plenty.test', user: 'u', password: 'geheim' };
const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const LOGIN = () => json({ access_token: 't', expires_in: 86400 });

function aufbau(antworten: Array<() => Response>) {
  const anfragen: Array<{ url: string; methode: string }> = [];
  const f = vi.fn(async (url: any, init: any) => {
    anfragen.push({ url: String(url), methode: init.method });
    return String(url).endsWith('/rest/login') ? LOGIN() : antworten.shift()!();
  });
  const warte = vi.fn(async () => {});
  return { client: erstelleClient(zugang, { maxVersuche: 3, fetch: f as any, warte }), anfragen, warte };
}

describe('Plenty-Client', () => {
  it('sendet außer dem Login nur GET', async () => {
    const { client, anfragen } = aufbau([() => json({}), () => json({})]);
    await client.get('/rest/orders/search', { statusId: 'between:3,6.99' });
    await client.get('/rest/orders/statuses');
    expect(anfragen.map((a) => a.methode)).toEqual(['POST', 'GET', 'GET']);
    expect(anfragen[1].url).toContain('statusId=between%3A3%2C6.99');
  });

  it('wartet bei 429 die von Plenty genannte Zeit und versucht es erneut', async () => {
    const { client, warte } = aufbau([() => json({}, 429, { 'Retry-After': '7' }), () => json({ ok: 1 })]);
    await expect(client.get('/x')).resolves.toEqual({ ok: 1 });
    expect(warte).toHaveBeenCalledWith(7000);
  });

  it('gibt nach der Höchstzahl an Versuchen mit klarer Meldung auf', async () => {
    const { client } = aufbau(Array(3).fill(() => json({}, 429)));
    await expect(client.get('/x')).rejects.toThrow('Abruflimit');
  });

  it('meldet sich bei abgelaufenem Token einmal neu an', async () => {
    const { client, anfragen } = aufbau([() => json({}, 401), () => json({ ok: 1 })]);
    await expect(client.get('/x')).resolves.toEqual({ ok: 1 });
    expect(anfragen.filter((a) => a.methode === 'POST')).toHaveLength(2);
  });

  it('teilt eine Anmeldung zwischen parallelen Abrufen', async () => {
    const { client, anfragen } = aufbau([() => json({}), () => json({})]);
    await Promise.all([client.get('/a'), client.get('/b')]);
    expect(anfragen.filter((a) => a.methode === 'POST')).toHaveLength(1);
  });

  it('nennt fehlende Leserechte beim Namen', async () => {
    const { client } = aufbau([() => json({}, 403)]);
    await expect(client.get('/x')).rejects.toThrow('fehlt das Leserecht');
  });
});

describe('Zugang', () => {
  it('bereinigt die Adresse und nennt fehlende Variablen', () => {
    const env = { PLENTY_BASE_URL: ' https://a.de/rest/ ', PLENTY_USER: 'u', PLENTY_PASSWORD: 'p' };
    expect(zugangAusUmgebung(env).baseUrl).toBe('https://a.de');
    expect(() => zugangAusUmgebung({ PLENTY_USER: 'u' })).toThrow('PLENTY_BASE_URL, PLENTY_PASSWORD');
  });
});
