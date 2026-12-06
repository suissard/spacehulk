import { useEffect, useState } from 'react';
import { useGameState, useUiOverlay } from '../hooks/useGame';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  computeSalvagerLocatorSegment,
  type LocatorSegment,
} from '../utils/uxHelpers';

/**
 * Affiche fugacement (~950 ms) un trait pointillé télémétrique reliant le bouton du Ferrailleur
 * sélectionné dans `SquadBar` directement à son exosquelette sur le plateau.
 */
export function SalvagerLocatorOverlay() {
  const { state, showEndModal } = useGameState();
  const {
    locatorPing,
    showOnboarding,
    showMissions,
    showPaint,
    showRules,
    showSettings,
    showLog,
  } = useUiOverlay();
  const reducedMotion = useReducedMotion();
  const [segment, setSegment] = useState<(LocatorSegment & { seq: number }) | null>(null);

  const modalOpen =
    showOnboarding ||
    showMissions ||
    showPaint ||
    showRules ||
    showSettings ||
    showLog ||
    showEndModal;

  useEffect(() => {
    if (!locatorPing || modalOpen || !state.started || state.phase === 'GAMEOVER') {
      setSegment(null);
      return;
    }

    const salvager = state.salvagers.find((u) => u.id === locatorPing.salvagerId && u.alive);
    if (!salvager) {
      setSegment(null);
      return;
    }

    const measure = () => {
      const chipEl = document.querySelector<HTMLElement>(
        `[data-salvager-chip="${salvager.id}"]`,
      );
      const canvasEl = document.getElementById('gameCanvas');
      if (!chipEl || !canvasEl) {
        setSegment(null);
        return;
      }
      const computed = computeSalvagerLocatorSegment(
        chipEl.getBoundingClientRect(),
        canvasEl.getBoundingClientRect(),
        state.cols,
        state.rows,
        salvager.x,
        salvager.y,
      );
      setSegment(computed ? { ...computed, seq: locatorPing.seq } : null);
    };

    // Double rafraîchissement (immédiat + après éventuel recentrage du scroll du canvas zoomé)
    const rafId = window.requestAnimationFrame(() => {
      measure();
      window.requestAnimationFrame(measure);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [
    locatorPing,
    modalOpen,
    state.started,
    state.phase,
    state.salvagers,
    state.cols,
    state.rows,
  ]);

  if (!locatorPing || !segment || modalOpen) return null;

  return (
    <svg
      key={segment.seq}
      aria-hidden="true"
      className="sh-locator-trace pointer-events-none fixed inset-0 w-full h-full z-25"
    >
      {/* Halo sombre sous-jacent pour garantir le contraste sur toutes les tuiles */}
      <line
        x1={segment.x1}
        y1={segment.y1}
        x2={segment.x2}
        y2={segment.y2}
        stroke="rgba(2, 6, 23, 0.78)"
        strokeWidth="5"
        strokeDasharray="8 6"
        strokeLinecap="round"
      />
      {/* Trait pointillé télémétrique animé vers le Ferrailleur */}
      <line
        x1={segment.x1}
        y1={segment.y1}
        x2={segment.x2}
        y2={segment.y2}
        stroke="#fbbf24"
        strokeWidth="2.4"
        strokeDasharray="8 6"
        strokeLinecap="round"
        className={reducedMotion ? '' : 'sh-locator-dash'}
      />
      {/* Point d'ancrage côté bouton du Ferrailleur */}
      <circle
        cx={segment.x1}
        cy={segment.y1}
        r="3.5"
        fill="#fbbf24"
        stroke="#0f172a"
        strokeWidth="1.5"
      />
      {/* Réticule pointillé autour du Ferrailleur sur le plateau */}
      <circle
        cx={segment.x2}
        cy={segment.y2}
        r={segment.targetRadius}
        fill="rgba(251, 191, 36, 0.1)"
        stroke="#fbbf24"
        strokeWidth="2.2"
        strokeDasharray="5 4"
      />
    </svg>
  );
}
