// Descarga retratos y planos, los pasa a WebP y los deja en public/img para servirlos desde el mismo dominio.
// Uso: npm run imagenes (solo baja lo que falta)
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const CDN = 'https://cdn.brawlify.com';
const { brawlers, maps } = JSON.parse(await readFile('public/data/catalogo.json', 'utf8'));
await mkdir('public/img/b', { recursive: true });
await mkdir('public/img/m', { recursive: true });

const tareas = [
  ...brawlers.map((b) => [`${CDN}/brawlers/borderless/${b.id}.png`, `public/img/b/${b.id}.webp`, 160]),
  ...maps.map((m) => [`${CDN}/maps/regular/${m.id}.png`, `public/img/m/${m.id}.webp`, 340]),
];

let nuevas = 0;
async function hilo() {
  for (let t = tareas.shift(); t; t = tareas.shift()) {
    const [url, destino, ancho] = t;
    if (await access(destino).then(() => true, () => false)) continue;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const imagen = sharp(Buffer.from(await res.arrayBuffer())).resize(ancho).webp({ quality: 78, effort: 6 });
    await writeFile(destino, await imagen.toBuffer());
    nuevas++;
  }
}
await Promise.all(Array.from({ length: 8 }, hilo));
console.log(`${nuevas} imágenes nuevas`);
