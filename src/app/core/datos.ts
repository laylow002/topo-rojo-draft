import { computed, Injectable, signal } from '@angular/core';
import { Guia } from './guia';
import { Motor } from './motor';
import { clave } from './rasgos';
import { Brawler, Catalogo, Mapa, Pro, Stats } from './tipos';
import { comprobarPro, comprobarStats } from './validar';

/** Con menos partidas, un mapa no entra en la lista por datos. */
const MIN_PARTIDAS_MAPA = 30;

export const MODOS: Record<string, string> = {
  gemGrab: 'Atrapagemas',
  brawlBall: 'Balón Brawl',
  knockout: 'Noqueo',
  hotZone: 'Zona Restringida',
  heist: 'Atraco',
  bounty: 'Caza Estelar',
  brawlHockey: 'Hockey Brawl',
};

const RANGOS = ['Bronce', 'Plata', 'Oro', 'Diamante', 'Mítico', 'Legendario', 'Maestro'];
export const nombreRango = (n: number) =>
  n >= 22 ? 'Pro' : `${RANGOS[Math.floor((n - 1) / 3)]} ${'I'.repeat(((n - 1) % 3) + 1)}`;

const RANGOS_API: Record<string, string> = {
  BRONZE: 'Bronce', SILVER: 'Plata', GOLD: 'Oro', DIAMOND: 'Diamante', MYTHIC: 'Mítico', LEGENDARY: 'Legendario', MASTERS: 'Maestro', MASTER: 'Maestro', PRO: 'Pro',
};
/** «LEGENDARY I» → «Legendario I». Si la API cambia un nombre, se enseña tal cual. */
export const traducirRango = (s: string) => {
  const [rango, ...nivel] = s.trim().split(/\s+/);
  return [RANGOS_API[rango.toUpperCase()] ?? rango, ...nivel].join(' ');
};

const CDN = 'https://cdn.brawlify.com';
export const iconoPerfil = (id: number) => `${CDN}/profile-icons/regular/${id}.png`;
export const retrato = (id: number) => `img/b/${id}.webp`;
export const plano = (id: number) => `img/m/${id}.webp`;

/** Si un brawler o mapa es más nuevo que la última versión de la web, su imagen sale de la CDN. */
export function imagenDeReserva(e: Event): void {
  const img = e.target as HTMLImageElement;
  const [, tipo, id] = /img\/([bm])\/(\d+)\.webp$/.exec(img.src) ?? [];
  if (id) img.src = tipo === 'b' ? `${CDN}/brawlers/borderless/${id}.png` : `${CDN}/maps/regular/${id}.png`;
}

const titulo = (s: string) => s.toLowerCase().replace(/(^|[\s&.-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

@Injectable({ providedIn: 'root' })
export class Datos {
  private readonly catalogo = signal<Catalogo | null>(null);
  readonly stats = signal<Stats | null>(null);
  private readonly pro = signal<Pro | null>(null);
  readonly error = signal(false);
  readonly listo = computed(() => this.catalogo() !== null);

  readonly brawlers = computed<Brawler[]>(() => {
    const base = this.catalogo()?.brawlers ?? [];
    const conocidos = new Set(base.map((b) => b.id));
    const nuevos = Object.entries(this.stats()?.brawlers ?? {})
      .filter(([id]) => !conocidos.has(+id))
      .map(([id, name]) => ({ id: +id, name: titulo(name), cls: '' }));
    return [...base, ...nuevos].sort((a, b) => a.name.localeCompare(b.name));
  });

  /** Mapas de la rotación: los que se están jugando si hay datos; si no, los del catálogo. */
  readonly mapas = computed<Mapa[]>(() => {
    const catalogo = this.catalogo()?.maps ?? [];
    const vistos = new Map<string, Mapa & { games: number }>();
    for (const m of this.stats()?.maps ?? []) {
      const k = `${m.mode}:${clave(m.name)}`;
      const previo = vistos.get(k);
      const conocido = catalogo.find((c) => c.mode === m.mode && clave(c.name) === clave(m.name));
      vistos.set(k, {
        id: conocido?.id ?? m.id,
        name: m.name,
        mode: m.mode,
        games: m.games + (previo?.games ?? 0),
      });
    }
    const jugados = [...vistos.values()].filter((m) => m.games >= MIN_PARTIDAS_MAPA);
    return jugados.length >= 6 ? jugados.sort((a, b) => a.name.localeCompare(b.name)) : catalogo;
  });

  readonly motor = computed(() => new Motor(this.brawlers(), this.stats(), this.pro()));
  readonly guia = computed(() => new Guia(this.motor(), this.mapas(), this.brawlers()));
  private readonly nombres = computed(() => new Map(this.brawlers().map((b) => [b.id, b.name])));

  nombre(id: number): string {
    return this.nombres().get(id) ?? '';
  }

  async cargar(): Promise<void> {
    this.error.set(false);
    try {
      const [catalogo, stats, pro] = await Promise.all([
        this.json<Catalogo>('data/catalogo.json'),
        // Se comprueba siempre si hay datos más nuevos: el navegador puede tener guardados los de otra recogida.
        this.json<unknown>('datos/stats.json', 'no-cache').then(comprobarStats).catch(() => null),
        this.json<unknown>('data/pro.json').then(comprobarPro).catch(() => null),
      ]);
      // Si al refrescar falla uno, se sigue con lo que ya había.
      if (pro) this.pro.set(pro);
      if (stats) this.stats.set(stats);
      this.catalogo.set(catalogo);
    } catch {
      this.error.set(true);
    }
  }

  /** True si se ha publicado una versión de la web distinta de la que está abierta. */
  async hayVersionNueva(): Promise<boolean> {
    const guion = (html: ParentNode) => html.querySelector('script[src*="main-"]')?.getAttribute('src');
    const actual = guion(document);
    if (!actual) return false;
    try {
      const res = await fetch('/', { cache: 'no-store' });
      if (!res.ok) return false;
      const nuevo = guion(new DOMParser().parseFromString(await res.text(), 'text/html'));
      return !!nuevo && nuevo !== actual;
    } catch {
      return false;
    }
  }

  private async json<T>(url: string, cache: RequestCache = 'default'): Promise<T> {
    const res = await fetch(url, { cache });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
  }
}
