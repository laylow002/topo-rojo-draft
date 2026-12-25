import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Datos } from './datos';
import { codificar, descodificar } from './enlace';
import { Historial } from './historial';
import { sortear } from './maquina';
import { notaDraft, repasar } from './repaso';
import { Brawler, Lado, Mapa, Recomendacion } from './tipos';
import { esObjeto, Guardado, limpiarGuardado, OrdenLista, Perfil } from './validar';

export type { OrdenLista } from './validar';

export const MAX_BANS = 6;
const CLAVE = 'topo-rojo-draft';
/** El draft a medias se guarda en la pestaña para no perderlo al recargar. */
const CLAVE_ACTUAL = 'topo-rojo-draft-actual';
const CLAVE_ENTRENO = 'topo-rojo-draft-entreno';
/** Lo que tarda la máquina en elegir: da tiempo a ver qué coge sin hacer esperar. */
const PAUSA_MAQUINA = 700;

type Equipo = readonly (number | null)[];
interface Hueco {
  lado: Lado;
  i: number;
}
interface Estado {
  bans: readonly number[];
  azul: Equipo;
  rojo: Equipo;
  fase: 'bans' | 'picks';
  /** Hueco elegido a mano; si no hay, se sigue el orden del draft. */
  elegido: Hueco | null;
}

const VACIO: Estado = { bans: [], azul: [null, null, null], rojo: [null, null, null], fase: 'bans', elegido: null };
const otro = (l: Lado): Lado => (l === 'azul' ? 'rojo' : 'azul');
const llenos = (e: Equipo) => e.filter((x): x is number => x !== null);

/** Un draft contra la máquina. */
interface Entreno {
  /** Cuándo empezó; identifica su nota. */
  id: number;
  /** El draft que había antes, para volver a él al salir. */
  antes: string;
  /** Con pistas se ven las notas y las recomendaciones mientras se juega. */
  pistas: boolean;
}

function leer(): Guardado {
  try {
    return limpiarGuardado(JSON.parse(localStorage.getItem(CLAVE) ?? '{}'));
  } catch {
    return {};
  }
}

/** El draft de un enlace compartido o, si no hay, el que estaba a medias en esta pestaña. */
function leerActual(): string | null {
  const enlace = /^#d=(.+)$/.exec(location.hash)?.[1];
  if (enlace) history.replaceState(null, '', location.pathname);
  try {
    if (enlace) sessionStorage.removeItem(CLAVE_ENTRENO);
    return enlace ?? sessionStorage.getItem(CLAVE_ACTUAL);
  } catch {
    return enlace ?? null;
  }
}

