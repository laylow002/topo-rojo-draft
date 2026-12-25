// Lógica pura del recolector: filtrar partidas, evitar duplicados y acumular victorias.
import { createHash } from 'node:crypto';

export const VIDA_MEDIA_DIAS = 7;
export const MAX_ANTIGUEDAD_DIAS = 3;
const DIA = 86_400_000;

export function estadoVacio() {
  return { v: 1, updatedAt: null, since: null, games: 0, brawlers: {}, maps: {}, syn: {}, vs: {}, seen: {} };
}

/** "20261224T183000.000Z" -> Date */
export function leerFecha(t) {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/.exec(t ?? '');
  return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

/** Reduce el peso de lo antiguo: cada VIDA_MEDIA_DIAS cuenta la mitad. */
export function envejecer(estado, ahora) {
  if (!estado.updatedAt) return;
  const dias = (ahora - new Date(estado.updatedAt)) / DIA;
  if (dias <= 0) return;
  const f = 0.5 ** (dias / VIDA_MEDIA_DIAS);
  const reducir = (tabla) => {
    for (const [k, par] of Object.entries(tabla)) {
      par[0] *= f;
      par[1] *= f;
      if (par[0] < 0.05) delete tabla[k];
    }
  };
  for (const [k, mapa] of Object.entries(estado.maps)) {
    mapa.games *= f;
    reducir(mapa.b);
    if (mapa.games < 0.5) delete estado.maps[k];
  }
  reducir(estado.syn);
  reducir(estado.vs);
  const limite = Math.floor(ahora / DIA) - MAX_ANTIGUEDAD_DIAS - 1;
  for (const [h, dia] of Object.entries(estado.seen)) if (dia < limite) delete estado.seen[h];
}

/** Devuelve la partida normalizada, o null si no sirve para las estadísticas. */
export function normalizar(item, tag, minRank, ahora) {
  const b = item?.battle;
  if (b?.type !== 'soloRanked' || !Array.isArray(b.teams) || b.teams.length !== 2) return null;
  if (b.result !== 'victory' && b.result !== 'defeat') return null;
  if (b.teams.some((t) => t.length !== 3 || t.some((p) => !p.brawler?.id))) return null;
  const fecha = leerFecha(item.battleTime);
  if (!fecha || !item.event?.map || ahora - fecha > MAX_ANTIGUEDAD_DIAS * DIA) return null;

  const jugadores = b.teams.flat();
  // En Ranked, `brawler.trophies` es el rango del jugador: 1 = Bronce I ... 19 = Maestro I, 22 = Pro.
  // Los seis tienen que llegar al mínimo: con la media se colarían jugadores de rango inferior.
  const rangos = jugadores.map((p) => p.brawler.trophies ?? 0);
  if (Math.min(...rangos) < minRank) return null;

  const mio = b.teams.findIndex((t) => t.some((p) => p.tag === tag));
  if (mio < 0) return null;
  const ganador = b.result === 'victory' ? mio : 1 - mio;
  const tags = jugadores.map((p) => p.tag);
  const hash = createHash('sha256').update(item.battleTime + [...tags].sort().join()).digest('base64url').slice(0, 10);
  return {
    hash,
    dia: Math.floor(fecha / DIA),
    tags,
    rangos,
    mapa: { id: item.event.id, name: item.event.map, mode: item.event.mode ?? b.mode },
    gana: b.teams[ganador].map((p) => p.brawler.id),
    pierde: b.teams[1 - ganador].map((p) => p.brawler.id),
    nombres: jugadores.map((p) => [p.brawler.id, p.brawler.name]),
  };
}

const claveMapa = (m) => `${m.mode}:${m.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

function sumar(tabla, clave, victoria) {
  const par = (tabla[clave] ??= [0, 0]);
  par[0] += 1;
  par[1] += victoria;
}

/** Suma la partida al estado. Devuelve false si ya se había contado. */
export function acumular(estado, p) {
  if (estado.seen[p.hash] !== undefined) return false;
  estado.seen[p.hash] = p.dia;
  estado.games += 1;
  for (const [id, name] of p.nombres) estado.brawlers[id] ??= name;

  const mapa = (estado.maps[claveMapa(p.mapa)] ??= { ...p.mapa, games: 0, b: {} });
  mapa.games += 1;
  for (const [equipo, victoria] of [[p.gana, 1], [p.pierde, 0]]) {
    for (const id of equipo) sumar(mapa.b, id, victoria);
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const [a, c] = [equipo[i], equipo[j]].sort((x, y) => x - y);
        if (a !== c) sumar(estado.syn, `${a}-${c}`, victoria);
      }
  }
  // Clave "a-b" con a < b; las victorias son las de a.
  for (const g of p.gana)
    for (const d of p.pierde)
      if (g !== d) sumar(estado.vs, g < d ? `${g}-${d}` : `${d}-${g}`, g < d ? 1 : 0);
  return true;
}

/** Versión pública: redondeada y sin las huellas de partidas. */
export function publicar(estado, minRank) {
  const r = (n) => Math.round(n * 10) / 10;
  const tabla = (t) => Object.fromEntries(Object.entries(t).map(([k, [g, w]]) => [k, [r(g), r(w)]]));
  return {
    v: 1,
    updatedAt: estado.updatedAt,
    since: estado.since,
    games: estado.games,
    minRank,
    brawlers: estado.brawlers,
    maps: Object.values(estado.maps).map((m) => ({ ...m, games: r(m.games), b: tabla(m.b) })),
    syn: tabla(estado.syn),
    vs: tabla(estado.vs),
  };
}
