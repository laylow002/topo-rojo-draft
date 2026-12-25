import { Component, computed, inject, input } from '@angular/core';
import { Datos, imagenDeReserva, retrato } from '../core/datos';
import { Draft } from '../core/draft';

/** Resumen de un brawler en el mapa, junto a su retrato. Solo informa: no se puede pulsar. */
@Component({
  selector: 'app-ficha',
  host: {
    class: 'ficha',
    role: 'tooltip',
    '[style.left.px]': 'sitio().x',
    '[style.top.px]': 'sitio().arriba',
    '[style.bottom.px]': 'sitio().abajo',
  },
  template: `
    @if (datosFicha(); as f) {
      <header>
        <strong>{{ f.nombre }}</strong>
        @if (f.pct !== null) {
          <span class="con">Tu equipo: <b>{{ f.pct }} %</b></span>
        }
      </header>
      <p>{{ f.cifras }}</p>
      @for (g of f.grupos; track g.titulo) {
        <h4>{{ g.titulo }}</h4>
        <ul>
          @for (c of g.lista; track c.id) {
            <li>
              <img [src]="retrato(c.id)" alt="" width="44" height="44" (error)="reserva($event)">
              <span>{{ c.nombre }}</span>
              <b [class]="c.puntos > 0 ? 'bien' : 'mal'">{{ c.texto }}</b>
            </li>
          }
        </ul>
      } @empty {
        <p>Sin counters ni compañeros claros aquí.</p>
      }
      @if (f.mapas) {
        <p>Sus mejores mapas: {{ f.mapas }}</p>
      }
    }
  `,
})
export class Ficha {
  readonly brawler = input.required<number>();
  readonly caja = input.required<DOMRect>();

  private readonly datos = inject(Datos);
  private readonly draft = inject(Draft);
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;

  protected readonly datosFicha = computed(() => {
    const mapa = this.draft.mapa();
    const todos = this.datos.brawlers();
    const id = this.brawler();
    if (!mapa) return null;
    const nombres = new Map(todos.map((b) => [b.id, b.name]));
    const fuera = this.draft.fuera();
    const libres = todos.filter((b) => !fuera.has(b.id)).map((b) => b.id);
    const lado = this.draft.activo()?.lado ?? 'azul';
    const [mios, suyos] = lado === 'azul' ? [this.draft.azul(), this.draft.rojo()] : [this.draft.rojo(), this.draft.azul()];
    const conPicks = (equipo: readonly (number | null)[]) => [...equipo.filter((x) => x !== null), ...libres];
    const f = this.datos.motor().ficha(id, mapa, conPicks(suyos), conPicks(mios));
    const vista = (xs: { id: number; puntos: number }[]) =>
      xs.map((x) => ({ ...x, nombre: nombres.get(x.id) ?? '', texto: `${x.puntos > 0 ? '+' : '−'}${Math.abs(x.puntos).toFixed(1).replace('.', ',')}` }));
    const { victorias, partidas, baneo } = f.fuerza;
    const pick = this.draft.conPick(id);
    return {
      nombre: nombres.get(id) ?? '',
      mapas: this.datos.guia().deBrawler(id).slice(0, 3).map((x) => x.mapa.name).join(', '),
      pct: pick === null ? null : Math.round(pick * 100),
      cifras: [
        victorias === null ? 'Sin partidas en este mapa' : `Gana el ${(victorias * 100).toFixed(1).replace('.', ',')} % en ${Math.round(partidas).toLocaleString('es')} partidas`,
        baneo === null ? '' : `se banea el ${Math.round(baneo * 100)} %`,
      ].filter(Boolean).join(' · '),
      grupos: [
        { titulo: 'Gana a', lista: vista(f.gana) },
        { titulo: 'Pierde contra', lista: vista(f.pierde) },
        { titulo: 'Combina con', lista: vista(f.combina) },
      ].filter((g) => g.lista.length),
    };
  });

  /** Al lado del retrato, hacia donde haya sitio. */
  protected readonly sitio = computed(() => {
    const c = this.caja();
    const [ancho, hueco] = [288, 10];
    const cabe = c.right + hueco + ancho <= document.documentElement.clientWidth;
    const mitad = c.top + c.height / 2 < innerHeight / 2;
    return {
      x: Math.max(hueco, cabe ? c.right + hueco : c.left - hueco - ancho),
      arriba: mitad ? Math.max(hueco, c.top) : null,
      abajo: mitad ? null : Math.max(hueco, innerHeight - c.bottom),
    };
  });
}
