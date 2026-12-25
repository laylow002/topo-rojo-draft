// Función de Vercel: devuelve los brawlers de un jugador sin exponer la clave de la API.
import { limpiarClave } from '../scripts/clave.mjs';

const BASE = 'https://bsproxy.royaleapi.dev/v1';

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') return res.status(405).json({ error: 'metodo' });
  // Solo para esta web: que otra página no gaste la cuota de la clave desde el navegador de sus visitas.
  if (['cross-site', 'same-site'].includes(req.headers?.['sec-fetch-site'])) return res.status(403).json({ error: 'origen' });

  const token = limpiarClave(process.env.BRAWL_API_TOKEN);
  const tag = String(req.query.tag ?? '').toUpperCase().replace(/^#/, '');

  // Sin tag solo informa de si la búsqueda está disponible.
  if (!tag) return res.status(200).json({ disponible: Boolean(token) });
  if (!token) return res.status(503).json({ error: 'sin-clave' });
  if (!/^[0289PYLQGRJCUV]{3,14}$/.test(tag)) return res.status(400).json({ error: 'tag-invalido' });

  let jugador;
  try {
    const r = await fetch(`${BASE}/players/%23${tag}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 404) return res.status(404).json({ error: 'no-existe' });
    if (!r.ok) return res.status(502).json({ error: 'api-caida' });
    jugador = await r.json();
  } catch {
    return res.status(502).json({ error: 'api-caida' });
  }
  if (!Array.isArray(jugador?.brawlers)) return res.status(502).json({ error: 'api-caida' });

  res.setHeader('Cache-Control', 's-maxage=300');
  return res.status(200).json({
    tag: `#${tag}`,
    nombre: jugador.name,
    brawlers: jugador.brawlers.map((b) => ({ id: b.id, power: b.power })),
  });
}
