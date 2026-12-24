// Conocimiento base del juego. Es una estimación a mano, no una estadística: se usa cuando faltan
// partidas y pierde peso conforme llegan datos reales. Para ajustar un brawler, cambia su línea.

export type Rasgo =
  | 'tanque' // aguanta y entra en cuerpo a cuerpo
  | 'asesino' // se lanza sobre un objetivo
  | 'sniper' // daño a mucha distancia
  | 'lanzador' // dispara por encima de muros
  | 'antitanque' // derrite vida alta de cerca
  | 'frena' // aturde, empuja o ralentiza a quien entra
  | 'control' // niega zona
  | 'dps' // daño sostenido, clave contra la caja fuerte
  | 'cura'
  | 'apoyo'
  | 'rompe' // rompe muros
  | 'invoca' // torretas o mascotas
  | 'movil';

export interface Perfil {
  /** 1 = cuerpo a cuerpo, 5 = francotirador. */
  alcance: number;
  /** 1 = muy frágil, 5 = tanque. */
  vida: number;
  rasgos: ReadonlySet<Rasgo>;
}

const TABLA = `
Shelly|3|3|antitanque frena rompe
Colt|4|2|dps rompe antitanque
Bull|2|5|tanque antitanque dps movil
Brock|5|2|sniper rompe dps
Rico|4|2|dps antitanque
Spike|4|2|antitanque control frena dps
Barley|4|2|lanzador control dps
Jessie|4|3|invoca control
Nita|3|3|invoca antitanque frena
Dynamike|4|2|lanzador rompe frena
El Primo|1|5|tanque movil frena
Mortis|1|3|asesino movil
Crow|4|2|control frena movil
Poco|3|4|cura apoyo
Bo|4|3|control frena
Piper|5|1|sniper
Pam|4|5|cura apoyo antitanque control
Tara|3|3|control antitanque
Darryl|2|5|tanque movil dps antitanque
Penny|4|3|invoca control
Frank|2|5|tanque frena
Gene|4|3|control apoyo frena
Tick|5|1|lanzador control
Leon|3|2|asesino movil
Rosa|2|5|tanque control
Carl|3|4|rompe dps antitanque
Bibi|2|4|tanque frena movil
8-Bit|4|4|dps apoyo antitanque
Sandy|3|3|control apoyo
Bea|5|2|sniper frena antitanque
Emz|3|3|control antitanque frena
Mr. P|4|3|invoca control
Max|4|3|apoyo movil
Jacky|2|5|tanque frena antitanque
Gale|4|3|frena control
Nani|4|2|sniper dps antitanque
Sprout|4|2|lanzador control frena
Surge|3|3|antitanque dps
Colette|4|3|antitanque dps
Amber|4|2|control dps antitanque
Lou|4|3|control frena
Byron|5|2|sniper cura apoyo
Edgar|1|3|asesino movil
Ruffs|4|2|apoyo rompe
Stu|3|3|movil frena rompe
Belle|5|2|sniper control
Squeak|4|3|control
Grom|5|2|lanzador rompe
Buzz|1|4|asesino movil frena
Griff|3|3|control antitanque rompe
Ash|2|5|tanque dps
Meg|4|4|tanque dps
Lola|4|3|dps control
Fang|1|3|asesino movil
Eve|4|2|invoca control movil
Janet|5|2|sniper movil
Bonnie|5|4|sniper rompe
Otis|4|3|frena control antitanque
Sam|1|4|asesino movil
Gus|5|2|apoyo cura
Buster|2|5|tanque apoyo antitanque
Chester|3|3|antitanque frena
Gray|4|2|apoyo movil
Mandy|5|2|sniper
R-T|4|3|control dps
Willow|4|2|lanzador control
Maisie|4|3|frena antitanque
Hank|2|5|tanque control
Cordelius|2|3|asesino movil
Doug|1|5|cura apoyo
Pearl|4|4|dps antitanque
Chuck|3|4|dps movil
Charlie|4|3|control frena
Mico|1|3|asesino movil
Kit|1|3|apoyo asesino cura
Larry & Lawrie|4|3|lanzador control invoca
Melodie|3|3|asesino movil
Angelo|5|1|sniper movil
Draco|2|5|tanque dps antitanque
Lily|1|3|asesino
Berry|4|2|lanzador cura apoyo
Clancy|4|3|dps antitanque
Moe|3|3|antitanque dps movil
Kenji|2|3|asesino movil antitanque
Shade|1|3|asesino movil
Juju|4|3|lanzador control invoca
Meeple|4|3|control apoyo
Ollie|2|5|tanque frena movil
Lumi|4|2|dps antitanque frena
Finx|4|3|control apoyo
Jae-Yong|4|3|apoyo cura
Kaze|2|3|asesino movil
Alli|1|3|asesino movil
Trunk|2|5|tanque control
Mina|3|3|antitanque movil frena
Ziggy|4|2|control
Pierce|5|2|sniper
Gigi|1|3|asesino movil
Glowy|3|3|cura apoyo
Sirius|4|3|invoca control
Najia|4|3|control antitanque
Damian|2|5|tanque frena
Starr Nova|2|3|asesino movil
Bolt|1|5|tanque movil
Nori|2|3|asesino movil frena
Wendy|4|3|apoyo frena
Cosmo|3|3|control frena
Vince|3|3|control dps
Thunder Frogs|4|2|lanzador control
Rey|5|2|sniper apoyo
Ruby|4|2|dps apoyo
`;

