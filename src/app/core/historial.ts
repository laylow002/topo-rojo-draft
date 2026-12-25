import { computed, Injectable, signal } from '@angular/core';
import { limpiarEntrenos, limpiarPartidas, Partida } from './validar';

export type { Partida } from './validar';

const CLAVE = 'topo-rojo-draft-historial';
const MAXIMO = 200;
const CLAVE_ENTRENOS = 'topo-rojo-draft-entrenos';
/** Entrenamientos que cuentan para la media. */
const ULTIMOS = 10;

function leer(clave: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(clave) ?? '[]');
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
  readonly partidas = signal(limpiarPartidas(leer(CLAVE)));
  private readonly entrenos = signal(limpiarEntrenos(leer(CLAVE_ENTRENOS)));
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

  constructor() {
    // Con la web abierta en dos pestañas, cada una ve lo que guarda la otra; si no, la última en guardar borraría lo demás.
    addEventListener('storage', (e) => {
      if (e.key === CLAVE || e.key === null) this.partidas.set(limpiarPartidas(leer(CLAVE)));
      if (e.key === CLAVE_ENTRENOS || e.key === null) this.entrenos.set(limpiarEntrenos(leer(CLAVE_ENTRENOS)));
    });
  }

  /** Resultado guardado de un draft; null si no está. */
  resultado(codigo: string): boolean | null {
    return this.partidas().find((p) => p.codigo === codigo)?.gana ?? null;
  }

  /** Si ese mismo draft ya estaba guardado, se corrige su resultado en vez de repetirlo. */
  guardar(p: Omit<Partida, 't'>): void {
    this.cambiar((lista) =>
      lista.some((x) => x.codigo === p.codigo)
        ? lista.map((x) => (x.codigo === p.codigo ? { ...x, gana: p.gana } : x))
        : [{ ...p, t: Date.now() }, ...lista].slice(0, MAXIMO),
    );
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
