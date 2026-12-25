import { afterEach, beforeEach, expect, it, vi } from 'vitest';
// @ts-expect-error módulo JS sin tipos
import handler from '../api/partidas.js';
import { agrupar, balance, definir, racha, repartir, sello } from '../src/app/core/cronica';
import { limpiarFicha } from '../src/app/core/validar';

const TAGS = ['#2PP', '#8QQ', '#9LL', '#YCC', '#PUU', '#GRR'];
/** Una ronda como la manda la API. El jugador buscado (#2PP) va en el segundo equipo. */
function partida(hora: string, result = 'victory', { estrella = '', mio = {}, mode = 'knockout' } = {}) {
  const jugador = (tag: string, i: number) => ({
    tag, name: `Jugador ${i}`,
    brawler: { id: 16000000 + i, name: 'X', power: 11, trophies: 18 },
    bannedBrawler: { id: 16000010 + i, name: 'Y' },
    stats: { kills: 2, deaths: 2, damageDealt: 30000, damageTaken: 30000, healing: 5000, ...(tag === '#2PP' ? mio : {}) },
  });
  const seis = TAGS.map(jugador);
  return {
    battleTime: `20261224T${hora}.000Z`,
    event: { id: 15000001, mode, map: 'Mapa' },
    battle: { mode, type: 'soloRanked', result, duration: 100, starPlayer: estrella ? { tag: estrella } : null, teams: [seis.slice(3), seis.slice(0, 3)] },
  };
}

async function pedir(tag: string, items: unknown[], perfil: object | null = {}) {
  vi.stubGlobal('fetch', async (url: string) =>
    new Response(JSON.stringify(url.endsWith('/battlelog') ? { items } : { name: 'Topo', rankedElo: 9000, rankedRankName: 'LEGENDARY II', brawlers: [{ id: 1, power: 11 }, { id: 2, power: 9 }], club: { tag: '#C', name: 'Los Topos' }, expLevel: 77, ...perfil })),
  );
  const res = {
    codigo: 0, cuerpo: null as any, cabeceras: {} as Record<string, string>,
    status(c: number) { this.codigo = c; return this; },
    json(x: unknown) { this.cuerpo = x; return this; },
    setHeader(k: string, v: string) { this.cabeceras[k] = v; },
  };
  await handler({ query: { tag } }, res);
  return res;
}
const rondas = async (...items: unknown[]) => limpiarFicha((await pedir('#2PP', items)).cuerpo)!.rondas;

beforeEach(() => vi.stubEnv('BRAWL_API_TOKEN', 'secreto'));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('devuelve solo las rondas de Ranked, con su equipo primero', async () => {
  const normal = partida('100000'); normal.battle.type = 'ranked';
  const r = await pedir('2pp', [normal, partida('101000'), { battle: {} }, null]);
  expect(r.codigo).toBe(200);
  expect(r.cabeceras['Cache-Control']).toBe('s-maxage=60');
  expect(r.cuerpo).toMatchObject({ tag: '#2PP', nombre: 'Topo', club: 'Los Topos', elo: 9000, brawlers: [1] });
  expect(r.cuerpo.rondas).toHaveLength(1);
  expect(r.cuerpo.rondas[0].j.map((p: any) => p.tag)).toEqual(TAGS);
  expect(r.cuerpo.rondas[0]).toMatchObject({ yo: 0, res: 1, d: 100, estrella: -1 });
  expect(JSON.stringify(r)).not.toMatch(/secreto|expLevel|#C/);
});

it('una respuesta rara de la API no rompe nada', async () => {
  expect((await pedir('#2PP', null as never)).codigo).toBe(502);
  expect((await pedir('#2PP', [], { brawlers: null })).codigo).toBe(502);
  const sinStats = partida('101000'); sinStats.battle.teams[0][0].stats = undefined as never;
  const [r] = await rondas(sinStats);
  expect(definir(r)).toBeNull();
  for (const x of [null, 5, {}, { tag: '#2PP' }, { tag: 'x', rondas: [] }]) expect(limpiarFicha(x)).toBeNull();
  expect(limpiarFicha({ tag: '#2PP', rondas: [null, {}, { t: 1, mapa: {}, j: [] }, { ...r, res: 7 }, { ...r, yo: 9 }] })!.rondas).toEqual([]);
});

it('junta las rondas de una partida y dice cómo acabó', async () => {
  const lista = agrupar(await rondas(
    partida('103000', 'defeat', { estrella: '#YCC' }), partida('102800', 'defeat'),
    partida('100600', 'victory', { estrella: '#2PP' }), partida('100300', 'victory'), partida('100000', 'defeat'),
  ));
  expect(lista.map((e) => [e.ganadas, e.perdidas, e.res, e.lema])).toEqual([[0, 2, -1, 'Sin opción'], [2, 1, 1, 'Remontada']]);
  expect(balance(lista)).toMatchObject({ ganadas: 1, perdidas: 1, pct: 50, rondas: 5, kd: 1, dps: 300 });
  expect(racha(lista)).toBe(-1);
  expect(repartir(lista, (r) => r.mapa.name)).toHaveLength(1);
});

it('separa dos partidas seguidas con los mismos jugadores y no inventa el final de una a medias', async () => {
  const lista = agrupar(await rondas(partida('101000', 'victory'), partida('100300', 'victory', { estrella: '#2PP' }), partida('100000', 'victory')));
  expect(lista.map((e) => [e.rondas.length, e.res])).toEqual([[1, null], [2, 1]]);
  expect(balance([])).toMatchObject({ pct: null, kd: 0, dps: 0 });
  expect(racha([])).toBe(0);
  expect(sello([])).toBeNull();
});

it('define la ronda por lo que hizo el jugador', async () => {
  const titulo = async (result: string, mio: object, mode?: string) => definir((await rondas(partida('100000', result, { mio, mode })))[0])!;
  expect((await titulo('victory', { kills: 8, deaths: 1, damageDealt: 80000 })).titulo).toBe('Ejército de una persona');
  expect((await titulo('victory', { kills: 3, deaths: 0 })).titulo).toBe('Intocable');
  expect(await titulo('victory', { modeStat: { type: 'goals', value: 2 } }, 'brawlBall')).toEqual({ titulo: 'Doblete', texto: '2 goles para cerrar la ronda.' });
  expect((await titulo('defeat', { kills: 8, damageDealt: 80000 })).titulo).toBe('Solo ante el peligro');
  expect((await titulo('defeat', { kills: 0, damageDealt: 10000 })).titulo).toBe('Sin puntería');
  expect(await titulo('defeat', { kills: 3, deaths: 0 })).toEqual({ titulo: 'Por su parte no quedó', texto: '3 bajas sin morir ni una vez.' });
  expect((await titulo('draw', {})).titulo).toBe('Tablas');
  // Todas tienen título y explicación, aunque los números sean todos cero.
  for (const res of ['victory', 'defeat', 'draw']) {
    const d = await titulo(res, { kills: 0, deaths: 0, damageDealt: 0, damageTaken: 0, healing: 0 });
    expect(d.titulo && d.texto).toBeTruthy();
    expect(d.texto).not.toMatch(/NaN|undefined|Infinity/);
  }
});
