import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { agrupar, balance, definir, Encuentro, racha, reloj, repartir, sello } from '../core/cronica';
import { Datos, iconoPerfil, imagenDeReserva, MODOS, nombreRango, plano, retrato, traducirRango } from '../core/datos';
import { Draft } from '../core/draft';
import { Jugadores, limpiarTag } from '../core/jugadores';
import { clave } from '../core/rasgos';
import { Actuacion, Participante, Ronda } from '../core/tipos';
import { Deslizante } from './movimiento';

type Vista = 'partidas' | 'brawlers' | 'mapas';
const VISTAS: [Vista, string][] = [
  ['partidas', 'Partidas'],
  ['brawlers', 'Brawlers'],
  ['mapas', 'Mapas'],
];
/** Qué mide la estadística propia de cada modo. */
const EXTRAS: Record<string, string> = {
  brawlBall: 'Goles',
  gemGrab: 'Gemas',
  heist: 'Daño a la caja',
  hotZone: 'Segundos en zona',
  bounty: 'Estrellas',
};
const DE_GOLPE = 12;
const estelar = (e: Encuentro) => e.rondas.some((r) => r.estrella === r.yo);
const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
const decimal = new Intl.NumberFormat('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Orden = 'rondas' | 'pct' | 'k' | 'm' | 'kd' | 'dps';
const COLUMNAS: [Orden, string][] = [
  ['rondas', 'Partidas'],
  ['pct', 'Victorias'],
  ['k', 'Bajas'],
  ['m', 'Muertes'],
  ['kd', 'K/D'],
  ['dps', 'Daño/s'],
];

/** Busca un jugador por su tag y enseña sus partidas de Ranked. */
@Component({ selector: 'app-jugador', imports: [Deslizante], templateUrl: './jugador.html' })
export class Jugador {
  protected readonly jugadores = inject(Jugadores);
  protected readonly datos = inject(Datos);
  private readonly draft = inject(Draft);
  protected readonly vistas = VISTAS;
  protected readonly deGolpe = DE_GOLPE;
  protected readonly columnas = COLUMNAS;
  protected readonly modos = MODOS;
  protected readonly retrato = retrato;
  protected readonly plano = plano;
  protected readonly icono = iconoPerfil;
  protected readonly reserva = imagenDeReserva;
  protected readonly reloj = reloj;
  protected readonly rango = traducirRango;
  protected readonly nombreRango = nombreRango;

  protected readonly ficha = this.jugadores.ficha;
  protected readonly vista = signal<Vista>('partidas');
  protected readonly orden = signal<Orden>('rondas');
  // Al cambiar de jugador se vuelve a empezar: sin filtros, sin nada desplegado y con las primeras partidas.
  protected readonly filtro = linkedSignal({ source: this.jugadores.tag, computation: () => ({ res: '', modo: '', mapa: '', brawler: '' }) });
  protected readonly abierta = linkedSignal<string, number | null>({ source: this.jugadores.tag, computation: () => null });
  protected readonly cuantas = linkedSignal({ source: () => [this.jugadores.tag(), this.filtro()], computation: () => DE_GOLPE });

  private readonly todas = computed(() => agrupar(this.ficha()?.rondas ?? []));
  protected readonly filtradas = computed(() => {
    const f = this.filtro();
    return this.todas().filter((e) => {
      const [r] = e.rondas;
      const cumple = f.res === 'estelar' ? estelar(e) : !f.res || String(e.res) === f.res;
      return cumple && (!f.modo || r.mapa.mode === f.modo) && (!f.mapa || r.mapa.name === f.mapa) && (!f.brawler || String(r.j[r.yo].b) === f.brawler);
    });
  });
  protected readonly resumen = computed(() => {
    const lista = this.filtradas();
    const [b, r] = [balance(lista), racha(lista)];
    const decisivas = lista.map((e) => e.rondas.at(-1)!).filter((x) => x.estrella >= 0);
    const estelares = decisivas.filter((x) => x.estrella === x.yo).length;
    const s = sello(lista);
    return [
      { que: 'Victorias', valor: b.pct === null ? '–' : `${b.pct} %`, nota: `${b.ganadas} ganadas y ${b.perdidas} perdidas`, tono: b.pct === null || b.pct === 50 ? '' : b.pct > 50 ? 'bien' : 'mal' },
      { que: 'Racha', valor: r ? `${Math.abs(r)}` : '–', nota: Math.abs(r) === 1 ? (r > 0 ? 'victoria' : 'derrota') : r > 0 ? 'victorias seguidas' : r ? 'derrotas seguidas' : 'sin partidas', tono: r > 0 ? 'bien' : r ? 'mal' : '' },
      { que: 'Bajas por muerte', valor: decimal.format(b.kd), nota: `${b.k} bajas y ${b.m} muertes`, tono: '' },
      { que: 'Jugador estelar', valor: decisivas.length ? `${Math.round((100 * estelares) / decisivas.length)} %` : '–', nota: `${estelares} de ${decisivas.length} partidas`, tono: '' },
      { que: 'Lo que más le define', valor: s?.titulo ?? '–', nota: s ? `en ${s.veces} de ${b.rondas} rondas` : 'aún nada se repite', tono: 'sello' },
    ];
  });

  protected readonly partidas = computed(() => this.filtradas().slice(0, this.cuantas()).map((e) => this.contar(e)));

  /** Opciones de los filtros: solo lo que ha jugado. */
  protected readonly opciones = computed(() => {
    const unicos = (de: (r: Ronda) => string, nombre: (k: string) => string) =>
      [...new Set(this.todas().map((e) => de(e.rondas[0])))].map((v) => ({ v, nombre: nombre(v) })).sort((a, b) => a.nombre.localeCompare(b.nombre));
    return [
      { id: 'res' as const, que: 'Resultado', lista: [{ v: '1', nombre: 'Victorias' }, { v: '-1', nombre: 'Derrotas' }, { v: 'estelar', nombre: 'Jugador estelar' }] },
      { id: 'modo' as const, que: 'Modo', lista: unicos((r) => r.mapa.mode, (m) => MODOS[m] ?? m) },
      { id: 'mapa' as const, que: 'Mapa', lista: unicos((r) => r.mapa.name, (m) => m) },
      { id: 'brawler' as const, que: 'Brawler', lista: unicos((r) => String(r.j[r.yo].b), (b) => this.datos.nombre(+b) || b) },
    ];
  });

  protected readonly brawlers = computed(() => {
    const o = this.orden();
    return repartir(this.filtradas(), (r) => String(r.j[r.yo].b)).sort((a, b) => (b.b[o] ?? -1) - (a.b[o] ?? -1));
  });
  protected readonly mapas = computed(() => repartir(this.filtradas(), (r) => r.mapa.name));

  /** Lo que ha subido o bajado desde la última vez que se miró. */
  protected readonly cambio = computed(() => {
    const f = this.ficha();
    if (!f?.antes || f.antes.elo === f.elo) return null;
    const puntos = f.elo - f.antes.elo;
    return { puntos: `${puntos > 0 ? '+' : '−'}${this.n(Math.abs(puntos))}`, sube: puntos > 0, desde: new Date(f.antes.t).toLocaleDateString('es', { day: 'numeric', month: 'short' }) };
  });

  private contar(e: Encuentro) {
    const [r] = e.rondas;
    const yo = r.j[r.yo];
    const [mios, rivales] = [r.j.slice(0, 3), r.j.slice(3)];
    const mapa = this.datos.mapas().find((m) => m.mode === r.mapa.mode && clave(m.name) === clave(r.mapa.name));
    const conocidos = r.j.every((p) => this.datos.nombre(p.b));
    return {
      ...e,
      yo,
      mios,
      rivales,
      mapa: r.mapa,
      titulo: e.res === 1 ? 'Victoria' : e.res === -1 ? 'Derrota' : e.res === 0 ? 'Empate' : 'Sin terminar',
      tono: e.res === 1 ? 'bien' : e.res === -1 ? 'mal' : '',
      marcador: Math.max(e.ganadas, e.perdidas) >= 2 ? `${e.ganadas}-${e.perdidas}` : '',
      estelar: estelar(e),
      cuando: this.hace(r.t),
      draft: mapa && conocidos ? Math.round(this.datos.motor().ventaja(mios.map((p) => p.b), rivales.map((p) => p.b), mapa) * 100) : null,
      lista: e.rondas.map((x) => ({ ...x, s: x.j[x.yo].s, definicion: definir(x) })),
    };
  }

  /** Filas de la tabla de una ronda, con lo más alto de cada una señalado. */
  protected filas(r: Ronda): { que: string; valores: { texto: string; mejor: boolean }[] }[] {
    const fila = (que: string, de: (s: Actuacion) => number, texto = (s: Actuacion) => this.n(de(s))) => {
      const tope = Math.max(...r.j.map((p) => (p.s ? de(p.s) : 0)));
      return { que, valores: r.j.map((p) => ({ texto: p.s ? texto(p.s) : '–', mejor: !!p.s && tope > 0 && de(p.s) === tope })) };
    };
    return [
      fila('Bajas / muertes', (s) => s.k, (s) => `${s.k} / ${s.m}`),
      fila('Daño', (s) => s.dano),
      fila('Curación', (s) => s.cura),
      fila('Daño recibido', (s) => s.recibido),
      ...(EXTRAS[r.mapa.mode] ? [fila(EXTRAS[r.mapa.mode], (s) => s.extra ?? 0)] : []),
    ];
  }

  protected hayBaneos(r: Ronda): boolean {
    return r.j.some((p) => p.ban);
  }

  protected buscar(e: Event, tag: string): void {
    e.preventDefault();
    if (limpiarTag(tag)) this.jugadores.abrir(tag);
  }

  protected irA(p: Participante): void {
    this.jugadores.abrir(p.tag);
    scrollTo({ top: 0 });
  }

  protected filtrar(id: 'res' | 'modo' | 'mapa' | 'brawler', valor: string): void {
    this.filtro.update((f) => ({ ...f, [id]: valor }));
  }

  /** Recomienda en el draft solo los brawlers que este jugador tiene a nivel 11. */
  protected usarBrawlers(): void {
    const f = this.ficha();
    if (!f?.brawlers.length) return;
    this.draft.perfil.set({ tag: f.tag, nombre: f.nombre, ids: f.brawlers });
    this.draft.soloMios.set(true);
    this.jugadores.cerrar();
    scrollTo({ top: 0 });
  }

  protected n(x: number): string {
    return x.toLocaleString('es');
  }

  protected kd(x: number): string {
    return decimal.format(x);
  }

  private hace(t: number): string {
    const minutos = (t - Date.now()) / 60_000;
    if (minutos > -60) return relativo.format(Math.min(-1, Math.round(minutos)), 'minute');
    if (minutos > -24 * 60) return relativo.format(Math.round(minutos / 60), 'hour');
    return relativo.format(Math.round(minutos / 1440), 'day');
  }
}
