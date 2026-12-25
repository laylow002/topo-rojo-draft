import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Datos } from './datos';
import { codificar, descodificar } from './enlace';
import { Brawler, Lado, Mapa, Recomendacion } from './tipos';

export const MAX_BANS = 6;
const CLAVE = 'topo-rojo-draft';
/** El draft a medias se guarda en la pestaña para no perderlo al recargar. */
const CLAVE_ACTUAL = 'topo-rojo-draft-actual';

export type OrdenLista = 'calidad' | 'nombre' | 'nota';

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

interface Guardado {
  mapa?: number;
  primero?: Lado;
  perfil?: Perfil | null;
  soloMios?: boolean;
  ordenLista?: OrdenLista;
}
/** Los brawlers que usa el jugador: marcados a mano (sin tag ni nombre) o leídos de su perfil. */
export interface Perfil {
  tag: string;
  nombre: string;
  ids: number[];
}

function leer(): Guardado {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
  } catch {
    return {};
  }
}

/** El draft de un enlace compartido o, si no hay, el que estaba a medias en esta pestaña. */
function leerActual(): string | null {
  const enlace = /^#d=(.+)$/.exec(location.hash)?.[1];
  if (enlace) history.replaceState(null, '', location.pathname);
  try {
    return enlace ?? sessionStorage.getItem(CLAVE_ACTUAL);
  } catch {
    return enlace ?? null;
  }
}

@Injectable({ providedIn: 'root' })
export class Draft {
  private readonly datos = inject(Datos);
  private readonly guardado = leer();
  private pendiente = leerActual();

  private readonly estado = signal<Estado>(VACIO);
  private readonly historial = signal<Estado[]>([]);
  private readonly mapaId = signal(this.guardado.mapa ?? 0);
  readonly primero = signal<Lado>(this.guardado.primero ?? 'azul');
  readonly perfil = signal<Perfil | null>(this.guardado.perfil ?? null);
  readonly soloMios = signal(this.guardado.soloMios ?? false);
  readonly ordenLista = signal<OrdenLista>(this.guardado.ordenLista ?? 'calidad');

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

  /** Mientras elige un equipo, lo mejor para el otro: sirve para quitárselo o banearlo antes. */
  readonly siguientes = computed<{ lado: Lado; lista: Recomendacion[] } | null>(() => {
    const [mapa, a, e] = [this.mapa(), this.activo(), this.estado()];
    if (!mapa || !a || !this.datos.listo()) return null;
    const lado = otro(a.lado);
    if (!e[lado].includes(null)) return null;
    const libres = this.datos.brawlers().filter((b) => !this.fuera().has(b.id));
    return { lado, lista: this.mejores(mapa, lado, libres).slice(0, 5) };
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
          this.abrir(codigo);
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
    // Un enlace compartido que se abre en una pestaña donde ya estaba la web.
    addEventListener('hashchange', () => {
      const codigo = location.hash.startsWith('#d=') ? leerActual() : null;
      if (codigo) this.abrir(codigo);
    });
  }

  /** Abre un draft guardado o compartido. Devuelve false si el texto no vale. */
  abrir(codigo: string): boolean {
    const d = descodificar(codigo, new Set(this.datos.brawlers().map((b) => b.id)));
    if (!d) return false;
    if (this.datos.mapas().some((m) => m.id === d.mapa)) this.mapaId.set(d.mapa);
    this.primero.set(d.primero);
    const empezado = d.bans.length === MAX_BANS || llenos(d.azul).length + llenos(d.rojo).length > 0;
    this.cambiar(() => ({ bans: d.bans, azul: d.azul, rojo: d.rojo, fase: empezado ? 'picks' : 'bans', elegido: null }));
    return true;
  }

  elegirMapa(m: Mapa): void {
    this.mapaId.set(m.id);
  }

  /** Pone el brawler en el hueco que toca, aunque se estén viendo los baneos. */
  elegir(id: number): void {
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
    this.cambiar((e) => {
      const bans = [...e.bans, id];
      return { ...e, bans, fase: bans.length === MAX_BANS ? 'picks' : e.fase };
    });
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
    this.estado.set(h[h.length - 1]);
    this.historial.set(h.slice(0, -1));
  }

  reiniciar(): void {
    if (this.estado() !== VACIO) this.cambiar(() => VACIO);
  }

  /** Picks de un equipo, del mejor al peor. En el tuyo, solo tus brawlers si así lo has pedido. */
  private mejores(mapa: Mapa, lado: Lado, libres: Brawler[]): Recomendacion[] {
    const e = this.estado();
    const lista = this.datos.motor().recomendar(mapa, llenos(e[lado]), llenos(e[otro(lado)]), libres);
    const mios = this.perfil()?.ids;
    if (lado === 'rojo' || !this.soloMios() || !mios) return lista;
    const permitidos = new Set(mios);
    return lista.filter((r) => permitidos.has(r.brawler.id));
  }

  private cambiar(f: (e: Estado) => Estado): void {
    const actual = this.estado();
    this.historial.update((h) => [...h.slice(-29), actual]);
    this.estado.set(f(actual));
  }
}
