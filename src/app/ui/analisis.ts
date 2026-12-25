import { Component, computed, inject } from '@angular/core';
import { Datos, imagenDeReserva, retrato } from '../core/datos';
import { Draft } from '../core/draft';
import { Historial } from '../core/historial';
import { Juicio } from '../core/repaso';

const TONOS: Record<Juicio, string> = { 'El mejor': 'alta', 'Muy bueno': 'alta', Bueno: 'media', Mejorable: 'baja', Error: 'fallo' };
const llenos = (e: readonly (number | null)[]) => e.filter((x): x is number => x !== null);

/** Repaso del draft cuando ya están los seis picks. */
@Component({ selector: 'app-analisis', templateUrl: './analisis.html' })
export class Analisis {
  private readonly datos = inject(Datos);
  private readonly historial = inject(Historial);
  protected readonly draft = inject(Draft);
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;
  protected readonly tonos = TONOS;

  protected readonly analisis = computed(() => {
    const [mapa, ventaja] = [this.draft.mapa(), this.draft.ventaja()];
    const [azul, rojo] = [llenos(this.draft.azul()), llenos(this.draft.rojo())];
    if (!mapa || ventaja === null || azul.length < 3) return null;
    const motor = this.datos.motor();
    const fuera = this.draft.fuera();
    const permitidos = this.draft.permitidos();
    const pct = Math.round(ventaja * 100);
    const filas = azul.map((id) => ({ id, cruces: rojo.map((r) => motor.cruce(id, r)) }));
    const cruces = filas.flatMap((f) => f.cruces.map((v, i) => ({ v, a: f.id, r: rojo[i] }))).sort((x, y) => y.v - x.v);
    const [mejor, peor] = [cruces[0], cruces[cruces.length - 1]];
    const frases = [
      mejor.v >= 1 ? `Busca el cruce de ${this.nombre(mejor.a)} contra ${this.nombre(mejor.r)}.` : '',
      peor.v <= -1 ? `Evita que ${this.nombre(peor.r)} se enfrente a ${this.nombre(peor.a)}.` : '',
    ].filter(Boolean);
    return {
      pct,
      titulo: pct >= 53 ? 'Tienes ventaja' : pct <= 47 ? 'El rival tiene ventaja' : 'Draft igualado',
      resumen: frases.join(' ') || 'No hay cruces que destaquen: decidirá cómo se juegue.',
      rojo,
      filas,
      cambios: motor
        .cambios(mapa, azul, rojo, this.datos.brawlers().filter((b) => !fuera.has(b.id) && (!permitidos || permitidos.has(b.id))))
        .map((c) => ({ ...c, pct: Math.round(c.ventaja * 100) }))
        .filter((c) => c.pct > pct),
    };
  });

  /** Resultado ya guardado de este mismo draft. */
  protected readonly guardado = computed(() => {
    const ultimo = this.historial.partidas()[0];
    return ultimo?.codigo === this.draft.codigo() ? ultimo.gana : null;
  });

  protected nombre(id: number): string {
    return this.datos.nombre(id);
  }

  protected signo(v: number): string {
    const n = Math.round(Math.abs(v));
    return n ? `${v > 0 ? '+' : '−'}${n}` : '0';
  }

  protected intensidad(v: number): number {
    return Math.min(70, Math.abs(v) * 9);
  }

  protected guardar(gana: boolean): void {
    const [mapa, a] = [this.draft.mapa(), this.analisis()];
    if (!mapa || !a) return;
    this.historial.guardar({
      mapa: mapa.name,
      modo: mapa.mode,
      pct: a.pct,
      gana,
      azul: llenos(this.draft.azul()),
      rojo: a.rojo,
      codigo: this.draft.codigo(),
    });
  }
}
