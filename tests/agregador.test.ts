import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo JS sin tipos
import { acumular, acumularBaneos, envejecer, estadoVacio, leerFecha, normalizar, pesar, publicar } from '../scripts/agregador.mjs';

const AHORA = new Date('2026-12-25T12:00:00Z');

function partida(cambios: Record<string, unknown> = {}, hora = '20261225T100000.000Z') {
  const jugador = (tag: string, brawler: number, rango = 19) => ({ tag, name: tag, brawler: { id: brawler, name: `B${brawler}`, power: 11, trophies: rango } });
  return {
    battleTime: hora,
    event: { id: 15000022, mode: 'bounty', map: 'Hideout' },
    battle: {
      mode: 'bounty', type: 'soloRanked', result: 'victory',
      teams: [[jugador('#A', 1), jugador('#B', 2), jugador('#C', 3)], [jugador('#D', 4), jugador('#E', 5), jugador('#F', 6)]],
      ...cambios,
    },
  };
}

describe('recolector', () => {
  it('cuenta una vez la misma partida vista desde los dos equipos', () => {
    const e = estadoVacio();
    expect(acumular(e, normalizar(partida(), '#A', 16, AHORA))).toBe(true);
    expect(acumular(e, normalizar(partida({ result: 'defeat' }), '#D', 16, AHORA))).toBe(false);
    const mapa = e.maps['bounty:hideout'];
    expect(e.games).toBe(1);
    expect(mapa.b[1]).toEqual([1, 1]);
    expect(mapa.b[4]).toEqual([1, 0]);
    expect(e.syn['1-2']).toEqual([1, 1]);
    expect(e.vs['1-4']).toEqual([1, 1]);
  });

  it('asigna bien al ganador cuando pierde el jugador consultado', () => {
    const e = estadoVacio();
    acumular(e, normalizar(partida({ result: 'defeat' }), '#A', 16, AHORA));
    expect(e.maps['bounty:hideout'].b[4]).toEqual([1, 1]);
    expect(e.vs['1-4']).toEqual([1, 0]);
  });

  it('descarta lo que no es Ranked, empates, rangos bajos y partidas viejas', () => {
    expect(normalizar(partida({ type: 'ranked' }), '#A', 16, AHORA)).toBeNull();
    expect(normalizar(partida({ result: 'draw' }), '#A', 16, AHORA)).toBeNull();
    expect(normalizar(partida(), '#A', 20, AHORA)).toBeNull();
    expect(normalizar(partida({}, '20261201T100000.000Z'), '#A', 16, AHORA)).toBeNull();
    expect(normalizar({ battle: { type: 'soloRanked', players: [] } }, '#A', 16, AHORA)).toBeNull();
  });

  it('exige el rango mínimo a los seis jugadores, no a la media', () => {
    const p = partida();
    p.battle.teams[0][0].brawler.trophies = 22;
    p.battle.teams[1][2].brawler.trophies = 18;
    expect(normalizar(p, '#A', 19, AHORA)).toBeNull();
    p.battle.teams[1][2].brawler.trophies = 19;
    expect(normalizar(p, '#A', 19, AHORA)?.rangos).toEqual([22, 19, 19, 19, 19, 19]);
  });

  it('cuenta los baneos una vez por enfrentamiento, sin repetir brawler', () => {
    const e = estadoVacio();
    const lista = ['20261225T100000.000Z', '20261225T100300.000Z'].map((h) => {
      const p = partida({}, h);
      p.battle.teams.flat().forEach((j, i) => Object.assign(j, { bannedBrawler: { id: 50 + Math.min(i, 4), name: 'X' } }));
      return normalizar(p, '#A', 19, AHORA);
    });
    for (const p of lista) acumular(e, p);
    expect(acumularBaneos(e, lista)).toBe(1);
    const mapa = publicar(e, 19).maps[0];
    expect([mapa.games, mapa.sets]).toEqual([2, 1]);
    expect(mapa.bans).toEqual({ 50: 1, 51: 1, 52: 1, 53: 1, 54: 1 });
  });

  it('una partida sin baneos sigue contando', () => {
    const e = estadoVacio();
    const p = normalizar(partida(), '#A', 19, AHORA);
    acumular(e, p);
    expect(acumularBaneos(e, [p])).toBe(0);
    expect(publicar(e, 19).maps[0].sets).toBe(0);
  });

  it('un especialista no cuenta más partidas que el tope', () => {
    const e = estadoVacio();
    const horas = Array.from({ length: 20 }, (_, i) => `20261225T10${String(i).padStart(2, '0')}00.000Z`);
    const lista = horas.map((h) => normalizar(partida({}, h), '#A', 19, AHORA));
    // Los demás huecos los ocupan jugadores distintos en cada partida.
    lista.forEach((p, i) => {
      p.tagsGana = ['#A', `#B${i}`, `#C${i}`];
      p.tagsPierde = [`#D${i}`, `#E${i}`, `#F${i}`];
    });
    pesar(lista, 4);
    for (const p of lista) acumular(e, p);
    const mapa = e.maps['bounty:hideout'];
    expect(mapa.games).toBe(20);
    expect(mapa.b[1][0]).toBeCloseTo(4);
    expect(mapa.b[2]).toEqual([20, 20]);
    expect(e.vs['1-4'][0]).toBeCloseTo(4);
    expect(e.vs['2-4'][0]).toBe(20);
  });

  it('resta peso a lo antiguo y no publica huellas', () => {
    const e = estadoVacio();
    acumular(e, normalizar(partida(), '#A', 16, AHORA));
    e.updatedAt = AHORA.toISOString();
    envejecer(e, new Date(AHORA.getTime() + 7 * 86_400_000));
    expect(e.maps['bounty:hideout'].b[1][0]).toBeCloseTo(0.5);
    expect(Object.keys(e.seen)).toHaveLength(0);
    const pub = publicar(e, 16);
    expect(pub).not.toHaveProperty('seen');
    expect(JSON.stringify(pub)).not.toContain('#A');
  });

  it('lee la fecha de la API', () => {
    expect(leerFecha('20261224T183005.000Z')?.toISOString()).toBe('2026-12-24T18:30:05.000Z');
  });
});
