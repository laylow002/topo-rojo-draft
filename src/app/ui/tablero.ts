import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Datos, imagenDeReserva, MODOS, plano, retrato } from '../core/datos';
import { Draft, MAX_BANS } from '../core/draft';
import { Lado, Mapa } from '../core/tipos';
import { Cuenta, Deslizante } from './movimiento';
import { Registro } from './registro';

@Component({
  selector: 'app-tablero',
  imports: [Cuenta, Deslizante, Registro],
  templateUrl: './tablero.html',
})
export class Tablero {
  protected readonly datos = inject(Datos);
  protected readonly draft = inject(Draft);
  protected readonly plano = plano;
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;
  protected readonly lados: { lado: Lado; nombre: string }[] = [
    { lado: 'azul', nombre: 'Tu equipo' },
    { lado: 'rojo', nombre: 'Rival' },
  ];

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly nombres = computed(() => new Map(this.datos.brawlers().map((b) => [b.id, b.name])));

  protected readonly modos = computed(() => {
    const grupos = new Map<string, Mapa[]>();
    for (const m of this.datos.mapas()) grupos.set(m.mode, [...(grupos.get(m.mode) ?? []), m]);
    return [...grupos].map(([modo, mapas]) => ({ modo, nombre: this.modo(modo), mapas }));
  });
  private readonly modoElegido = signal<string | null>(null);
  protected readonly modoVisible = computed(() => {
    const id = this.modoElegido() ?? this.draft.mapa()?.mode;
    return this.modos().find((g) => g.modo === id) ?? this.modos()[0];
  });

  protected readonly huecosBan = computed(() => Array.from({ length: MAX_BANS }, (_, i) => this.draft.bans()[i] ?? null));
  protected readonly porcentaje = computed(() => {
    const v = this.draft.ventaja();
    return v === null ? null : Math.round(v * 100);
  });

  protected readonly copiado = signal(false);

  /** En el móvil abre el menú de compartir; en el ordenador copia el enlace. */
  protected async compartir(): Promise<void> {
    const url = `${location.origin}/#d=${this.draft.codigo()}`;
    try {
      if (navigator.share && matchMedia('(hover: none)').matches) return await navigator.share({ title: 'Topo Rojo Draft', url });
      await navigator.clipboard.writeText(url);
      this.copiado.set(true);
      setTimeout(() => this.copiado.set(false), 1800);
    } catch {
      // Se ha cerrado el menú de compartir o no hay permiso para copiar.
    }
  }

  protected modo(id: string): string {
    return MODOS[id] ?? id;
  }

  protected nombre(id: number): string {
    return this.nombres().get(id) ?? '';
  }

  protected equipo(lado: Lado) {
    return lado === 'azul' ? this.draft.azul() : this.draft.rojo();
  }

  protected turno(lado: Lado, i: number): number {
    return this.draft.orden().findIndex((h) => h.lado === lado && h.i === i) + 1;
  }

  protected esActivo(lado: Lado, i: number): boolean {
    const a = this.draft.activo();
    return a?.lado === lado && a.i === i;
  }

  protected abrir(): void {
    this.modoElegido.set(null);
    this.dialogo().nativeElement.showModal();
  }

  protected verModo(id: string): void {
    this.modoElegido.set(id);
  }

  protected elegir(m: Mapa): void {
    this.draft.elegirMapa(m);
    this.dialogo().nativeElement.close();
  }

  protected cerrarFuera(e: MouseEvent): void {
    if (e.target === this.dialogo().nativeElement) this.dialogo().nativeElement.close();
  }
}
