import { clave, duelo, encaje, pareja, perfil, Perfil } from './rasgos';
import { Brawler, Mapa, Motivo, Par, Pro, Recomendacion, Stats } from './tipos';

// Partidas "imaginarias" que sostienen cada estimación: cuanto más altas, más datos hacen falta para moverla.
// Elegidas por lo bien que predicen 60.000 enfrentamientos que el cálculo no había visto.
const K_GLOBAL = 900;
const K_MODO = 600;
// Aquí la estadística pediría unas 800, pero entonces se recomendaría a quien pierde en ese mapa: el porcentaje que se
// enseña tiene que notarse en la nota.
const K_MAPA = 150;
const K_CONTRA = 600;
// Combinar bien importa mucho menos que contrarrestar: hacen falta más partidas para creérselo.
const K_JUNTO = 5000;
/** Quien casi nadie usa en un mapa no sube a la lista solo por hacer counter a los rivales: habrá un motivo. */
const PENA_RARO = 0.2;
/** La suma de las tres partes exagera un poco la ventaja; con esto un 55 % estimado gana el 55 % de las veces. */
const CALIBRADO = 0.92;

// Que los buenos jugadores lo elijan también predice victorias. Pesos ajustados sin mirar el mapa que se predice.
const PESO_USO_MAPA = 0.055;
const PESO_USO_GENERAL = 0.025;
/** Cada partida tiene 6 huecos para unos 111 brawlers. */
const USO_MEDIO = 0.054;
/** Lo que queda de las parejas y counters a mano cuando ya hay partidas reales. */
const PESO_MANUAL = 0.15;

/** Uso mínimo en un mapa (parte de las partidas) para fiarse del todo de un brawler. */
const USO_FIABLE = 0.03;
/** Lo que pierde un brawler que nadie elige en el mapa: con menos del 0,5 % de uso ganan el 45 %. */
const CASTIGO_SIN_USO = 0.12;

/** Cuánto sube un baneo recomendado cuando los buenos jugadores también lo banean en ese mapa. */
const PESO_BANEO = 0.08;
/** Desde este porcentaje de baneos se enseña el dato. */
const BANEO_VISIBLE = 0.1;

/** Brawlers que no se recomiendan nunca: sus números en Ranked salen inflados por tramposos. */
const EXCLUIDOS = new Set(['bea']);

/** Cuánto suma que los profesionales lo elijan o lo baneen más de lo normal, en el Mundial y en sus entrenamientos. */
const PESO_MUNDIAL = 0.03;
const PESO_ENTRENAMIENTO = 0.03;
/** En cada set del Mundial salen unos 11,5 brawlers de 111 entre picks y baneos. */
const PRESENCIA_MEDIA = 0.104;

/** Uso mínimo en el mapa para salir en la ficha de otro: un counter que nadie juega no ayuda. */
const USO_FICHA = 0.01;

/** Peso de los counters que el rival aún puede elegir. */
const RIESGO = 0.45;

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoide = (x: number) => 1 / (1 + Math.exp(-x));
const puntos = (v: number) => (sigmoide(v) - 0.5) * 100;
const media = (par: Par | undefined, previo: number, k: number) =>
  ((par?.[1] ?? 0) + k * previo) / ((par?.[0] ?? 0) + k);

const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;

const sumar = (a: Par | undefined, b: Par): Par => [(a?.[0] ?? 0) + b[0], (a?.[1] ?? 0) + b[1]];
const restar = (a: Par | undefined, b: Par | undefined): Par => [(a?.[0] ?? 0) - (b?.[0] ?? 0), (a?.[1] ?? 0) - (b?.[1] ?? 0)];

