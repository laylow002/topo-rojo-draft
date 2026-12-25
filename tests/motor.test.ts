import { describe, expect, it } from 'vitest';
import catalogo from '../public/data/catalogo.json';
import profesionales from '../public/data/pro.json';
import { Motor } from '../src/app/core/motor';
import { clave, perfil } from '../src/app/core/rasgos';
import { Mapa, Pro, Stats } from '../src/app/core/tipos';

const { brawlers, maps } = catalogo;
const pro = profesionales as unknown as Pro;
const id = (n: string) => brawlers.find((b) => b.name === n)!.id;
const mapa = (n: string) => maps.find((m) => m.name === n)! as Mapa;
const puesto = (lista: { brawler: { name: string } }[], n: string) => lista.findIndex((r) => r.brawler.name === n);

function stats(parcial: Partial<Stats>): Stats {
  return { v: 1, updatedAt: '', since: '', games: 0, minRank: 16, brawlers: {}, maps: [], syn: {}, vs: {}, ...parcial };
}

describe('modelo base', () => {
  const motor = new Motor(brawlers);

  it('conoce a todos los brawlers del catálogo', () => {
    // Sin entrada propia se usa el perfil genérico de la clase: con una clase inventada saldría vacío.
    const sin = brawlers.filter((b) => perfil(b.name, 'Ninguna').rasgos.size === 0).map((b) => b.name);
    expect(sin).toEqual([]);
  });

  it('prefiere snipers en mapas abiertos de Caza Estelar y dps en Atraco', () => {
    const estrella = motor.recomendar(mapa('Shooting Star'), [], [], brawlers);
    expect(puesto(estrella, 'Piper')).toBeLessThan(puesto(estrella, 'Bull'));
    const atraco = motor.recomendar(mapa('Hot Potato'), [], [], brawlers);
    expect(puesto(atraco, 'Colt')).toBeLessThan(puesto(atraco, 'Piper'));
  });

  it('sube los antitanques cuando el rival lleva tanques', () => {
    const m = mapa('Center Stage');
    const antes = motor.recomendar(m, [], [], brawlers);
    const despues = motor.recomendar(m, [], [id('Bull'), id('Frank')], brawlers);
    const nota = (l: typeof antes, n: string) => l.find((r) => r.brawler.name === n)!.nota;
    expect(nota(despues, 'Shelly')).toBeGreaterThan(nota(antes, 'Shelly'));
  });

  it('los duelos son antisimétricos y la ventaja suma 100 %', () => {
    expect(motor.contra(id('Edgar'), id('Tick'))).toBeCloseTo(-motor.contra(id('Tick'), id('Edgar')));
    const a = [id('Piper'), id('Poco'), id('Bull')];
    const b = [id('Edgar'), id('Tick'), id('Gale')];
    const m = mapa('Hideout');
    expect(motor.ventaja(a, b, m) + motor.ventaja(b, a, m)).toBeCloseTo(1);
  });
});

