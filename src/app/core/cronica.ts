// Pone nombre a cada ronda: mira las estadísticas de los seis y elige lo que más la define.
// Los límites están ajustados con unas 3.000 actuaciones reales de Ranked, para que ninguna definición salga siempre.
import { Actuacion, Ronda } from './tipos';

export interface Definicion {
  titulo: string;
  texto: string;
}

interface Contexto extends Actuacion {
  extra: number;
  modo: string;
  d: number;
  /** Parte del equipo que ha hecho el jugador, de 0 a 1. */
  parte: (c: keyof Actuacion) => number;
  /** Es quien más tiene de los seis. */
  mas: (c: keyof Actuacion) => boolean;
  /** Es quien menos tiene de su equipo. */
  menos: (c: keyof Actuacion) => boolean;
  bajas: number;
  bajasRival: number;
  danoEquipo: number;
  danoRival: number;
}
type Regla = [titulo: string, si: (c: Contexto) => boolean, texto: (c: Contexto) => string];

const n = (x: number) => Math.round(x).toLocaleString('es');
const pct = (x: number) => `${Math.round(x * 100)} %`;
const plural = (x: number, uno: string, varios: string) => `${n(x)} ${x === 1 ? uno : varios}`;
const bajas = (x: number) => plural(x, 'baja', 'bajas');
const muertes = (x: number) => plural(x, 'muerte', 'muertes');
export const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// Se usa la primera que se cumple: van de la más rara a la más corriente.
const VICTORIA: Regla[] = [
  ['Ejército de una persona', (c) => c.k >= 5 && c.parte('k') >= 0.6 && c.parte('dano') >= 0.4, (c) => `${bajas(c.k)} de las ${n(c.bajas)} del equipo y el ${pct(c.parte('dano'))} del daño.`],
  ['Doblete', (c) => c.modo === 'brawlBall' && c.extra >= 2, (c) => `${plural(c.extra, 'gol', 'goles')} para cerrar la ronda.`],
  ['Intocable', (c) => c.m === 0 && c.k >= 3, (c) => `${bajas(c.k)} sin morir ni una vez.`],
  ['Reventacajas', (c) => c.modo === 'heist' && c.extra >= 20_000 && c.parte('extra') >= 0.5, (c) => `${n(c.extra)} de daño a la caja, el ${pct(c.parte('extra'))} del equipo.`],
  ['Guardián de las gemas', (c) => c.modo === 'gemGrab' && c.extra >= 7 && c.mas('extra'), (c) => `${n(c.extra)} gemas a buen recaudo.`],
  ['Cazarrecompensas', (c) => c.modo === 'bounty' && c.extra >= 8 && c.mas('extra'), (c) => `${n(c.extra)} estrellas, más que nadie.`],
  ['Dueño de la zona', (c) => c.modo === 'hotZone' && c.mas('extra') && c.parte('extra') >= 0.42, (c) => `${n(c.extra)} segundos pisando la zona, el ${pct(c.parte('extra'))} del equipo.`],
  ['Máquina de daño', (c) => c.mas('dano') && c.parte('dano') >= 0.42, (c) => `${n(c.dano)} de daño, el ${pct(c.parte('dano'))} del equipo.`],
  ['Ángel de la guarda', (c) => c.mas('cura') && c.cura >= 15_000 && c.parte('cura') >= 0.5, (c) => `${n(c.cura)} de curación, el ${pct(c.parte('cura'))} del equipo.`],
  ['Cazador', (c) => c.mas('k') && c.k >= 4, (c) => `${bajas(c.k)}, más que nadie en la ronda.`],
  ['Muro', (c) => c.mas('recibido') && c.k >= c.m, (c) => `Aguantó ${n(c.recibido)} de daño ${c.m ? `con ${muertes(c.m)}` : 'sin morir'}.`],
  ['Gol de la victoria', (c) => c.modo === 'brawlBall' && c.extra === 1, () => 'Uno de los goles lleva su firma.'],
  ['Sin despeinarse', (c) => c.m === 0, (c) => `Ni una muerte en ${reloj(c.d)}.`],
  ['Kamikaze', (c) => c.m >= 5 && c.m > c.k, (c) => `${muertes(c.m)}, pero mereció la pena.`],
  ['Visto y no visto', (c) => c.d > 0 && c.d <= 80, (c) => `Resuelta en ${reloj(c.d)}.`],
  ['Paliza', (c) => c.bajas >= 8 && c.bajas >= 1.8 * c.bajasRival, (c) => `${n(c.bajas)} bajas del equipo por ${n(c.bajasRival)} del rival.`],
  ['Contra todo pronóstico', (c) => c.bajas < c.bajasRival && c.danoEquipo < c.danoRival, () => 'El rival hizo más daño y más bajas, y aun así perdió.'],
  ['De la mano del equipo', (c) => c.menos('dano') && c.menos('k'), () => 'Esta vez tiraron del carro los compañeros.'],
  ['Buen duelista', (c) => c.k >= 3 && c.k >= 1.5 * c.m, (c) => `${bajas(c.k)} y ${muertes(c.m)}.`],
  ['Por los pelos', (c) => c.d >= 130 && Math.abs(c.bajas - c.bajasRival) <= 1, (c) => `${reloj(c.d)} de ronda y las bajas casi igualadas.`],
  ['Trabajo en equipo', () => true, (c) => `${bajas(c.k)} y el ${pct(c.parte('dano'))} del daño: ganaron entre los tres.`],
];

