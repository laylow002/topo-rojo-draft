// Suma a nuestros datos los del conjunto abierto «Brawl Stars Ranked Matches», de Eli Fried (licencia MIT):
// https://huggingface.co/datasets/EliF77/brawlstars-ranked
//
// Es un Parquet por temporada con un enfrentamiento por fila. DuckDB lee solo las columnas necesarias y aquí se
// guardan recuentos, sin tags de jugadores. No trae baneos: esos salen de nuestra recogida.
//
// Variables: MIN_RANK (16), TOPE_ABIERTO (partidas por jugador y brawler en toda la temporada, 12), DIR_DATOS (datos)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { claveMapa, leerFecha, VIDA_MEDIA_DIAS } from './agregador.mjs';

const CONJUNTO = 'EliF77/brawlstars-ranked';
const MIN_RANK = Number(process.env.MIN_RANK || 16);
const TOPE = Number(process.env.TOPE_ABIERTO || 12);
const DIR = process.env.DIR_DATOS || 'datos';
const DESDE = process.env.DESDE; // solo para pruebas: limita las fechas que se leen
const HASTA = process.env.HASTA;

const arbol = await fetch(`https://huggingface.co/api/datasets/${CONJUNTO}/tree/main/data?recursive=true`, {
  signal: AbortSignal.timeout(30_000),
}).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Hugging Face: HTTP ${r.status}`))));
// La ruta acaba dentro de una consulta SQL: solo se aceptan letras, números, puntos y guiones.
const temporada = (f) => Number(/^data\/(?:[\w=-]+\/)*season=season(\d+)\/[\w.-]+\.parquet$/.exec(f.path)?.[1] ?? 0);
const archivo = arbol.filter(temporada).sort((a, b) => temporada(b) - temporada(a))[0];
if (!archivo) throw new Error('El conjunto abierto ya no tiene archivos por temporada');

const version = `${archivo.oid} rango ${MIN_RANK} tope ${TOPE} v2`;
const destino = join(DIR, 'abierto.json');
const previo = await readFile(destino, 'utf8').then(JSON.parse, () => null);
if (previo?.version === version && !DESDE && !HASTA) {
  console.log(`Conjunto abierto sin cambios: ${previo.games} partidas hasta ${previo.hasta}`);
  process.exit(0);
}

const db = await (await DuckDBInstance.create(':memory:')).connect();
const filas = async (sql) => (await db.runAndReadAll(sql)).getRowObjectsJson();
const huecos = [1, 2].flatMap((t) => [0, 1, 2].map((b) => `t${t}_b${b}`));
const url = `https://huggingface.co/datasets/${CONJUNTO}/resolve/main/${archivo.path}`;
const fechas = [DESDE && `battle_time >= '${DESDE}'`, HASTA && `battle_time < '${HASTA}'`].filter(Boolean);

// g1 y g2: partidas ganadas por cada equipo dentro del enfrentamiento.
await db.run(`create table sets as
  select row_number() over () as s, battle_time, mode, map,
    len(string_split(record, 'T1')) - 1 as g1, len(string_split(record, 'T2')) - 1 as g2,
    ${huecos.map((h) => `${h}_name as ${h}, ${h}_tag as ${h}_tag`).join(', ')}
  from '${url}'
  where least(${huecos.map((h) => `${h}_elo`)}) >= ${MIN_RANK} ${fechas.map((f) => `and ${f}`).join(' ')}`);
const [{ hasta }] = await filas('select max(battle_time) as hasta from sets');
if (!hasta) throw new Error('El conjunto abierto no trae partidas de ese rango');
if (!/^\d{8}T\d{6}\.\d{3}Z$/.test(hasta)) throw new Error('El conjunto abierto ha cambiado el formato de las fechas');

