// Lo que se puede saber antes de empezar un draft: los mejores de cada mapa, los mapas de cada brawler y a quién subir.
import { Motor } from './motor';
import { Brawler, Mapa, Recomendacion } from './tipos';

/** Mejora de nota en un mapa para nombrarlo entre los que gana un brawler nuevo. */
const MEJORA_VISIBLE = 2;

export interface EnMapa {
  mapa: Mapa;
  nota: number;
}
export interface Fichaje {
  brawler: Brawler;
  /** Lo que sube, de media en todos los mapas, la nota del mejor pick que tendrás libre. */
  mejora: number;
  /** Mapas donde más se nota, de más a menos. */
  mapas: Mapa[];
}

export class Guia {
  private readonly listas = new Map<number, Recomendacion[]>();
  private readonly vetos = new Map<number, Recomendacion[]>();

  constructor(
    private readonly motor: Motor,
    readonly mapas: Mapa[],
    private readonly brawlers: Brawler[],
  ) {}

  /** Todos los brawlers para el primer pick de un mapa, del mejor al peor. */
  picks(m: Mapa): Recomendacion[] {
    let lista = this.listas.get(m.id);
    if (!lista) this.listas.set(m.id, (lista = this.motor.recomendar(m, [], [], this.brawlers)));
    return lista;
  }

  bans(m: Mapa): Recomendacion[] {
    let lista = this.vetos.get(m.id);
    if (!lista) this.vetos.set(m.id, (lista = this.motor.banear(m, this.brawlers)));
    return lista;
  }

  /** Los mapas de un brawler, del mejor al peor. Vacío si es de los que no se recomiendan nunca. */
  deBrawler(id: number): EnMapa[] {
    return this.mapas
      .map((mapa) => ({ mapa, nota: this.picks(mapa).find((r) => r.brawler.id === id)?.nota ?? null }))
      .filter((x): x is EnMapa => x.nota !== null)
      .sort((a, b) => b.nota - a.nota);
  }

  /** Nota que cabe esperar del mejor de los tuyos, contando con que a los buenos los banean o se los llevan. */
  esperada(m: Mapa, mios: ReadonlySet<number>): number {
    let [suma, quedan] = [0, 1];
    for (const r of this.picks(m)) {
      if (r.nota === null || !mios.has(r.brawler.id)) continue;
      const f = this.motor.fuerza(r.brawler.id, m);
      const libre = (1 - (f.baneo ?? 0)) * (1 - Math.min(1, f.uso) / 2);
      suma += quedan * libre * r.nota;
      quedan *= 1 - libre;
    }
    return suma;
  }

  /** Tus mapas, del que peor llevas al que mejor. */
  cobertura(mios: ReadonlySet<number>): EnMapa[] {
    return this.mapas.map((mapa) => ({ mapa, nota: Math.round(this.esperada(mapa, mios)) })).sort((a, b) => a.nota - b.nota);
  }

  /** Los brawlers que más te ayudarían y aún no tienes, de más a menos. */
  subir(mios: ReadonlySet<number>): Fichaje[] {
    const ahora = this.mapas.map((m) => this.esperada(m, mios));
    return this.brawlers
      .filter((b) => !mios.has(b.id))
      .map((brawler) => {
        const con = new Set([...mios, brawler.id]);
        const mejoras = this.mapas.map((mapa, i) => ({ mapa, v: this.esperada(mapa, con) - ahora[i] }));
        return {
          brawler,
          mejora: mejoras.reduce((s, x) => s + x.v, 0) / Math.max(1, mejoras.length),
          mapas: mejoras.filter((x) => x.v >= MEJORA_VISIBLE).sort((a, b) => b.v - a.v).map((x) => x.mapa),
        };
      })
      .sort((a, b) => b.mejora - a.mejora);
  }

  /** Calcula los mapas de uno en uno en los ratos libres, para que la primera consulta no espere. */
  preparar(): void {
    const m = this.mapas.find((x) => !this.listas.has(x.id));
    if (!m) return;
    const luego = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 60));
    luego(() => {
      this.picks(m);
      this.preparar();
    });
  }
}
