import { Component, computed, ElementRef, inject, viewChild } from '@angular/core';
import { imagenDeReserva, MODOS, retrato } from '../core/datos';
import { Draft } from '../core/draft';
import { Historial, Partida } from '../core/historial';
import { Jugadores } from '../core/jugadores';

/** Botón y ventana con los drafts guardados y sus resultados. */
@Component({
  selector: 'app-registro',
  template: `
    <button type="button" class="boton" (click)="dialogo().nativeElement.showModal()">Historial</button>
    <dialog #ventana class="selector" aria-labelledby="titulo-historial" (click)="cerrarFuera($event)">
      <div>
        <header>
          <h2 id="titulo-historial">Historial</h2>
          <form method="dialog"><button class="boton">Cerrar</button></form>
        </header>
        @if (historial.partidas(); as lista) {
          @if (historial.forma(); as f) {
            <p>Entrenando: nota media de <b>{{ f.media }}</b> en {{ f.cuantos === 1 ? 'el último draft' : 'los últimos ' + f.cuantos + ' drafts' }}.</p>
          }
          @if (lista.length) {
            <p class="balance">
              <b>{{ pct() }} %</b> de victorias en {{ lista.length }} {{ lista.length === 1 ? 'draft' : 'drafts' }}
            </p>
            <ul class="modos">
              @for (m of historial.porModo(); track m.modo) {
                <li>{{ modos[m.modo] ?? m.modo }} <b>{{ m.gana }}-{{ m.pierde }}</b></li>
              }
            </ul>
            <ol class="partidas">
              @for (p of lista; track p.t) {
                <li>
                  <button type="button" class="partida" [class.ganada]="p.gana" (click)="abrir(p)">
                    <span><b>{{ p.gana ? 'Victoria' : 'Derrota' }}</b> {{ p.mapa }}<small>{{ fecha(p) }} · estimado {{ p.pct }} %</small></span>
                    <span class="caras">
                      @for (id of p.azul; track $index) {
                        <img [src]="retrato(id)" alt="" width="36" height="36" loading="lazy" (error)="reserva($event)">
                      }
                      <i></i>
                      @for (id of p.rojo; track $index) {
                        <img [src]="retrato(id)" alt="" width="36" height="36" loading="lazy" (error)="reserva($event)">
                      }
                    </span>
                  </button>
                  <button type="button" class="borrar" [attr.aria-label]="'Borrar el draft de ' + p.mapa" (click)="historial.borrar(p.t)">✕</button>
                </li>
              }
            </ol>
          } @else {
            <p>Aún no hay nada. Al completar un draft, marca si acabó en victoria o derrota y aparecerá aquí.</p>
          }
        }
      </div>
    </dialog>
  `,
})
export class Registro {
  protected readonly historial = inject(Historial);
  private readonly draft = inject(Draft);
  private readonly jugadores = inject(Jugadores);
  protected readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('ventana');
  protected readonly modos = MODOS;
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;
  protected readonly pct = computed(() => Math.round((this.historial.ganadas() * 100) / Math.max(1, this.historial.partidas().length)));

  protected fecha(p: Partida): string {
    return new Date(p.t).toLocaleDateString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  protected abrir(p: Partida): void {
    this.draft.abrir(p.codigo);
    this.jugadores.cerrar();
    this.dialogo().nativeElement.close();
  }

  protected cerrarFuera(e: MouseEvent): void {
    if (e.target === this.dialogo().nativeElement) this.dialogo().nativeElement.close();
  }
}
