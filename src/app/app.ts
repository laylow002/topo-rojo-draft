import { Component, computed, inject } from '@angular/core';
import { Datos, nombreRango } from './core/datos';
import { Tablero } from './ui/tablero';
import { Sugerencias } from './ui/sugerencias';

@Component({
  selector: 'app-root',
  imports: [Tablero, Sugerencias],
  templateUrl: './app.html',
})
export class App {
  protected readonly datos = inject(Datos);

  protected readonly fuente = computed(() => {
    const s = this.datos.stats();
    if (!s) return null;
    const horas = Math.max(0, Math.round((Date.now() - Date.parse(s.updatedAt)) / 3_600_000));
    const hace = horas < 1 ? 'hace menos de 1 h' : horas < 48 ? `hace ${horas} h` : `hace ${Math.round(horas / 24)} días`;
    return `${s.games.toLocaleString('es')} partidas de ${nombreRango(s.minRank)} o más · ${hace}`;
  });

  constructor() {
    void this.datos.cargar();
  }
}