const POR_CLASE: Record<string, [number, number, Rasgo[]]> = {
  Tank: [2, 5, ['tanque']],
  Assassin: [2, 3, ['asesino', 'movil']],
  Marksman: [5, 2, ['sniper']],
  Artillery: [4, 2, ['lanzador', 'control']],
  Controller: [4, 3, ['control']],
  Support: [4, 3, ['apoyo']],
  'Damage Dealer': [4, 3, ['dps']],
};

export const clave = (nombre: string) => nombre.toLowerCase().replace(/[^a-z0-9]/g, '');

const PERFILES = new Map<string, Perfil>(
  TABLA.trim()
    .split('\n')
    .map((linea) => {
      const [nombre, alcance, vida, rasgos] = linea.split('|');
      return [
        clave(nombre),
        { alcance: +alcance, vida: +vida, rasgos: new Set(rasgos.split(' ') as Rasgo[]) },
      ];
    }),
);

export function perfil(nombre: string, clase: string): Perfil {
  const hit = PERFILES.get(clave(nombre));
  if (hit) return hit;
  const [alcance, vida, rasgos] = POR_CLASE[clase] ?? [3, 3, []];
  return { alcance, vida, rasgos: new Set(rasgos) };
}

export interface Terreno {
  /** Líneas de visión largas. */
  abierto: number;
  arbustos: number;
  /** Muros que dan cobertura. */
  muros: number;
}

const TERRENOS: Record<string, [number, number, number]> = {
  doubleswoosh: [0.5, 0.8, 0.3],
  gemfort: [0.45, 0.7, 0.4],
  hardrockmine: [0.5, 0.5, 0.45],
  undermine: [0.5, 0.6, 0.4],
  centerstage: [0.45, 0.6, 0.45],
  pinballdreams: [0.5, 0.4, 0.55],
  sneakyfields: [0.35, 0.7, 0.55],
  tripledribble: [0.55, 0.2, 0.5],
  bellesrock: [0.35, 0.3, 0.75],
  flaringphoenix: [0.4, 0.6, 0.6],
  newhorizons: [0.6, 0.35, 0.45],
  outintheopen: [0.75, 0.35, 0.4],
  duelingbeetles: [0.45, 0.4, 0.6],
  openbusiness: [0.6, 0.3, 0.45],
  parallelplays: [0.5, 0.45, 0.5],
  ringoffire: [0.7, 0.55, 0.3],
  bridgetoofar: [0.7, 0.3, 0.2],
  hotpotato: [0.4, 0.5, 0.6],
  kaboomcanyon: [0.5, 0.45, 0.45],
  safezone: [0.55, 0.45, 0.45],
  dryseason: [0.7, 0.35, 0.4],
  hideout: [0.75, 0.35, 0.4],
  layercake: [0.55, 0.6, 0.6],
  shootingstar: [0.9, 0.2, 0.3],
};

