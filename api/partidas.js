// Función de Vercel: rango y últimas rondas de Ranked de un jugador, con las estadísticas de los seis.
import { fichaJugador } from '../scripts/jugador.mjs';
import { atender, pedir } from '../scripts/oficial.mjs';

export default function handler(req, res) {
  return atender(req, res, 60, async ({ tag, token }) => {
    const ruta = `/players/%23${tag}`;
    const [jugador, registro] = await Promise.all([pedir(ruta, token), pedir(`${ruta}/battlelog`, token)]);
    return fichaJugador(`#${tag}`, jugador, registro);
  });
}
