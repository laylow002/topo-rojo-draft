import { computed, Injectable, signal } from '@angular/core';
import { FichaJugador } from './tipos';
import { esObjeto, limpiarFicha } from './validar';

const CLAVE = 'topo-rojo-draft-jugadores';
const MAX_JUGADORES = 6;
const MAX_RONDAS = 240;

const ERRORES: Record<string, string> = {
  'tag-invalido': 'Ese tag no es válido. Lo ves en el perfil del juego y empieza por #.',
  'no-existe': 'No hay ningún jugador con ese tag.',
  'sin-clave': 'La búsqueda por tag aún no está activada en esta web.',
  'clave-rechazada': 'Brawl Stars no acepta la clave de esta web. Hay que revisarla.',
  mantenimiento: 'Brawl Stars está en mantenimiento. Prueba más tarde.',
};
export const explicar = (motivo: unknown) => ERRORES[String(motivo)] ?? 'La API de Brawl Stars no responde. Prueba en un minuto.';

/** Los tags no llevan la letra O: si alguien la escribe, es un cero. */
export const limpiarTag = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0');

/** Lo que se guarda de cada jugador buscado, para no perder las rondas que la API va olvidando. */
interface Guardada extends FichaJugador {
  visto: number;
  /** Los puntos que tenía la última vez que cambiaron. */
  antes: { t: number; elo: number } | null;
}

function leer(): Record<string, Guardada> {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    if (!esObjeto(x)) return {};
    return Object.fromEntries(
      Object.values(x).flatMap((v) => {
        const f = limpiarFicha(v);
        if (!f || !esObjeto(v)) return [];
        const antes = esObjeto(v['antes']) && typeof v['antes']['t'] === 'number' && typeof v['antes']['elo'] === 'number' ? { t: v['antes']['t'], elo: v['antes']['elo'] } : null;
        return [[f.tag, { ...f, visto: typeof v['visto'] === 'number' ? v['visto'] : 0, antes }]];
      }),
    );
  } catch {
    return {};
  }
}

/** Suma lo recién leído a lo que ya se conocía de ese jugador. */
export function sumar(nueva: FichaJugador, previa: Guardada | undefined, ahora: number): Guardada {
  const rondas = new Map([...(previa?.rondas ?? []), ...nueva.rondas].map((r) => [r.t, r]));
  return {
    ...nueva,
    rondas: [...rondas.values()].sort((a, b) => b.t - a.t).slice(0, MAX_RONDAS),
    visto: ahora,
    antes: previa && previa.elo !== nueva.elo ? { t: previa.visto, elo: previa.elo } : (previa?.antes ?? null),
  };
}

/** El jugador que se está viendo. Su tag va en la dirección (#j=TAG), así se puede compartir y volver atrás. */
@Injectable({ providedIn: 'root' })
export class Jugadores {
  readonly abierta = signal(false);
  readonly tag = signal('');
  readonly cargando = signal(false);
  readonly error = signal('');
  private readonly guardadas = signal(leer());
  readonly ficha = computed<Guardada | null>(() => this.guardadas()[`#${this.tag()}`] ?? null);
  readonly recientes = computed(() => Object.values(this.guardadas()).sort((a, b) => b.visto - a.visto));
  private turno = 0;

  constructor() {
    this.leerDireccion();
    addEventListener('popstate', () => this.leerDireccion());
    addEventListener('storage', (e) => {
      if (e.key === CLAVE || e.key === null) this.guardadas.set(leer());
    });
  }

  abrir(tag = ''): void {
    const limpio = limpiarTag(tag);
    const direccion = limpio ? `#j=${limpio}` : '#j';
    if (location.hash !== direccion) history.pushState(null, '', direccion);
    this.ver(limpio);
  }

  cerrar(): void {
    if (!this.abierta()) return;
    history.pushState(null, '', location.pathname);
    this.abierta.set(false);
  }

  olvidar(tag: string): void {
    const { [tag]: _, ...resto } = leer();
    this.guardar(resto);
  }

  async cargar(): Promise<void> {
    const turno = ++this.turno;
    this.error.set('');
    this.cargando.set(true);
    let error = '';
    try {
      const res = await fetch(`api/partidas?tag=${this.tag()}`);
      const cuerpo: unknown = await res.json();
      const nueva = res.ok ? limpiarFicha(cuerpo) : null;
      // Se guarda aunque ya se esté mirando a otro.
      if (nueva) this.guardar({ ...leer(), [nueva.tag]: sumar(nueva, leer()[nueva.tag], Date.now()) });
      else error = explicar(esObjeto(cuerpo) ? cuerpo['error'] : '');
    } catch {
      error = navigator.onLine ? explicar('') : 'No hay conexión. Prueba otra vez.';
    }
    if (turno !== this.turno) return;
    this.error.set(error);
    this.cargando.set(false);
  }

  private ver(tag: string): void {
    this.abierta.set(true);
    this.tag.set(tag);
    this.error.set('');
    if (tag) void this.cargar();
    else this.turno++, this.cargando.set(false);
  }

  private leerDireccion(): void {
    const m = /^#j(?:=(\w+))?$/.exec(location.hash);
    if (m) this.ver(limpiarTag(m[1] ?? ''));
    else this.abierta.set(false);
  }

  private guardar(todas: Record<string, Guardada>): void {
    const lista = Object.values(todas).sort((a, b) => b.visto - a.visto).slice(0, MAX_JUGADORES);
    const quedan = Object.fromEntries(lista.map((f) => [f.tag, f]));
    this.guardadas.set(quedan);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(quedan));
    } catch {
      // Navegación privada o sin sitio: se ve igual, pero no se recuerda.
    }
  }
}
