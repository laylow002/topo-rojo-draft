import { computed, Injectable, signal } from '@angular/core';

const CLAVE = 'topo-rojo-draft-historial';
const MAXIMO = 200;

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

function leer(): Partida[] {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
}

/** Drafts terminados con su resultado. Se guardan solo en este navegador. */
@Injectable({ providedIn: 'root' })
export class Historial {
  readonly partidas = signal<Partida[]>(leer());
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
    try {
      localStorage.setItem(CLAVE, JSON.stringify(this.partidas()));
    } catch {
      // Navegación privada: se mantiene mientras la pestaña esté abierta.
    }
  }
}
