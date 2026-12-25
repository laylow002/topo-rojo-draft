import { Component, computed, effect, inject } from '@angular/core';
import { Datos, nombreRango } from './core/datos';
import { Draft } from './core/draft';
import { Jugadores } from './core/jugadores';
import { GuiaVentana } from './ui/guia';
import { Jugador } from './ui/jugador';
import { Registro } from './ui/registro';
import { Sugerencias } from './ui/sugerencias';
import { Tablero } from './ui/tablero';

/** Tiempo mínimo entre comprobaciones de versión y datos. */
const REVISAR_CADA = 10 * 60_000;

@Component({
  selector: 'app-root',
  imports: [GuiaVentana, Jugador, Registro, Sugerencias, Tablero],
  templateUrl: './app.html',
})
export class App {
  protected readonly datos = inject(Datos);
  protected readonly draft = inject(Draft);
  protected readonly jugadores = inject(Jugadores);

  protected readonly fuente = computed(() => {
    const s = this.datos.stats();
    if (!s) return null;
    const horas = Math.max(0, Math.round((Date.now() - Date.parse(s.updatedAt)) / 3_600_000));
    const hace = horas < 1 ? 'hace menos de 1 h' : horas < 48 ? `hace ${horas} h` : `hace ${Math.round(horas / 24)} días`;
    return `${s.games.toLocaleString('es')} partidas de ${nombreRango(s.minRank)} o más · ${hace}`;
  });

  protected entrenar(): void {
    this.jugadores.cerrar();
    if (this.draft.entrenando()) this.draft.dejarEntreno();
    else this.draft.entrenar();
  }

  constructor() {
    void this.datos.cargar();
    effect(() => this.datos.listo() && this.datos.guia().preparar());
    // Una pestaña abierta desde hace días se pone al día al volver a ella, pero nunca a mitad de un draft.
    let revisado = Date.now();
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden || !this.draft.vacio() || Date.now() - revisado < REVISAR_CADA) return;
      revisado = Date.now();
      if (await this.datos.hayVersionNueva()) location.reload();
      else await this.datos.cargar();
    });
  }
}
