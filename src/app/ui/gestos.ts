// Qué hace cada pulsación sobre un brawler (cualquier elemento con data-b).
// Los eventos se escuchan una vez en el contenedor y fuera de Angular: mover el ratón no obliga a repintar nada.

export interface Gestos {
  /** Clic izquierdo, Intro o toque. */
  elegir(id: number, pieza: HTMLElement, tactil: boolean): void;
  /** Clic derecho, tecla de menú o mantener pulsado. */
  banear(id: number, pieza: HTMLElement): void;
  /** Ratón parado encima o foco del teclado; null al salir. */
  mirar(id: number | null, pieza: HTMLElement | null): void;
}

const PULSACION_LARGA = 420;
const ESPERA_FICHA = 220;

export function escucharGestos(raiz: HTMLElement, gestos: Gestos): void {
  const pieza = (e: Event) => (e.target as Element).closest<HTMLElement>('[data-b]');
  const id = (p: HTMLElement) => Number(p.dataset['b']);
  let tactil = false;
  let espera = 0;
  let larga = false;
  let inicio = [0, 0];
  let vista: HTMLElement | null = null;
  let mirando = 0;
  /** Dónde se pulsó: tras un clic no se abre la ficha del que ocupe ese sitio hasta que se mueva el ratón. */
  let pulsado: number[] | null = null;

  const olvidar = () => {
    clearTimeout(mirando);
    if (vista) gestos.mirar(null, null);
    vista = null;
  };
  const mirar = (p: HTMLElement | null, ms: number) => {
    if (p === vista) return;
    olvidar();
    vista = p;
    if (p) mirando = window.setTimeout(() => p.isConnected && gestos.mirar(id(p), p), ms);
  };

  raiz.addEventListener('pointerdown', (e) => {
    clearTimeout(espera);
    larga = false;
    tactil = e.pointerType === 'touch';
    const p = pieza(e);
    if (!tactil || !p) return;
    inicio = [e.clientX, e.clientY];
    espera = window.setTimeout(() => {
      larga = true;
      navigator.vibrate?.(15);
      gestos.banear(id(p), p);
    }, PULSACION_LARGA);
  });
  raiz.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (Math.hypot(e.clientX - inicio[0], e.clientY - inicio[1]) > 10) clearTimeout(espera);
      return;
    }
    if (pulsado && Math.hypot(e.clientX - pulsado[0], e.clientY - pulsado[1]) < 4) return;
    pulsado = null;
    mirar(pieza(e), ESPERA_FICHA);
  });
  for (const fin of ['pointerup', 'pointercancel', 'pointerleave']) raiz.addEventListener(fin, () => clearTimeout(espera));

  raiz.addEventListener('click', (e) => {
    const p = pieza(e);
    // Al soltar tras una pulsación larga llega también un clic: no cuenta.
    if (!p || larga) return void (larga = false);
    olvidar();
    pulsado = [e.clientX, e.clientY];
    gestos.elegir(id(p), p, tactil && e.detail > 0);
  });
  raiz.addEventListener('contextmenu', (e) => {
    const p = pieza(e);
    // Entre dos brawlers tampoco sale el menú del navegador: sería un clic que ha fallado por poco.
    if (!p && !(e.target as Element).closest('[data-sin-menu]')) return;
    e.preventDefault();
    if (!p || tactil) return;
    olvidar();
    pulsado = [e.clientX, e.clientY];
    gestos.banear(id(p), p);
  });

  raiz.addEventListener('pointerleave', olvidar);
  raiz.addEventListener('focusin', (e) => (e.target as Element).matches(':focus-visible') && mirar(pieza(e), ESPERA_FICHA));
  raiz.addEventListener('focusout', olvidar);
  addEventListener('scroll', olvidar, { passive: true });
}
