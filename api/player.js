// Función de Vercel: devuelve los brawlers de un jugador sin exponer la clave de la API.
import { atender, pedir } from '../scripts/oficial.mjs';

export default function handler(req, res) {
  return atender(req, res, 300, async ({ tag, token }) => {
    const jugador = await pedir(`/players/%23${tag}`, token);
    return {
      tag: `#${tag}`,
      nombre: jugador.name,
      brawlers: jugador.brawlers.map((b) => ({ id: b.id, power: b.power })),
    };
  });
}