const DERROTA: Regla[] = [
  ['Solo ante el peligro', (c) => (c.k >= 4 && c.parte('k') >= 0.6) || c.parte('dano') >= 0.5, (c) => `${bajas(c.k)} y el ${pct(c.parte('dano'))} del daño del equipo, y no bastó.`],
  ['Gol en vano', (c) => c.modo === 'brawlBall' && c.extra >= 1, (c) => `${plural(c.extra, 'gol', 'goles')}, pero el rival marcó más.`],
  ['Gemas perdidas', (c) => c.modo === 'gemGrab' && c.extra >= 7, (c) => `${n(c.extra)} gemas en la mano y la ronda se fue.`],
  ['La caja aguantó', (c) => c.modo === 'heist' && c.extra >= 22_000 && c.parte('extra') >= 0.5, (c) => `${n(c.extra)} de daño a la caja, y aun así no cayó antes.`],
  ['Estrellas sin premio', (c) => c.modo === 'bounty' && c.extra >= 8 && c.mas('extra'), (c) => `${n(c.extra)} estrellas, más que nadie, y no bastaron.`],
  ['Zona sin premio', (c) => c.modo === 'hotZone' && c.mas('extra'), (c) => `${n(c.extra)} segundos en la zona, más que nadie, y no llegó.`],
  ['Daño sin premio', (c) => c.mas('dano'), (c) => `${n(c.dano)} de daño, el que más de los seis.`],
  ['Curar no bastó', (c) => c.mas('cura') && c.cura >= 15_000, (c) => `${n(c.cura)} de curación, más que nadie.`],
  ['En el punto de mira', (c) => c.m >= 4 && c.mas('m'), (c) => `${muertes(c.m)}: el rival fue siempre a por su brawler.`],
  ['Faltó rematar', (c) => c.k === 0 && c.parte('dano') >= 0.33, (c) => `${n(c.dano)} de daño y ninguna baja.`],
  ['Sin puntería', (c) => c.k === 0, (c) => `Ni una baja en ${reloj(c.d)}.`],
  ['Por su parte no quedó', (c) => c.k >= 3 && c.k >= 1.5 * c.m, (c) => (c.m ? `${bajas(c.k)} y solo ${muertes(c.m)}.` : `${bajas(c.k)} sin morir ni una vez.`)],
  ['Arrasados', (c) => c.bajasRival >= 8 && c.bajasRival >= 1.8 * c.bajas, (c) => `${n(c.bajasRival)} bajas del rival por ${n(c.bajas)} del equipo.`],
  ['Visto y no visto', (c) => c.d > 0 && c.d <= 80, (c) => `Se fue en ${reloj(c.d)}.`],
  ['Se escapó', (c) => c.bajas > c.bajasRival, () => 'Más bajas que el rival, pero ganaron ellos.'],
  ['Día gris', (c) => c.menos('dano') && c.menos('k'), (c) => `${bajas(c.k)} y el ${pct(c.parte('dano'))} del daño del equipo.`],
  ['Por poco', (c) => c.bajasRival - c.bajas <= 1, () => 'Las bajas acabaron casi igualadas.'],
  ['Superados', () => true, (c) => `${bajas(c.k)} y ${muertes(c.m)}; el rival fue mejor.`],
];