export function terreno(mapa: string): Terreno {
  const [abierto, arbustos, muros] = TERRENOS[clave(mapa)] ?? [0.5, 0.45, 0.45];
  return { abierto, arbustos, muros };
}

const MODOS: Record<string, Partial<Record<Rasgo, number>>> = {
  heist: { dps: 0.16, apoyo: -0.06, asesino: -0.06, cura: -0.05, control: -0.03, tanque: 0.02 },
  brawlBall: { tanque: 0.05, rompe: 0.05, frena: 0.05, antitanque: 0.04, movil: 0.04, sniper: -0.07 },
  gemGrab: { control: 0.07, apoyo: 0.05, invoca: 0.04, cura: 0.04, tanque: -0.03 },
  hotZone: { control: 0.08, cura: 0.05, antitanque: 0.04, lanzador: 0.04, tanque: 0.03, sniper: -0.07 },
  knockout: { sniper: 0.08, lanzador: 0.05, control: 0.02, tanque: -0.07, asesino: -0.02 },
  bounty: { sniper: 0.11, lanzador: 0.03, control: 0.02, tanque: -0.1, asesino: -0.03 },
};

/** Ventaja estimada (en log-odds) de un perfil en un mapa. */
export function encaje(p: Perfil, mapa: string, modo: string): number {
  const t = terreno(mapa);
  const r = p.rasgos;
  let x = (t.abierto - 0.5) * (p.alcance - 3) * 0.12;
  if (r.has('lanzador')) x += (t.muros - 0.45) * 0.4;
  if (r.has('tanque') || r.has('asesino')) x += (t.arbustos - 0.45) * 0.22;
  for (const [rasgo, peso] of Object.entries(MODOS[modo] ?? {})) if (r.has(rasgo as Rasgo)) x += peso;
  return x;
}

function castiga(a: Perfil, b: Perfil): number {
  const [ra, rb] = [a.rasgos, b.rasgos];
  let x = 0;
  if (rb.has('tanque')) {
    if (ra.has('antitanque')) x += 0.12;
    if (ra.has('frena')) x += 0.05;
  }
  if (rb.has('asesino')) {
    if (ra.has('frena')) x += 0.1;
    if (ra.has('antitanque')) x += 0.05;
    if (ra.has('tanque')) x += 0.05;
  }
  if (ra.has('asesino')) {
    if (rb.has('lanzador')) x += 0.13;
    if (rb.has('sniper')) x += 0.09;
    if (rb.has('cura') && b.vida < 4) x += 0.03;
  }
  if (ra.has('tanque') && (rb.has('lanzador') || rb.has('sniper'))) x += 0.03;
  if (ra.has('lanzador') && rb.has('control') && !rb.has('movil') && !rb.has('lanzador')) x += 0.05;
  if (ra.has('rompe') && rb.has('lanzador')) x += 0.05;
  if (ra.has('invoca') && rb.has('sniper')) x += 0.05;
  return x;
}

/** Ventaja estimada de `a` contra `b`: antisimétrica. */
export function duelo(a: Perfil, b: Perfil): number {
  return castiga(a, b) - castiga(b, a);
}

/** Ventaja estimada de jugar juntos. */
export function pareja(a: Perfil, b: Perfil): number {
  const par = (x: Rasgo, y: Rasgo) =>
    (a.rasgos.has(x) && b.rasgos.has(y)) || (a.rasgos.has(y) && b.rasgos.has(x));
  const ambos = (x: Rasgo) => a.rasgos.has(x) && b.rasgos.has(x);
  let v = 0;
  if (par('cura', 'tanque')) v += 0.07;
  if (par('apoyo', 'asesino')) v += 0.04;
  if (par('rompe', 'sniper')) v += 0.04;
  if (par('control', 'sniper')) v += 0.03;
  if (par('control', 'asesino')) v += 0.03;
  if (par('lanzador', 'frena')) v += 0.03;
  if (ambos('lanzador')) v -= 0.08;
  if (ambos('asesino')) v -= 0.07;
  if (ambos('cura')) v -= 0.07;
  if (ambos('sniper')) v -= 0.04;
  if (ambos('tanque')) v -= 0.03;
  return v;
}
