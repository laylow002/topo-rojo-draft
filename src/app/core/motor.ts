import { clave, duelo, encaje, pareja, perfil, Perfil } from './rasgos';
import { Brawler, Mapa, Motivo, Par, Recomendacion, Stats } from './tipos';

// Partidas "imaginarias" que sostienen cada estimación: cuanto más altas, más datos hacen falta para moverla.
const K_GLOBAL = 200;
const K_MODO = 150;
const K_MAPA = 120;
const K_PAR = 150;

/** Peso de los counters que el rival aún puede elegir. */
const RIESGO = 0.45;

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoide = (x: number) => 1 / (1 + Math.exp(-x));
const media = (par: Par | undefined, previo: number, k: number) =>
  ((par?.[1] ?? 0) + k * previo) / ((par?.[0] ?? 0) + k);

const sumar = (a: Par | undefined, b: Par): Par => [(a?.[0] ?? 0) + b[0], (a?.[1] ?? 0) + b[1]];

export interface Fuerza {
  /** Ventaja en log-odds frente a un brawler medio. */
  valor: number;
  partidas: number;
  /** Porcentaje de victorias observado en el mapa. */
  victorias: number | null;
  /** Parte de las partidas del mapa en las que aparece. */
  uso: number;
}

export class Motor {
  private readonly perfiles = new Map<number, Perfil>();
  private readonly global = new Map<number, Par>();
  private readonly porModo = new Map<string, Map<number, Par>>();
  private readonly porMapa = new Map<string, { games: number; b: Map<number, Par> }>();
  private readonly fuerzas = new Map<string, Map<number, Fuerza>>();
  private readonly duelos = new Map<number, number>();
  private readonly nombres: Map<number, string>;

  constructor(
    readonly brawlers: Brawler[],
    private readonly stats: Stats | null = null,
  ) {
    this.nombres = new Map(brawlers.map((b) => [b.id, b.name]));
    for (const b of brawlers) this.perfiles.set(b.id, perfil(b.name, b.cls));
    for (const m of stats?.maps ?? []) {
      const modo = this.porModo.get(m.mode) ?? new Map<number, Par>();
      this.porModo.set(m.mode, modo);
      // La API reparte a veces un mismo mapa en varios identificadores.
      const k = this.claveMapa(m);
      const mapa = this.porMapa.get(k) ?? { games: 0, b: new Map<number, Par>() };
      this.porMapa.set(k, mapa);
      mapa.games += m.games;
      for (const [id, par] of Object.entries(m.b)) {
        for (const tabla of [this.global, modo, mapa.b]) tabla.set(+id, sumar(tabla.get(+id), par));
      }
    }
  }

  partidas(mapa: Mapa): number {
    return this.porMapa.get(this.claveMapa(mapa))?.games ?? 0;
  }

  fuerza(id: number, mapa: Mapa): Fuerza {
    const k = this.claveMapa(mapa);
    let tabla = this.fuerzas.get(k);
    if (!tabla) {
      tabla = new Map(this.brawlers.map((b) => [b.id, this.calcularFuerza(b.id, mapa)]));
      this.fuerzas.set(k, tabla);
    }
    return tabla.get(id) ?? { valor: 0, partidas: 0, victorias: null, uso: 0 };
  }

  /** Ventaja de `a` contra `b`, sin contar lo buenos que son por separado. */
  contra(a: number, b: number): number {
    if (a > b) return -this.contra(b, a);
    // Los identificadores son 16000000 + n, con n < 10000.
    const k = (a % 10_000) * 10_000 + (b % 10_000);
    let v = this.duelos.get(k);
    if (v === undefined) {
      const base = duelo(this.perfiles.get(a)!, this.perfiles.get(b)!);
      v = this.mezclar(this.stats?.vs[`${a}-${b}`], this.base(a) - this.base(b), base);
      this.duelos.set(k, v);
    }
    return v;
  }

  /** Ventaja extra de jugar juntos. */
  junto(a: number, b: number): number {
    const base = pareja(this.perfiles.get(a)!, this.perfiles.get(b)!);
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    return this.mezclar(this.stats?.syn[k], this.base(a) + this.base(b), base);
  }

  /** Probabilidad estimada de que `mios` gane a `suyos`. */
  ventaja(mios: number[], suyos: number[], mapa: Mapa): number {
    const equipo = (ids: number[]) =>
      ids.reduce((s, id, i) => {
        const parejas = ids.slice(i + 1).reduce((t, otro) => t + this.junto(id, otro), 0);
        return s + this.fuerza(id, mapa).valor + parejas;
      }, 0);
    const cruces = mios.reduce((s, a) => s + suyos.reduce((t, b) => t + this.contra(a, b), 0), 0);
    return sigmoide(equipo(mios) - equipo(suyos) + cruces);
  }

