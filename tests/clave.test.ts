import { expect, it } from 'vitest';
// @ts-expect-error módulo JS sin tipos
import { limpiarClave } from '../scripts/clave.mjs';

const JWT = `eyJ0eXAi.${'a1_-'.repeat(60)}.${'Zz9-_x'.repeat(14)}Q8`;

it('recupera la clave aunque se pegue mal', () => {
  expect(JWT.split('.')[2]).toHaveLength(86);
  const partida = `${JWT.slice(0, 100)}\r\n${JWT.slice(100, 220)}\n  ${JWT.slice(220)}\n`;
  for (const pegado of [JWT, `  ${JWT}\n`, partida, `${JWT}\n${JWT}`, `Token\n${JWT}`, `Bearer ${JWT}`, `"${JWT}"`]) {
    expect(limpiarClave(pegado)).toBe(JWT);
  }
});

it('sin clave devuelve vacío', () => {
  expect(limpiarClave(undefined)).toBe('');
  expect(limpiarClave(' \n')).toBe('');
});
