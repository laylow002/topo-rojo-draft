import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { Datos, imagenDeReserva, retrato } from '../core/datos';
import { Draft, MAX_BANS, OrdenLista } from '../core/draft';
import { Historial } from '../core/historial';
import { clave } from '../core/rasgos';
import { Recomendacion } from '../core/tipos';
import { Analisis } from './analisis';
import { Ficha } from './ficha';
import { escucharGestos } from './gestos';
import { despegar, Deslizante, negar, Reordena } from './movimiento';

const CLASES: [string, string][] = [
  ['Tank', 'Tanques'],
  ['Assassin', 'Asesinos'],
  ['Marksman', 'Tiradores'],
  ['Damage Dealer', 'Daño'],
  ['Artillery', 'Artillería'],
  ['Controller', 'Control'],
  ['Support', 'Apoyo'],
];
const CALIDADES: { nombre: string; rar: number[] }[] = [
  { nombre: 'Inicial y especial', rar: [1, 2] },
  { nombre: 'Superespecial', rar: [3] },
  { nombre: 'Épico', rar: [4] },
  { nombre: 'Mítico', rar: [5] },
  { nombre: 'Legendario', rar: [6] },
  { nombre: 'Ultralegendario', rar: [7] },
];
const ORDENES: [OrdenLista, string][] = [
  ['calidad', 'Calidad'],
  ['nombre', 'Nombre'],
  ['nota', 'Nota'],
];
/** Al ordenar por nota se separan por niveles, como una tier list del mapa. */
const NIVELES: { nombre: string; tono: string; desde: number }[] = [
  { nombre: 'De los mejores aquí', tono: 'nivel-s', desde: 75 },
  { nombre: 'Buenos', tono: 'nivel-a', desde: 55 },
  { nombre: 'Normales', tono: 'nivel-b', desde: 35 },
  { nombre: 'Flojos', tono: 'nivel-c', desde: 0 },
];
interface Grupo {
  nombre: string;
  lista: Recomendacion[];
  rar?: number;
  tono?: string;
}
const ERRORES: Record<string, string> = {
  'tag-invalido': 'Ese tag no es válido. Lo ves en tu perfil del juego y empieza por #.',
  'no-existe': 'No hay ningún jugador con ese tag.',
};

@Component({
  selector: 'app-sugerencias',
  imports: [Analisis, Deslizante, Ficha, Reordena],
  host: { '(document:keydown)': 'tecla($event)' },
  templateUrl: './sugerencias.html',
})
export class Sugerencias {
  protected readonly datos = inject(Datos);
  protected readonly draft = inject(Draft);
  protected readonly historial = inject(Historial);
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;
  protected readonly clases = CLASES;
  protected readonly maxBans = MAX_BANS;

  private readonly injector = inject(Injector);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');
  protected readonly busqueda = signal('');
  protected readonly clase = signal<string | null>(null);

  protected readonly tagDisponible = signal(false);
  protected readonly buscandoTag = signal(false);
  protected readonly errorTag = signal('');

  protected readonly mios = computed(() => new Set(this.draft.perfil()?.ids));
  protected readonly mirada = signal<{ id: number; caja: DOMRect } | null>(null);

  /** Entrenando sin pistas no se puede ordenar por nota: sería ver la solución. */
  protected readonly ordenes = computed(() => ORDENES.filter(([o]) => o !== 'nota' || !this.draft.aCiegas()));
  protected readonly orden = computed<OrdenLista>(() => {
    const o = this.draft.ordenLista();
    return o === 'nota' && this.draft.aCiegas() ? 'calidad' : o;
  });

