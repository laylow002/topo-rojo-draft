// Repaso del draft pick a pick: qué se eligió, qué había mejor en ese momento y cuánto se perdió.
import { Motor } from './motor';
import { Brawler, Lado, Mapa, Recomendacion } from './tipos';

/** Lo que resta cada punto de nota por debajo del mejor pick posible. */
const POR_PUNTO = 1.6;

export type Juicio = 'El mejor' | 'Muy bueno' | 'Bueno' | 'Mejorable' | 'Error';

export interface Jugada {
  lado: Lado;
  id: number;
  /** 0-100: 100 es haber elegido lo mejor que había. */
  puntos: number;
  juicio: Juicio;
  /** El que mejor encajaba en ese momento; null si es el que se eligió. */
  mejor: Recomendacion | null;
}

const juzgar = (puntos: number): Juicio =>
  puntos >= 97 ? 'El mejor' : puntos >= 85 ? 'Muy bueno' : puntos >= 65 ? 'Bueno' : puntos >= 40 ? 'Mejorable' : 'Error';

export interface DraftCompleto {
  mapa: Mapa;
  orden: readonly { lado: Lado; i: number }[];
  bans: readonly number[];
  azul: readonly number[];
  rojo: readonly number[];
  /** Los que puede jugar tu equipo; null si son todos. */
  permitidos: ReadonlySet<number> | null;
}

/** Repite el draft en su orden y valora cada pick con lo que se sabía entonces. */
export function repasar(motor: Motor, brawlers: Brawler[], d: DraftCompleto): Jugada[] {
  const fuera = new Set(d.bans);
  const equipos: Record<Lado, number[]> = { azul: [], rojo: [] };
  return d.orden.map(({ lado, i }) => {
    const id = d[lado][i];
    const libres = brawlers.filter((b) => !fuera.has(b.id));
    const lista = motor.recomendar(d.mapa, equipos[lado], equipos[lado === 'azul' ? 'rojo' : 'azul'], libres);
    const nota = lista.find((r) => r.brawler.id === id)?.nota ?? null;
    const mejor = lista.find((r) => lado === 'rojo' || !d.permitidos || d.permitidos.has(r.brawler.id) || r.brawler.id === id);
    const puntos = nota === null ? 0 : Math.max(0, Math.round(100 - POR_PUNTO * Math.max(0, (mejor?.nota ?? nota) - nota)));
    fuera.add(id);
    equipos[lado].push(id);
    return { lado, id, puntos, juicio: juzgar(puntos), mejor: puntos >= 97 || !mejor ? null : mejor };
  });
}

/** Nota de un equipo: la media de sus tres picks. */
export function notaDraft(jugadas: Jugada[], lado: Lado): number {
  const suyas = jugadas.filter((j) => j.lado === lado);
  return Math.round(suyas.reduce((s, j) => s + j.puntos, 0) / Math.max(1, suyas.length));
}
