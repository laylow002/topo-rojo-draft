import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Datos, imagenDeReserva, retrato } from '../core/datos';
import { Draft, MAX_BANS } from '../core/draft';
import { clave } from '../core/rasgos';

const CLASES: [string, string][] = [
  ['Tank', 'Tanques'],
  ['Assassin', 'Asesinos'],
  ['Marksman', 'Tiradores'],
  ['Damage Dealer', 'Daño'],
  ['Artillery', 'Artillería'],
  ['Controller', 'Control'],
  ['Support', 'Apoyo'],
];
const ERRORES: Record<string, string> = {
  'tag-invalido': 'Ese tag no es válido. Lo ves en tu perfil del juego y empieza por #.',
  'no-existe': 'No hay ningún jugador con ese tag.',
};

@Component({
  selector: 'app-sugerencias',
  templateUrl: './sugerencias.html',
})
export class Sugerencias {
  protected readonly datos = inject(Datos);
  protected readonly draft = inject(Draft);
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;
  protected readonly clases = CLASES;
  protected readonly maxBans = MAX_BANS;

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
    return this.draft.sugerencias().filter((r) => (!q || clave(r.brawler.name).includes(q)) && (!c || r.brawler.cls === c));
  });

  protected readonly titulo = computed(() => {
    if (this.draft.fase() === 'bans') return 'Qué banear';
    const a = this.draft.activo();
    if (!a) return 'Draft completo';
    return a.lado === 'azul' ? 'Mejores picks para ti' : 'Lo que más le conviene al rival';
  });

  constructor() {
    fetch('api/player')
      .then((r) => (r.ok ? r.json() : null))
      .then((r) => this.tagDisponible.set(r?.disponible === true))
      .catch(() => {});
  }

  protected tono(nota: number): string {
    return nota >= 60 ? 'alta' : nota <= 42 ? 'baja' : 'media';
  }

  protected primero(e: Event): void {
    e.preventDefault();
    const r = this.lista()[0];
    if (r && this.busqueda()) this.usar(r.brawler.id);
  }

  protected usar(id: number): void {
    this.draft.usar(id);
    this.busqueda.set('');
    // Si se escribe y se pulsa Intro en el mismo ciclo, el enlace de Angular no ve ningún cambio.
    const campo = this.campo();
    if (campo) campo.nativeElement.value = '';
  }

  protected banear(e: Event, id: number): void {
    e.preventDefault();
    this.draft.banear(id);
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
