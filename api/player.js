// Función de Vercel: devuelve los brawlers de un jugador sin exponer la clave de la API.
import { limpiarClave } from '../scripts/clave.mjs';

const BASE = 'https://bsproxy.royaleapi.dev/v1';

export default async function handler(req, res) {
  const token = limpiarClave(process.env.BRAWL_API_TOKEN);
  const tag = String(req.query.tag ?? '').toUpperCase().replace(/^#/, '');

  // Sin tag solo informa de si la búsqueda está disponible.
  if (!tag) return res.status(200).json({ disponible: Boolean(token) });
  if (!token) return res.status(503).json({ error: 'sin-clave' });
  if (!/^[0289PYLQGRJCUV]{3,14}$/.test(tag)) return res.status(400).json({ error: 'tag-invalido' });

  let r;
  try {
    r = await fetch(`${BASE}/players/%23${tag}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return res.status(502).json({ error: 'api-caida' });
  }
  if (r.status === 404) return res.status(404).json({ error: 'no-existe' });
  if (!r.ok) return res.status(502).json({ error: 'api-caida' });

  const jugador = await r.json();
  res.setHeader('Cache-Control', 's-maxage=300');
  return res.status(200).json({
    tag: `#${tag}`,
    nombre: jugador.name,
    brawlers: jugador.brawlers.map((b) => ({ id: b.id, power: b.power })),
  });
}
