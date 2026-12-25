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
  maps: (Mapa & { games: number; b: Record<string, Par> })[];
  /** "a-b" con a < b: victorias jugando juntos. */
  syn: Record<string, Par>;
  /** "a-b" con a < b: victorias de a contra b. */
  vs: Record<string, Par>;
}

export interface Motivo {
  tono: 'bien' | 'mal' | 'dato';
  texto: string;
}

export interface Recomendacion {
  brawler: Brawler;
  /** 0-100; 50 es un pick neutro. */
  nota: number;
  motivos: Motivo[];
}
