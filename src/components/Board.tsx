import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { canSalvagerAct, checkSalvagerAction } from '../game/actions';
import {
  actionableDoorTouchesTile,
  findHitActionableDoors,
  findHitActionableEntries,
  findHitDoors,
  getActionableDoorsForSalvager,
  getEntryPointAt,
  getSealableEntriesForSalvager,
  getSelectedSalvager,
  isEntrySealed,
} from '../game/board';
import {
  findHitActionableLoot,
  getActionableLootForSalvager,
} from '../game/loot';
import { LOOT_CATALOG } from '../game/lootCatalog';
import { RARITY_DEFS, getLootRarity } from '../game/resources';
import { RULES } from '../game/rules';
import { resolveClickIntent } from '../game/engine';
import { formatMovePreviewAutoShotLabel } from '../game/movePreview';
import { getRangedWeapon, isAutoMoveFireWeapon } from '../game/weapons';
import { getEffectiveExtractionZone } from '../game/victory/boxRetrieval';
import type { Point } from '../game/types';
import {
  useGameDispatch,
  useGameState,
  usePlayerProfile,
  useUiOverlay,
  useUiPreferences,
} from '../hooks/useGame';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { getSalvagerConfig } from '../paint/storage';
import { getSalvagerLoadoutId } from '../paint/salvagerSvg';
import {
  ZOOM_SCALES,
  clampFreeZoom,
  computeCanvasLayout,
  computeZoomPresets,
  freeZoomBounds,
  pointerToTile,
  pointerToTileFloat,
  type ZoomPresetConfig,
} from '../render/canvasMetrics';
import { renderGameCanvas } from '../render/drawUnits';
import {
  createRenderAnimState,
  updateRenderAnimations,
  type ClickFeedback,
  type RenderUiOverlay,
} from '../render/effects';
import { preloadSquadSalvagerVariants, preloadUnitSprites } from '../render/sprites';
import { resolveCleanMode } from '../utils/preferences';
import {
  clearArmedMoveTarget,
  confirmMovePreviewByKey,
  createMovePreviewUiState,
  handleMoveTilePress,
  resolveActiveMovePreview,
  updateHoverTile,
  type ActiveMovePreview,
  type PointerInputMode,
} from '../utils/movePreviewController';
import { explainCanvasClick, hasTacticalPrompt, shouldOpenSelectedUnitDetail } from '../utils/uxHelpers';
import { ActionButton } from './ActionButton';
import { TacticalPrompts } from './TacticalPrompts';
import { Toasts } from './Toasts';
import { KillStreak } from './KillStreak';
import { EnemyInfoCard } from './EnemyInfoCard';
import { UnitDetailSheet } from './UnitDetailSheet';

/** Facteur multiplicatif des boutons − / +. */
const ZOOM_STEP = 1.25;

