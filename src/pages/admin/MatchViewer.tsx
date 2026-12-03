import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionButton } from '../../components/ActionButton';
import { createMatchStepper, type MatchConfig, type MatchFrame } from '../../game/sim/runMatch';
import type { GameState } from '../../game/types';
import { renderGameCanvas } from '../../render/drawUnits';
import { createRenderAnimState, updateRenderAnimations } from '../../render/effects';
import { preloadUnitSprites } from '../../render/sprites';

const SPEEDS: readonly { label: string; ms: number }[] = [
  { label: 'Lent', ms: 450 },
  { label: 'Normal', ms: 160 },
  { label: 'Rapide', ms: 40 },
];

/**
 * Visionnage d'une partie IA contre IA, action par action, sur le rendu canvas du jeu.
 * Le déroulé est identique à celui du mode rapide (mêmes graines, mêmes décisions).
 */
export function MatchViewer({ config }: { config: MatchConfig }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const stepperRef = useRef<ReturnType<typeof createMatchStepper> | null>(null);
  const stateRef = useRef<GameState | null>(null);
  const animRef = useRef(createRenderAnimState());
  const tileRef = useRef(24);
  const [frame, setFrame] = useState<MatchFrame | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [finished, setFinished] = useState(false);

  const reset = useCallback(() => {
    const stepper = createMatchStepper(config);
    stepperRef.current = stepper;
    animRef.current = createRenderAnimState();
    stateRef.current = stepper.initial.state;
    setFrame(stepper.initial);
    setFinished(false);
    setPlaying(false);
  }, [config]);

  useEffect(() => {
    reset();
  }, [reset]);

  const step = useCallback((count = 1) => {
    const stepper = stepperRef.current;
    if (!stepper) return;
    let last: MatchFrame | null = null;
    for (let i = 0; i < count; i++) {
      const f = stepper.next();
      if (!f) {
        setFinished(true);
        setPlaying(false);
        break;
      }
      last = f;
    }
    if (last) {
      stateRef.current = last.state;
      setFrame(last);
    }
  }, []);

  const stepTurn = useCallback(() => {
    const stepper = stepperRef.current;
    const start = stateRef.current;
    if (!stepper || !start) return;
    let last: MatchFrame | null = null;
    for (let i = 0; i < 5000; i++) {
      const f = stepper.next();
      if (!f) {
        setFinished(true);
        break;
      }
      last = f;
      if (f.state.turn !== start.turn && f.state.phase === 'SALVAGERS') break;
    }
    if (last) {
      stateRef.current = last.state;
      setFrame(last);
    }
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(() => step(1), SPEEDS[speed].ms);
    return () => window.clearInterval(id);
  }, [playing, speed, step]);

  // Boucle de rendu (déplacements interpolés comme en jeu).
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (ts: number) => {
      const canvas = canvasRef.current;
      const state = stateRef.current;
      const wrap = wrapRef.current;
      if (canvas && state && wrap) {
        const tile = Math.max(10, Math.min(30, Math.floor(wrap.clientWidth / state.cols)));
        if (tile !== tileRef.current) {
          tileRef.current = tile;
          preloadUnitSprites(tile, window.devicePixelRatio || 1);
        }
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = state.cols * tile;
        const h = state.rows * tile;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          updateRenderAnimations(animRef.current, state, false, Math.min(100, ts - last));
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderGameCanvas(ctx, w, h, state, animRef.current, tile, Date.now(), {
            hoverTile: null,
            clickFeedback: null,
            reducedMotion: false,
            cleanMode: false,
            dpr,
          });
        }
      }
      last = ts;
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const state = frame?.state;
  const alive = state?.salvagers.filter((s) => s.alive).length ?? 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <ActionButton
          variant="valider"
          size="sm"
          onClick={() => setPlaying((p) => !p)}
          disabled={finished}
        >
          {playing ? '⏸ Pause' : '▶ Lecture'}
        </ActionButton>
        <ActionButton
          variant="neutre"
          size="sm"
          onClick={() => step(1)}
          disabled={finished || playing}
        >
          Pas suivant
        </ActionButton>
        <ActionButton variant="neutre" size="sm" onClick={stepTurn} disabled={finished || playing}>
          Tour suivant
        </ActionButton>
        <ActionButton variant="neutre" size="sm" onClick={reset}>
          ↺ Recommencer
        </ActionButton>
        <div className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
          Vitesse :
          {SPEEDS.map((s, i) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setSpeed(i)}
              className={`sh-btn sh-btn--sm ${i === speed ? 'sh-btn--special sh-btn--active' : 'sh-btn--neutre'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {state && (
        <div
          className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)] sh-tabular"
          aria-live="polite"
        >
          <span>Tour {state.turn}</span>
          <span>
            Phase :{' '}
            {state.phase === 'SALVAGERS'
              ? 'Ferrailleurs'
              : state.phase === 'SPORED'
                ? 'Verdure'
                : 'Terminée'}
          </span>
          <span>Abattages : {state.kills}</span>
          <span>
            Ferrailleurs debout : {alive}/{state.salvagers.length}
          </span>
          <span className="text-[var(--text-muted)]">{frame?.label}</span>
          {state.gameOver && (
            <span
              className={
                state.gameOver.victory ? 'text-lime-300 font-bold' : 'text-red-300 font-bold'
              }
            >
              {state.gameOver.victory ? 'Victoire' : 'Défaite'} — {state.gameOver.message}
            </span>
          )}
        </div>
      )}
      <div
        ref={wrapRef}
        className="w-full overflow-auto rounded-xl border border-[var(--border-subtle)] bg-black/60"
      >
        <canvas ref={canvasRef} aria-label="Plateau de la partie simulée" />
      </div>
      {state && (
        <ol className="max-h-40 overflow-y-auto text-[11px] text-[var(--text-secondary)] space-y-0.5 font-mono">
          {state.logs
            .slice(-12)
            .reverse()
            .map((l) => (
              <li key={l.id}>{l.msg}</li>
            ))}
        </ol>
      )}
    </div>
  );
}
