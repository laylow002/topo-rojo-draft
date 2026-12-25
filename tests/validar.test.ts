import { describe, expect, it } from 'vitest';
import { descodificar } from '../src/app/core/enlace';
import { comprobarPro, comprobarStats, limpiarEntrenos, limpiarGuardado, limpiarPartidas } from '../src/app/core/validar';

const RAROS = [null, undefined, 0, 'x', true, [], {}, [null], { perfil: 5 }, { perfil: { ids: 'no' } }, { mapa: '<b>', primero: 7 }];

describe('lo que llega de fuera', () => {
  it('ningún valor estropeado rompe la lectura', () => {
    for (const x of RAROS) {
      expect(limpiarGuardado(x).mapa).toBeUndefined();
      expect(limpiarGuardado(x).perfil ?? null).toBeNull();
      expect(limpiarPartidas(x)).toEqual([]);
      expect(limpiarEntrenos(x)).toEqual([]);
      expect(comprobarStats(x)).toBeNull();
      expect(comprobarPro(x)).toBeNull();
    }
  });

  it('conserva lo que sí vale', () => {
    const bueno = { mapa: 15000022, primero: 'rojo', perfil: { tag: '', nombre: '', ids: [16000001, 16000002] }, soloMios: true, ordenLista: 'nota' };
    expect(limpiarGuardado(bueno)).toEqual(bueno);
    const partida = { t: 1, mapa: 'Hideout', modo: 'bounty', pct: 51, gana: true, azul: [1, 2, 3], rojo: [4, 5, 6], codigo: '1.a..x-x-x.x-x-x' };
    expect(limpiarPartidas([partida, partida, { t: 'x' }])).toEqual([partida]);
    expect(limpiarEntrenos([{ t: 3, nota: 80 }, { t: 4, nota: 900 }])).toEqual([{ t: 3, nota: 80 }]);
  });

  it('con «solo mis brawlers» y ninguno marcado, no se queda sin recomendaciones', () => {
    expect(limpiarGuardado({ soloMios: true, perfil: { tag: '', nombre: '', ids: [] } }).soloMios).toBe(false);
  });

  it('unas estadísticas a medias no se usan', () => {
    const stats = { v: 1, updatedAt: '', games: 1, brawlers: {}, syn: {}, vs: {}, maps: [{ name: 'Hideout', mode: 'bounty', games: 1, b: {} }] };
    expect(comprobarStats(stats)).toBe(stats);
    expect(comprobarStats({ ...stats, vs: undefined })).toBeNull();
    expect(comprobarStats({ ...stats, maps: [{ name: 'Hideout' }] })).toBeNull();
  });
});

it('un enlace manipulado nunca da brawlers repetidos ni desconocidos', () => {
  const conocidos = new Set(Array.from({ length: 30 }, (_, i) => 16_000_000 + i));
  const letras = '0123456789xar.-<>"\'%/';
  let semilla = 7;
  const azar = (n: number) => (semilla = (semilla * 48271) % 2147483647) % n;
  for (let k = 0; k < 4000; k++) {
    const trozo = (n: number) => Array.from({ length: n }, () => azar(34) || 'x').join('-');
    const texto = k % 2 ? `15000022.a.${trozo(azar(9))}.${trozo(1 + azar(5))}.${trozo(1 + azar(5))}` : Array.from({ length: azar(40) }, () => letras[azar(letras.length)]).join('');
    const d = descodificar(texto, conocidos);
    if (!d) continue;
    const todos = [...d.bans, ...d.azul, ...d.rojo].filter((x) => x !== null);
    expect(new Set(todos).size).toBe(todos.length);
    expect(todos.every((x) => conocidos.has(x))).toBe(true);
    expect([d.bans.length <= 6, d.azul.length, d.rojo.length]).toEqual([true, 3, 3]);
  }
});