function leerEntreno(): Entreno | null {
  try {
    const x: unknown = JSON.parse(sessionStorage.getItem(CLAVE_ENTRENO) ?? 'null');
    if (!esObjeto(x) || typeof x['id'] !== 'number' || typeof x['antes'] !== 'string') return null;
    return { id: x['id'], antes: x['antes'], pistas: x['pistas'] === true };
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class Draft {
  private readonly datos = inject(Datos);
  private readonly registro = inject(Historial);
  private readonly guardado = leer();
  private pendiente = leerActual();
  private readonly entreno = signal(leerEntreno());

  private readonly estado = signal<Estado>(VACIO);
  private readonly historial = signal<Estado[]>([]);
  private readonly mapaId = signal(this.guardado.mapa ?? 0);
  readonly primero = signal<Lado>(this.guardado.primero ?? 'azul');
  readonly perfil = signal<Perfil | null>(this.guardado.perfil ?? null);
  readonly soloMios = signal(this.guardado.soloMios ?? false);
  readonly ordenLista = signal<OrdenLista>(this.guardado.ordenLista ?? 'calidad');
  /** Se están marcando los brawlers propios: pulsar uno lo marca en vez de elegirlo. */
  readonly marcando = signal(false);
  /** Los brawlers que puede jugar tu equipo; null si son todos. */
  readonly permitidos = computed(() => (this.soloMios() && this.perfil()?.ids.length ? new Set(this.perfil()!.ids) : null));

  readonly bans = computed(() => this.estado().bans);
  readonly azul = computed(() => this.estado().azul);
  readonly rojo = computed(() => this.estado().rojo);
  readonly fase = computed(() => this.estado().fase);
  readonly puedeDeshacer = computed(() => this.historial().length > 0);

  readonly mapa = computed<Mapa | null>(() => {
    const mapas = this.datos.mapas();
    return mapas.find((m) => m.id === this.mapaId()) ?? mapas[0] ?? null;
  });

  /** Orden 1-2-2-1. */
  readonly orden = computed<Hueco[]>(() => {
    const a = this.primero();
    const b = otro(a);
    return [
      { lado: a, i: 0 },
      { lado: b, i: 0 },
      { lado: b, i: 1 },
      { lado: a, i: 1 },
      { lado: a, i: 2 },
      { lado: b, i: 2 },
    ];
  });

  readonly activo = computed<Hueco | null>(() => {
    const e = this.estado();
    if (e.fase === 'bans') return null;
    return e.elegido ?? this.orden().find((h) => e[h.lado][h.i] === null) ?? null;
  });

  readonly vacio = computed(() => this.fase() === 'bans' && this.fuera().size === 0);
  readonly terminado = computed(() => this.fase() === 'picks' && this.activo() === null);

  readonly entrenando = computed(() => this.entreno() !== null);
  readonly conPistas = computed(() => this.entreno()?.pistas ?? false);
  /** Entrenando sin pistas: no se enseña ninguna nota hasta terminar. */
  readonly aCiegas = computed(() => this.entrenando() && !this.conPistas() && !this.terminado());
  readonly turnoMaquina = computed(() => this.entrenando() && this.activo()?.lado === 'rojo');

  /** Con los seis picks puestos, cada uno comparado con lo mejor que había en su turno. */
  readonly repaso = computed(() => {
    const mapa = this.mapa();
    if (!mapa || !this.terminado()) return null;
    const jugadas = repasar(this.datos.motor(), this.datos.brawlers(), {
      mapa,
      orden: this.orden(),
      bans: this.bans(),
      azul: llenos(this.azul()),
      rojo: llenos(this.rojo()),
      permitidos: this.permitidos(),
    });
    return { jugadas, azul: notaDraft(jugadas, 'azul'), rojo: notaDraft(jugadas, 'rojo') };
  });

  readonly fuera = computed(() => {
    const e = this.estado();
    return new Set([...e.bans, ...llenos(e.azul), ...llenos(e.rojo)]);
  });

  /** Lista ordenada para el momento actual: baneos, tu pick o el probable pick rival. */
  readonly sugerencias = computed<Recomendacion[]>(() => {
    const mapa = this.mapa();
    if (!mapa || !this.datos.listo()) return [];
    const motor = this.datos.motor();
    const fuera = this.fuera();
    const libres = this.datos.brawlers().filter((b) => !fuera.has(b.id));
    if (this.fase() === 'bans') return motor.banear(mapa, libres);

    return this.mejores(mapa, this.activo()?.lado ?? 'azul', libres);
  });

  /** Toca elegir a tu equipo y solo quieres recomendaciones de los brawlers que juegas. */
  readonly filtroMios = computed(() => (this.fase() === 'picks' && this.activo()?.lado !== 'rojo' ? this.permitidos() : null));
  /** Las que se destacan. En la lista completa siguen todos: hay que poder apuntar los picks de tus compañeros. */
  readonly recomendadas = computed(() => {
    const mios = this.filtroMios();
    return mios ? this.sugerencias().filter((r) => mios.has(r.brawler.id)) : this.sugerencias();
  });

  /** Mientras elige un equipo, lo mejor para el otro: sirve para quitárselo o banearlo antes. */
  readonly siguientes = computed<{ lado: Lado; lista: Recomendacion[] } | null>(() => {
    const [mapa, a, e] = [this.mapa(), this.activo(), this.estado()];
    if (!mapa || !a || !this.datos.listo() || this.aCiegas()) return null;
    const lado = otro(a.lado);
    if (!e[lado].includes(null)) return null;
    const libres = this.datos.brawlers().filter((b) => !this.fuera().has(b.id));
    const mios = lado === 'azul' ? this.permitidos() : null;
    const lista = this.mejores(mapa, lado, libres).filter((r) => !mios || mios.has(r.brawler.id));
    return lista.length ? { lado, lista: lista.slice(0, 5) } : null;
  });

  /** El draft en texto: mapa, quién empieza, baneos y picks. */
  readonly codigo = computed(() => codificar({ mapa: this.mapa()?.id ?? 0, primero: this.primero(), ...this.estado() }));

  /** Probabilidad estimada del equipo azul; null hasta que ambos tengan algún pick. */
  readonly ventaja = computed<number | null>(() => {
    const mapa = this.mapa();
    const [a, r] = [llenos(this.azul()), llenos(this.rojo())];
    if (!mapa || !a.length || a.length !== r.length) return null;
    return this.datos.motor().ventaja(a, r, mapa);
  });

  constructor() {
    effect(() => {
      const datos: Guardado = {
        mapa: this.mapaId(),
        primero: this.primero(),
        perfil: this.perfil(),
        soloMios: this.soloMios(),
        ordenLista: this.ordenLista(),
      };
      try {
        localStorage.setItem(CLAVE, JSON.stringify(datos));
      } catch {
        // Navegación privada: se sigue sin guardar.
      }
    });
    effect(() => {
      if (!this.datos.listo()) return;
      if (this.pendiente) {
        const codigo = this.pendiente;
        this.pendiente = null;
        untracked(() => {
          this.poner(codigo);
          // Deshacer no debe vaciar lo que se acaba de recuperar.
          this.historial.set([]);
        });
      }
      const [codigo, vacio] = [this.codigo(), this.fuera().size === 0];
      try {
        if (vacio) sessionStorage.removeItem(CLAVE_ACTUAL);
        else sessionStorage.setItem(CLAVE_ACTUAL, codigo);
      } catch {
        // Igual que arriba.
      }
    });
    effect((alCambiar) => {
      if (!this.turnoMaquina() || !this.datos.listo()) return;
      this.estado();
      const t = setTimeout(() => this.jugarMaquina(), PAUSA_MAQUINA);
      alCambiar(() => clearTimeout(t));
    });
    effect(() => {
      const [entreno, repaso] = [this.entreno(), this.repaso()];
      try {
        if (entreno) sessionStorage.setItem(CLAVE_ENTRENO, JSON.stringify(entreno));
        else sessionStorage.removeItem(CLAVE_ENTRENO);
      } catch {
        // Igual que arriba.
      }
      if (entreno && repaso) untracked(() => this.registro.guardarEntreno(entreno.id, repaso.azul));
    });
    // Los brawlers marcados se comparten entre pestañas; el mapa y el draft son de cada una.
    addEventListener('storage', (e) => {
      if (e.key !== CLAVE && e.key !== null) return;
      const { perfil = null, soloMios = false } = leer();
      if (JSON.stringify(perfil) !== JSON.stringify(this.perfil())) this.perfil.set(perfil);
      this.soloMios.set(soloMios);
    });
    // Un enlace compartido que se abre en una pestaña donde ya estaba la web.
    addEventListener('hashchange', () => {
      const codigo = location.hash.startsWith('#d=') ? leerActual() : null;
      if (codigo) this.abrir(codigo);
    });
  }

  /** Abre un draft guardado o compartido. Si se estaba entrenando, se deja. */
  abrir(codigo: string): void {
    if (this.poner(codigo)) this.entreno.set(null);
  }

  /** Devuelve false, sin tocar nada, si el texto no es un draft. */
  private poner(codigo: string): boolean {
    const d = descodificar(codigo, new Set(this.datos.brawlers().map((b) => b.id)));
    if (!d) return false;
    if (this.datos.mapas().some((m) => m.id === d.mapa)) this.mapaId.set(d.mapa);
    this.primero.set(d.primero);
    const empezado = d.bans.length === MAX_BANS || llenos(d.azul).length + llenos(d.rojo).length > 0;
    this.cambiar(() => ({ bans: d.bans, azul: d.azul, rojo: d.rojo, fase: empezado ? 'picks' : 'bans', elegido: null }));
    return true;
  }

  /** Empieza un draft contra la máquina en un mapa al azar, distinto del que se ve. */
  entrenar(): void {
    const mapas = this.datos.mapas().filter((m) => m.id !== this.mapa()?.id);
    if (!mapas.length) return;
    this.entreno.set({ id: Date.now(), antes: this.entreno()?.antes ?? this.codigo(), pistas: this.conPistas() });
    this.marcando.set(false);
    this.mapaId.set(mapas[Math.floor(Math.random() * mapas.length)].id);
    this.primero.set(Math.random() < 0.5 ? 'azul' : 'rojo');
    this.estado.set(VACIO);
    this.historial.set([]);
  }

  /** Vuelve al draft que había antes de entrenar. */
  dejarEntreno(): void {
    const antes = this.entreno()?.antes;
    if (antes === undefined) return;
    this.entreno.set(null);
    if (!this.poner(antes)) this.estado.set(VACIO);
    this.historial.set([]);
  }

  alternarPistas(): void {
    this.entreno.update((e) => e && { ...e, pistas: !e.pistas });
  }

  private jugarMaquina(): void {
    const a = this.activo();
    const [id] = sortear(this.sugerencias());
    if (a?.lado === 'rojo' && id) this.reemplazar('rojo', a.i, id);
  }

  elegirMapa(m: Mapa): void {
    this.mapaId.set(m.id);
  }

  /** Pone el brawler en el hueco que toca, aunque se estén viendo los baneos. */
  elegir(id: number): void {
    if (this.entrenando() && this.fase() === 'bans') return this.banear(id);
    if (this.turnoMaquina()) return;
    const e = this.estado();
    const h = e.elegido ?? this.orden().find((x) => e[x.lado][x.i] === null);
    if (h && !this.fuera().has(id)) this.reemplazar(h.lado, h.i, id);
  }

  reemplazar(lado: Lado, i: number, id: number): void {
    this.cambiar((e) => ({ ...e, fase: 'picks', elegido: null, [lado]: e[lado].map((x, k) => (k === i ? id : x)) }));
  }

  /** Probabilidad de tu equipo si el que elige ahora coge a este brawler; null si quedarían desiguales. */
  conPick(id: number): number | null {
    const [mapa, lado, e] = [this.mapa(), this.activo()?.lado, this.estado()];
    if (!mapa || !lado) return null;
    const equipos = { azul: llenos(e.azul), rojo: llenos(e.rojo) };
    equipos[lado] = [...equipos[lado], id];
    if (equipos.azul.length !== equipos.rojo.length) return null;
    return this.datos.motor().ventaja(equipos.azul, equipos.rojo, mapa);
  }

  /** Marca o desmarca un brawler como propio. */
  alternarMio(id: number): void {
    const p = this.perfil() ?? { tag: '', nombre: '', ids: [] };
    this.perfil.set({ ...p, ids: p.ids.includes(id) ? p.ids.filter((x) => x !== id) : [...p.ids, id] });
  }

  banear(id: number): void {
    if (this.fuera().has(id) || this.bans().length >= MAX_BANS) return;
    const bans = [...this.bans(), id];
    // Entrenando, cada equipo banea tres: la máquina pone los suyos cuando acabas.
    if (this.entrenando() && bans.length === MAX_BANS / 2) {
      const quedan = this.sugerencias().filter((r) => !bans.includes(r.brawler.id));
      bans.push(...sortear(quedan, MAX_BANS / 2));
    }
    this.cambiar((e) => ({ ...e, bans, fase: bans.length === MAX_BANS ? 'picks' : e.fase }));
  }

  quitarBan(id: number): void {
    this.cambiar((e) => ({ ...e, bans: e.bans.filter((x) => x !== id) }));
  }

  /** Vacía un hueco (si tenía brawler) y lo deja como el siguiente a rellenar. */
  tocarHueco(lado: Lado, i: number): void {
    this.cambiar((e) => ({
      ...e,
      fase: 'picks',
      elegido: { lado, i },
      [lado]: e[lado].map((x, k) => (k === i ? null : x)),
    }));
  }

  irA(fase: Estado['fase']): void {
    if (fase !== this.fase()) this.cambiar((e) => ({ ...e, fase, elegido: null }));
  }

  deshacer(): void {
    const h = this.historial();
    if (!h.length) return;
    let i = h.length - 1;
    // Entrenando se vuelve a tu último turno: si no, la máquina repetiría el suyo al momento.
    if (this.entrenando()) while (i > 0 && this.leToca(h[i]) === 'rojo') i--;
    this.estado.set(h[i]);
    this.historial.set(h.slice(0, i));
  }

  private leToca(e: Estado): Lado | undefined {
    return e.fase === 'bans' ? 'azul' : this.orden().find((h) => e[h.lado][h.i] === null)?.lado;
  }

  reiniciar(): void {
    if (this.estado() !== VACIO) this.cambiar(() => VACIO);
  }

  /** Picks de un equipo, del mejor al peor. */
  private mejores(mapa: Mapa, lado: Lado, libres: Brawler[]): Recomendacion[] {
    const e = this.estado();
    return this.datos.motor().recomendar(mapa, llenos(e[lado]), llenos(e[otro(lado)]), libres);
  }

  private cambiar(f: (e: Estado) => Estado): void {
    const actual = this.estado();
    this.historial.update((h) => [...h.slice(-29), actual]);
    this.estado.set(f(actual));
  }
}