  protected readonly destacados = computed(() => this.draft.recomendadas().slice(0, 6));
  protected readonly lista = computed(() => {
    const q = clave(this.busqueda());
    const c = this.clase();
    const todas: Recomendacion[] = this.draft.marcando()
      ? this.datos.brawlers().map((brawler) => ({ brawler, nota: null, motivos: [] }))
      : this.draft.sugerencias();
    const lista = todas.filter((r) => (!q || clave(r.brawler.name).includes(q)) && (!c || r.brawler.cls === c));
    if (!q && this.orden() === 'nota') return lista;
    // Al buscar van primero los que empiezan por lo escrito: Intro elige el primero.
    const empieza = (r: Recomendacion) => (q && clave(r.brawler.name).startsWith(q) ? 0 : 1);
    return lista.sort((a, b) => empieza(a) - empieza(b) || a.brawler.name.localeCompare(b.brawler.name));
  });
  protected readonly grupos = computed<Grupo[]>(() => {
    const lista = this.lista();
    const orden = this.orden();
    let grupos: Grupo[];
    if (this.busqueda() || orden === 'nombre' || (orden === 'nota' && this.draft.marcando())) grupos = [{ nombre: '', lista }];
    else if (orden === 'nota')
      grupos = [
        ...NIVELES.map((n, i) => ({
          ...n,
          lista: lista.filter((r) => r.nota !== null && r.nota >= n.desde && r.nota < (NIVELES[i - 1]?.desde ?? 101)),
        })),
        { nombre: 'No recomendados', lista: lista.filter((r) => r.nota === null) },
      ];
    else
      grupos = [
        ...CALIDADES.map((c) => ({ nombre: c.nombre, rar: c.rar[1] ?? c.rar[0], lista: lista.filter((r) => c.rar.includes(r.brawler.rar ?? 0)) })),
        { nombre: 'Nuevos', lista: lista.filter((r) => !r.brawler.rar) },
      ];
    return grupos.filter((g) => g.lista.length);
  });
  protected readonly todosMarcados = computed(() => this.lista().every((r) => this.mios().has(r.brawler.id)));

  protected readonly titulo = computed(() => {
    const entrenando = this.draft.entrenando();
    if (this.draft.fase() === 'bans') return entrenando ? `Banea ${this.draft.bans().length + 1} de ${MAX_BANS / 2}` : 'Qué banear';
    const a = this.draft.activo();
    if (entrenando && a) return a.lado === 'azul' ? 'Te toca elegir' : 'La máquina elige…';
    if (!a) return 'Tus brawlers';
    return a.lado === 'azul' ? 'Tus mejores picks' : 'Mejores del rival';
  });

  protected readonly consigna = computed(() =>
    this.draft.fase() === 'bans'
      ? 'Juega este draft contra la máquina, sin ver notas. Primero banea a los tres que no quieras enfrente; ella banea otros tres.'
      : 'Piensa en el mapa y en lo que ya ha salido. Al completar los seis picks verás la nota de cada uno.',
  );

