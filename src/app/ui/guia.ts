import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Datos, imagenDeReserva, MODOS, plano, retrato } from '../core/datos';
import { Draft } from '../core/draft';
import { Jugadores } from '../core/jugadores';
import { clave } from '../core/rasgos';
import { Mapa, Recomendacion } from '../core/tipos';
import { Deslizante } from './movimiento';

type Vista = 'mapas' | 'brawler' | 'subir';
const VISTAS: [Vista, string][] = [
  ['mapas', 'Mapas'],
  ['brawler', 'Brawlers'],
  ['subir', 'A quién subir'],
];

/** Botón y ventana con lo que conviene saber antes de jugar. Solo calcula mientras está abierta. */
@Component({ selector: 'app-guia', imports: [Deslizante], templateUrl: './guia.html' })
export class GuiaVentana {
  protected readonly datos = inject(Datos);
  protected readonly draft = inject(Draft);
  private readonly jugadores = inject(Jugadores);
  protected readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('ventana');
  protected readonly vistas = VISTAS;
  protected readonly modos = MODOS;
  protected readonly plano = plano;
  protected readonly retrato = retrato;
  protected readonly reserva = imagenDeReserva;

  protected readonly abierta = signal(false);
  protected readonly vista = signal<Vista>('mapas');
  protected readonly modo = signal<string | null>(null);
  protected readonly busqueda = signal('');
  private readonly elegido = signal<number | null>(null);

  protected readonly listaModos = computed(() => [...new Set(this.datos.mapas().map((m) => m.mode))]);

  protected readonly mapas = computed(() => {
    const guia = this.datos.guia();
    const mios = this.draft.permitidos();
    const buenos = (lista: Recomendacion[]) => lista.filter((r) => r.nota !== null && (!mios || mios.has(r.brawler.id)));
    return guia.mapas
      .filter((m) => !this.modo() || m.mode === this.modo())
      .map((mapa) => ({ mapa, picks: buenos(guia.picks(mapa)).slice(0, 5), bans: guia.bans(mapa).slice(0, 3) }));
  });

  protected readonly caras = computed(() => {
    const q = clave(this.busqueda());
    return this.datos.brawlers().filter((b) => clave(b.name).includes(q));
  });
  protected readonly brawler = computed(() => {
    const id = this.elegido() ?? this.datos.guia().picks(this.draft.mapa()!)[0]?.brawler.id;
    const mapas = this.datos.guia().deBrawler(id);
    const todos = this.datos.brawlers().map((b) => b.id);
    const ficha = this.datos.motor().ficha(id, mapas[0]?.mapa ?? this.draft.mapa()!, todos, todos);
    const buenos = mapas.filter((m) => m.nota >= 55).length;
    return {
      id,
      nombre: this.datos.nombre(id),
      resumen: !mapas.length
        ? 'No se recomienda: sus números en Ranked salen inflados por tramposos.'
        : buenos
          ? `Buen pick en ${buenos} de ${mapas.length} mapas.`
          : 'No destaca en ningún mapa: guárdalo para counters concretos.',
      mapas,
      grupos: [
        { titulo: 'Gana a', lista: ficha.gana },
        { titulo: 'Pierde contra', lista: ficha.pierde },
        { titulo: 'Combina con', lista: ficha.combina },
      ].filter((g) => g.lista.length),
    };
  });

  protected readonly mios = computed(() => new Set(this.draft.perfil()?.ids));
  protected readonly subir = computed(() => {
    const guia = this.datos.guia();
    const mios = this.mios();
    const lista = guia.subir(mios).slice(0, 8);
    return {
      fichajes: lista.map((f) => ({
        ...f,
        // Sin brawlers marcados cualquiera mejora todos los mapas: se nombran los suyos.
        texto: mios.size
          ? f.mapas.length
            ? `Se nota en ${this.nombres(f.mapas, true)}`
            : 'Ayuda un poco en todos'
          : `Donde más rinde: ${this.nombres(guia.deBrawler(f.brawler.id).map((x) => x.mapa))}`,
      })),
      flojos: mios.size ? guia.cobertura(mios).slice(0, 5) : [],
    };
  });

  protected abrir(): void {
    this.abierta.set(true);
    this.dialogo().nativeElement.showModal();
  }

  protected cerrar(): void {
    this.dialogo().nativeElement.close();
  }

  protected cerrarFuera(e: MouseEvent): void {
    if (e.target === this.dialogo().nativeElement) this.cerrar();
  }

  protected ver(id: number): void {
    this.elegido.set(id);
    this.busqueda.set('');
    this.vista.set('brawler');
  }

  protected usar(m: Mapa): void {
    this.draft.elegirMapa(m);
    this.jugadores.cerrar();
    this.cerrar();
  }

  protected marcar(): void {
    this.cerrar();
    this.jugadores.cerrar();
    this.draft.marcando.set(true);
  }

  protected tono(nota: number | null): string {
    return nota === null ? 'sin-nota' : nota >= 60 ? 'alta' : nota <= 42 ? 'baja' : 'media';
  }

  /** Los tres primeros mapas y, si se pide, cuántos quedan sin nombrar. */
  private nombres(mapas: Mapa[], contar = false): string {
    const lista = mapas.slice(0, 3).map((m) => m.name);
    if (contar && mapas.length > 3) lista.push(`${mapas.length - 3} más`);
    return new Intl.ListFormat('es').format(lista);
  }
}
