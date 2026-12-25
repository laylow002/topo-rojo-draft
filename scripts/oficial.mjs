// Lo común de las funciones de Vercel que leen la API oficial sin enseñar la clave.
import { limpiarClave } from './clave.mjs';

const BASE = 'https://bsproxy.royaleapi.dev/v1';
const fallo = (codigo, motivo) => Object.assign(new Error(motivo), { codigo, motivo });

/** Pide una ruta a la API. Si falla, el error lleva el código y el motivo que se mandan al navegador. */
export async function pedir(ruta, token) {
  let r;
  try {
    r = await fetch(BASE + ruta, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    if (r.ok) return await r.json();
  } catch {
    throw fallo(502, 'api-caida');
  }
  if (r.status === 404) throw fallo(404, 'no-existe');
  if (r.status === 401 || r.status === 403) throw fallo(502, 'clave-rechazada');
  throw fallo(502, r.status === 503 ? 'mantenimiento' : 'api-caida');
}

/** Comprueba la petición, llama a `consultar({ tag, token })` y manda lo que devuelva, que se guarda `segundos` en la CDN. */
export async function atender(req, res, segundos, consultar) {
  if (req.method && req.method !== 'GET') return res.status(405).json({ error: 'metodo' });
  // Solo para esta web: que otra página no gaste la cuota de la clave desde el navegador de sus visitas.
  if (['cross-site', 'same-site'].includes(req.headers?.['sec-fetch-site'])) return res.status(403).json({ error: 'origen' });

  const token = limpiarClave(process.env.BRAWL_API_TOKEN);
  const tag = String(req.query.tag ?? '').toUpperCase().replace(/^#/, '');
  // Sin tag solo informa de si la búsqueda está disponible.
  if (!tag) return res.status(200).json({ disponible: Boolean(token) });
  if (!token) return res.status(503).json({ error: 'sin-clave' });
  if (!/^[0289PYLQGRJCUV]{3,14}$/.test(tag)) return res.status(400).json({ error: 'tag-invalido' });

  try {
    const cuerpo = await consultar({ tag, token });
    res.setHeader('Cache-Control', `s-maxage=${segundos}`);
    return res.status(200).json(cuerpo);
  } catch (e) {
    return res.status(e.codigo ?? 502).json({ error: e.motivo ?? 'api-caida' });
  }
}
