import { afterEach, beforeEach, expect, it, vi } from 'vitest';
// @ts-expect-error módulo JS sin tipos
import handler from '../api/player.js';

async function pedir(tag?: string, extra: object = {}) {
  const res = {
    codigo: 0, cuerpo: null as any, cabeceras: {} as Record<string, string>,
    status(c: number) { this.codigo = c; return this; },
    json(x: unknown) { this.cuerpo = x; return this; },
    setHeader(k: string, v: string) { this.cabeceras[k] = v; },
  };
  await handler({ query: { tag }, ...extra }, res);
  return res;
}

beforeEach(() => vi.stubEnv('BRAWL_API_TOKEN', 'secreto'));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('dice si está disponible sin llamar a la API', async () => {
  const f = vi.fn(); vi.stubGlobal('fetch', f);
  expect((await pedir()).cuerpo).toEqual({ disponible: true });
  vi.stubEnv('BRAWL_API_TOKEN', '');
  expect((await pedir()).cuerpo).toEqual({ disponible: false });
  expect((await pedir('#2PP')).codigo).toBe(503);
  expect(f).not.toHaveBeenCalled();
});

it('rechaza tags que no son tags', async () => {
  const f = vi.fn(); vi.stubGlobal('fetch', f);
  for (const t of ['../clubs', '2PP/battlelog', 'ABC', '#2P']) expect((await pedir(t)).codigo).toBe(400);
  expect(f).not.toHaveBeenCalled();
});

it('devuelve solo nombre y brawlers, nunca la clave', async () => {
  const f = vi.fn(async () => new Response(JSON.stringify({ name: 'Topo', trophies: 1, brawlers: [{ id: 1, power: 11, gears: [] }] })));
  vi.stubGlobal('fetch', f);
  const r = await pedir('#2pp');
  expect(f.mock.calls[0].toString()).toContain('/players/%232PP');
  expect(r.cuerpo).toEqual({ tag: '#2PP', nombre: 'Topo', brawlers: [{ id: 1, power: 11 }] });
  expect(JSON.stringify(r)).not.toContain('secreto');
});

it('traduce los errores de la API', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
  expect((await pedir('#2PP')).cuerpo.error).toBe('no-existe');
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 403 }));
  expect((await pedir('#2PP')).codigo).toBe(502);
});

it('una respuesta rara de la API no rompe la función', async () => {
  for (const cuerpo of ['<html>', 'null', '{}', '{"brawlers":5}']) {
    vi.stubGlobal('fetch', async () => new Response(cuerpo));
    expect((await pedir('#2PP')).codigo).toBe(502);
  }
});

it('no atiende a otras webs ni otros métodos', async () => {
  const f = vi.fn(); vi.stubGlobal('fetch', f);
  expect((await pedir('#2PP', { headers: { 'sec-fetch-site': 'cross-site' } })).codigo).toBe(403);
  expect((await pedir('#2PP', { method: 'POST' })).codigo).toBe(405);
  expect(f).not.toHaveBeenCalled();
});
