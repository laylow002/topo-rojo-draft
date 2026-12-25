import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { Datos } from './datos';
import { Lado, Mapa, Recomendacion } from './tipos';

export const MAX_BANS = 6;
const CLAVE = 'topo-rojo-draft';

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
export interface Perfil {
  tag: string;
  nombre: string;
  /** Brawlers a nivel 11, el mínimo para jugar Ranked. */
  ids: number[];
}

function leer(): Guardado {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
  } catch {
    return {};
  }
}

@Injectable({ providedIn: 'root' })
export class Draft {
  private readonly datos = inject(Datos);
  private readonly guardado = leer();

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

    const lado = this.activo()?.lado ?? 'azul';
    const e = this.estado();
    const lista = motor.recomendar(mapa, llenos(e[lado]), llenos(e[otro(lado)]), libres);
    const mios = this.perfil()?.ids;
    if (lado === 'rojo' || !this.soloMios() || !mios) return lista;
    const permitidos = new Set(mios);
    return lista.filter((r) => permitidos.has(r.brawler.id));
  });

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
  }

  elegirMapa(m: Mapa): void {
    this.mapaId.set(m.id);
  }

  /** Acción principal sobre un brawler: banear o elegir, según la fase. */
  usar(id: number): void {
    if (this.fuera().has(id)) return;
    if (this.fase() === 'bans') {
      this.banear(id);
      return;
    }
    const h = this.activo();
    if (!h) return;
    this.cambiar((e) => ({ ...e, elegido: null, [h.lado]: e[h.lado].map((x, i) => (i === h.i ? id : x)) }));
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

  private cambiar(f: (e: Estado) => Estado): void {
    const actual = this.estado();
    this.historial.update((h) => [...h.slice(-29), actual]);
    this.estado.set(f(actual));
  }
}
