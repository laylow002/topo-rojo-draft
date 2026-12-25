// Descarga el catálogo de brawlers y mapas de BrawlAPI y lo deja recortado en public/data/catalogo.json.
// Uso: npm run catalogo
import { writeFile } from 'node:fs/promises';

const API = 'https://api.brawlapi.com/v1';

// Mapas de Ranked de la temporada del 19-11-2026. Cuando hay estadísticas, la app usa los mapas que aparecen en ellas.
const POOL = {
  gemGrab: ['Double Swoosh', 'Gem Fort', 'Hard Rock Mine', 'Undermine'],
  brawlBall: ['Center Stage', 'Pinball Dreams', 'Sneaky Fields', 'Triple Dribble'],
  knockout: ['Belles Rock', 'Flaring Phoenix', 'New Horizons', 'Out In The Open'],
  hotZone: ['Dueling Beetles', 'Open Business', 'Parallel Plays', 'Ring Of Fire'],
  heist: ['Bridge Too Far', 'Hot Potato', 'Kaboom Canyon', 'Safe Zone'],
  bounty: ['Dry Season', 'Hideout', 'Layer Cake', 'Shooting Star'],
};
const MODE_NAME = {
  gemGrab: 'Gem Grab', brawlBall: 'Brawl Ball', knockout: 'Knockout',
  hotZone: 'Hot Zone', heist: 'Heist', bounty: 'Bounty',
};

// Brawlers que ya tienen retrato en la CDN pero que BrawlAPI todavía no lista.
const EXTRA = [
  { id: 16000111, name: 'Thunder Frogs', cls: 'Artillery', rar: 6 },
  { id: 16000112, name: 'Rey', cls: 'Marksman', rar: 5 },
  { id: 16000113, name: 'Ruby', cls: 'Damage Dealer', rar: 5 },
];

async function get(path) {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()).list;
}

const [brawlers, maps] = await Promise.all([get('brawlers'), get('maps')]);

const list = brawlers
  .filter((b) => b.released)
  .map((b) => ({ id: b.id, name: b.name, cls: b.class.name, rar: b.rarity.id }));
for (const extra of EXTRA) if (!list.some((b) => b.id === extra.id)) list.push(extra);
list.sort((a, b) => a.name.localeCompare(b.name));

const pool = Object.entries(POOL).flatMap(([mode, names]) =>
  names.map((name) => {
    const hit = maps
      .filter((m) => m.name === name && m.gameMode.name === MODE_NAME[mode] && !m.disabled)
      .sort((a, b) => a.id - b.id)[0];
    if (!hit) throw new Error(`No encuentro el mapa ${name} (${mode})`);
    return { id: hit.id, name, mode };
  }),
);

await writeFile('public/data/catalogo.json', JSON.stringify({ brawlers: list, maps: pool }));
console.log(`${list.length} brawlers y ${pool.length} mapas guardados`);