const EMPATE: Regla[] = [
  ['Empate con honores', (c) => c.mas('dano') || c.mas('k'), (c) => `${bajas(c.k)} y ${n(c.dano)} de daño sin que nadie se la llevara.`],
  ['Tablas', () => true, (c) => `${reloj(c.d)} y nadie pudo cerrarla.`],
];

/** Lo que define la ronda para el jugador buscado. Null si la API no ha dado las estadísticas. */
export function definir(r: Ronda): Definicion | null {
  const yo = r.j[r.yo]?.s;
  const equipo = r.j.slice(0, 3).flatMap((p) => p.s ?? []);
  const rival = r.j.slice(3).flatMap((p) => p.s ?? []);
  if (!yo || equipo.length < 3 || rival.length < 3) return null;
  const suma = (l: Actuacion[], c: keyof Actuacion) => l.reduce((t, s) => t + (s[c] ?? 0), 0);
  const valor = (c: keyof Actuacion) => yo[c] ?? 0;
  const contexto: Contexto = {
    ...yo,
    extra: yo.extra ?? 0,
    modo: r.mapa.mode,
    d: r.d,
    parte: (c) => valor(c) / Math.max(1, suma(equipo, c)),
    mas: (c) => valor(c) > 0 && [...equipo, ...rival].filter((s) => (s[c] ?? 0) >= valor(c)).length === 1,
    menos: (c) => equipo.every((s) => (s[c] ?? 0) >= valor(c)),
    bajas: suma(equipo, 'k'),
    bajasRival: suma(rival, 'k'),
    danoEquipo: suma(equipo, 'dano'),
    danoRival: suma(rival, 'dano'),
  };
  const [titulo, , texto] = (r.res > 0 ? VICTORIA : r.res < 0 ? DERROTA : EMPATE).find(([, si]) => si(contexto))!;
  return { titulo, texto: texto(contexto) };
}

/** Una partida de Ranked: las rondas que comparten mapa, jugadores y brawlers. */
export interface Encuentro {
  id: number;
  /** De la primera a la última. */
  rondas: Ronda[];
  ganadas: number;
  perdidas: number;
  /** Null si no se sabe cómo acabó. */
  res: 1 | 0 | -1 | null;
  /** Cómo se ganó o se perdió, si se conocen al menos dos rondas. */
  lema: string;
}

const MISMA_PARTIDA = 20 * 60_000;
const firma = (r: Ronda) => `${r.mapa.name}|${r.j.map((p) => p.tag + p.b).sort().join()}`;

function lema(rondas: Ronda[], res: Encuentro['res']): string {
  const s = rondas.map((r) => (r.res > 0 ? 'G' : r.res < 0 ? 'P' : 'E')).join('');
  if (rondas.length < 2 || !res) return '';
  if (s === 'GG') return 'Sin ceder una ronda';
  if (s === 'PP') return 'Sin opción';
  if (s.includes('E')) return 'Con empate por medio';
  return res > 0 ? (s[0] === 'P' ? 'Remontada' : 'Decidida en la última') : s[0] === 'G' ? 'Se dejó remontar' : 'Perdida en la última';
}

