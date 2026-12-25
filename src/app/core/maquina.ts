// El rival de los entrenamientos: juega bien, pero no siempre lo mismo.
import { Recomendacion } from './tipos';

/** Probabilidad de quedarse con el primero de la lista, el segundo... */
const PESOS = [0.38, 0.24, 0.16, 0.11, 0.07, 0.04];

/** Elige `cuantos` brawlers distintos entre los mejores de la lista. */
export function sortear(lista: Recomendacion[], cuantos = 1, azar: () => number = Math.random): number[] {
  const quedan = lista.filter((r) => r.nota !== null).map((r) => r.brawler.id);
  const elegidos: number[] = [];
  while (elegidos.length < cuantos && quedan.length) {
    const pesos = PESOS.slice(0, quedan.length);
    let x = azar() * pesos.reduce((s, p) => s + p, 0);
    const i = pesos.findIndex((p) => (x -= p) < 0);
    elegidos.push(...quedan.splice(i < 0 ? 0 : i, 1));
  }
  return elegidos;
}
