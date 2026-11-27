import { useEffect, useRef, type MouseEvent } from 'react';
import { useGame } from '../hooks/useGame';
import { renderGameCanvas } from '../render/drawUnits';
import { createRenderAnimState, updateRenderAnimations } from '../render/effects';
import { Toasts } from './Toasts';

export function Board() {
  const { state, dispatch } = useGame();
  const wrapperRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const tileSizeRef = useRef(32);
  const animRef = useRef(createRenderAnimState());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Dimensionnement responsive du canvas selon la taille de la grille
  useEffect(() => {
    const resize = () => {
      const wrapper = wrapperRef.current;
      const canvas = canvasRef.current;
      if (!wrapper || !canvas) return;
      const current = stateRef.current;
      if (current.cols <= 0 || current.rows <= 0) return;

      const availW = Math.max(160, wrapper.clientWidth - 8);
      const availH = Math.max(160, wrapper.clientHeight - 8);
      const nextTileSize = Math.max(
        12,
        Math.floor(Math.min(availW / current.cols, availH / current.rows)),
      );
      tileSizeRef.current = nextTileSize;
      canvas.width = current.cols * nextTileSize;
      canvas.height = current.rows * nextTileSize;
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
          updateRenderAnimations(animRef.current, current);
          renderGameCanvas(
            ctx,
            canvas.width,
            canvas.height,
            current,
            animRef.current,
            tileSizeRef.current,
            Date.now(),
          );
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const x = Math.floor(((e.clientX - rect.left) * scaleX) / tileSizeRef.current);
    const y = Math.floor(((e.clientY - rect.top) * scaleY) / tileSizeRef.current);
    dispatch({ type: 'CANVAS_CLICK', x, y });
  };

  return (
    <section
      ref={wrapperRef}
      id="boardWrapper"
      className="relative flex-1 min-h-0 flex items-center justify-center bg-[#05080f] overflow-hidden p-1"
    >
      <canvas
        ref={canvasRef}
        id="gameCanvas"
        onClick={handleClick}
        className="rounded-lg shadow-2xl border border-slate-800"
      />

      {state.phase === 'STEALERS' && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-purple-950/90 border border-purple-400 text-purple-200 font-orbitron text-xs font-bold shadow-lg pointer-events-none">
          PHASE GENESTEALER...
        </div>
      )}

      <Toasts />
    </section>
  );
}
