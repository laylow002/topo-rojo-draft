// Todo lo que llega de fuera (lo guardado en el navegador, los datos publicados) se comprueba antes de usarlo: un valor
// estropeado no puede dejar la web en blanco.
import { Pro, Stats } from './tipos';

type Objeto = Record<string, unknown>;
export const esObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x);
const esId = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0;
export const ids = (x: unknown): number[] => (Array.isArray(x) ? [...new Set(x.filter(esId))] : []);
const texto = (x: unknown, maximo: number) => (typeof x === 'string' ? x.slice(0, maximo) : '');

/** Los brawlers que usa el jugador: marcados a mano (sin tag ni nombre) o leídos de su perfil. */
export interface Perfil {
  tag: string;
  nombre: string;
  ids: number[];
}
export type OrdenLista = 'calidad' | 'nombre' | 'nota';
export interface Guardado {
  mapa?: number;
  primero?: 'azul' | 'rojo';
  perfil?: Perfil | null;
  soloMios?: boolean;
  ordenLista?: OrdenLista;
}

/** Ajustes guardados. Lo que no sea válido se descarta y se usa el valor de siempre. */
export function limpiarGuardado(x: unknown): Guardado {
  if (!esObjeto(x)) return {};
  const p = x['perfil'];
  const perfil = esObjeto(p) ? { tag: texto(p['tag'], 20), nombre: texto(p['nombre'], 40), ids: ids(p['ids']) } : null;
  const orden = x['ordenLista'];
  return {
    mapa: esId(x['mapa']) ? x['mapa'] : undefined,
    primero: x['primero'] === 'rojo' ? 'rojo' : 'azul',
    perfil: perfil?.ids.length ? perfil : null,
    soloMios: x['soloMios'] === true && !!perfil?.ids.length,
    ordenLista: orden === 'nombre' || orden === 'nota' ? orden : 'calidad',
  };
}

export interface Partida {
  /** Momento en que se guardó, en milisegundos; también la identifica. */
  t: number;
  mapa: string;
  modo: string;
  /** Probabilidad que daba la app a tu equipo, en %. */
  pct: number;
  gana: boolean;
  azul: number[];
  rojo: number[];
  /** El draft completo, para volver a abrirlo. */
  codigo: string;
}

export function limpiarPartidas(x: unknown): Partida[] {
  if (!Array.isArray(x)) return [];
  const vistos = new Set<number>();
  return x.flatMap((p) => {
    if (!esObjeto(p) || !esId(p['t']) || vistos.has(p['t']) || typeof p['codigo'] !== 'string') return [];
    vistos.add(p['t']);
    return [{
      t: p['t'],
      mapa: texto(p['mapa'], 60),
      modo: texto(p['modo'], 30),
      pct: typeof p['pct'] === 'number' && Number.isFinite(p['pct']) ? p['pct'] : 50,
      gana: p['gana'] === true,
      azul: ids(p['azul']).slice(0, 3),
      rojo: ids(p['rojo']).slice(0, 3),
      codigo: p['codigo'].slice(0, 200),
    }];
  });
}

export interface Entrenado {
  t: number;
  /** Nota del draft, de 0 a 100. */
  nota: number;
}

export function limpiarEntrenos(x: unknown): Entrenado[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((e) =>
    esObjeto(e) && esId(e['t']) && typeof e['nota'] === 'number' && e['nota'] >= 0 && e['nota'] <= 100 ? [{ t: e['t'], nota: e['nota'] }] : [],
  );
}

/** Devuelve las estadísticas si tienen la forma esperada; si no, null y se usa el modelo base. */
export function comprobarStats(x: unknown): Stats | null {
  if (!esObjeto(x) || x['v'] !== 1 || typeof x['games'] !== 'number' || typeof x['updatedAt'] !== 'string') return null;
  if (![x['brawlers'], x['syn'], x['vs']].every(esObjeto) || !Array.isArray(x['maps'])) return null;
  const mapaBien = (m: unknown) =>
    esObjeto(m) && typeof m['name'] === 'string' && typeof m['mode'] === 'string' && typeof m['games'] === 'number' && esObjeto(m['b']);
  return x['maps'].every(mapaBien) ? (x as unknown as Stats) : null;
}

export function comprobarPro(x: unknown): Pro | null {
  if (!esObjeto(x) || !esObjeto(x['mundial']) || !esObjeto(x['entrenamientos'])) return null;
  return Array.isArray(x['mundial']['maps']) && esObjeto(x['entrenamientos']['b']) ? (x as unknown as Pro) : null;
}
