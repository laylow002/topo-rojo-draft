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
    mapa.sets = (mapa.sets ?? 0) * f;
    for (const id of Object.keys((mapa.bans ??= {}))) mapa.bans[id] *= f;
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
  // Las partidas de un mismo enfrentamiento (al mejor de tres) comparten jugadores, picks y baneos.
  const draft = [item.event.map, ...jugadores.map((p) => `${p.tag}:${p.brawler.id}`).sort()].join();
  const hash = createHash('sha256').update(item.battleTime + [...tags].sort().join()).digest('base64url').slice(0, 10);
  return {
    hash,
    dia: Math.floor(fecha / DIA),
    tags,
    rangos,
    draft,
    // Cada jugador trae el brawler que baneó (desde la actualización de noviembre de 2026).
    bans: [...new Set(jugadores.map((p) => p.bannedBrawler?.id).filter(Boolean))],
    mapa: { id: item.event.id, name: item.event.map, mode: item.event.mode ?? b.mode },
    gana: b.teams[ganador].map((p) => p.brawler.id),
    pierde: b.teams[1 - ganador].map((p) => p.brawler.id),
    tagsGana: b.teams[ganador].map((p) => p.tag),
    tagsPierde: b.teams[1 - ganador].map((p) => p.tag),
    nombres: jugadores.map((p) => [p.brawler.id, p.brawler.name]),
  };
}

