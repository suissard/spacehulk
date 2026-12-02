/**
 * Effets de « juice » DOM : pièces qui volent vers le solde, gerbes d'étincelles,
 * vibrations. Tout est impératif, sans état React, dessiné dans une couche fixe
 * `pointer-events: none` et retiré à la fin de l'animation.
 *
 * Respecte `prefers-reduced-motion` : aucune particule, seule la cible « pulse ».
 * Sans Web Animations API (jsdom, vieux navigateurs), rien n'est dessiné.
 */

export const CURRENCY_TARGET_SELECTOR = '[data-juice="currency"]';

const LAYER_ID = 'sh-juice-layer';
const MAX_PARTICLES = 48;
let liveParticles = 0;

type Anchor = Element | DOMRect | null | undefined;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function canAnimate(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof HTMLElement !== 'undefined' &&
    typeof HTMLElement.prototype.animate === 'function'
  );
}

function rectOf(anchor: Anchor): DOMRect | null {
  if (!anchor) return null;
  if (typeof DOMRect !== 'undefined' && anchor instanceof DOMRect) return anchor;
  if (typeof Element !== 'undefined' && anchor instanceof Element) {
    const r = anchor.getBoundingClientRect();
    return r.width === 0 && r.height === 0 ? null : r;
  }
  return null;
}

function center(r: DOMRect): { x: number; y: number } {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function layer(): HTMLElement {
  let el = document.getElementById(LAYER_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = LAYER_ID;
    el.setAttribute('aria-hidden', 'true');
    el.className = 'sh-juice-layer';
    document.body.appendChild(el);
  }
  return el;
}

function spawn(className: string, text: string, x: number, y: number): HTMLElement | null {
  if (liveParticles >= MAX_PARTICLES) return null;
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  layer().appendChild(el);
  liveParticles += 1;
  return el;
}

function release(el: HTMLElement): void {
  el.remove();
  liveParticles = Math.max(0, liveParticles - 1);
}

/** Relance une animation CSS de classe (retire, force un reflow, remet). */
export function retrigger(el: Element | null | undefined, className: string): void {
  if (!el || !className) return;
  el.classList.remove(className);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(className);
}

/** Petite vibration sur mobile (ignorée silencieusement ailleurs). */
export function haptic(pattern: number | number[] = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Vibration refusée (iframe, politique du navigateur)
  }
}

export interface FlyCoinsOptions {
  count?: number;
  glyph?: string;
  /** Durée de vol de chaque pièce (ms). */
  duration?: number;
  /** Classe appliquée à la cible à l'arrivée de la première pièce. */
  landClass?: string;
}

/**
 * Fait voler des pièces de `from` vers `to` (par défaut : le compteur de Crédits).
 * Renvoie une promesse résolue à l'arrivée de la dernière pièce.
 */