describe('con estadísticas', () => {
  const m = mapa('Hideout');

  it('los datos mandan cuando hay muchas partidas y apenas pesan con pocas', () => {
    const con = (g: number, w: number) =>
      new Motor(brawlers, stats({ maps: [{ ...m, games: g * 2, b: { [id('Bull')]: [g, w] } }] })).fuerza(id('Bull'), m);
    expect(con(20000, 12000).valor).toBeCloseTo(Math.log(0.6 / 0.4), 1);
    const base = new Motor(brawlers).fuerza(id('Bull'), m).valor;
    expect(Math.abs(con(3, 3).valor - base)).toBeLessThan(0.15);
  });

  it('recomienda banear a quien banean los buenos jugadores y no lo da por poco usado', () => {
    const [edgar, brock, bibi] = [id('Edgar'), id('Brock'), id('Bibi')];
    const b = { [edgar]: [8, 5], [brock]: [180, 92] } as Record<string, [number, number]>;
    const con = new Motor(brawlers, stats({ maps: [{ ...m, games: 1000, b, sets: 400, bans: { [edgar]: 240, [brock]: 20 } }] }));
    const lista = con.banear(m, brawlers);
    expect(lista[0].brawler.id).toBe(edgar);
    expect(lista[0].motivos.map((x) => x.texto)).toContain('Se banea el 57 %');
    expect(con.fuerza(edgar, m).raro).toBe(false);
    expect(con.fuerza(bibi, m).raro).toBe(true);
    // Sin baneos en los datos, todo sigue funcionando como antes.
    const sin = new Motor(brawlers, stats({ maps: [{ ...m, games: 1000, b }] }));
    expect(sin.fuerza(edgar, m).baneo).toBeNull();
    expect(sin.fuerza(edgar, m).raro).toBe(true);
  });

  it('Bea nunca se recomienda, pero sigue en la lista para poder marcarla', () => {
    const bea = id('Bea');
    const con = new Motor(brawlers, stats({ maps: [{ ...m, games: 1000, b: { [bea]: [300, 250] }, sets: 400, bans: { [bea]: 300 } }] }));
    for (const lista of [con.recomendar(m, [], [], brawlers), con.banear(m, brawlers)]) {
      expect(lista.at(-1)).toMatchObject({ brawler: { id: bea }, nota: null });
      expect(lista.filter((r) => r.nota === null)).toHaveLength(1);
    }
  });

  it('lo que eligen y banean los profesionales sube la nota y se explica', () => {
    const mina = id('Mina');
    const con = new Motor(brawlers, null, pro);
    const sin = new Motor(brawlers);
    expect(con.fuerza(mina, m).valor).toBeGreaterThan(sin.fuerza(mina, m).valor);
    // Quien no salió en el Mundial no baja: puede ser más nuevo que el torneo.
    expect(con.fuerza(id('Thunder Frogs'), m).valor).toBeGreaterThanOrEqual(sin.fuerza(id('Thunder Frogs'), m).valor);
    const motivos = con.recomendar(m, [], [], brawlers).find((r) => r.brawler.id === mina)!.motivos;
    expect(motivos.some((x) => x.tono === 'pro')).toBe(true);
    expect(pro.mundial.maps.reduce((s, x) => s + x.sets, 0)).toBe(pro.mundial.sets);
    for (const x of pro.mundial.maps) {
      const total = Object.values(x.b).reduce((s, [p]) => s + p, 0);
      expect(total).toBe(6 * x.sets);
    }
  });

  it('una racha de pocas partidas no pone a nadie el primero', () => {
    // El caso real de Charlie en Maestro: 82 % en 11 partidas frente a brawlers probados cientos de veces.
    const b = { [id('Charlie')]: [11, 9], [id('Mina')]: [186, 112], [id('Brock')]: [183, 97] } as Record<string, [number, number]>;
    const motor = new Motor(brawlers, stats({ maps: [{ ...m, games: 353, b }, { ...mapa('Dry Season'), games: 377, b: {} }] }));
    const lista = motor.recomendar(m, [], [], brawlers);
    expect(puesto(lista, 'Mina')).toBeLessThan(puesto(lista, 'Charlie'));
    expect(puesto(lista, 'Brock')).toBeLessThan(puesto(lista, 'Charlie'));
  });

  it('la ficha solo enseña brawlers que se juegan en el mapa y no enseña a Bea', () => {
    const [vince, brock, ash, bea] = ['Vince', 'Brock', 'Ash', 'Bea'].map(id);
    const rock = maps.find((x) => clave(x.name) === 'bellesrock')! as Mapa;
    const par = (x: number) => (vince < x ? `${vince}-${x}` : `${x}-${vince}`);
    const pierde = (x: number): [number, number] => (vince < x ? [4000, 1800] : [4000, 2200]);
    const motor = new Motor(brawlers, stats({
      ajustado: true,
      maps: [{ ...rock, games: 60000, b: { [vince]: [12000, 6000], [brock]: [30000, 15000], [ash]: [50, 25], [bea]: [9000, 5000] } }],
      vs: Object.fromEntries([brock, ash, bea].map((x) => [par(x), pierde(x)])),
    }));
    const f = motor.ficha(vince, rock, [brock, ash, bea], []);
    expect(f.pierde.map((c) => c.id)).toEqual([brock]);
    expect(f.pierde[0].puntos).toBeLessThan(-3);
  });

  it('propone cambios que mejoran el equipo y calcula bien el resultado', () => {
    const m = mapa('Parallel Plays');
    const motor = new Motor(brawlers);
    const [mios, suyos] = [['Piper', 'Tick', 'Bull'].map(id), ['Rosa', 'Lou', 'Emz'].map(id)];
    const libres = brawlers.filter((x) => ![...mios, ...suyos].includes(x.id));
    const cambios = motor.cambios(m, mios, suyos, libres);
    const [primero] = cambios;
    expect(new Set(cambios.map((c) => c.entra)).size).toBe(cambios.length);
    expect(primero.ventaja).toBeGreaterThan(motor.ventaja(mios, suyos, m));
    expect(motor.ventaja(mios.map((x, i) => (i === primero.i ? primero.entra : x)), suyos, m)).toBeCloseTo(primero.ventaja);
  });

  it('ser counter no basta para subir a quien casi nadie usa en el mapa', () => {
    const [ash, brock, vince] = [id('Ash'), id('Brock'), id('Vince')];
    const rock = maps.find((x) => clave(x.name) === 'bellesrock')! as Mapa;
    const vs = { [ash < vince ? `${ash}-${vince}` : `${vince}-${ash}`]: ash < vince ? [4000, 2240] : [4000, 1760] };
    const con = (usos: number[]) =>
      new Motor(brawlers, stats({ ajustado: true, vs, maps: [{ ...rock, games: 65000, b: { [ash]: usos, [brock]: [36000, 19000], [vince]: [12000, 6200] } }] }))
        .recomendar(rock, [], [vince], brawlers).find((x) => x.brawler.id === ash)!.nota!;
    expect(con([6000, 3000])).toBeGreaterThan(50);
    expect(con([55, 28])).toBeLessThan(50);
  });

  it('no recomienda en un mapa a quien solo gana en otros modos', () => {
    // El caso real de Bibi en Belle's Rock: 58 % en general, pero ahí la usan 8 de 1.211 partidas.
    const rock = maps.find((x) => clave(x.name) === 'bellesrock')! as Mapa;
    const [bibi, brock] = [id('Bibi'), id('Brock')];
    const motor = new Motor(brawlers, stats({ maps: [
      { ...rock, games: 1211, b: { [bibi]: [8, 5], [brock]: [686, 391] } },
      { ...mapa('Parallel Plays'), games: 1154, b: { [bibi]: [700, 410], [brock]: [40, 20] } },
    ] }));
    for (const lista of [motor.banear(rock, brawlers), motor.recomendar(rock, [], [], brawlers)]) {
      const r = lista.find((x) => x.brawler.id === bibi)!;
      expect(r.nota).toBeLessThan(50);
      expect(r.motivos.map((x) => x.texto).join()).toContain('Casi nadie lo usa aquí: 8 de 1211 partidas');
      expect(lista.flatMap((x) => x.motivos).some((x) => x.texto === 'Encaja en el mapa')).toBe(false);
      expect(lista[0].brawler.id).toBe(brock);
    }
    expect(motor.recomendar(mapa('Parallel Plays'), [], [], brawlers)[0].brawler.id).toBe(bibi);
  });

  it('aprende un counter que contradice al modelo base', () => {
    const [a, b] = [id('Tick'), id('Edgar')].sort((x, y) => x - y);
    const ganaTick: [number, number] = a === id('Tick') ? [4000, 2600] : [4000, 1400];
    const motor = new Motor(brawlers, stats({ vs: { [`${a}-${b}`]: ganaTick } }));
    expect(new Motor(brawlers).contra(id('Tick'), id('Edgar'))).toBeLessThan(0);
    expect(motor.contra(id('Tick'), id('Edgar'))).toBeGreaterThan(0.4);
  });

  it('une los identificadores repetidos de un mismo mapa', () => {
    const b = { [id('Piper')]: [10, 6] as [number, number] };
    const motor = new Motor(brawlers, stats({ maps: [{ ...m, games: 10, b }, { ...m, id: 1, name: 'HIDEOUT', games: 10, b }] }));
    expect(motor.partidas(m)).toBe(20);
    expect(motor.fuerza(id('Piper'), m).partidas).toBe(20);
  });
});

it('normaliza nombres con signos', () => {
  expect(clave('Mr. P')).toBe(clave('MR. P'));
  expect(clave("Belle's Rock")).toBe(clave('Belles Rock'));
});
