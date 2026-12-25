// Pasa el perfil y el registro de partidas de la API oficial a lo que enseña la sección Jugador.
import { leerFecha } from './agregador.mjs';

const RESULTADOS = { victory: 1, draw: 0, defeat: -1 };
const NIVEL_MAXIMO = 11;

/** Una ronda de Ranked con los seis jugadores, primero los del equipo de `tag`. Null si no es de Ranked. */
export function ronda(item, tag) {
  const b = item?.battle;
  const res = RESULTADOS[b?.result];
  const fecha = leerFecha(item?.battleTime);
  if (b?.type !== 'soloRanked' || res === undefined || !fecha || !item.event?.map) return null;
  if (!Array.isArray(b.teams) || b.teams.length !== 2 || b.teams.some((t) => t?.length !== 3)) return null;
  const mio = b.teams.findIndex((t) => t.some((p) => p.tag === tag));
  if (mio < 0) return null;
  const seis = [...b.teams[mio], ...b.teams[1 - mio]];
  return {
    t: +fecha,
    mapa: { id: item.event.id, name: item.event.map, mode: item.event.mode ?? b.mode },
    res,
    d: b.duration ?? 0,
    yo: seis.findIndex((p) => p.tag === tag),
    // En Ranked solo hay jugador estelar en la última ronda de cada partida.
    estrella: seis.findIndex((p) => p.tag === b.starPlayer?.tag),
    j: seis.map((p) => ({
      tag: p.tag,
      nombre: p.name,
      b: p.brawler.id,
      nivel: p.brawler.power,
      rango: p.brawler.trophies ?? 0,
      ban: p.bannedBrawler?.id ?? 0,
      s: p.stats
        ? {
            k: p.stats.kills,
            m: p.stats.deaths,
            dano: p.stats.damageDealt,
            recibido: p.stats.damageTaken,
            cura: p.stats.healing,
            // Goles, gemas, estrellas, segundos en la zona o daño a la caja, según el modo. En Noqueo no hay.
            extra: p.stats.modeStat?.value ?? null,
          }
        : null,
    })),
  };
}

export function fichaJugador(tag, jugador, registro) {
  return {
    tag,
    nombre: jugador.name,
    icono: jugador.icon?.id ?? 0,
    club: jugador.club?.name ?? '',
    rango: jugador.rankedRankName ?? '',
    elo: jugador.rankedElo ?? 0,
    mejorRango: jugador.highestAllTimeRankedRankName ?? '',
    mejorElo: jugador.highestAllTimeRankedElo ?? 0,
    brawlers: jugador.brawlers.filter((b) => b.power >= NIVEL_MAXIMO).map((b) => b.id),
    rondas: registro.items.flatMap((i) => ronda(i, tag) ?? []),
  };
}
