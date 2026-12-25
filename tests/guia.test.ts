import { describe, expect, it } from 'vitest';
import catalogo from '../public/data/catalogo.json';
import { Guia } from '../src/app/core/guia';
import { sortear } from '../src/app/core/maquina';
import { Motor } from '../src/app/core/motor';
import { notaDraft, repasar } from '../src/app/core/repaso';
import { Lado, Mapa } from '../src/app/core/tipos';

const { brawlers } = catalogo;
const mapas = catalogo.maps as Mapa[];
const motor = new Motor(brawlers);
const guia = new Guia(motor, mapas, brawlers);
const id = (n: string) => brawlers.find((b) => b.name === n)!.id;

const ORDEN: { lado: Lado; i: number }[] = [
  { lado: 'azul', i: 0 },
  { lado: 'rojo', i: 0 },
  { lado: 'rojo', i: 1 },
  { lado: 'azul', i: 1 },
  { lado: 'azul', i: 2 },
  { lado: 'rojo', i: 2 },
];

/** Juega un draft entero eligiendo siempre el puesto `n` de la lista. */
function jugar(n: number) {
  const mapa = mapas[0];
  const equipos: Record<Lado, number[]> = { azul: [], rojo: [] };
  for (const { lado } of ORDEN) {
    const fuera = new Set([...equipos.azul, ...equipos.rojo]);
    const libres = brawlers.filter((b) => !fuera.has(b.id));
    const lista = motor.recomendar(mapa, equipos[lado], equipos[lado === 'azul' ? 'rojo' : 'azul'], libres);
    equipos[lado].push(lista[n].brawler.id);
  }
  return { mapa, orden: ORDEN, bans: [], ...equipos, permitidos: null };
}

describe('repaso del draft', () => {
  it('elegir siempre el mejor da 100 y no propone nada', () => {
    const jugadas = repasar(motor, brawlers, jugar(0));
    expect(jugadas.map((j) => j.puntos)).toEqual([100, 100, 100, 100, 100, 100]);
    expect(jugadas.every((j) => j.mejor === null && j.juicio === 'El mejor')).toBe(true);
    expect(notaDraft(jugadas, 'azul')).toBe(100);
  });

  it('elegir mal baja la nota y dice qué había mejor', () => {
    const nota = (n: number) => notaDraft(repasar(motor, brawlers, jugar(n)), 'azul');
    expect(nota(15)).toBeLessThan(100);
    expect(nota(80)).toBeLessThan(nota(15));
    const jugadas = repasar(motor, brawlers, jugar(80));
    for (const j of jugadas) expect(j.mejor?.brawler.id).not.toBe(j.id);
  });

  it('a tu equipo solo le compara con los brawlers que tiene', () => {
    const d = jugar(80);
    const jugadas = repasar(motor, brawlers, { ...d, permitidos: new Set(d.azul) });
    const primera = jugadas[0];
    expect(primera.mejor === null || d.azul.includes(primera.mejor.brawler.id)).toBe(true);
  });
});

describe('la máquina', () => {
  const lista = motor.recomendar(mapas[0], [], [], brawlers);

  it('elige entre los seis mejores, sin repetir', () => {
    const mejores = lista.slice(0, 8).map((r) => r.brawler.id);
    for (let i = 0; i < 200; i++) {
      const tres = sortear(lista, 3);
      expect(new Set(tres).size).toBe(3);
      expect(tres.every((x) => mejores.includes(x))).toBe(true);
    }
  });

  it('con el azar a cero se queda con el primero, y nunca coge a quien no se recomienda', () => {
    expect(sortear(lista, 1, () => 0)).toEqual([lista[0].brawler.id]);
    expect(sortear(lista.filter((r) => r.nota === null), 1)).toEqual([]);
    expect(sortear(lista, 200, () => 0.999)).not.toContain(id('Bea'));
  });
});

describe('guía', () => {
  it('ordena los mapas de un brawler por nota', () => {
    const notas = guia.deBrawler(id('Piper')).map((x) => x.nota);
    expect(notas).toHaveLength(mapas.length);
    expect(notas).toEqual([...notas].sort((a, b) => b - a));
    expect(guia.deBrawler(id('Bea'))).toEqual([]);
  });

  it('tener más brawlers nunca empeora lo que cabe esperar', () => {
    const pocos = new Set([id('Bull'), id('Poco')]);
    const mas = new Set([...pocos, id('Piper'), id('Spike')]);
    for (const m of mapas) expect(guia.esperada(m, mas)).toBeGreaterThanOrEqual(guia.esperada(m, pocos));
  });

  it('propone subir a quien no tienes, de más a menos ayuda', () => {
    const mios = new Set([id('Bull'), id('Poco')]);
    const lista = guia.subir(mios);
    expect(lista.some((f) => mios.has(f.brawler.id))).toBe(false);
    expect(lista[0].mejora).toBeGreaterThan(0);
    expect(lista[0].mejora).toBeGreaterThanOrEqual(lista[5].mejora);
    expect(lista[0].mapas.length).toBeGreaterThan(0);
  });
});