export function flyCoins(from: Anchor, to: Anchor = undefined, opts: FlyCoinsOptions = {}): Promise<void> {
  const target =
    to === undefined && typeof document !== 'undefined'
      ? document.querySelector(CURRENCY_TARGET_SELECTOR)
      : to;
  const { count = 7, glyph = '¤', duration = 620, landClass = 'sh-juice-land' } = opts;
  const landEl = typeof Element !== 'undefined' && target instanceof Element ? target : null;

  const a = rectOf(from);
  const b = rectOf(target);
  if (!a || !b || !canAnimate() || prefersReducedMotion()) {
    retrigger(landEl, landClass);
    return Promise.resolve();
  }

  const start = center(a);
  const end = center(b);
  const n = Math.max(1, Math.min(14, count));
  const flights: Promise<void>[] = [];
  let landed = false;

  for (let i = 0; i < n; i += 1) {
    const el = spawn('sh-juice-coin', glyph, start.x, start.y);
    if (!el) break;
    const spreadX = (Math.random() - 0.5) * 70;
    const spreadY = -30 - Math.random() * 50;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const anim = el.animate(
      [
        { transform: 'translate(-50%,-50%) scale(0.4)', opacity: 0 },
        {
          transform: `translate(calc(-50% + ${spreadX}px), calc(-50% + ${spreadY}px)) scale(1.15)`,
          opacity: 1,
          offset: 0.28,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.55)`,
          opacity: 0.9,
        },
      ],
      {
        duration: duration + i * 25,
        delay: i * 45,
        easing: 'cubic-bezier(0.55, 0, 0.35, 1)',
        fill: 'both',
      },
    );
    flights.push(
      anim.finished
        .catch(() => undefined)
        .then(() => {
          release(el);
          if (!landed) {
            landed = true;
            retrigger(landEl, landClass);
          }
        }),
    );
  }
  return Promise.all(flights).then(() => undefined);
}

export interface BurstOptions {
  count?: number;
  colors?: readonly string[];
  /** Glyphes au lieu de points (ex. ['¤', '✦']). */
  glyphs?: readonly string[];
  /** Rayon maximal en px. */
  spread?: number;
  duration?: number;
}

const GOLD = ['#fde68a', '#fbbf24', '#f59e0b', '#fef3c7'] as const;

/** Gerbe radiale d'étincelles depuis le centre de `at`. */
export function sparkBurst(at: Anchor, opts: BurstOptions = {}): void {
  const r = rectOf(at);
  if (!r || !canAnimate() || prefersReducedMotion()) return;
  const { count = 14, colors = GOLD, glyphs, spread = 90, duration = 700 } = opts;
  const c = center(r);
  const n = Math.max(1, Math.min(28, count));
  for (let i = 0; i < n; i += 1) {
    const glyph = glyphs ? glyphs[i % glyphs.length] : '';
    const el = spawn(glyph ? 'sh-juice-glyph' : 'sh-juice-spark', glyph, c.x, c.y);
    if (!el) break;
    const color = colors[i % colors.length];
    el.style.color = color;
    if (!glyph) el.style.backgroundColor = color;
    const angle = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const dist = spread * (0.45 + Math.random() * 0.55);
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist + spread * 0.25; // légère gravité
    const rot = (Math.random() - 0.5) * 360;
    el.animate(
      [
        { transform: 'translate(-50%,-50%) scale(0.2) rotate(0deg)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy * 0.55}px)) scale(1.1) rotate(${rot * 0.6}deg)`,
          opacity: 1,
          offset: 0.45,
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.3) rotate(${rot}deg)`,
          opacity: 0,
        },
      ],
      { duration: duration + Math.random() * 200, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'both' },
    )
      .finished.catch(() => undefined)
      .then(() => release(el));
  }
}

/**
 * Anime un élément via la Web Animations API. Contrairement à une classe CSS,
 * l'animation survit aux re-rendus React (qui réécrivent `className`) et ne
 * remplace pas l'animation d'apparition de la carte.
 */
function play(el: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions): void {
  if (!el || !canAnimate() || prefersReducedMotion()) return;
  (el as HTMLElement).animate(frames, opts);
}

/** « Non » horizontal : action refusée. */
export function nope(el: Element | null | undefined): void {
  play(
    el,
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(2px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 340, easing: 'cubic-bezier(0.36, 0.07, 0.19, 0.97)' },
  );
}

/** Flash lumineux bref (impact, application d'un cosmétique). */
export function flash(el: Element | null | undefined): void {
  play(el, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.6)' }, { filter: 'brightness(1)' }], {
    duration: 280,
    easing: 'ease-out',
  });
}

/** Carte acquise : écrasement, rebond doré et reflet qui balaie la carte. */
export function acquire(el: Element | null | undefined): void {
  if (!el || !canAnimate() || prefersReducedMotion()) return;
  play(
    el,
    [
      { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(251,191,36,0)' },
      { transform: 'scale(0.96)', offset: 0.18 },
      {
        transform: 'scale(1.035)',
        boxShadow: '0 0 0 2px rgba(251,191,36,0.55), 0 0 32px rgba(251,191,36,0.55)',
        borderColor: '#fde68a',
        offset: 0.45,
      },
      { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(251,191,36,0)' },
    ],
    { duration: 900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
  const shine = document.createElement('span');
  shine.className = 'sh-juice-shine';
  shine.setAttribute('aria-hidden', 'true');
  el.appendChild(shine);
  shine
    .animate([{ backgroundPosition: '100% 0' }, { backgroundPosition: '0% 0' }], {
      duration: 760,
      delay: 120,
      easing: 'ease-out',
      fill: 'both',
    })
    .finished.catch(() => undefined)
    .then(() => shine.remove());
}

/** Retour complet d'un achat réussi : pièces solde → carte, gerbe dorée, vibration. */
export function celebratePurchase(card: Element | null | undefined): void {
  haptic([10, 40, 18]);
  const source = typeof document !== 'undefined' ? document.querySelector(CURRENCY_TARGET_SELECTOR) : null;
  acquire(card);
  // Les pièces partent du solde et « paient » la carte, puis la carte jaillit d'étincelles.
  void flyCoins(source, card ?? null, { count: 6, duration: 520, landClass: '' }).then(() => {
    flash(card);
    sparkBurst(card, { count: 16, glyphs: ['✦', '¤', '✧'], spread: 110 });
  });
}