export interface Fuerza {
  /** Ventaja en log-odds frente a un brawler medio. */
  valor: number;
  partidas: number;
  /** Porcentaje de victorias observado en el mapa. */
  victorias: number | null;
  /** Parte de las partidas del mapa en las que aparece. */
  uso: number;
  partidasMapa: number;
  /** Parte de los drafts del mapa en los que lo banean; null si aún no hay datos. */
  baneo: number | null;
  /** Sets del Mundial en los que lo eligieron o banearon: en este mapa y en total. */
  mundial: { picks: number; bans: number; sets: number; parte: number } | null;
  /** Hay partidas de sobra en el mapa y casi nadie lo elige. */
  raro: boolean;
}

/** Otro brawler y los puntos de victoria (%) que da o quita. */
export interface Cruce {
  id: number;
  puntos: number;
}
export interface Ficha {
  fuerza: Fuerza;
  gana: Cruce[];
  pierde: Cruce[];
  combina: Cruce[];
}
export interface Cambio {
  /** Posición en el equipo del brawler que sale. */
  i: number;
  sale: number;
  entra: number;
  /** Probabilidad de ganar con el cambio hecho. */
  ventaja: number;
}

interface DatosMapa {
  games: number;
  b: Map<number, Par>;
  sets: number;
  bans: Map<number, number>;
}

/** Con pocos drafts, el porcentaje de baneos se acerca a la media: 6 baneos entre unos 111 brawlers. */
const tasaBaneo = (m: DatosMapa, id: number) => ((m.bans.get(id) ?? 0) + 20 * USO_MEDIO) / (m.sets + 20);
/** A quien banean la mitad de las veces solo se le puede elegir en la otra mitad: su uso real es el doble. */
const partidasLibres = (m: DatosMapa, id: number) =>
  (m.b.get(id)?.[0] ?? 0) / (m.sets ? Math.max(0.2, 1 - tasaBaneo(m, id)) : 1);

export class Motor {
  private readonly perfiles = new Map<number, Perfil>();
  private readonly global = new Map<number, Par>();
  private readonly porModo = new Map<string, Map<number, Par>>();
  private readonly juegosModo = new Map<string, number>();
  private juegos = 0;
  /** Peso de lo escrito a mano en parejas y counters: 1 sin datos, PESO_MANUAL con muchos. */
  private readonly manual: number;
  /** Ventaja que vale unos 88 puntos. Con datos es menor: las diferencias reales entre brawlers son pequeñas. */
  private readonly escala: number;
  private readonly porMapa = new Map<string, DatosMapa>();
  /** Partidas de cada brawler sumando las que habría jugado si no lo banearan. */
  private readonly librePorBrawler = new Map<number, number>();
  private readonly excluidos = new Set<number>();
  private readonly fuerzas = new Map<string, Map<number, Fuerza>>();
  private readonly duelos = new Map<number, number>();
  private readonly nombres: Map<number, string>;

  constructor(
    readonly brawlers: Brawler[],
    private readonly stats: Stats | null = null,
    private readonly pro: Pro | null = null,
  ) {
    for (const b of brawlers) if (EXCLUIDOS.has(clave(b.name))) this.excluidos.add(b.id);
    this.nombres = new Map(brawlers.map((b) => [b.id, b.name]));
    for (const b of brawlers) this.perfiles.set(b.id, perfil(b.name, b.cls));
    for (const m of stats?.maps ?? []) {
      const modo = this.porModo.get(m.mode) ?? new Map<number, Par>();
      this.porModo.set(m.mode, modo);
      // La API reparte a veces un mismo mapa en varios identificadores.
      const k = this.claveMapa(m);
      const mapa = this.porMapa.get(k) ?? { games: 0, b: new Map<number, Par>(), sets: 0, bans: new Map<number, number>() };
      this.porMapa.set(k, mapa);
      mapa.games += m.games;
      this.juegos += m.games;
      this.juegosModo.set(m.mode, (this.juegosModo.get(m.mode) ?? 0) + m.games);
      for (const [id, par] of Object.entries(m.b)) {
        if (this.excluidos.has(+id)) continue;
        for (const tabla of [this.global, modo, mapa.b]) tabla.set(+id, sumar(tabla.get(+id), par));
      }
      mapa.sets += m.sets ?? 0;
      for (const [id, veces] of Object.entries(m.bans ?? {})) mapa.bans.set(+id, (mapa.bans.get(+id) ?? 0) + veces);
    }
    for (const m of this.porMapa.values())
      for (const id of m.b.keys()) this.librePorBrawler.set(id, (this.librePorBrawler.get(id) ?? 0) + partidasLibres(m, id));
    const datos = this.juegos / (this.juegos + 2000);
    this.manual = mezcla(1, PESO_MANUAL, datos);
    this.escala = mezcla(0.45, 0.2, datos);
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
    return tabla.get(id) ?? { valor: 0, partidas: 0, victorias: null, uso: 0, partidasMapa: 0, baneo: null, mundial: null, raro: false };
  }

