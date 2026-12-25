import { afterNextRender, Component, computed, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { Datos, imagenDeReserva, retrato } from '../core/datos';
import { Draft, MAX_BANS, OrdenLista } from '../core/draft';
import { clave } from '../core/rasgos';
import { Recomendacion } from '../core/tipos';
import { despegar, Deslizante, Reordena } from './movimiento';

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
const ERRORES: Record<string, string> = {
  'tag-invalido': 'Ese tag no es válido. Lo ves en tu perfil del juego y empieza por #.',
  'no-existe': 'No hay ningún jugador con ese tag.',
};

@Component({
  selector: 'app-sugerencias',
  imports: [Deslizante, Reordena],
  templateUrl: './sugerencias.html',
})
export class Sugerencias {
  protected readonly datos = inject(Datos);
  protected readonly draft = inject(Draft);
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;
  protected readonly clases = CLASES;
  protected readonly ordenes = ORDENES;
  protected readonly maxBans = MAX_BANS;

  private readonly injector = inject(Injector);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');
  protected readonly busqueda = signal('');
  protected readonly clase = signal<string | null>(null);

  protected readonly tagDisponible = signal(false);
  protected readonly buscandoTag = signal(false);
  protected readonly errorTag = signal('');

  protected readonly destacados = computed(() => this.draft.sugerencias().slice(0, 6));
  protected readonly lista = computed(() => {
    const q = clave(this.busqueda());
    const c = this.clase();
    const lista = this.draft
      .sugerencias()
      .filter((r) => (!q || clave(r.brawler.name).includes(q)) && (!c || r.brawler.cls === c));
    if (!q && this.draft.ordenLista() === 'nota') return lista;
    // Al buscar van primero los que empiezan por lo escrito: Intro elige el primero.
    const empieza = (r: Recomendacion) => (q && clave(r.brawler.name).startsWith(q) ? 0 : 1);
    return lista.sort((a, b) => empieza(a) - empieza(b) || a.brawler.name.localeCompare(b.brawler.name));
  });
  protected readonly grupos = computed<{ nombre: string; lista: Recomendacion[] }[]>(() => {
    const lista = this.lista();
    if (this.busqueda() || this.draft.ordenLista() !== 'calidad') return [{ nombre: '', lista }];
    const sinCalidad = lista.filter((r) => !r.brawler.rar);
    return [
      ...CALIDADES.map((c) => ({ nombre: c.nombre, lista: lista.filter((r) => c.rar.includes(r.brawler.rar ?? 0)) })),
      { nombre: 'Nuevos', lista: sinCalidad },
    ].filter((g) => g.lista.length);
  });

  protected readonly titulo = computed(() => {
    if (this.draft.fase() === 'bans') return 'Qué banear';
    const a = this.draft.activo();
    if (!a) return 'Draft completo';
    return a.lado === 'azul' ? 'Tus mejores picks' : 'Mejores del rival';
  });

  constructor() {
    fetch('api/player')
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => this.tagDisponible.set(r?.disponible === true))
      .catch(() => {});
  }

  protected tono(nota: number | null): string {
    if (nota === null) return 'sin-nota';
    return nota >= 60 ? 'alta' : nota <= 42 ? 'baja' : 'media';
  }

  protected primero(e: Event): void {
    e.preventDefault();
    const r = this.lista()[0];
    if (r && this.busqueda()) this.usar(r.brawler.id);
  }

  protected usar(id: number, e?: Event): void {
    this.mover(id, e, () => this.draft.usar(id));
    this.busqueda.set('');
    // Si se escribe y se pulsa Intro en el mismo ciclo, el enlace de Angular no ve ningún cambio.
    const campo = this.campo();
    if (campo) campo.nativeElement.value = '';
  }

  protected banear(e: Event, id: number): void {
    e.preventDefault();
    this.mover(id, e, () => this.draft.banear(id));
  }

  /** Aplica el cambio y lleva el retrato pulsado hasta su hueco. */
  private mover(id: number, e: Event | undefined, cambio: () => void): void {
    const pulsado = (e?.currentTarget as HTMLElement | undefined) ?? this.host.querySelector('.rejilla button');
    const aterrizar = despegar(pulsado?.querySelector('img'), id);
    cambio();
    afterNextRender(aterrizar, { injector: this.injector });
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
