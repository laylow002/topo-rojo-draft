import { computed, Injectable, signal } from '@angular/core';

const CLAVE = 'topo-rojo-draft-historial';
const MAXIMO = 200;
const CLAVE_ENTRENOS = 'topo-rojo-draft-entrenos';
/** Entrenamientos que cuentan para la media. */
const ULTIMOS = 10;

export interface Partida {
  /** Momento en que se guardó, en milisegundos; también la identifica. */
  t: number;
  mapa: string;
  modo: string;
  /** Probabilidad que daba la app a tu equipo, en %. */
  pct: number;
  gana: boolean;
  azul: number[];
  rojo: number[];
  /** El draft completo, para volver a abrirlo. */
  codigo: string;
}

export interface Entreno {
  t: number;
  /** Nota del draft, de 0 a 100. */
  nota: number;
}

function leer<T>(clave: string): T[] {
  try {
    const x = JSON.parse(localStorage.getItem(clave) ?? '[]');
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
}

function guardar(clave: string, valor: unknown): void {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    // Navegación privada: se mantiene mientras la pestaña esté abierta.
  }
}

/** Drafts terminados con su resultado. Se guardan solo en este navegador. */
@Injectable({ providedIn: 'root' })
export class Historial {
  readonly partidas = signal(leer<Partida>(CLAVE));
  private readonly entrenos = signal(leer<Entreno>(CLAVE_ENTRENOS));
  /** Media de los últimos entrenamientos; null si aún no hay ninguno. */
  readonly forma = computed(() => {
    const ultimos = this.entrenos().slice(0, ULTIMOS);
    if (!ultimos.length) return null;
    return { media: Math.round(ultimos.reduce((s, e) => s + e.nota, 0) / ultimos.length), cuantos: ultimos.length };
  });
  readonly ganadas = computed(() => this.partidas().filter((p) => p.gana).length);
  readonly porModo = computed(() => {
    const modos = new Map<string, { gana: number; pierde: number }>();
    for (const p of this.partidas()) {
      const m = modos.get(p.modo) ?? { gana: 0, pierde: 0 };
      m[p.gana ? 'gana' : 'pierde']++;
      modos.set(p.modo, m);
    }
    return [...modos].map(([modo, m]) => ({ modo, ...m })).sort((a, b) => b.gana + b.pierde - a.gana - a.pierde);
  });

  /** Si el último guardado es el mismo draft, se corrige su resultado en vez de repetirlo. */
  guardar(p: Omit<Partida, 't'>): void {
    this.cambiar((lista) => [{ ...p, t: Date.now() }, ...(lista[0]?.codigo === p.codigo ? lista.slice(1) : lista)].slice(0, MAXIMO));
  }

  borrar(t: number): void {
    this.cambiar((lista) => lista.filter((p) => p.t !== t));
  }

  private cambiar(f: (lista: Partida[]) => Partida[]): void {
    this.partidas.update(f);
    guardar(CLAVE, this.partidas());
  }

  /** Cada entrenamiento puntúa una vez: rehacerlo después de ver las soluciones no cuenta. */
  guardarEntreno(t: number, nota: number): void {
    if (this.entrenos().some((e) => e.t === t)) return;
    this.entrenos.update((lista) => [{ t, nota }, ...lista].slice(0, MAXIMO));
    guardar(CLAVE_ENTRENOS, this.entrenos());
  }
}