  /** Ventaja de `a` contra `b`, sin contar lo buenos que son por separado. */
  contra(a: number, b: number): number {
    if (a > b) return -this.contra(b, a);
    // Los identificadores son 16000000 + n, con n < 10000.
    const k = (a % 10_000) * 10_000 + (b % 10_000);
    let v = this.duelos.get(k);
    if (v === undefined) {
      const base = this.manual * duelo(this.perfiles.get(a)!, this.perfiles.get(b)!);
      v = this.mezclar(this.fiable(a, b) ? this.stats?.vs[`${a}-${b}`] : undefined, this.base(a) - this.base(b), base, K_CONTRA);
      this.duelos.set(k, v);
    }
    return v;
  }

  private fiable(a: number, b: number): boolean {
    return !this.excluidos.has(a) && !this.excluidos.has(b);
  }

  /** Ventaja extra de jugar juntos. */
  junto(a: number, b: number): number {
    const base = this.manual * pareja(this.perfiles.get(a)!, this.perfiles.get(b)!);
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    return this.mezclar(this.fiable(a, b) ? this.stats?.syn[k] : undefined, this.base(a) + this.base(b), base, K_JUNTO);
  }

  /** Probabilidad estimada de que `mios` gane a `suyos`. */
  ventaja(mios: number[], suyos: number[], mapa: Mapa): number {
    const equipo = (ids: number[]) =>
      ids.reduce((s, id, i) => {
        const parejas = ids.slice(i + 1).reduce((t, otro) => t + this.junto(id, otro), 0);
        return s + this.fuerza(id, mapa).valor + parejas;
      }, 0);
    const cruces = mios.reduce((s, a) => s + suyos.reduce((t, b) => t + this.contra(a, b), 0), 0);
    return sigmoide(CALIBRADO * (equipo(mios) - equipo(suyos) + cruces));
  }

  /** Mejores picks para el equipo `mios`, de mejor a peor. */
  recomendar(mapa: Mapa, mios: number[], suyos: number[], disponibles: Brawler[]): Recomendacion[] {
    const faltan = 3 - suyos.length;
    const amenazas = disponibles.filter((e) => !this.excluidos.has(e.id)).map((e) => ({ id: e.id, extra: Math.max(0, this.fuerza(e.id, mapa).valor) / 2 }));
    const riesgos = new Map(disponibles.map((b) => [b.id, faltan ? this.riesgo(b.id, amenazas) : 0]));
    // Solo se avisa del 10 % más fácil y más difícil de counterear entre los que quedan.
    const orden = [...riesgos.values()].sort((a, b) => a - b);
    const corte = Math.floor(orden.length / 10);
    const facil = orden[orden.length - 1 - corte];
    const dificil = orden[corte];
    return disponibles
      .map((b) => {
        const f = this.fuerza(b.id, mapa);
        const contra = suyos.map((id) => ({ id, v: this.contra(b.id, id) }));
        const junto = mios.map((id) => ({ id, v: this.junto(b.id, id) }));
        const riesgo = riesgos.get(b.id)!;
        const aviso = !faltan ? 0 : riesgo > facil ? -1 : riesgo < dificil && faltan >= 2 ? 1 : 0;
        const suma = (xs: { v: number }[]) => xs.reduce((s, x) => s + x.v, 0);
        const valor =
          f.valor + suma(contra) + suma(junto) - RIESGO * riesgo * (Math.min(faltan, 2) / 2) - (f.raro ? PENA_RARO : 0);
        return { brawler: b, valor, motivos: this.motivos(f, contra, junto, aviso) };
      })
      .sort((a, b) => this.orden(a, b))
      .map((r) => this.puntuar(r));
  }

