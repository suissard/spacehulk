import { useEffect, useRef, type MouseEvent } from 'react';
import type { Point } from '../game/types';
import { useGame } from '../hooks/useGame';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { computeCanvasLayout, pointerToTile } from '../render/canvasMetrics';
import { renderGameCanvas } from '../render/drawUnits';
import {
  createRenderAnimState,
  updateRenderAnimations,
  type ClickFeedback,
  type RenderUiOverlay,
} from '../render/effects';
import { preloadTerminatorVariants, preloadUnitSprites } from '../render/sprites';
import { explainCanvasClick } from '../utils/uxHelpers';
import { Toasts } from './Toasts';

export function Board() {
  const {
    state,
    visuals,
    paused,
    paintConfig,
    terminatorVariantKeys,
    turnBanner,
    canReopenEndModal,
    reopenEndModal,
    dispatch,
    notify,
  } = useGame();
  const reducedMotion = useReducedMotion();
  const wrapperRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const visualsRef = useRef(visuals);
  const paintConfigRef = useRef(paintConfig);
  const variantKeysRef = useRef(terminatorVariantKeys);
  const reducedMotionRef = useRef(reducedMotion);
  const tileSizeRef = useRef(32);
  const dprRef = useRef(1);
  const cssSizeRef = useRef({ width: 0, height: 0 });
  const animRef = useRef(createRenderAnimState());
  const hoverTileRef = useRef<Point | null>(null);
  const clickFeedbackRef = useRef<ClickFeedback | null>(null);
  const overlayRef = useRef<RenderUiOverlay>({
    hoverTile: null,
    clickFeedback: null,
    reducedMotion: false,
    terminatorVariantKeys: undefined,
    visuals: undefined,
  });

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    visualsRef.current = visuals;
  }, [visuals]);

  useEffect(() => {
    paintConfigRef.current = paintConfig;
    variantKeysRef.current = terminatorVariantKeys;
    preloadTerminatorVariants(
      Object.values(paintConfig.terminators).map((t) => t.palette),
      tileSizeRef.current,
      dprRef.current,
    );
  }, [paintConfig, terminatorVariantKeys]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  // Dimensionnement responsive HiDPI du canvas selon la taille de la grille
  useEffect(() => {
    const resize = () => {
      const wrapper = wrapperRef.current;
      const canvas = canvasRef.current;
      if (!wrapper || !canvas) return;
      const current = stateRef.current;
      if (current.cols <= 0 || current.rows <= 0) return;

      // 8px de padding conteneur (p-1 × 2) + 2px de bordure du canvas (box-content)
      const availW = Math.max(160, wrapper.clientWidth - 10);
      const availH = Math.max(160, wrapper.clientHeight - 10);
      const layout = computeCanvasLayout(
        availW,
        availH,
        current.cols,
        current.rows,
        window.devicePixelRatio || 1,
      );

      tileSizeRef.current = layout.tileSize;
      dprRef.current = layout.dpr;
      cssSizeRef.current = { width: layout.cssWidth, height: layout.cssHeight };

      canvas.width = layout.backingWidth;
      canvas.height = layout.backingHeight;
      canvas.style.width = `${layout.cssWidth}px`;
      canvas.style.height = `${layout.cssHeight}px`;

      preloadUnitSprites(layout.tileSize, layout.dpr);
      preloadTerminatorVariants(
        Object.values(paintConfigRef.current.terminators).map((t) => t.palette),
        layout.tileSize,
        layout.dpr,
      );
    };

    resize();
    window.addEventListener('resize', resize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && wrapperRef.current) {
      observer = new ResizeObserver(resize);
      observer.observe(wrapperRef.current);
    }

    return () => {
      window.removeEventListener('resize', resize);
      observer?.disconnect();
    };
  }, [state.cols, state.rows]);

  // Boucle d'animation 60 FPS (déplacements fluides, portes, flammes, alerte et effets)
  useEffect(() => {
    let rafId = 0;

    const loop = () => {
      const canvas = canvasRef.current;
      const current = stateRef.current;
      if (canvas && current.grid.length > 0) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const now = Date.now();
          const rm = reducedMotionRef.current;
          const dpr = dprRef.current;
          const cssW = cssSizeRef.current.width || canvas.width / dpr;
          const cssH = cssSizeRef.current.height || canvas.height / dpr;

          if (clickFeedbackRef.current && clickFeedbackRef.current.expires <= now) {
            clickFeedbackRef.current = null;
          }
          updateRenderAnimations(animRef.current, current, rm);

          // Effacement plein backing store puis passage en coordonnées CSS logiques × DPR
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const overlay = overlayRef.current;
          overlay.hoverTile = hoverTileRef.current;
          overlay.clickFeedback = clickFeedbackRef.current;
          overlay.reducedMotion = rm;
          overlay.terminatorVariantKeys = variantKeysRef.current;
          overlay.visuals = visualsRef.current;

          renderGameCanvas(
            ctx,
            cssW,
            cssH,
            current,
            animRef.current,
            tileSizeRef.current,
            now,
            overlay,
          );
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const getTileFromPointer = (e: MouseEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const dpr = dprRef.current;
    const cssW = cssSizeRef.current.width || canvas.width / dpr;
    const cssH = cssSizeRef.current.height || canvas.height / dpr;
    return pointerToTile(
      e.clientX,
      e.clientY,
      {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        clientLeft: canvas.clientLeft,
        clientTop: canvas.clientTop,
        clientWidth: canvas.clientWidth,
        clientHeight: canvas.clientHeight,
      },
      cssW,
      cssH,
      tileSizeRef.current,
    );
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const pt = getTileFromPointer(e);
    hoverTileRef.current = pt;
  };

  const handleMouseLeave = () => {
    hoverTileRef.current = null;
  };

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const pt = getTileFromPointer(e);
    if (!pt) return;
    const now = Date.now();
    const diag = explainCanvasClick(stateRef.current, pt.x, pt.y);
    clickFeedbackRef.current = {
      x: pt.x,
      y: pt.y,
      accepted: diag.accepted,
      start: now,
      expires: now + 380,
    };

    if (!diag.accepted && diag.reason) {
      notify(diag.reason, 'warning');
    }

    dispatch({ type: 'CANVAS_CLICK', x: pt.x, y: pt.y });
  };

  return (
    <section
      ref={wrapperRef}
      id="boardWrapper"
      aria-label={`Plateau tactique — ${state.mission.code} : ${state.mission.title}`}
      className="sh-board-stage relative flex-1 min-h-0 flex items-center justify-center overflow-hidden p-1"
    >
      <canvas
        ref={canvasRef}
        id="gameCanvas"
        role="img"
        aria-label={`Carte ${state.mission.title}, tour ${state.turn}, phase ${
          state.phase === 'STEALERS' ? 'Genestealers' : 'Blood Angels'
        }`}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={`box-content rounded-lg shadow-2xl border border-[var(--border-subtle)] ${
          state.targetMode === 'FLAMER' ? 'cursor-crosshair' : 'cursor-pointer'
        }`}
      />

      {/* Bandeau persistant du mode ciblage Lance-Flammes */}
      {state.targetMode === 'FLAMER' && state.phase === 'MARINES' && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-2 left-1/2 -translate-x-1/2 max-w-[95%] flex items-center gap-2 px-3 py-1.5 rounded-xl bg-orange-950/95 border border-orange-400 text-orange-100 shadow-xl z-20"
        >
          <span className="text-xs sm:text-sm font-bold leading-tight">
            🔥 Ciblage Lance-Flammes : touchez une case orange (zone 3×3)
          </span>
          <button
            type="button"
            onClick={() => dispatch({ type: 'FIRE_BUTTON' })}
            className="min-h-[44px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-orange-300/60 text-xs font-orbitron font-bold text-white shrink-0 cursor-pointer"
          >
            Annuler
          </button>
        </div>
      )}

      {/* Bannière de transition de tour (temporaire) */}
      {turnBanner && state.targetMode !== 'FLAMER' && (
        <div
          key={turnBanner.id}
          role="status"
          aria-live="polite"
          className={`sh-turn-banner absolute top-2 left-1/2 -translate-x-1/2 max-w-[92%] px-4 py-2 rounded-xl border text-center shadow-2xl pointer-events-none z-20 ${
            turnBanner.tone === 'stealers'
              ? 'bg-purple-950/95 border-purple-400 text-purple-100'
              : 'bg-red-950/95 border-amber-400 text-amber-100'
          }`}
        >
          <div className="font-orbitron text-xs sm:text-sm font-black tracking-wider">
            {turnBanner.title}
          </div>
          <div className="text-xs text-slate-200 font-semibold">{turnBanner.subtitle}</div>
        </div>
      )}

      {/* Indicateur persistant pendant le tour IA (une fois la bannière passée) */}
      {state.phase === 'STEALERS' && !turnBanner && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-2 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-purple-950/95 border border-purple-400 text-purple-100 font-orbitron text-xs font-bold shadow-lg pointer-events-none z-20"
        >
          PHASE GENESTEALER…
        </div>
      )}

      {/* Partie en pause : sablier et IA suspendus */}
      {paused && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 flex items-center justify-center bg-slate-950/55 z-30 pointer-events-none"
        >
          <div className="px-5 py-3 rounded-xl bg-slate-900/95 border border-[var(--amber-400)] text-center shadow-2xl">
            <div className="font-orbitron text-sm font-black tracking-widest text-[var(--amber-200)]">
              ⏸ PAUSE
            </div>
            <div className="text-xs text-slate-300 font-semibold">Appuyez sur P pour reprendre</div>
          </div>
        </div>
      )}

      {/* Bouton pour rouvrir le bilan après inspection du plateau final */}
      {canReopenEndModal && state.gameOver && (
        <button
          type="button"
          onClick={reopenEndModal}
          className="absolute top-2 right-2 min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-900/95 hover:bg-slate-800 border border-[var(--amber-400)] font-orbitron text-xs font-bold text-[var(--amber-200)] shadow-xl z-20 cursor-pointer"
        >
          {state.gameOver.victory ? '🏆 Voir le bilan' : '☠️ Voir le bilan'}
        </button>
      )}

      <Toasts />
    </section>
  );
}