/** Junta las rondas en partidas, de la más reciente a la más antigua. */
export function agrupar(rondas: readonly Ronda[]): Encuentro[] {
  const grupos: Ronda[][] = [];
  for (const r of [...rondas].sort((a, b) => a.t - b.t)) {
    const ultimo = grupos.at(-1);
    const previa = ultimo?.at(-1);
    // Con jugador estelar la partida ya había acabado.
    if (previa && previa.estrella < 0 && r.t - previa.t < MISMA_PARTIDA && firma(previa) === firma(r)) ultimo!.push(r);
    else grupos.push([r]);
  }
  return grupos.reverse().map((g) => {
    const [ganadas, perdidas, final] = [g.filter((r) => r.res > 0).length, g.filter((r) => r.res < 0).length, g.at(-1)!];
    // Quien gana la última ronda gana la partida.
    const res = ganadas >= 2 ? 1 : perdidas >= 2 ? -1 : final.estrella >= 0 ? final.res : null;
    return { id: g[0].t, rondas: g, ganadas, perdidas, res, lema: lema(g, res) };
  });
}

export interface Balance {
  ganadas: number;
  perdidas: number;
  /** De 0 a 100; null si no hay ninguna decidida. */
  pct: number | null;
  rondas: number;
  k: number;
  m: number;
  kd: number;
  dps: number;
}

/** Partidas ganadas y perdidas, y las estadísticas del jugador en todas sus rondas. */
export function balance(lista: readonly Encuentro[]): Balance {
  const [ganadas, perdidas] = [1, -1].map((x) => lista.filter((e) => e.res === x).length);
  const rondas = lista.flatMap((e) => e.rondas);
  const con = rondas.flatMap((r) => (r.j[r.yo].s ? [{ d: r.d, s: r.j[r.yo].s! }] : []));
  const suma = (f: (x: (typeof con)[number]) => number) => con.reduce((t, x) => t + f(x), 0);
  const [k, m] = [suma((x) => x.s.k), suma((x) => x.s.m)];
  return {
    ganadas,
    perdidas,
    pct: ganadas + perdidas ? Math.round((100 * ganadas) / (ganadas + perdidas)) : null,
    rondas: rondas.length,
    k,
    m,
    kd: k / Math.max(1, m),
    dps: Math.round(suma((x) => x.s.dano) / Math.max(1, suma((x) => x.d))),
  };
}

/** Partidas seguidas con el mismo resultado, contando desde la última: positivo si las gana, negativo si las pierde. */
export function racha(lista: readonly Encuentro[]): number {
  const decididas = lista.filter((e) => e.res);
  const cambio = decididas.findIndex((e) => e.res !== decididas[0].res);
  return decididas.length ? decididas[0].res! * (cambio < 0 ? decididas.length : cambio) : 0;
}

/** La definición que más se repite, si sale al menos dos veces. */
export function sello(lista: readonly Encuentro[]): { titulo: string; veces: number } | null {
  const veces = new Map<string, number>();
  for (const r of lista.flatMap((e) => e.rondas)) {
    const d = definir(r);
    if (d) veces.set(d.titulo, (veces.get(d.titulo) ?? 0) + 1);
  }
  const [mejor] = [...veces].sort((a, b) => b[1] - a[1]);
  return mejor && mejor[1] >= 2 ? { titulo: mejor[0], veces: mejor[1] } : null;
}

/** Reparte las partidas por brawler, mapa o lo que diga `de`, de lo más jugado a lo menos. */
export function repartir(lista: readonly Encuentro[], de: (r: Ronda) => string): { clave: string; ronda: Ronda; b: Balance }[] {
  const grupos = new Map<string, Encuentro[]>();
  for (const e of lista) {
    const k = de(e.rondas[0]);
    grupos.set(k, [...(grupos.get(k) ?? []), e]);
  }
  return [...grupos].map(([clave, l]) => ({ clave, ronda: l[0].rondas[0], b: balance(l) })).sort((a, b) => b.b.rondas - a.b.rondas);
}