  private orden(a: { brawler: Brawler; valor: number }, b: { brawler: Brawler; valor: number }): number {
    return +this.excluidos.has(a.brawler.id) - +this.excluidos.has(b.brawler.id) || b.valor - a.valor;
  }

  private puntuar({ brawler, valor, motivos }: { brawler: Brawler; valor: number; motivos: Motivo[] }): Recomendacion {
    return { brawler, motivos, nota: this.excluidos.has(brawler.id) ? null : aNota(valor, this.escala) };
  }

  /** Baneos: brawlers fuertes en el mapa y que el rival elegiría. Banear a quien nadie usa es tirar el baneo. */
  banear(mapa: Mapa, disponibles: Brawler[]): Recomendacion[] {
    return disponibles
      .map((b) => {
        const f = this.fuerza(b.id, mapa);
        const c = confianza(f.partidasMapa);
        const peso = f.valor > 0 ? 1 - c + c * ((2 * f.uso) / (f.uso + 0.1)) : 1;
        const consenso = f.baneo === null ? 0 : PESO_BANEO * Math.log((f.baneo + 0.01) / (USO_MEDIO + 0.01));
        return { brawler: b, valor: f.valor * peso + consenso, motivos: this.motivos(f, [], [], 0) };
      })
      .sort((a, b) => this.orden(a, b))
      .map((r) => this.puntuar(r));
  }

  /** A quién gana, contra quién pierde y con quién combina, entre los brawlers que se juegan en el mapa. */
  ficha(id: number, mapa: Mapa, rivales: number[], aliados: number[]): Ficha {
    const jugados = (ids: number[]) =>
      ids.filter((x) => {
        const f = this.fuerza(x, mapa);
        return x !== id && !this.excluidos.has(x) && (f.partidasMapa < 1000 || f.uso >= USO_FICHA);
      });
    const cruces = jugados(rivales).map((x) => ({ id: x, puntos: puntos(this.contra(id, x)) }));
    const parejas = jugados(aliados).map((x) => ({ id: x, puntos: puntos(this.junto(id, x)) }));
    const mejores = (xs: Cruce[], signo: number) =>
      xs.filter((x) => x.puntos * signo >= 0.5).sort((a, b) => signo * (b.puntos - a.puntos)).slice(0, 4);
    return { fuerza: this.fuerza(id, mapa), gana: mejores(cruces, 1), pierde: mejores(cruces, -1), combina: mejores(parejas, 1) };
  }

  /** Puntos de victoria que saca `a` a `b` en su cruce, aparte de lo buenos que sean los dos. */
  cruce(a: number, b: number): number {
    return puntos(this.contra(a, b));
  }

