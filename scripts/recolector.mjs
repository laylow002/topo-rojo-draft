// Recoge partidas de Ranked de la API oficial de Brawl Stars y actualiza las estadísticas.
//
// Variables:
//   BRAWL_API_TOKEN  clave de https://developer.brawlstars.com (obligatoria)
//   BRAWL_API_BASE   por defecto el proxy de RoyaleAPI, que tiene IP fija (45.79.218.79)
//   MAX_JUGADORES    jugadores consultados por ejecución (12000)
//   MAX_MINUTOS      tiempo máximo de recogida (15)
//   MIN_RANK         rango mínimo de los seis jugadores (16 = Legendario I, 19 = Maestro I, 22 = Pro)
//   TOPE_JUGADOR     partidas que cuenta cada jugador con el mismo brawler en una recogida (4)
//   DIR_DATOS        carpeta con estado.json y stats.json (datos)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { acumular, acumularBaneos, envejecer, estadoVacio, normalizar, pesar, publicar } from './agregador.mjs';
import { limpiarClave } from './clave.mjs';

const TOKEN = limpiarClave(process.env.BRAWL_API_TOKEN);
const BASE = process.env.BRAWL_API_BASE || 'https://bsproxy.royaleapi.dev/v1';
const MAX_JUGADORES = Number(process.env.MAX_JUGADORES || 12000);
const MAX_MS = Number(process.env.MAX_MINUTOS || 15) * 60_000;
const MIN_RANK = Number(process.env.MIN_RANK || 16);
const TOPE_JUGADOR = Number(process.env.TOPE_JUGADOR || 4);
const DIR = process.env.DIR_DATOS || 'datos';
const HILOS = 8;
const REGIONES = (
  'global ES MX AR BR US FR DE IT PL TR JP KR SG PT GB NL BE CH AT SE NO DK FI CZ HU RO GR UA IL ' +
  'CL CO PE EC BO UY VE CR CA AU TW HK MY TH VN ID PH IN SA AE EG MA'
).split(' ');

if (!TOKEN) {
  console.error('Falta BRAWL_API_TOKEN');
  process.exit(1);
}