  /** Mejores picks para el equipo `mios`, de mejor a peor. */
  recomendar(mapa: Mapa, mios: number[], suyos: number[], disponibles: Brawler[]): Recomendacion[] {
    const faltan = 3 - suyos.length;
    const amenazas = disponibles.map((e) => ({ id: e.id, extra: Math.max(0, this.fuerza(e.id, mapa).valor) / 2 }));
    return disponibles
      .map((b) => {
        const f = this.fuerza(b.id, mapa);
        const contra = suyos.map((id) => ({ id, v: this.contra(b.id, id) }));
        const junto = mios.map((id) => ({ id, v: this.junto(b.id, id) }));
        const riesgo = faltan ? this.riesgo(b.id, amenazas) : 0;
        const suma = (xs: { v: number }[]) => xs.reduce((s, x) => s + x.v, 0);
        const valor = f.valor + suma(contra) + suma(junto) - RIESGO * riesgo * (Math.min(faltan, 2) / 2);
        return { brawler: b, valor, motivos: this.motivos(f, contra, junto, riesgo, faltan) };
      })
      .sort((a, b) => b.valor - a.valor)
      .map(({ brawler, valor, motivos }) => ({ brawler, motivos, nota: aNota(valor) }));
  }

  /** Baneos: brawlers fuertes en el mapa, con más peso si además se usan mucho. */
  banear(mapa: Mapa, disponibles: Brawler[]): Recomendacion[] {
    return disponibles
      .map((b) => {
        const f = this.fuerza(b.id, mapa);
        return { brawler: b, valor: f.valor * (1 + Math.min(1, f.uso * 3)), motivos: this.motivos(f, [], [], 0, 0) };
      })
      .sort((a, b) => b.valor - a.valor)
      .map(({ brawler, valor, motivos }) => ({ brawler, motivos, nota: aNota(valor) }));
  }

  /** Media de los cinco peores counters que el rival aún puede sacar. */
  private riesgo(id: number, amenazas: { id: number; extra: number }[]): number {
    const peores = [-Infinity, -Infinity, -Infinity, -Infinity, -Infinity];
    for (const a of amenazas) {
      if (a.id === id) continue;
      const v = this.contra(a.id, id) + a.extra;
      if (v <= peores[4]) continue;
      let i = 4;
      while (i > 0 && peores[i - 1] < v) {
        peores[i] = peores[i - 1];
        i--;
      }
      peores[i] = v;
    }
    return peores.reduce((s, v) => s + Math.max(v, 0), 0) / 5;
  }

  private motivos(
    f: Fuerza,
    contra: { id: number; v: number }[],
    junto: { id: number; v: number }[],
    riesgo: number,
    faltan: number,
  ): Motivo[] {
    const lista: Motivo[] = [];
    if (f.victorias !== null && f.partidas >= 20) {
      const pct = (f.victorias * 100).toFixed(1).replace('.', ',');
      lista.push({ tono: 'dato', texto: `${pct} % en ${Math.round(f.partidas)} partidas` });
    } else if (f.valor >= 0.07) {
      lista.push({ tono: 'bien', texto: 'Encaja en el mapa' });
    } else if (f.valor <= -0.07) {
      lista.push({ tono: 'mal', texto: 'Flojo en este mapa' });
    }
    const nombres = (xs: { id: number; v: number }[], ok: (v: number) => boolean) =>
      xs.filter((x) => ok(x.v)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).map((x) => this.nombre(x.id)).join(' y ');
    const gana = nombres(contra, (v) => v >= 0.04);
    const sufre = nombres(contra, (v) => v <= -0.04);
    const combina = nombres(junto, (v) => v >= 0.025);
    const choca = nombres(junto, (v) => v <= -0.025);
    if (gana) lista.push({ tono: 'bien', texto: `Castiga a ${gana}` });
    if (combina) lista.push({ tono: 'bien', texto: `Combina con ${combina}` });
    if (sufre) lista.push({ tono: 'mal', texto: `Sufre contra ${sufre}` });
    if (choca) lista.push({ tono: 'mal', texto: `Se solapa con ${choca}` });
    if (faltan >= 2 && riesgo <= 0.13) lista.push({ tono: 'bien', texto: 'Difícil de counterear' });
    if (faltan >= 1 && riesgo >= 0.2) lista.push({ tono: 'mal', texto: 'Fácil de counterear' });
    return lista;
  }

  private nombre(id: number): string {
    return this.nombres.get(id) ?? '?';
  }

  private claveMapa(m: Mapa): string {
    return `${m.mode}:${clave(m.name)}`;
  }

  /** Fuerza general de un brawler en todos los mapas. */
  private base(id: number): number {
    return logit(media(this.global.get(id), 0.5, K_GLOBAL));
  }

  private calcularFuerza(id: number, mapa: Mapa): Fuerza {
    const datos = this.porMapa.get(this.claveMapa(mapa));
    const par = datos?.b.get(id);
    const global = media(this.global.get(id), 0.5, K_GLOBAL);
    const modo = media(this.porModo.get(mapa.mode)?.get(id), global, K_MODO);
    const estimado = encaje(this.perfiles.get(id)!, mapa.name, mapa.mode);
    const previo = sigmoide(logit(modo) + estimado);
    return {
      valor: logit(media(par, previo, K_MAPA)),
      partidas: par?.[0] ?? 0,
      victorias: par && par[0] > 0 ? par[1] / par[0] : null,
      uso: datos && datos.games > 0 ? (par?.[0] ?? 0) / datos.games : 0,
    };
  }

  /** Combina lo observado de más (o de menos) en una pareja con la estimación base. */
  private mezclar(par: Par | undefined, esperado: number, base: number): number {
    if (!par || par[0] <= 0) return base;
    const real = logit((par[1] + 1) / (par[0] + 2)) - esperado;
    return (par[0] * real + K_PAR * base) / (par[0] + K_PAR);
  }
}

const aNota = (valor: number) => Math.round(50 + 50 * Math.tanh(valor / 0.45));
