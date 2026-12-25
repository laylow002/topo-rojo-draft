import { describe, expect, it } from 'vitest';
import { codificar, descodificar } from '../src/app/core/enlace';

const conocidos = new Set(Array.from({ length: 200 }, (_, i) => 16_000_000 + i));
const b = (n: number) => 16_000_000 + n;

describe('enlace de un draft', () => {
  it('va y vuelve igual, con huecos vacíos y sin baneos', () => {
    const d = { mapa: 15000022, primero: 'rojo' as const, bans: [b(10), b(23)], azul: [b(1), null, b(7)], rojo: [null, null, null] };
    expect(descodificar(codificar(d), conocidos)).toEqual(d);
    const sinBans = { ...d, bans: [] };
    expect(descodificar(codificar(sinBans), conocidos)).toEqual(sinBans);
  });

  it('quita brawlers repetidos o desconocidos', () => {
    expect(descodificar('5.a.10-10-9999.10-1-x.1-2-x', conocidos)).toEqual({
      mapa: 5, primero: 'azul', bans: [b(10)], azul: [null, b(1), null], rojo: [null, b(2), null],
    });
  });

  it('no acepta cualquier texto', () => {
    for (const t of ['', 'hola', '5.z.1.x.x', '5.a.1.<b>.x', '5.a.1.x']) expect(descodificar(t, conocidos)).toBeNull();
  });
});