async function api(ruta, intento = 0) {
  let res;
  try {
    res = await fetch(BASE + ruta, {
      headers: { Authorization: `Bearer ${TOKEN}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    if (intento >= 3) throw err;
    await esperar(1000 * 2 ** intento);
    return api(ruta, intento + 1);
  }
  if (res.ok) return res.json();
  if (res.status === 404) return null;
  if ((res.status === 429 || res.status >= 500) && intento < 4) {
    await esperar(1500 * 2 ** intento);
    return api(ruta, intento + 1);
  }
  const detalle = await res.text();
  const error = new Error(`${ruta}: HTTP ${res.status} ${detalle.slice(0, 200)}`);
  error.fatal = res.status === 401 || res.status === 403;
  throw error;
}

const inicio = Date.now();
await mkdir(DIR, { recursive: true });
let estado = await readFile(join(DIR, 'estado.json'), 'utf8').then(JSON.parse, (err) => {
  if (err.code === 'ENOENT') return estadoVacio();
  throw err;
});
const criterio = `rango ${MIN_RANK}, tope ${TOPE_JUGADOR}, con baneos`;
// Al bajar solo el rango mínimo, lo guardado sigue valiendo: son partidas que también cuentan ahora.
const [, rangoPrevio, resto] = /^rango (\d+), (.*)$/.exec(estado.criterio ?? '') ?? [];
if (Number(rangoPrevio) > MIN_RANK && criterio === `rango ${MIN_RANK}, ${resto}`) {
  console.log(`Cambia el criterio a «${criterio}»: conservo ${Math.round(estado.games)} partidas anteriores`);
  estado.criterio = criterio;
} else if (estado.criterio !== criterio) {
  // Lo guardado ya está sumado: si cambia qué partidas cuentan, o cuánto, hay que empezar de cero.
  if (estado.games) console.log(`Cambia el criterio a «${criterio}»: descarto ${Math.round(estado.games)} partidas anteriores`);
  estado = { ...estadoVacio(), criterio };
}
envejecer(estado, new Date(inicio));

for (const b of (await api('/brawlers'))?.items ?? []) estado.brawlers[b.id] = b.name;

const listas = [];
for (const region of REGIONES) {
  const lista = await api(`/rankings/${region}/players?limit=200`);
  listas.push((lista?.items ?? []).map((p) => p.tag));
}
// Primero los mejores de cada país, luego los siguientes, para que no mande una sola región.
const semillas = [];
for (let i = 0; i < 200; i++) for (const lista of listas) if (lista[i]) semillas.push(lista[i]);

const vistos = new Set();
const prioritarios = []; // vistos en partidas de rango alto: dan muchas más partidas útiles
let consultados = 0;
const partidas = new Map();
let fallos = 0;
const rangos = {};

function siguiente() {
  while (prioritarios.length || semillas.length) {
    const tag = prioritarios.length ? prioritarios.shift() : semillas.shift();
    if (!vistos.has(tag)) {
      vistos.add(tag);
      return tag;
    }
  }
  return null;
}

async function hilo() {
  while (consultados < MAX_JUGADORES && Date.now() - inicio < MAX_MS) {
    const tag = siguiente();
    if (!tag) {
      await esperar(500);
      if (!prioritarios.length && !semillas.length) return;
      continue;
    }
    consultados++;
    try {
      const log = await api(`/players/${encodeURIComponent(tag)}/battlelog`);
      for (const item of log?.items ?? []) {
        const p = normalizar(item, tag, MIN_RANK, new Date(inicio));
        if (!p) continue;
        if (estado.seen[p.hash] === undefined) partidas.set(p.hash, p);
        for (const t of p.tags) if (!vistos.has(t)) prioritarios.push(t);
      }
    } catch (err) {
      if (err.fatal) throw err;
      fallos++;
    }
  }
}

await Promise.all(Array.from({ length: HILOS }, hilo));

if (consultados && fallos / consultados > 0.5) {
  console.error(`Demasiados fallos: ${fallos} de ${consultados}. No guardo nada.`);
  process.exit(1);
}

const veces = pesar([...partidas.values()], TOPE_JUGADOR);
for (const p of partidas.values()) {
  acumular(estado, p);
  for (const r of p.rangos) rangos[r] = (rangos[r] ?? 0) + 1;
}
const enfrentamientos = acumularBaneos(estado, partidas.values());

estado.updatedAt = new Date(inicio).toISOString();
estado.since ??= estado.updatedAt;
await writeFile(join(DIR, 'estado.json'), JSON.stringify(estado));
const abierto = await readFile(join(DIR, 'abierto.json'), 'utf8').then(JSON.parse, () => null);
await writeFile(join(DIR, 'stats.json'), JSON.stringify(publicar(estado, MIN_RANK, abierto)));
if (abierto) console.log(`Sumado el conjunto abierto: ${abierto.games} partidas hasta ${abierto.hasta}`);
console.log(`${consultados} jugadores, ${partidas.size} partidas nuevas, ${estado.games} en total, ${fallos} fallos`);
console.log('Jugadores por rango en las partidas nuevas:', JSON.stringify(rangos));

const conBaneos = [...partidas.values()].filter((p) => p.bans.length).length;
const cuenta = {};
for (const m of Object.values(estado.maps)) for (const [id, n] of Object.entries(m.bans ?? {})) cuenta[id] = (cuenta[id] ?? 0) + n;
const sets = Object.values(estado.maps).reduce((s, m) => s + (m.sets ?? 0), 0);
const masBaneados = Object.entries(cuenta)
  .sort(([, a], [, b]) => b - a)
  .slice(0, 12)
  .map(([id, n]) => `${estado.brawlers[id]} ${((100 * n) / sets).toFixed(1)} %`);
console.log(`${conBaneos} partidas nuevas con baneos (${enfrentamientos} enfrentamientos). Más baneados: ${masBaneados.join(', ')}`);

const porBrawler = {};
for (const [k, n] of veces) {
  const b = (porBrawler[estado.brawlers[k.split(':')[1]]] ??= { partidas: 0, jugadores: 0 });
  b.partidas += n;
  b.jugadores++;
}
const concentrados = Object.entries(porBrawler)
  .sort(([, a], [, b]) => b.partidas / b.jugadores - a.partidas / a.jugadores)
  .slice(0, 12)
  .map(([n, b]) => `${n} ${b.partidas}/${b.jugadores}`);
console.log('Brawlers en manos de menos jugadores (partidas/jugadores):', concentrados.join(', '));