export const claveMapa = (m) => `${m.mode}:${m.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

function sumar(tabla, clave, victoria, peso) {
  const par = (tabla[clave] ??= [0, 0]);
  par[0] += peso;
  par[1] += victoria * peso;
}

/**
 * Reparte el peso para que un jugador no cuente más de `tope` partidas con el mismo brawler.
 * Sin esto, cuatro especialistas muy buenos hacen que su brawler parezca el mejor del juego.
 */
export function pesar(partidas, tope) {
  const veces = new Map();
  const claves = (ids, tags) => ids.map((id, i) => `${tags[i]}:${id}`);
  for (const p of partidas)
    for (const k of [...claves(p.gana, p.tagsGana), ...claves(p.pierde, p.tagsPierde)]) veces.set(k, (veces.get(k) ?? 0) + 1);
  const peso = (k) => Math.min(1, tope / veces.get(k));
  for (const p of partidas) {
    p.pesosGana = claves(p.gana, p.tagsGana).map(peso);
    p.pesosPierde = claves(p.pierde, p.tagsPierde).map(peso);
  }
  return veces;
}

/** Suma la partida al estado. Devuelve false si ya se había contado. */
export function acumular(estado, p) {
  if (estado.seen[p.hash] !== undefined) return false;
  estado.seen[p.hash] = p.dia;
  estado.games += 1;
  for (const [id, name] of p.nombres) estado.brawlers[id] ??= name;

  const mapa = (estado.maps[claveMapa(p.mapa)] ??= { ...p.mapa, games: 0, b: {} });
  mapa.games += 1;
  mapa.visto = Math.max(mapa.visto ?? 0, p.dia);
  const uno = [1, 1, 1];
  const { pesosGana = uno, pesosPierde = uno } = p;
  for (const [equipo, victoria, pesos] of [[p.gana, 1, pesosGana], [p.pierde, 0, pesosPierde]]) {
    equipo.forEach((id, i) => sumar(mapa.b, id, victoria, pesos[i]));
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const [a, c] = [equipo[i], equipo[j]].sort((x, y) => x - y);
        if (a !== c) sumar(estado.syn, `${a}-${c}`, victoria, Math.min(pesos[i], pesos[j]));
      }
  }
  // Clave "a-b" con a < b; las victorias son las de a.
  p.gana.forEach((g, i) =>
    p.pierde.forEach((d, j) => {
      const peso = Math.min(pesosGana[i], pesosPierde[j]);
      if (g !== d) sumar(estado.vs, g < d ? `${g}-${d}` : `${d}-${g}`, g < d ? 1 : 0, peso);
    }),
  );
  return true;
}

/** Suma los baneos una vez por enfrentamiento, no por partida. Devuelve cuántos enfrentamientos traían baneos. */
export function acumularBaneos(estado, partidas) {
  const vistos = new Set();
  for (const p of partidas) {
    if (!p.bans.length || vistos.has(p.draft)) continue;
    vistos.add(p.draft);
    const mapa = estado.maps[claveMapa(p.mapa)];
    mapa.sets = (mapa.sets ?? 0) + 1;
    mapa.bans ??= {};
    for (const id of p.bans) mapa.bans[id] = (mapa.bans[id] ?? 0) + 1;
  }
  return vistos.size;
}

const nombreClave = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Un mapa sin partidas en estos días ya no está en la rotación. */
const DIAS_ROTACION = 3;

/** Versión pública: redondeada, sin las huellas de partidas y con el conjunto abierto sumado si lo hay. */
export function publicar(estado, minRank, abierto = null) {
  const r = (n) => (n < 100 ? Math.round(n * 10) / 10 : Math.round(n));
  const suma = (tablas) => {
    const t = {};
    for (const [tabla, f] of tablas)
      for (const [k, [g, w]] of Object.entries(tabla)) {
        const par = (t[k] ??= [0, 0]);
        par[0] += g * f;
        par[1] += w * f;
      }
    return Object.fromEntries(Object.entries(t).map(([k, [g, w]]) => [k, [r(g), r(w)]]));
  };
  // El conjunto abierto pesa menos cuantos más días lleve sin actualizarse.
  const dias = abierto ? Math.max(0, (new Date(estado.updatedAt) - new Date(abierto.hasta)) / DIA) : 0;
  const f = 0.5 ** (dias / VIDA_MEDIA_DIAS);
  const ids = new Map(Object.entries(estado.brawlers).map(([id, n]) => [nombreClave(n), +id]));
  const id = (nombre) => ids.get(nombreClave(nombre));
  const pares = (lista, signo) =>
    Object.fromEntries(
      (lista ?? []).flatMap(([a, b, g, w]) => {
        const [x, y] = [id(a), id(b)];
        if (!x || !y) return [];
        return [x < y ? [`${x}-${y}`, [g, w]] : [`${y}-${x}`, [g, signo ? g - w : w]]];
      }),
    );

  const claves = new Set([...Object.keys(estado.maps), ...Object.keys(abierto?.maps ?? {})]);
  const mapas = [...claves].map((k) => {
    const [m, a] = [estado.maps[k], abierto?.maps[k]];
    const deFuera = Object.fromEntries(Object.entries(a?.b ?? {}).flatMap(([n, par]) => (id(n) ? [[id(n), par]] : [])));
    return {
      id: m?.id ?? 0,
      name: m?.name ?? a.name,
      mode: m?.mode ?? a.mode,
      games: r((m?.games ?? 0) + (a?.games ?? 0) * f),
      b: suma([[m?.b ?? {}, 1], [deFuera, f]]),
      sets: r(m?.sets ?? 0),
      bans: Object.fromEntries(Object.entries(m?.bans ?? {}).map(([i, n]) => [i, r(n)])),
      visto: Math.max(m?.visto ?? 0, a?.visto ?? 0),
    };
  });
  const ultimo = Math.max(...mapas.map((m) => m.visto), 0);
  return {
    v: 1,
    updatedAt: estado.updatedAt,
    since: estado.since,
    games: estado.games + (abierto?.games ?? 0),
    minRank,
    brawlers: estado.brawlers,
    maps: mapas.filter((m) => !m.visto || m.visto >= ultimo - DIAS_ROTACION).map(({ visto, ...m }) => m),
    // Las parejas del conjunto abierto ya descuentan la fuerza en el mapa y las nuestras no: no se pueden mezclar.
    ajustado: !!abierto,
    syn: suma([[abierto ? pares(abierto.syn, false) : estado.syn, f]]),
    vs: suma([[abierto ? pares(abierto.vs, true) : estado.vs, f]]),
  };
}