  constructor() {
    fetch('api/player')
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => this.tagDisponible.set(r?.disponible === true))
      .catch(() => {});
    escucharGestos(this.host, {
      elegir: (id, pieza, tactil) => {
        if (this.draft.marcando()) this.draft.alternarMio(id);
        // Con el dedo no hay clic derecho: al ver los baneos, tocar banea.
        else if (tactil && this.draft.fase() === 'bans') this.banear(id, pieza);
        else this.elegir(id, pieza);
      },
      banear: (id, pieza) => !this.draft.marcando() && this.banear(id, pieza),
      mirar: (id, pieza) => this.mirada.set(id && pieza && !this.draft.marcando() && !this.draft.aCiegas() ? { id, caja: pieza.getBoundingClientRect() } : null),
    });
    // La ficha se refiere al momento en que se abrió: si cambia el draft, se cierra.
    effect(() => {
      this.draft.codigo();
      this.mirada.set(null);
    });
  }

  /** Con «solo mis brawlers», los que no juegas se apagan pero se pueden elegir para tus compañeros. */
  protected ajeno(id: number): boolean {
    const mios = this.draft.filtroMios();
    return !!mios && !this.draft.marcando() && !mios.has(id);
  }

  protected tono(nota: number | null): string {
    if (nota === null) return 'sin-nota';
    return nota >= 60 ? 'alta' : nota <= 42 ? 'baja' : 'media';
  }

  /** En pantallas táctiles: la ficha se abre con un botón y se cierra al tocar en cualquier sitio. */
  protected verFicha(e: Event, id: number): void {
    this.mirada.set({ id, caja: (e.currentTarget as HTMLElement).getBoundingClientRect() });
    setTimeout(() => addEventListener('pointerdown', () => this.mirada.set(null), { once: true }));
  }

  protected primero(e: Event): void {
    e.preventDefault();
    const pieza = this.host.querySelector<HTMLElement>('.objetivo');
    if (!pieza) return;
    const id = Number(pieza.dataset['b']);
    if (this.draft.marcando()) this.draft.alternarMio(id);
    else if (this.draft.fase() === 'bans' && matchMedia('(hover: none)').matches) this.banear(id, pieza);
    else this.elegir(id, pieza);
    this.limpiar();
  }

  /** Atajos: escribir en cualquier sitio busca, Mayús+Intro banea y Ctrl+Z deshace. */
  protected tecla(e: KeyboardEvent): void {
    const campo = this.campo()?.nativeElement;
    const enCampo = e.target === campo;
    if (document.querySelector('dialog[open]') || (!enCampo && (e.target as Element).matches('input[type="text"], input[type="search"]'))) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(enCampo && this.busqueda())) {
      e.preventDefault();
      this.draft.deshacer();
    } else if (enCampo && e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      const pieza = this.host.querySelector<HTMLElement>('.objetivo');
      if (pieza && !this.draft.marcando()) this.banear(Number(pieza.dataset['b']), pieza);
      this.limpiar();
    } else if (e.key === 'Escape') {
      this.mirada.set(null);
      if (enCampo) {
        this.limpiar();
        campo?.blur();
      }
    } else if (!enCampo && campo && !e.ctrlKey && !e.metaKey && !e.altKey && /^[\p{L}\d]$/u.test(e.key)) {
      // El navegador escribe la letra en el campo recién enfocado.
      campo.focus({ preventScroll: true });
    }
  }

  private elegir(id: number, pieza: HTMLElement): void {
    this.mover(id, pieza, () => this.draft.elegir(id));
  }

  private banear(id: number, pieza: HTMLElement): void {
    if (this.draft.bans().length === MAX_BANS) return negar(document.querySelector('.bans ul'));
    this.mover(id, pieza, () => this.draft.banear(id));
  }

  /** Aplica el cambio y lleva el retrato pulsado hasta su hueco. */
  private mover(id: number, pieza: HTMLElement, cambio: () => void): void {
    const aterrizar = despegar(pieza.querySelector('img'), id);
    cambio();
    this.limpiar();
    afterNextRender(aterrizar, { injector: this.injector });
  }

  private limpiar(): void {
    this.busqueda.set('');
    // Si se escribe y se pulsa Intro en el mismo ciclo, el enlace de Angular no ve ningún cambio.
    const campo = this.campo();
    if (campo) campo.nativeElement.value = '';
  }

  /** Marca los brawlers que se ven con el filtro actual, o los quita si ya estaban todos. */
  protected marcarVisibles(): void {
    const todos = this.todosMarcados();
    for (const r of this.lista()) if (this.mios().has(r.brawler.id) === todos) this.draft.alternarMio(r.brawler.id);
  }

  protected terminarMarcado(): void {
    this.draft.marcando.set(false);
    if (this.mios().size) this.draft.soloMios.set(true);
    else this.olvidar();
  }

  protected async buscarTag(e: Event, tag: string): Promise<void> {
    e.preventDefault();
    if (!tag.trim()) return;
    this.buscandoTag.set(true);
    this.errorTag.set('');
    try {
      const res = await fetch(`api/player?tag=${encodeURIComponent(tag.trim())}`);
      const cuerpo = await res.json();
      if (!res.ok) {
        this.errorTag.set(ERRORES[cuerpo.error] ?? 'La API de Brawl Stars no responde. Prueba en un minuto.');
        return;
      }
      const ids = (cuerpo.brawlers as { id: number; power: number }[]).filter((b) => b.power >= 11).map((b) => b.id);
      this.draft.perfil.set({ tag: cuerpo.tag, nombre: cuerpo.nombre, ids });
      this.draft.soloMios.set(true);
    } catch {
      this.errorTag.set('No hay conexión. Prueba otra vez.');
    } finally {
      this.buscandoTag.set(false);
    }
  }

  protected olvidar(): void {
    this.draft.perfil.set(null);
    this.draft.soloMios.set(false);
  }
}
