import { Component, computed, inject } from '@angular/core';
import { Datos, nombreRango } from './core/datos';
import { Draft } from './core/draft';
import { Tablero } from './ui/tablero';
import { Sugerencias } from './ui/sugerencias';

/** Tiempo mínimo entre comprobaciones de versión y datos. */
const REVISAR_CADA = 10 * 60_000;

@Component({
  selector: 'app-root',
  imports: [Tablero, Sugerencias],
  templateUrl: './app.html',
})
export class App {
  protected readonly datos = inject(Datos);
  private readonly draft = inject(Draft);

  protected readonly fuente = computed(() => {
    const s = this.datos.stats();
    if (!s) return null;
    const horas = Math.max(0, Math.round((Date.now() - Date.parse(s.updatedAt)) / 3_600_000));
    const hace = horas < 1 ? 'hace menos de 1 h' : horas < 48 ? `hace ${horas} h` : `hace ${Math.round(horas / 24)} días`;
    return `${s.games.toLocaleString('es')} partidas de ${nombreRango(s.minRank)} o más · ${hace}`;
  });

  constructor() {
    void this.datos.cargar();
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
