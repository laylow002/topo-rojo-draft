// Movimiento propio con la API de animaciones del navegador, sin librerías. Solo se animan transform y opacity, que no
// obligan a recalcular la página, y nada espera a que termine una animación: se puede seguir pulsando.
import { afterRenderEffect, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

const calma = matchMedia('(prefers-reduced-motion: reduce)');
const SALIDA = 'cubic-bezier(0.2, 0.9, 0.25, 1)';

/** El muelle está definido en styles.css; los navegadores sin linear() usan una curva parecida. */
let curva = '';
const muelle = () =>
  (curva ||= CSS.supports('transition-timing-function', 'linear(0, 1)')
    ? getComputedStyle(document.documentElement).getPropertyValue('--muelle').trim() || SALIDA
    : SALIDA);

/**
 * El retrato vuela desde donde se ha pulsado hasta su hueco del tablero.
 * Se llama antes del cambio y devuelve la función que hay que ejecutar cuando ya se ha pintado.
 */
export function despegar(origen: HTMLImageElement | null | undefined, id: number): () => void {
  const desde = origen?.getBoundingClientRect();
  return () => {
    const destino = document.querySelector<HTMLImageElement>(`app-tablero img[data-id="${id}"]`);
    if (!origen || !desde?.width || !destino || calma.matches) return;
    const hasta = destino.getBoundingClientRect();
    const copia = origen.cloneNode() as HTMLImageElement;
    copia.className = 'vuelo';
    copia.removeAttribute('data-id');
    Object.assign(copia.style, {
      left: `${hasta.left}px`,
      top: `${hasta.top}px`,
      width: `${hasta.width}px`,
      height: `${hasta.height}px`,
      clipPath: getComputedStyle(destino.parentElement!).clipPath,
    });
    document.body.append(copia);
    const x = desde.left + desde.width / 2 - hasta.left - hasta.width / 2;
    const y = desde.top + desde.height / 2 - hasta.top - hasta.height / 2;
    const escala = desde.width / Math.max(hasta.width, hasta.height);
    const tiempo = { duration: 360, easing: SALIDA };
    copia.animate({ transform: [`translate(${x}px, ${y}px) scale(${escala})`, 'none'] }, tiempo).finished.finally(() => copia.remove());
    destino.animate({ opacity: [0, 0, 1], offset: [0, 0.8, 1] }, { duration: 360 });
  };
}

/** Sacudida corta: eso no se puede hacer. */
export function negar(e: Element | null): void {
  if (calma.matches) return;
  e?.animate({ transform: ['none', 'translateX(-6px)', 'translateX(5px)', 'translateX(-3px)', 'none'] }, { duration: 260 });
}

/** Al cambiar la lista, cada elemento se desliza a su nuevo sitio y los que llegan aparecen en cascada. */
@Directive({ selector: '[reordena]' })
export class Reordena {
  readonly reordena = input.required<unknown>();

  constructor() {
    const lista: HTMLElement = inject(ElementRef).nativeElement;
    let antes = new Map<string, number[]>();
    afterRenderEffect({
      mixedReadWrite: () => {
        this.reordena();
        const hijos = [...lista.children] as HTMLElement[];
        const ahora = new Map(hijos.map((h) => [h.dataset['id'] ?? '', [h.offsetLeft, h.offsetTop]]));
        if (!calma.matches) {
          let nuevos = 0;
          for (const h of hijos) {
            const [x, y] = ahora.get(h.dataset['id'] ?? '')!;
            const previo = antes.get(h.dataset['id'] ?? '');
            if (!previo) {
              h.animate(
                { opacity: [0, 1], transform: ['translateY(0.9rem)', 'none'] },
                { duration: 260, delay: 28 * nuevos++, easing: SALIDA, fill: 'backwards' },
              );
            } else if (previo[0] !== x || previo[1] !== y) {
              // Se suma a la animación en curso, así no da saltos al pulsar varias veces seguidas.
              h.animate(
                { transform: [`translate(${previo[0] - x}px, ${previo[1] - y}px)`, 'translate(0, 0)'] },
                { duration: 420, easing: muelle(), composite: 'add' },
              );
            }
          }
        }
        antes = ahora;
      },
    });
  }
}

/** La marca de la opción elegida se desliza desde la anterior. Recibe el valor elegido. */
@Directive({ selector: '[deslizante]' })
export class Deslizante {
  readonly deslizante = input.required<unknown>();

  constructor() {
    const grupo: HTMLElement = inject(ElementRef).nativeElement;
    let antes: number[] | null = null;
    afterRenderEffect({
      mixedReadWrite: () => {
        this.deslizante();
        const e = grupo.querySelector<HTMLElement>('[aria-pressed="true"], label:has(:checked)');
        if (!e) return;
        const ahora = [e.offsetLeft, e.offsetTop, e.offsetWidth];
        if (antes && !calma.matches && (antes[0] !== ahora[0] || antes[1] !== ahora[1])) {
          const [x, y, ancho] = antes;
          e.animate(
            { transform: [`translate(${x - ahora[0]}px, ${y - ahora[1]}px) scaleX(${ancho / ahora[2]})`, 'none'] },
            { duration: 380, easing: muelle(), pseudoElement: '::before' },
          );
        }
        antes = ahora;
      },
    });
  }
}

/** Escribe un porcentaje y, cuando cambia, cuenta desde el anterior (la primera vez, desde 50). */
@Directive({ selector: '[cuenta]' })
export class Cuenta {
  readonly cuenta = input.required<number>();

  constructor() {
    const e: HTMLElement = inject(ElementRef).nativeElement;
    let visto = 50;
    let cuadro = 0;
    afterRenderEffect({
      write: () => {
        const [desde, hasta, inicio] = [visto, this.cuenta(), performance.now()];
        cancelAnimationFrame(cuadro);
        const pintar = (t: number) => {
          const p = calma.matches ? 1 : Math.min(1, Math.max(0, (t - inicio) / 380));
          visto = desde + (hasta - desde) * (1 - (1 - p) ** 3);
          e.textContent = `${Math.round(visto)} %`;
          if (p < 1) cuadro = requestAnimationFrame(pintar);
        };
        pintar(inicio);
      },
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(cuadro));
  }
}