  /** Los tres recambios que más mejoran el equipo `mios`, sin repetir quién entra. Suben al menos un punto. */
  cambios(mapa: Mapa, mios: number[], suyos: number[], disponibles: Brawler[]): Cambio[] {
    const minimo = this.ventaja(mios, suyos, mapa) + 0.01;
    const entran = new Set<number>();
    return disponibles
      .filter((b) => !this.excluidos.has(b.id) && !this.fuerza(b.id, mapa).raro)
      .flatMap((b) =>
        mios.map((sale, i) => ({ i, sale, entra: b.id, ventaja: this.ventaja(mios.map((x, k) => (k === i ? b.id : x)), suyos, mapa) })),
      )
      .filter((c) => c.ventaja >= minimo)
      .sort((a, b) => b.ventaja - a.ventaja)
      .filter((c) => !entran.has(c.entra) && entran.add(c.entra))
      .slice(0, 3);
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
    aviso: -1 | 0 | 1,
  ): Motivo[] {
    const lista: Motivo[] = [];
    if (f.raro) {
      const n = Math.round(f.partidas);
      const veces = n ? `${n} de ${Math.round(f.partidasMapa).toLocaleString('es')} partidas` : 'ninguna partida';
      lista.push({ tono: 'mal', texto: `Casi nadie lo usa aquí: ${veces}` });
    } else if (f.victorias !== null && f.partidas >= 30) {
      const pct = (f.victorias * 100).toFixed(1).replace('.', ',');
      lista.push({ tono: 'dato', texto: `${pct} % en ${Math.round(f.partidas).toLocaleString('es')} partidas` });
    } else if (f.partidasMapa >= 100) {
      // Con datos del mapa no se dice que un brawler encaja si sus partidas ahí no lo demuestran.
      lista.push({ tono: 'dato', texto: `Pocas partidas aquí: ${Math.round(f.partidas)}` });
    } else if (f.valor >= 0.07) {
      lista.push({ tono: 'bien', texto: 'Encaja en el mapa' });
    } else if (f.valor <= -0.07) {
      lista.push({ tono: 'mal', texto: 'Flojo en este mapa' });
    }
    if (f.baneo !== null && f.baneo >= BANEO_VISIBLE)
      lista.push({ tono: 'dato', texto: `Se banea el ${Math.round(f.baneo * 100)} %` });
    if (f.mundial) {
      const { picks, bans, parte } = f.mundial;
      const veces = [picks ? plural(picks, 'pick') : '', bans ? plural(bans, 'baneo') : ''].filter(Boolean).join(' y ');
      if (picks + bans >= 2) lista.push({ tono: 'pro', texto: `Mundial, aquí: ${veces}` });
      else if (parte >= 0.2) lista.push({ tono: 'pro', texto: `Mundial: sale en el ${Math.round(parte * 100)} % de los sets` });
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
    if (aviso > 0) lista.push({ tono: 'bien', texto: 'Difícil de counterear' });
    if (aviso < 0) lista.push({ tono: 'mal', texto: 'Fácil de counterear' });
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

  /** Lo que lo eligen o banean los profesionales, con el mapa apoyado en el modo y el modo en todo el torneo. */
  private profesional(id: number, mapa: Mapa): { valor: number; mundial: Fuerza['mundial'] } {
    if (!this.pro || this.excluidos.has(id)) return { valor: 0, mundial: null };
    const total = { picks: 0, bans: 0, sets: 0 };
    const modo = { ...total };
    const aqui = { ...total };
    for (const m of this.pro.mundial.maps) {
      const [picks, , bans] = m.b[id] ?? [0, 0, 0];
      const mismo = m.mode === mapa.mode && clave(m.name) === clave(mapa.name);
      for (const t of [total, ...(m.mode === mapa.mode ? [modo] : []), ...(mismo ? [aqui] : [])]) {
        t.picks += picks;
        t.bans += bans;
        t.sets += m.sets;
      }
    }
    const tasa = (t: typeof total, previo: number, k: number) => (t.picks + t.bans + k * previo) / (t.sets + k);
    const presencia = tasa(aqui, tasa(modo, tasa(total, PRESENCIA_MEDIA, 6), 10), 8);
    const { b, partidas } = this.pro.entrenamientos;
    const uso = (b[id] ?? 0) / Math.max(1, partidas);
    // Solo suma: hay brawlers que salieron después del Mundial o que allí no se podían usar.
    const extra = (x: number) => Math.log(Math.max(1, x));
    return {
      valor: PESO_MUNDIAL * extra(presencia / PRESENCIA_MEDIA) + PESO_ENTRENAMIENTO * extra(uso / USO_MEDIO),
      mundial: { ...aqui, parte: Math.min(1, (total.picks + total.bans) / Math.max(1, total.sets)) },
    };
  }

  private calcularFuerza(id: number, mapa: Mapa): Fuerza {
    const datos = this.porMapa.get(this.claveMapa(mapa));
    const n = datos?.games ?? 0;
    const c = confianza(n);
    const par = datos?.b.get(id);
    const g = par?.[0] ?? 0;
    // Lo que hace fuera de este mapa, para no contar dos veces las mismas partidas.
    const fuera = restar(this.global.get(id), par);
    const resto = restar(this.porModo.get(mapa.mode)?.get(id), par);
    const global = logit(media(fuera, 0.5, K_GLOBAL));
    const modo = logit(media(resto, sigmoide(global), K_MODO)) - global;
    const manual = encaje(this.perfiles.get(id)!, mapa.name, mapa.mode);
    // Que lo elijan aquí más o menos que en el resto de mapas dice más que cualquier regla a mano.
    const juegosFuera = this.juegos - n;
    const libres = datos ? partidasLibres(datos, id) : 0;
    const libresFuera = (this.librePorBrawler.get(id) ?? 0) - libres;
    const usoFuera = juegosFuera > 0 ? (libresFuera + 3) / juegosFuera : USO_MEDIO;
    const usoMapa = n > 0 && juegosFuera > 0 ? Math.log((libres + 3) / n / usoFuera) : 0;
    const popularidad =
      PESO_USO_MAPA * Math.max(-2, Math.min(2, usoMapa)) +
      PESO_USO_GENERAL * Math.log((usoFuera + 0.01) / (USO_MEDIO + 0.01));
    const pro = this.profesional(id, mapa);
    const previo = global + modo + manual * (1 - c) + popularidad * c + pro.valor;
    const medido = logit(media(par, sigmoide(previo), K_MAPA));

    // Con pocas partidas en el mapa, el uso se apoya en el del modo.
    const usoModo = resto[0] / Math.max(1, (this.juegosModo.get(mapa.mode) ?? 0) - n);
    const usoEstimado = (libres + 60 * usoModo) / (n + 60);
    // Una buena nota hay que ganársela en el mapa: con 8 partidas vale la mitad y con 100, casi entera.
    const probado = 1 - c * (8 / (g + 8));
    // Que lo baneen también demuestra que es bueno ahí, aunque apenas llegue a jugarse.
    const baneo = datos?.sets ? tasaBaneo(datos, id) : null;
    const falta = c * Math.max(0, 1 - (usoEstimado + Math.max(0, (baneo ?? 0) - USO_MEDIO)) / USO_FIABLE);
    return {
      valor: (medido > 0 ? medido * (1 - falta) * probado : medido) - CASTIGO_SIN_USO * falta,
      partidas: g,
      victorias: par && g > 0 ? par[1] / g : null,
      uso: n > 0 ? libres / n : 0,
      partidasMapa: n,
      baneo,
      mundial: pro.mundial,
      raro: falta > 0.4,
    };
  }

  /** Combina lo observado de más (o de menos) en una pareja con la estimación base. */
  private mezclar(par: Par | undefined, esperado: number, base: number, k: number): number {
    if (!par || par[0] <= 0) return base;
    const real = logit((par[1] + 1) / (par[0] + 2)) - (this.stats?.ajustado ? 0 : esperado);
    return (par[0] * real + k * base) / (par[0] + k);
  }
}

/** Cuánto pesan los datos de un mapa frente a lo escrito a mano: 0 sin partidas, casi 1 con muchas. */
const confianza = (partidas: number) => partidas / (partidas + 150);
const mezcla = (sin: number, con: number, c: number) => sin + (con - sin) * c;

// Por debajo de 50 la escala es más ancha: la mayoría queda ahí y, si no, casi todos sacarían un 5.
const aNota = (valor: number, escala: number) => Math.round(50 + 50 * Math.tanh(valor / (valor < 0 ? escala * 2.5 : escala)));