// Un jugador no cuenta más de TOPE partidas con el mismo brawler, y lo antiguo pesa menos, igual que en la recogida.
const dia = (t) => `epoch(strptime(${t}, '%Y%m%dT%H%M%S.%gZ')) / 86400`;
await db.run(`create table jugadas as
  with largo as (${huecos.map((h) => `select s, ${h[1]} as equipo, ${h} as b, ${h}_tag as tag, g1 + g2 as g from sets`).join(' union all ')})
  select s, equipo, b, least(1, ${TOPE} / sum(g) over (partition by tag, b)) as peso from largo`);
await db.run(`create table pesos as select s, mode, map, g1, g2,
  power(0.5, (${dia(`'${hasta}'`)} - ${dia('battle_time')}) / ${VIDA_MEDIA_DIAS}) as d from sets`);

const gana = 'case when j.equipo = 1 then g1 else g2 end';
const porMapa = await filas(`select mode, map, b, sum(peso * d * (g1 + g2)) as g, sum(peso * d * ${gana}) as w
  from jugadas j join pesos using (s) group by all`);
// Dos brawlers buenos en Atraco ganan juntos por el mapa, no por combinar bien. Por eso en parejas y counters se
// guardan las victorias de más o de menos sobre las que tocarían por la fuerza de los seis en ese mapa.
await db.run(`create table fuerza as select mode, map, b, ln((w + 100) / (g - w + 100)) as f from (
  select mode, map, b, sum(peso * d * (g1 + g2)) as g, sum(peso * d * ${gana}) as w
  from jugadas j join pesos using (s) group by all)`);
await db.run(`create table esperado as select s, 1 / (1 + exp(-sum(case when equipo = 1 then f else -f end))) as p1
  from jugadas join pesos using (s) join fuerza using (mode, map, b) group by s`);
const sobra = 'case when j.equipo = 1 then g1 - (g1 + g2) * p1 else g2 - (g1 + g2) * (1 - p1) end';
const pares = (mismo) => filas(`select j.b as a, k.b as c, sum(least(j.peso, k.peso) * d * (g1 + g2)) as g,
    sum(least(j.peso, k.peso) * d * ((g1 + g2) / 2 + ${sobra})) as w
  from jugadas j join jugadas k on j.s = k.s and j.equipo ${mismo ? '=' : '<>'} k.equipo and j.b < k.b
  join pesos on pesos.s = j.s join esperado on esperado.s = j.s group by all`);
const [totales, syn, vs] = [
  await filas(`select mode, map, sum(d * (g1 + g2)) as games, count(*) as sets, sum(g1 + g2) as jugadas,
    max(battle_time) as ultima from pesos join (select s, battle_time from sets) using (s) group by all`),
  await pares(true),
  await pares(false),
];

const r = (n) => Math.round(Number(n));
const diaDe = (t) => Math.floor(leerFecha(t) / 86_400_000);
const maps = {};
for (const m of totales) maps[claveMapa({ mode: m.mode, name: m.map })] = { name: m.map, mode: m.mode, games: r(m.games), visto: diaDe(m.ultima), b: {} };
for (const f of porMapa) maps[claveMapa({ mode: f.mode, name: f.map })].b[f.b] = [r(f.g), r(f.w)];
// Los nombres van en mayúsculas, como en la API; los identificadores se ponen al publicar.
const salida = {
  version,
  fuente: `https://huggingface.co/datasets/${CONJUNTO}`,
  hasta: leerFecha(hasta).toISOString(),
  sets: totales.reduce((s, m) => s + Number(m.sets), 0),
  games: totales.reduce((s, m) => s + Number(m.jugadas), 0),
  maps,
  syn: syn.map((f) => [f.a, f.c, r(f.g), r(f.w)]).filter((f) => f[2] > 0),
  vs: vs.map((f) => [f.a, f.c, r(f.g), r(f.w)]).filter((f) => f[2] > 0),
};
await mkdir(DIR, { recursive: true });
await writeFile(destino, JSON.stringify(salida));
console.log(`Conjunto abierto, temporada ${temporada(archivo)}: ${salida.sets} enfrentamientos, ${salida.games} partidas hasta ${salida.hasta}`);