export function Board() {
  const {
    state,
    visuals,
    halted,
    salvagerVariantKeys,
    canReopenEndModal,
    doorPickerChoices,
  } = useGameState();
  const { openDoorPicker, closeDoorPicker, selectDoorFromPicker, dispatch } = useGameDispatch();
  const {
    paused,
    togglePause,
    turnBanner,
    locatorPing,
    reopenEndModal,
    notify,
    detailSalvagerId,
    openUnitDetail,
    closeUnitDetail,
  } = useUiOverlay();
  const { paintConfig } = usePlayerProfile();
  const { cleanModePref } = useUiPreferences();
  const reducedMotion = useReducedMotion();
  // Zoom libre (échelle continue). `null` = suit automatiquement le zoom par défaut
  // (~10 cases de large) de la carte active.
  const [zoomScale, setZoomScale] = useState<number | null>(null);
  const [tappedEnemyId, setTappedEnemyId] = useState<string | null>(null);
  const [zoomPresets, setZoomPresets] = useState<ZoomPresetConfig>({
    scales: [...ZOOM_SCALES],
    defaultLevel: 0,
  });
  const zoomBounds = freeZoomBounds(zoomPresets);
  const defaultZoomScale = zoomPresets.scales[zoomPresets.defaultLevel] ?? 1;
  const activeZoomScale = clampFreeZoom(zoomScale ?? defaultZoomScale, zoomBounds);
  const zoomedIn = activeZoomScale > zoomBounds.min + 0.001;
  const zoomScaleRef = useRef(activeZoomScale);
  zoomScaleRef.current = activeZoomScale;
  const zoomBoundsRef = useRef(zoomBounds);
  zoomBoundsRef.current = zoomBounds;
  /** Point d'écran (coordonnées client) à garder fixe pendant le prochain zoom (pinch, molette). */
  const zoomAnchorRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const applyZoom = (next: number, anchor: { clientX: number; clientY: number } | null = null) => {
    zoomAnchorRef.current = anchor;
    setZoomScale(clampFreeZoom(next, zoomBoundsRef.current));
  };
  const [layoutMetrics, setLayoutMetrics] = useState<{ viewportW: number; tileSize: number }>(() => ({
    viewportW: typeof window !== 'undefined' ? window.innerWidth : 1024,
    tileSize: 32,
  }));
  const [detailsPeek, setDetailsPeek] = useState(false);
  const [hoveredEnemyId, setHoveredEnemyId] = useState<string | null>(null);
  const [hoveredDoorKey, setHoveredDoorKey] = useState<string | null>(null);
  const [hoveredLootId, setHoveredLootId] = useState<string | null>(null);
  const [hoveredEntryKey, setHoveredEntryKey] = useState<string | null>(null);
  const [movePreviewBanner, setMovePreviewBanner] = useState<ActiveMovePreview | null>(null);
  const inspectedEnemyId = hoveredEnemyId ?? tappedEnemyId;
  const hoveredEnemy = inspectedEnemyId
    ? state.spored.find((s) => s.id === inspectedEnemyId && s.alive) ?? null
    : null;
  const hoveredDoor = hoveredDoorKey ? state.doors[hoveredDoorKey] ?? null : null;
  const hoveredLoot = hoveredLootId
    ? state.loot?.find((item) => item.id === hoveredLootId) ?? null
    : null;
  const hoveredEntry = hoveredEntryKey
    ? state.entryPoints.find((ep) => `${ep.x},${ep.y}` === hoveredEntryKey) ?? null
    : null;

  const autoCleanMode = resolveCleanMode(
    cleanModePref,
    layoutMetrics.viewportW,
    layoutMetrics.tileSize,
  );
  const effectiveCleanMode = autoCleanMode && !detailsPeek;
  const cleanModeRef = useRef(effectiveCleanMode);
  const doorPickerOpenRef = useRef(Boolean(doorPickerChoices && doorPickerChoices.length > 0));
  const wrapperRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragPanRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const suppressClickRef = useRef(false);
  const stateRef = useRef(state);
  const visualsRef = useRef(visuals);
  const paintConfigRef = useRef(paintConfig);
  const variantKeysRef = useRef(salvagerVariantKeys);
  const reducedMotionRef = useRef(reducedMotion);
  const tileSizeRef = useRef(32);
  const dprRef = useRef(1);
  const cssSizeRef = useRef({ width: 0, height: 0 });
  const animRef = useRef(createRenderAnimState());
  const hoverTileRef = useRef<Point | null>(null);
  const hoveredDoorKeyRef = useRef<string | null>(null);
  const hoveredLootIdRef = useRef<string | null>(null);
  const hoveredEntryKeyRef = useRef<string | null>(null);
  const movePreviewUiRef = useRef(createMovePreviewUiState('mouse'));
  const activeMovePreviewRef = useRef<ActiveMovePreview | null>(null);
  const clickFeedbackRef = useRef<ClickFeedback | null>(null);
  const overlayRef = useRef<RenderUiOverlay>({
    hoverTile: null,
    movePreview: null,
    clickFeedback: null,
    reducedMotion: false,
    salvagerVariantKeys: undefined,
    visuals: undefined,
  });

  const syncMovePreview = (nextUi = movePreviewUiRef.current, game = stateRef.current) => {
    movePreviewUiRef.current = nextUi;
    const active = resolveActiveMovePreview(nextUi, game);
    activeMovePreviewRef.current = active;
    setMovePreviewBanner(active);
  };

  useEffect(() => {
    stateRef.current = state;
    const cleared = clearArmedMoveTarget(movePreviewUiRef.current);
    movePreviewUiRef.current = cleared;
    const active = resolveActiveMovePreview(cleared, state);
    activeMovePreviewRef.current = active;
    setMovePreviewBanner(active);
  }, [state]);

  useEffect(() => {
    visualsRef.current = visuals;
  }, [visuals]);

  // Clé stable de préchargement dérivée uniquement de (loadout + palette) : jamais de state.salvagers (M4)
  const squadVariantSignature = Object.entries(salvagerVariantKeys)
    .map(([code, key]) => `${code}=${key ?? ''}`)
    .join('|');

  useEffect(() => {
    paintConfigRef.current = paintConfig;
    variantKeysRef.current = salvagerVariantKeys;
    const currentSalvagers = stateRef.current.salvagers;
    if (currentSalvagers.length === 0) return;
    preloadSquadSalvagerVariants(
      currentSalvagers.map((m) => ({
        loadout: getSalvagerLoadoutId(m),
        armor: m.armor,
        palette: getSalvagerConfig(paintConfig, m.code).palette,
      })),
      tileSizeRef.current,
      dprRef.current,
    );
  }, [paintConfig, salvagerVariantKeys, squadVariantSignature]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    cleanModeRef.current = effectiveCleanMode;
  }, [effectiveCleanMode]);

  useEffect(() => {
    doorPickerOpenRef.current = Boolean(doorPickerChoices && doorPickerChoices.length > 0);
  }, [doorPickerChoices]);

  useEffect(() => {
    setDetailsPeek(false);
  }, [cleanModePref]);

  // Au chargement d'un nouveau contrat ou format de carte, revenir au zoom par défaut (~10 cases de large)
  useEffect(() => {
    setZoomScale(null);
  }, [state.mission.id, state.cols, state.rows]);

  const resizeRef = useRef<(immediateRaster?: boolean) => void>(() => {});

  // Dimensionnement responsive HiDPI du canvas (ResizeObserver dédoublonné + debounce 120 ms sur la rastérisation)
  useEffect(() => {
    let rasterDebounceTimer: number | null = null;

    const triggerSpritePreload = (tileSize: number, dpr: number) => {
      const current = stateRef.current;
      preloadUnitSprites(tileSize, dpr);
      preloadSquadSalvagerVariants(
        current.salvagers.map((m) => ({
          loadout: getSalvagerLoadoutId(m),
          armor: m.armor,
          palette: getSalvagerConfig(paintConfigRef.current, m.code).palette,
        })),
        tileSize,
        dpr,
      );
    };

    const resize = (immediateRaster = false) => {
      const wrapper = wrapperRef.current;
      const canvas = canvasRef.current;
      if (!wrapper || !canvas) return;
      const current = stateRef.current;
      if (current.cols <= 0 || current.rows <= 0) return;

      // 8px de padding conteneur (p-1 × 2) + 2px de bordure du canvas (box-content)
      const availW = Math.max(160, wrapper.clientWidth - 10);
      const availH = Math.max(160, wrapper.clientHeight - 10);
      const presets = computeZoomPresets(availW, availH, current.cols, current.rows);
      setZoomPresets((prev) =>
        prev.defaultLevel === presets.defaultLevel &&
        prev.scales.length === presets.scales.length &&
        prev.scales.every((s, idx) => s === presets.scales[idx])
          ? prev
          : presets,
      );

      const userScale = userZoomRef.current;
      const resolvedScale = clampFreeZoom(
        userScale ?? presets.scales[presets.defaultLevel] ?? 1,
        freeZoomBounds(presets),
      );
      const prevTileSize = tileSizeRef.current;
      const scroller = scrollRef.current;
      const prevCssW = cssSizeRef.current.width;
      const prevCssH = cssSizeRef.current.height;
      const wasScrollable =
        Boolean(scroller) &&
        prevTileSize > 0 &&
        (prevCssW > (scroller?.clientWidth ?? 0) + 4 || prevCssH > (scroller?.clientHeight ?? 0) + 4);
      // Point de l'écran à conserver sous le doigt / curseur (centre de la vue par défaut).
      const anchor = zoomAnchorRef.current;
      zoomAnchorRef.current = null;
      const scrollerRect = scroller?.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const anchorOffsetX =
        anchor && scrollerRect ? anchor.clientX - scrollerRect.left : (scroller?.clientWidth ?? 0) / 2;
      const anchorOffsetY =
        anchor && scrollerRect ? anchor.clientY - scrollerRect.top : (scroller?.clientHeight ?? 0) / 2;
      const anchorTileX =
        scroller && prevTileSize > 0
          ? anchor
            ? (anchor.clientX - canvasRect.left - canvas.clientLeft) / prevTileSize
            : wasScrollable
              ? (scroller.scrollLeft + anchorOffsetX) / prevTileSize
              : null
          : null;
      const anchorTileY =
        scroller && prevTileSize > 0
          ? anchor
            ? (anchor.clientY - canvasRect.top - canvas.clientTop) / prevTileSize
            : wasScrollable
              ? (scroller.scrollTop + anchorOffsetY) / prevTileSize
              : null
          : null;

      const layout = computeCanvasLayout(
        availW,
        availH,
        current.cols,
        current.rows,
        window.devicePixelRatio || 1,
        resolvedScale,
      );

      tileSizeRef.current = layout.tileSize;
      dprRef.current = layout.dpr;
      cssSizeRef.current = { width: layout.cssWidth, height: layout.cssHeight };
      setLayoutMetrics((prev) =>
        prev.viewportW === window.innerWidth && prev.tileSize === layout.tileSize
          ? prev
          : { viewportW: window.innerWidth, tileSize: layout.tileSize },
      );

      canvas.width = layout.backingWidth;
      canvas.height = layout.backingHeight;
      canvas.style.width = `${layout.cssWidth}px`;
      canvas.style.height = `${layout.cssHeight}px`;

      if (rasterDebounceTimer !== null) {
        window.clearTimeout(rasterDebounceTimer);
        rasterDebounceTimer = null;
      }
      if (immediateRaster) {
        triggerSpritePreload(layout.tileSize, layout.dpr);
      } else {
        rasterDebounceTimer = window.setTimeout(() => {
          rasterDebounceTimer = null;
          triggerSpritePreload(tileSizeRef.current, dprRef.current);
        }, 120);
      }

      if (scroller && (layout.cssWidth > scroller.clientWidth || layout.cssHeight > scroller.clientHeight)) {
        const sel = getSelectedSalvager(current);
        const followUser = userScale !== null && anchorTileX !== null && anchorTileY !== null;
        const focusX = followUser
          ? anchorTileX * layout.tileSize
          : sel
            ? (sel.x + 0.5) * layout.tileSize
            : layout.cssWidth / 2;
        const focusY = followUser
          ? anchorTileY * layout.tileSize
          : sel
            ? (sel.y + 0.5) * layout.tileSize
            : layout.cssHeight / 2;
        const offX = followUser ? anchorOffsetX : scroller.clientWidth / 2;
        const offY = followUser ? anchorOffsetY : scroller.clientHeight / 2;
        scroller.scrollLeft = Math.max(0, focusX - offX);
        scroller.scrollTop = Math.max(0, focusY - offY);
      }

      renderOnceRef.current(0);
    };

    resizeRef.current = resize;
    resize(true);

    let observer: ResizeObserver | null = null;
    const onWindowResize = () => resize(false);
    if (typeof ResizeObserver !== 'undefined' && wrapperRef.current) {
      observer = new ResizeObserver(() => resize(false));
      observer.observe(wrapperRef.current);
    } else {
      window.addEventListener('resize', onWindowResize);
    }

    return () => {
      if (rasterDebounceTimer !== null) {
        window.clearTimeout(rasterDebounceTimer);
      }
      if (observer) {
        observer.disconnect();
      } else {
        window.removeEventListener('resize', onWindowResize);
      }
    };
  }, [state.mission.id, state.cols, state.rows]);

  // Zoom libre : redimensionne le canvas (rastérisation des sprites différée) à chaque changement.
  const userZoomRef = useRef<number | null>(zoomScale);
  useEffect(() => {
    userZoomRef.current = zoomScale;
    resizeRef.current(false);
  }, [zoomScale]);

  // Pinch-to-zoom (deux doigts) sur le plateau, ancré entre les doigts. Un seul doigt garde
  // le défilement natif ; `touch-action: pan-x pan-y` empêche le zoom de page du navigateur.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let pinch: { startDist: number; startScale: number } | null = null;
    let raf = 0;
    let pending: { scale: number; clientX: number; clientY: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinch = { startDist: Math.max(1, dist(e.touches)), startScale: zoomScaleRef.current };
      }
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const ratio = dist(e.touches) / pinch.startDist;
      pending = {
        scale: pinch.startScale * ratio,
        clientX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        clientY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
      };
      if (!raf) {
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          if (!pending) return;
          zoomAnchorRef.current = { clientX: pending.clientX, clientY: pending.clientY };
          setZoomScale(clampFreeZoom(pending.scale, zoomBoundsRef.current));
          pending = null;
        });
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        if (pinch) suppressClickRef.current = true;
        pinch = null;
      }
    };
    // Ctrl/⌘ + molette, ou pincement sur pavé tactile (émis comme Ctrl + molette). Écouteur
    // natif non passif : React rend `onWheel` passif, ce qui laisserait le navigateur zoomer la page.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.002);
      zoomAnchorRef.current = { clientX: e.clientX, clientY: e.clientY };
      setZoomScale(clampFreeZoom(zoomScaleRef.current * factor, zoomBoundsRef.current));
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    scroller.addEventListener('touchstart', onStart, { passive: true });
    scroller.addEventListener('touchmove', onMove, { passive: false });
    scroller.addEventListener('touchend', onEnd);
    scroller.addEventListener('touchcancel', onEnd);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('touchstart', onStart);
      scroller.removeEventListener('touchmove', onMove);
      scroller.removeEventListener('touchend', onEnd);
      scroller.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  // Si la carte dépasse la vue, recentrer automatiquement sur le Ferrailleur localisé
  useEffect(() => {
    if (!locatorPing || !zoomedIn) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const target = stateRef.current.salvagers.find(
      (u) => u.id === locatorPing.salvagerId && u.alive,
    );
    if (!target) return;
    const ts = tileSizeRef.current;
    const focusX = (target.x + 0.5) * ts;
    const focusY = (target.y + 0.5) * ts;
    scroller.scrollLeft = Math.max(0, focusX - scroller.clientWidth / 2);
    scroller.scrollTop = Math.max(0, focusY - scroller.clientHeight / 2);
  }, [locatorPing, zoomedIn]);

  // Fonction stable dessinant une frame unique (utilisée par la boucle rAF et les redessins ponctuels en pause)
  const renderOnceRef = useRef<(dtMs: number) => void>(() => {});
  renderOnceRef.current = (dtMs: number) => {
    const canvas = canvasRef.current;
    const current = stateRef.current;
    if (!canvas || current.grid.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const now = Date.now();
    const rm = reducedMotionRef.current;
    const dpr = dprRef.current;
    const cssW = cssSizeRef.current.width || canvas.width / dpr;
    const cssH = cssSizeRef.current.height || canvas.height / dpr;

    if (clickFeedbackRef.current && clickFeedbackRef.current.expires <= now) {
      clickFeedbackRef.current = null;
    }
    updateRenderAnimations(animRef.current, current, rm, dtMs, visualsRef.current);

    // Effacement plein backing store puis passage en coordonnées CSS logiques × DPR
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const overlay = overlayRef.current;
    overlay.hoverTile = hoverTileRef.current;
    overlay.hoveredDoorKey = hoveredDoorKeyRef.current;
    overlay.hoveredLootId = hoveredLootIdRef.current;
    overlay.hoveredEntryKey = hoveredEntryKeyRef.current;
    overlay.movePreview = activeMovePreviewRef.current;
    overlay.clickFeedback = clickFeedbackRef.current;
    overlay.reducedMotion = rm;
    overlay.cleanMode = cleanModeRef.current;
    overlay.doorPickerOpen = doorPickerOpenRef.current;
    overlay.salvagerVariantKeys = variantKeysRef.current;
    overlay.visuals = visualsRef.current;
    overlay.dpr = dpr;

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
  };

  // Boucle d'animation rAF suspendue lorsque le jeu est arrêté (pause, modale, onglet caché, fin de partie)
  useEffect(() => {
    if (halted) {
      // Un seul rendu figé pour garder le canvas visuellement synchronisé derrière la modale / pause
      renderOnceRef.current(0);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const loop = (ts: number) => {
      const dtMs = Math.max(0, Math.min(100, ts - lastTs));
      lastTs = ts;
      renderOnceRef.current(dtMs);
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [halted]);

  // Redessin ponctuel lorsque l'état visuel change pendant que rAF est suspendu (ex. peinture en modale)
  useEffect(() => {
    if (halted) {
      renderOnceRef.current(0);
    }
  }, [halted, state, paintConfig, effectiveCleanMode, zoomScale, reducedMotion]);

  const getTileFloatFromPointer = (e: MouseEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const dpr = dprRef.current;
    const cssW = cssSizeRef.current.width || canvas.width / dpr;
    const cssH = cssSizeRef.current.height || canvas.height / dpr;
    return pointerToTileFloat(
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

  const pointerModeFromEvent = (pointerType?: string): PointerInputMode =>
    pointerType === 'touch' ? 'touch' : 'mouse';

  // Validation clavier (Entrée) ou annulation (Échap) de la destination prévisualisée
  useEffect(() => {
    if (halted) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === 'Escape' && movePreviewUiRef.current.armedTarget) {
        e.preventDefault();
        syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
        return;
      }
      if (e.key === 'Enter') {
        if (tag === 'BUTTON' || tag === 'A') return;
        const confirmed = confirmMovePreviewByKey(movePreviewUiRef.current, stateRef.current);
        if (!confirmed) return;
        e.preventDefault();
        syncMovePreview(confirmed.nextUi);
        dispatch({ type: 'MOVE_TO_TILE', x: confirmed.target.x, y: confirmed.target.y });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [halted, dispatch]);

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const mode = pointerModeFromEvent(e.pointerType);
    if (mode === 'touch') {
      hoverTileRef.current = null;
      syncMovePreview(updateHoverTile(movePreviewUiRef.current, null, 'touch'));
    } else if (movePreviewUiRef.current.inputMode !== 'mouse') {
      syncMovePreview({ ...movePreviewUiRef.current, inputMode: 'mouse' });
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const mode = pointerModeFromEvent(e.pointerType);
    if (mode === 'touch') return;
    const pt = getTileFromPointer(e);
    hoverTileRef.current = pt;
    syncMovePreview(updateHoverTile(movePreviewUiRef.current, pt, 'mouse'));
  };

  const handleMouseDown = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!zoomedIn || e.button !== 0 || !scrollRef.current) return;
    dragPanRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollRef.current.scrollLeft,
      scrollTop: scrollRef.current.scrollTop,
    };
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    if (dragPanRef.current.active && scrollRef.current) {
      const dx = e.clientX - dragPanRef.current.startX;
      const dy = e.clientY - dragPanRef.current.startY;
      if (Math.hypot(dx, dy) > 6) {
        dragPanRef.current.moved = true;
        scrollRef.current.scrollLeft = dragPanRef.current.scrollLeft - dx;
        scrollRef.current.scrollTop = dragPanRef.current.scrollTop - dy;
      }
    }
    const pt = getTileFromPointer(e);
    hoverTileRef.current = pt;
    if (movePreviewUiRef.current.inputMode !== 'touch') {
      syncMovePreview(updateHoverTile(movePreviewUiRef.current, pt, 'mouse'));
    }
    const current = stateRef.current;
    const hovered = pt ? current.spored.find((s) => s.alive && s.x === pt.x && s.y === pt.y) : undefined;
    const id = hovered?.id ?? null;
    setHoveredEnemyId((prev) => (prev === id ? prev : id));
    if (!id) {
      const floatPt = getTileFloatFromPointer(e);
      const sel = getSelectedSalvager(current);
      const canAct = canSalvagerAct(current) && sel !== null && !current.targetMode && !current.placement;
      const actionableLoot = canAct ? getActionableLootForSalvager(current, sel) : [];
      const lootPillHit =
        floatPt && actionableLoot.length > 0
          ? findHitActionableLoot(floatPt.x, floatPt.y, current, actionableLoot, 0.3)[0]?.id ?? null
          : null;
      const tileLootHit =
        !lootPillHit && pt ? current.loot?.find((item) => item.x === pt.x && item.y === pt.y)?.id ?? null : null;
      const nextLootId = lootPillHit ?? tileLootHit;
      hoveredLootIdRef.current = nextLootId;
      setHoveredLootId((prev) => (prev === nextLootId ? prev : nextLootId));

      const sealableEntries = canAct ? getSealableEntriesForSalvager(current, sel) : [];
      const entryPillHit =
        !lootPillHit && floatPt && sealableEntries.length > 0
          ? findHitActionableEntries(floatPt.x, floatPt.y, current, sealableEntries, 0.3)[0] ?? null
          : null;
      const tileEntryHit =
        !entryPillHit && !lootPillHit && pt ? getEntryPointAt(current, pt.x, pt.y) : null;
      const nextEntry = entryPillHit ?? tileEntryHit;
      const nextEntryKey = nextEntry ? `${nextEntry.x},${nextEntry.y}` : null;
      hoveredEntryKeyRef.current = nextEntryKey;
      setHoveredEntryKey((prev) => (prev === nextEntryKey ? prev : nextEntryKey));

      const doorHit =
        !lootPillHit && !entryPillHit && floatPt
          ? findHitDoors(floatPt.x, floatPt.y, current.doors, 0.32)[0]?.key ?? null
          : null;
      hoveredDoorKeyRef.current = doorHit;
      setHoveredDoorKey((prev) => (prev === doorHit ? prev : doorHit));
    } else {
      hoveredDoorKeyRef.current = null;
      hoveredLootIdRef.current = null;
      hoveredEntryKeyRef.current = null;
      setHoveredDoorKey(null);
      setHoveredLootId(null);
      setHoveredEntryKey(null);
    }
  };

  const handleMouseUp = () => {
    if (dragPanRef.current.moved) {
      suppressClickRef.current = true;
    }
    dragPanRef.current.active = false;
    dragPanRef.current.moved = false;
  };

  const handleMouseLeave = () => {
    dragPanRef.current.active = false;
    dragPanRef.current.moved = false;
    hoverTileRef.current = null;
    hoveredDoorKeyRef.current = null;
    hoveredLootIdRef.current = null;
    hoveredEntryKeyRef.current = null;
    syncMovePreview(updateHoverTile(movePreviewUiRef.current, null, movePreviewUiRef.current.inputMode));
    setHoveredEnemyId(null);
    setHoveredDoorKey(null);
    setHoveredLootId(null);
    setHoveredEntryKey(null);
  };

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const floatPt = getTileFloatFromPointer(e);
    if (!floatPt) return;
    const pt = { x: Math.floor(floatPt.x), y: Math.floor(floatPt.y) };
    const now = Date.now();
    const current = stateRef.current;
    const sel = getSelectedSalvager(current);

    // 1. Si le sélecteur de porte est ouvert, un clic/toucher sur une porte proposée l'actionne
    if (doorPickerChoices && doorPickerChoices.length > 0) {
      const hitInPicker = findHitActionableDoors(floatPt.x, floatPt.y, doorPickerChoices, 0.55);
      if (hitInPicker.length >= 1) {
        clickFeedbackRef.current = {
          x: pt.x,
          y: pt.y,
          accepted: true,
          start: now,
          expires: now + 380,
        };
        selectDoorFromPicker(hitInPicker[0].key);
        return;
      }
      const tileMatches = doorPickerChoices.filter((d) => actionableDoorTouchesTile(d, pt.x, pt.y));
      if (tileMatches.length === 1) {
        clickFeedbackRef.current = {
          x: pt.x,
          y: pt.y,
          accepted: true,
          start: now,
          expires: now + 380,
        };
        selectDoorFromPicker(tileMatches[0].key);
        return;
      }
      closeDoorPicker();
    }

    // 2. Hit-testing direct sur les pastilles (caisses de butin à portée, puis portes à portée)
    if (canSalvagerAct(current) && sel && !current.targetMode && !current.placement) {
      const actionableLoot = getActionableLootForSalvager(current, sel);
      if (actionableLoot.length > 0) {
        const lootHits = findHitActionableLoot(floatPt.x, floatPt.y, current, actionableLoot, 0.3);
        if (lootHits.length >= 1) {
          syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
          clickFeedbackRef.current = {
            x: lootHits[0].x,
            y: lootHits[0].y,
            accepted: true,
            start: now,
            expires: now + 380,
          };
          dispatch({ type: 'PICKUP_LOOT', lootId: lootHits[0].id });
          return;
        }
      }

      const sealableEntries = getSealableEntriesForSalvager(current, sel);
      if (sealableEntries.length > 0) {
        const entryHits = findHitActionableEntries(floatPt.x, floatPt.y, current, sealableEntries, 0.3);
        if (entryHits.length >= 1) {
          syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
          clickFeedbackRef.current = {
            x: entryHits[0].x,
            y: entryHits[0].y,
            accepted: true,
            start: now,
            expires: now + 380,
          };
          dispatch({ type: 'SEAL_SPAWN', entryPos: entryHits[0] });
          return;
        }
      }

      const actionableDoors = getActionableDoorsForSalvager(current, sel);
      if (actionableDoors.length > 0) {
        const edgeHits = findHitActionableDoors(floatPt.x, floatPt.y, actionableDoors, 0.35);
        if (edgeHits.length === 1) {
          syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
          clickFeedbackRef.current = {
            x: pt.x,
            y: pt.y,
            accepted: true,
            start: now,
            expires: now + 380,
          };
          dispatch({ type: 'TOGGLE_DOOR', doorKey: edgeHits[0].key });
          return;
        }
        if (edgeHits.length > 1) {
          const d0 = Math.hypot(floatPt.x - edgeHits[0].edgeCenter.x, floatPt.y - edgeHits[0].edgeCenter.y);
          const d1 = Math.hypot(floatPt.x - edgeHits[1].edgeCenter.x, floatPt.y - edgeHits[1].edgeCenter.y);
          syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
          clickFeedbackRef.current = {
            x: pt.x,
            y: pt.y,
            accepted: true,
            start: now,
            expires: now + 380,
          };
          if (d0 + 0.08 < d1) {
            dispatch({ type: 'TOGGLE_DOOR', doorKey: edgeHits[0].key });
          } else {
            openDoorPicker(edgeHits);
          }
          return;
        }
      }

      // 2a-bis. Clic direct sur un sas soudé ou un sas fermé à distance → tir sur porte si possible
      const allDoorHits = findHitDoors(floatPt.x, floatPt.y, current.doors, 0.32);
      if (allDoorHits.length >= 1) {
        const targetDoor = allDoorHits[0];
        if (!targetDoor.door.open && !targetDoor.door.destroyed) {
          const shootCheck = checkSalvagerAction(current, sel, 'SHOOT_DOOR', { doorKey: targetDoor.key });
          if (shootCheck.ok) {
            clickFeedbackRef.current = {
              x: pt.x,
              y: pt.y,
              accepted: true,
              start: now,
              expires: now + 380,
            };
            dispatch({ type: 'SHOOT_DOOR', doorKey: targetDoor.key });
            return;
          }
          if (targetDoor.door.welded) {
            clickFeedbackRef.current = {
              x: pt.x,
              y: pt.y,
              accepted: false,
              start: now,
              expires: now + 380,
            };
            notify(shootCheck.reason, 'warning');
            return;
          }
        }
      }
    }

    // 2b. Tap consultatif sur l'unité déjà sélectionnée -> ouvre la fiche de détail sans altérer l'état
    if (
      sel &&
      shouldOpenSelectedUnitDetail(current, pt.x, pt.y, {
        doorPickerOpen: Boolean(doorPickerChoices && doorPickerChoices.length > 0),
      })
    ) {
      clickFeedbackRef.current = {
        x: pt.x,
        y: pt.y,
        accepted: true,
        start: now,
        expires: now + 380,
      };
      openUnitDetail(sel.id);
      return;
    }

    // 3. Diagnostic et résolution par case (inclut le cas des portes ambiguës bordant la case)
    const intent = resolveClickIntent(current, pt.x, pt.y);
    const diag = explainCanvasClick(current, pt.x, pt.y);
    if (diag.doorChoices && diag.doorChoices.length > 1) {
      syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
      clickFeedbackRef.current = {
        x: pt.x,
        y: pt.y,
        accepted: true,
        start: now,
        expires: now + 380,
      };
      openDoorPicker(diag.doorChoices);
      return;
    }
    if (diag.doorChoices && diag.doorChoices.length === 1) {
      syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
      clickFeedbackRef.current = {
        x: pt.x,
        y: pt.y,
        accepted: true,
        start: now,
        expires: now + 380,
      };
      dispatch({ type: 'TOGGLE_DOOR', doorKey: diag.doorChoices[0].key });
      return;
    }

    // 3b. Prévisualisation et double validation des déplacements (pas de modale bloquante)
    const isDirectActionIntent =
      intent.kind === 'PLACE' ||
      intent.kind === 'CEM' ||
      intent.kind === 'TORCH' ||
      intent.kind === 'SELECT' ||
      intent.kind === 'MELEE' ||
      intent.kind === 'SHOOT' ||
      intent.kind === 'DOOR';

    if (
      !isDirectActionIntent &&
      canSalvagerAct(current) &&
      sel &&
      !current.targetMode &&
      !current.placement &&
      !current.spored.some((s) => s.alive && s.x === pt.x && s.y === pt.y) &&
      !current.blips.some((b) => b.alive && b.x === pt.x && b.y === pt.y)
    ) {
      const press = handleMoveTilePress(
        movePreviewUiRef.current,
        current,
        pt,
        movePreviewUiRef.current.inputMode,
      );
      syncMovePreview(press.nextUi);
      switch (press.outcome.kind) {
        case 'EXECUTE_ADJACENT':
          clickFeedbackRef.current = { x: pt.x, y: pt.y, accepted: true, start: now, expires: now + 380 };
          dispatch({ type: 'MOVE_SALVAGER', moveType: press.outcome.moveType });
          return;
        case 'CONFIRM_PATH':
          clickFeedbackRef.current = { x: pt.x, y: pt.y, accepted: true, start: now, expires: now + 380 };
          dispatch({ type: 'MOVE_TO_TILE', x: pt.x, y: pt.y });
          return;
        case 'PREVIEW_ARMED':
          clickFeedbackRef.current = { x: pt.x, y: pt.y, accepted: true, start: now, expires: now + 260 };
          return;
        case 'REJECTED':
          clickFeedbackRef.current = { x: pt.x, y: pt.y, accepted: false, start: now, expires: now + 380 };
          if (press.outcome.preview.reason) notify(press.outcome.preview.reason, 'warning');
          return;
        case 'NONE':
          break;
      }
    }

    syncMovePreview(clearArmedMoveTarget(movePreviewUiRef.current));
    clickFeedbackRef.current = {
      x: pt.x,
      y: pt.y,
      accepted: diag.accepted,
      start: now,
      expires: now + 380,
    };

    if (!diag.accepted) {
      const clickedEnemy = current.spored.find((s) => s.alive && s.x === pt.x && s.y === pt.y);
      if (clickedEnemy) {
        setTappedEnemyId((prev) => (prev === clickedEnemy.id ? null : clickedEnemy.id));
        if (diag.reason) notify(diag.reason, 'warning');
        return;
      }
      setTappedEnemyId(null);
      if (diag.reason) {
        notify(diag.reason, 'warning');
      }
    } else {
      setTappedEnemyId(null);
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
      <div
        ref={scrollRef}
        className="w-full h-full overflow-auto flex"
        style={{ touchAction: 'pan-x pan-y' }}
      >
        <canvas
          ref={canvasRef}
          id="gameCanvas"
          role="img"
          aria-label={`Carte ${state.mission.title}, tour ${state.turn}, phase ${
            state.phase === 'SPORED' ? 'la Verdure' : 'Ferrailleurs'
          }`}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          className={`m-auto shrink-0 box-content rounded-lg shadow-2xl border-2 border-[var(--board-perimeter)]/70 ${
            state.targetMode || state.placement
              ? 'cursor-crosshair'
              : zoomedIn
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-pointer'
          }`}
        />
      </div>

      {!state.mission.isTutorial &&
        state.mission.winType !== 'REACH_EXIT' &&
        getEffectiveExtractionZone(state).length > 0 && (
        <aside
          aria-label="Légende des zones de mission"
          className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-slate-950/85 border border-emerald-500/45 text-[11px] text-slate-200 shadow-lg backdrop-blur-sm"
        >
          {state.mission.winType === 'DEFEND' && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-200">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#172536] border border-sky-400 inline-block" />
              Zone à tenir ({state.holdTurns ?? 0}/{state.mission.winTarget})
            </span>
          )}
          {state.mission.isExtractionAtEntry === false && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0f1f26] border border-slate-400/70 inline-block" />
              Déploiement
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-200">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#0b2c2a] border border-emerald-400 inline-block" />
            Zone d&apos;extraction
          </span>
          {state.mission.winType === 'BOX_RETRIEVAL' && (
            <span className="inline-flex items-center gap-1.5 text-cyan-200">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 border border-cyan-100 inline-block" />
              Balise B-09
            </span>
          )}
        </aside>
      )}

      {hoveredEnemy && (
        <EnemyInfoCard
          spored={hoveredEnemy}
          isBoss={Boolean(state.bossId && hoveredEnemy.id === state.bossId)}
          onClose={tappedEnemyId === hoveredEnemy.id && !hoveredEnemyId ? () => setTappedEnemyId(null) : undefined}
        />
      )}

      {hoveredDoor && !hoveredEnemy && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-12 right-2 z-20 max-w-[260px] px-3 py-2 rounded-xl bg-slate-950/95 border border-slate-500/70 text-slate-100 shadow-2xl text-xs"
        >
          <div className="font-orbitron font-bold text-amber-300">
            {hoveredDoor.destroyed
              ? '💥 Sas détruit'
              : hoveredDoor.welded
                ? '🔩 Sas soudé'
                : hoveredDoor.open
                  ? '🚪 Sas ouvert'
                  : '🚪 Sas fermé'}
          </div>
          {!hoveredDoor.destroyed && (
            <div className="mt-1 text-[11px] text-slate-300 sh-tabular">
              Structure : {hoveredDoor.hp ?? RULES.door.baseHp}/{hoveredDoor.maxHp ?? RULES.door.baseHp} PV
              {hoveredDoor.welded && ' (renforcé)'}
            </div>
          )}
          <div className="mt-0.5 text-[11px] text-slate-400">
            {hoveredDoor.destroyed
              ? 'Passage ouvert et ligne de vue dégagée.'
              : hoveredDoor.welded
                ? 'Passage verrouillé · destructible par tir ou Bélier.'
                : hoveredDoor.open
                  ? 'Passage ouvert · soudable à 1 case (2 PA).'
                  : 'Bloque passage et vue · ouvrable, soudable ou destructible.'}
          </div>
        </div>
      )}

      {hoveredLoot && !hoveredEnemy && !hoveredDoor && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-12 right-2 z-20 max-w-[260px] px-3 py-2 rounded-xl bg-slate-950/95 border border-emerald-500/60 text-slate-100 shadow-2xl text-xs"
        >
          <div className="font-orbitron font-bold text-emerald-300">
            📦 {LOOT_CATALOG[hoveredLoot.kind].name}
          </div>
          <div className="mt-1 text-[11px] text-slate-300 sh-tabular">
            {RARITY_DEFS[getLootRarity(hoveredLoot)].label} · +{hoveredLoot.value} ¤
            {LOOT_CATALOG[hoveredLoot.kind].energyBoost > 0 &&
              ` · +${LOOT_CATALOG[hoveredLoot.kind].energyBoost} ÉN`}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Ramassage à portée ({RULES.salvagerCosts.pickupLoot} PA) via la pastille ou [L].
          </div>
        </div>
      )}

      {hoveredEntry && !hoveredEnemy && !hoveredDoor && !hoveredLoot && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute top-12 right-2 z-20 max-w-[260px] px-3 py-2 rounded-xl bg-slate-950/95 border ${
            isEntrySealed(state, hoveredEntry.x, hoveredEntry.y)
              ? 'border-sky-400/70'
              : 'border-lime-500/60'
          } text-slate-100 shadow-2xl text-xs`}
        >
          <div
            className={`font-orbitron font-bold ${
              isEntrySealed(state, hoveredEntry.x, hoveredEntry.y) ? 'text-sky-300' : 'text-lime-300'
            }`}
          >
            {isEntrySealed(state, hoveredEntry.x, hoveredEntry.y)
              ? '🔒 Brèche scellée'
              : "🕳 Brèche d'invasion"}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-300">
            {isEntrySealed(state, hoveredEntry.x, hoveredEntry.y)
              ? 'Obturée définitivement : aucun renfort ne peut plus en sortir.'
              : (() => {
                  const sel = getSelectedSalvager(state);
                  if (!sel) return 'Sélectionnez un Ferrailleur à proximité pour sceller.';
                  const chk = checkSalvagerAction(state, sel, 'SEAL_SPAWN', {
                    entryPos: hoveredEntry,
                  });
                  return chk.ok
                    ? `Scellable à portée (${RULES.salvagerCosts.sealSpawn} PA) via la pastille ou [K].`
                    : chk.reason ?? 'Brèche active : engendre des renforts ennemis.';
                })()}
          </div>
        </div>
      )}

      {/* Indicateur non bloquant du trajet prévisualisé (coût PA / confirmation / raison de refus) */}
      {movePreviewBanner && !hoveredEnemy && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 z-20 max-w-[92%] px-3 py-1.5 rounded-xl border text-xs font-semibold shadow-xl backdrop-blur-sm ${
            movePreviewBanner.preview.possible
              ? 'bg-emerald-950/92 border-emerald-400/80 text-emerald-100'
              : 'bg-red-950/92 border-red-400/80 text-red-100'
          }`}
        >
          {movePreviewBanner.preview.possible ? (
            <span>
              {movePreviewBanner.preview.isImmediateAdjacentStep
                ? `Déplacement : ${movePreviewBanner.preview.cost} PA`
                : movePreviewBanner.armed
                  ? `Trajet prêt (${movePreviewBanner.preview.cost} PA) — ${
                      movePreviewBanner.inputMode === 'touch'
                        ? 'touchez à nouveau pour confirmer'
                        : 'cliquez à nouveau ou Entrée pour confirmer'
                    }`
                  : `Trajet prévu : ${movePreviewBanner.preview.cost} PA — cliquez ou Entrée pour valider`}
              {(() => {
                const sel = getSelectedSalvager(state);
                const isAuto = Boolean(sel && isAutoMoveFireWeapon(getRangedWeapon(sel)));
                const autoLabel = formatMovePreviewAutoShotLabel(
                  movePreviewBanner.preview,
                  isAuto,
                );
                if (!autoLabel) return null;
                return (
                  <span
                    className={
                      movePreviewBanner.preview.autoShotCount > 0
                        ? 'text-amber-300'
                        : 'text-slate-300'
                    }
                  >
                    {autoLabel}
                  </span>
                );
              })()}
            </span>
          ) : (
            <span>
              ✕ {movePreviewBanner.preview.reason ?? 'Déplacement impossible.'}
            </span>
          )}
        </div>
      )}

      {/* Bouton rapide « Détails » quand le mode épuré est actif (permet d'afficher temporairement toutes les pastilles/portées) */}
      {autoCleanMode && (
        <button
          type="button"
          onClick={() => setDetailsPeek((v) => !v)}
          aria-pressed={detailsPeek}
          aria-label={
            detailsPeek
              ? 'Revenir au mode épuré (masquer les pastilles secondaires)'
              : 'Afficher les détails du plateau (initiales, coûts PA, portées Sporulés)'
          }
          data-tooltip={
            detailsPeek
              ? 'Revenir à la vue épurée du plateau'
              : 'Afficher temporairement les pastilles, coûts en PA et portées ennemies'
          }
          className={`absolute bottom-2.5 left-2.5 z-20 min-h-[44px] px-2.5 py-1 rounded-xl border shadow-xl backdrop-blur-sm font-orbitron text-[11px] font-bold cursor-pointer ${
            detailsPeek
              ? 'bg-amber-950/90 border-amber-400 text-amber-200'
              : 'bg-slate-900/90 border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-white'
          }`}
        >
          {detailsPeek ? '👁 Épuré' : '👁 Détails'}
        </button>
      )}

      {/* Contrôles de zoom/dézoom stables (les 3 boutons restent montés pour ne rien déplacer) */}
      <div
        role="group"
        aria-label="Zoom de la carte"
        className="absolute bottom-2.5 right-2.5 z-20 flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-[var(--border-strong)] shadow-xl backdrop-blur-sm"
      >
        <ActionButton
          variant="neutre"
          size="sm"
          ariaDisabled={!zoomedIn}
          onClick={() => {
            if (zoomedIn) applyZoom(activeZoomScale / ZOOM_STEP);
          }}
          aria-label="Dézoomer la carte"
          data-tooltip={zoomedIn ? 'Dézoomer la carte' : 'Niveau de zoom minimal atteint (vue globale)'}
          className="min-w-[44px] min-h-[44px] font-orbitron text-sm font-black px-0"
        >
          −
        </ActionButton>
        <ActionButton
          variant="neutre"
          size="sm"
          onClick={() =>
            applyZoom(
              Math.abs(activeZoomScale - defaultZoomScale) < 0.01 ? zoomBounds.min : defaultZoomScale,
            )
          }
          aria-label={`Zoom ${Math.round(activeZoomScale * 10) / 10}×`}
          data-tooltip={
            Math.abs(activeZoomScale - defaultZoomScale) < 0.01
              ? 'Afficher toute la carte (vue globale)'
              : 'Revenir au zoom tactique par défaut (~10 cases de large)'
          }
          className="min-w-[48px] min-h-[44px] px-2 font-orbitron text-[11px] font-bold text-[var(--amber-300)] sh-tabular"
        >
          {Math.round(activeZoomScale * 10) / 10}×
        </ActionButton>
        <ActionButton
          variant="neutre"
          size="sm"
          ariaDisabled={activeZoomScale >= zoomBounds.max - 0.001}
          onClick={() => {
            if (activeZoomScale < zoomBounds.max - 0.001) applyZoom(activeZoomScale * ZOOM_STEP);
          }}
          aria-label="Zoomer sur la carte"
          data-tooltip={
            activeZoomScale < zoomBounds.max - 0.001
              ? 'Zoomer sur la carte (ou pincer à deux doigts, Ctrl + molette)'
              : 'Niveau de zoom maximal atteint'
          }
          className="min-w-[44px] min-h-[44px] font-orbitron text-sm font-black px-0"
        >
          +
        </ActionButton>
      </div>

      {/* Bandeau persistant du mode ciblage Chalumeau Purgeur */}
      {state.targetMode === 'TORCH' && (state.phase === 'SALVAGERS' || state.reaction) && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-[4.25rem] left-1/2 -translate-x-1/2 max-w-[95%] flex items-center gap-2 px-3 py-1.5 rounded-xl bg-orange-950/55 backdrop-blur-md backdrop-saturate-150 border border-orange-400 text-orange-100 shadow-xl z-20"
        >
          <span className="text-xs sm:text-sm font-bold leading-tight">
            🔥 Ciblage Chalumeau Purgeur : touchez une case orange (toute sa section s&apos;embrase)
          </span>
          <ActionButton
            variant="neutre"
            size="md"
            onClick={() => dispatch({ type: 'FIRE_BUTTON' })}
            data-tooltip="Annuler le tir de Chalumeau Purgeur et revenir aux actions normales [Échap]"
            className="font-orbitron shrink-0"
          >
            Annuler
          </ActionButton>
        </div>
      )}

      <TacticalPrompts />

      <KillStreak />

      {/* Bannière de transition de tour (temporaire) */}
      {turnBanner &&
        state.targetMode !== 'TORCH' &&
        !hasTacticalPrompt(state) &&
        !(doorPickerChoices && doorPickerChoices.length > 0) && (
        <div
          key={turnBanner.id}
          role="status"
          aria-live="polite"
          className={`sh-turn-banner absolute top-2 left-1/2 -translate-x-1/2 max-w-[92%] px-4 py-2 rounded-xl border text-center shadow-2xl pointer-events-none z-20 ${
            turnBanner.tone === 'spored'
              ? 'bg-lime-950/95 border-lime-400 text-lime-100'
              : 'bg-amber-950/95 border-amber-400 text-amber-100'
          }`}
        >
          <div className="font-orbitron text-xs sm:text-sm font-black tracking-wider">
            {turnBanner.title}
          </div>
          <div className="text-xs text-slate-200 font-semibold">{turnBanner.subtitle}</div>
        </div>
      )}

      {/* Indicateur persistant pendant le tour IA (une fois la bannière passée) */}
      {state.phase === 'SPORED' && !turnBanner && !hasTacticalPrompt(state) && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-2 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-lime-950/95 border border-lime-400 text-lime-100 font-orbitron text-xs font-bold shadow-lg pointer-events-none z-20"
        >
          PHASE SPORULÉE…
        </div>
      )}

      {/* Partie en pause : sablier et IA suspendus */}
      {paused && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] z-30 pointer-events-auto"
        >
          <div className="px-6 py-4 rounded-xl bg-slate-900/95 border border-[var(--amber-400)] text-center shadow-2xl space-y-2.5">
            <div className="font-orbitron text-sm font-black tracking-widest text-[var(--amber-200)]">
              ⏸ PAUSE
            </div>
            <div className="text-xs text-slate-300 font-semibold">
              Chrono et phase Sporulée suspendus
            </div>
            <ActionButton
              variant="valider"
              size="md"
              onClick={togglePause}
              className="font-orbitron tracking-wider"
            >
              ▶ Reprendre [P]
            </ActionButton>
          </div>
        </div>
      )}

      {/* Bouton pour rouvrir le bilan après inspection du plateau final */}
      {canReopenEndModal && state.gameOver && (
        <ActionButton
          variant="neutre"
          size="md"
          onClick={reopenEndModal}
          data-tooltip="Réouvrir la fenêtre de bilan et statistiques de fin de mission"
          className="absolute top-2 right-2 font-orbitron z-20"
        >
          {state.gameOver.victory
            ? '🏆 Voir le bilan'
            : state.gameOver.outcome === 'FAILED_EXTRACTED'
              ? '🛡️ Voir le bilan'
              : '☠️ Voir le bilan'}
        </ActionButton>
      )}

      <Toasts />

      <UnitDetailSheet
        state={state}
        salvager={
          detailSalvagerId
            ? (state.salvagers.find((m) => m.id === detailSalvagerId && m.alive) ?? null)
            : null
        }
        onClose={closeUnitDetail}
      />
    </section>
  );
}
