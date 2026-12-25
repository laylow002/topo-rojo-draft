export type Modo = 'gemGrab' | 'brawlBall' | 'knockout' | 'hotZone' | 'heist' | 'bounty';
export type Lado = 'azul' | 'rojo';

export interface Brawler {
  id: number;
  name: string;
  cls: string;
  /** Calidad, en el orden del juego: 1 inicial, 2 especial ... 7 ultralegendario. */
  rar?: number;
}

export interface Mapa {
  id: number;
  name: string;
  mode: string;
}

export interface Catalogo {
  brawlers: Brawler[];
  maps: Mapa[];
}

/** [partidas, victorias], con más peso para las recientes. */
export type Par = [number, number];

export interface Stats {
  v: number;
  updatedAt: string;
  since: string;
  games: number;
  minRank: number;
  brawlers: Record<string, string>;
  maps: (Mapa & {
    games: number;
    b: Record<string, Par>;
    /** Enfrentamientos con baneos conocidos, y en cuántos se baneó cada brawler. */
    sets?: number;
    bans?: Record<string, number>;
  })[];
  /** En `syn` y `vs` ya se ha descontado lo fuerte que es cada brawler en el mapa: la mitad de victorias es lo normal. */
  ajustado?: boolean;
  /** "a-b" con a < b: victorias jugando juntos. */
  syn: Record<string, Par>;
  /** "a-b" con a < b: victorias de a contra b. */
  vs: Record<string, Par>;
}

/** Lo que eligen los profesionales. Sale de brawlstats.org, que lo lee de la retransmisión oficial y de la API. */
export interface Pro {
  v: number;
  fuente: string;
  mundial: {
    fecha: string;
    sets: number;
    /** b: [picks, victorias, baneos] por brawler. */
    maps: { name: string; mode: string; sets: number; b: Record<string, [number, number, number]> }[];
  };
  /** Partidas de entrenamiento entre equipos profesionales en las que aparece cada brawler. */
  entrenamientos: { fecha: string; partidas: number; b: Record<string, number> };
}

export interface Motivo {
  tono: 'bien' | 'mal' | 'dato' | 'pro';
  texto: string;
}

export interface Recomendacion {
  brawler: Brawler;
  /** 0-100; 50 es un pick neutro. Null si el brawler no se recomienda nunca. */
  nota: number | null;
  motivos: Motivo[];
}

/** Lo que hizo un jugador en una ronda. */
export interface Actuacion {
  k: number;
  m: number;
  dano: number;
  recibido: number;
  cura: number;
  /** Goles, gemas, estrellas, segundos en la zona o daño a la caja; null en Noqueo. */
  extra: number | null;
}

export interface Participante {
  tag: string;
  nombre: string;
  b: number;
  nivel: number;
  /** 1 = Bronce I ... 22 = Pro. */
  rango: number;
  ban: number;
  s: Actuacion | null;
}

/** Una ronda de Ranked. En `j` van primero los tres del equipo del jugador buscado. */
export interface Ronda {
  t: number;
  mapa: Mapa;
  res: 1 | 0 | -1;
  /** Segundos. */
  d: number;
  yo: number;
  /** Posición del jugador estelar en `j`; -1 si no lo hay. */
  estrella: number;
  j: Participante[];
}

export interface FichaJugador {
  tag: string;
  nombre: string;
  icono: number;
  club: string;
  rango: string;
  elo: number;
  mejorRango: string;
  mejorElo: number;
  /** Los que tiene a nivel 11. */
  brawlers: number[];
  rondas: Ronda[];
}
