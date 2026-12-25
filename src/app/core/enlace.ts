// Un draft entero en un texto corto, para el enlace de compartir y para no perderlo al recargar la página.
// Ejemplo: 15000022.a.10-23.1-x-x.4-x-x → mapa, quién empieza, baneos, picks de tu equipo y picks del rival.
import { Lado } from './tipos';

export interface DraftGuardado {
  mapa: number;
  primero: Lado;
  bans: number[];
  azul: (number | null)[];
  rojo: (number | null)[];
}

const BASE = 16_000_000;
const lista = (ids: readonly (number | null)[]) => ids.map((id) => (id === null ? 'x' : id - BASE)).join('-');

export function codificar(d: { mapa: number; primero: Lado; bans: readonly number[]; azul: readonly (number | null)[]; rojo: readonly (number | null)[] }): string {
  return [d.mapa, d.primero === 'azul' ? 'a' : 'r', lista(d.bans), lista(d.azul), lista(d.rojo)].join('.');
}

/** Devuelve null si el texto no es un draft. Los brawlers desconocidos o repetidos se quitan. */
export function descodificar(texto: string, conocidos: ReadonlySet<number>): DraftGuardado | null {
  const m = /^(\d{1,9})\.([ar])\.([\d-]*)\.([\dx-]+)\.([\dx-]+)$/.exec(texto);
  if (!m) return null;
  const usados = new Set<number>();
  const leer = (s: string) =>
    s.split('-').map((x) => {
      const id = /^\d{1,5}$/.test(x) ? BASE + +x : 0;
      if (!conocidos.has(id) || usados.has(id)) return null;
      usados.add(id);
      return id;
    });
  const tres = (s: string) => [...leer(s), null, null, null].slice(0, 3);
  const bans = leer(m[3]).filter((x) => x !== null).slice(0, 6);
  return { mapa: +m[1], primero: m[2] === 'a' ? 'azul' : 'rojo', bans, azul: tres(m[4]), rojo: tres(m[5]) };
}
