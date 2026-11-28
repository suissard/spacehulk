import { useEffect, useMemo, useState } from 'react';
import { SQUAD_SLOTS } from '../game/missions';
import {
  LOADOUT_CATALOG,
  LOADOUT_ORDER,
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  getEffectiveLoadoutMap,
  getMissionSquadConstraints,
  validateSquadLoadout,
} from '../game/squad';
import type { LoadoutId } from '../game/types';
import { useGame } from '../hooks/useGame';
import { CHAPTER_PRESETS, createDefaultPalette, hashPalette, type PaintPalette } from '../paint/palette';
import {
  cloneSquadPaintConfig,
  createDefaultSquadPaintConfig,
  getDefaultTerminatorName,
  MAX_TERMINATOR_NAME_LENGTH,
  sanitizeTerminatorName,
  type SquadPaintConfig,
} from '../paint/storage';
import { composeTerminatorSvg } from '../paint/terminatorSvg';
import { buildSpriteUrl, SPRITE_FILES } from '../render/sprites';
import { ModalDialog } from './ModalDialog';

const PREVIEW_ROTATION_DEG = [180, -90, 0, 90] as const;
const PREVIEW_DIR_LABELS = ['Nord', 'Est', 'Sud', 'Ouest'] as const;

export function PaintWorkshopDialog() {
  const {
    state,
    showPaint,
    closePaint,
    paintConfig,
    squadLoadouts,
    squadEditorMission,
    applySquadEditorConfig,
  } = useGame();

  const [paintDraft, setPaintDraft] = useState<SquadPaintConfig>(() =>
    cloneSquadPaintConfig(paintConfig),
  );
  const [loadoutDraft, setLoadoutDraft] = useState<Record<string, LoadoutId>>(() =>
    getEffectiveLoadoutMap(squadEditorMission, squadLoadouts),
  );
  const [isCustomLoadout, setIsCustomLoadout] = useState<boolean>(() => squadLoadouts !== null);
  const [activeCode, setActiveCode] = useState<string>(SQUAD_SLOTS[0].code);
  const [nameInput, setNameInput] = useState<string>(
    () => paintConfig.terminators[SQUAD_SLOTS[0].code]?.name ?? SQUAD_SLOTS[0].name,
  );
  const [showChapterOptions, setShowChapterOptions] = useState(false);
  const [previewDir, setPreviewDir] = useState<0 | 1 | 2 | 3>(2);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Synchroniser le brouillon à chaque ouverture de l'éditeur
  useEffect(() => {
    if (!showPaint) return;
    const freshPaint = cloneSquadPaintConfig(paintConfig);
    setPaintDraft(freshPaint);
    setLoadoutDraft(getEffectiveLoadoutMap(squadEditorMission, squadLoadouts));
    setIsCustomLoadout(squadLoadouts !== null);
    const firstSlot = SQUAD_SLOTS[0];
    setActiveCode(firstSlot.code);
    setNameInput(freshPaint.terminators[firstSlot.code]?.name ?? firstSlot.name);
    setShowChapterOptions(false);
    setPreviewDir(2);
  }, [showPaint, paintConfig, squadLoadouts, squadEditorMission]);

  const activeSlot = useMemo(
    () => SQUAD_SLOTS.find((t) => t.code === activeCode) ?? SQUAD_SLOTS[0],
    [activeCode],
  );

  const activeEntry = paintDraft.terminators[activeCode] ?? {
    name: activeSlot.name,
    palette: createDefaultPalette(),
  };

  const activeLoadoutId: LoadoutId = loadoutDraft[activeCode] ?? 'STORM_BOLTER';
  const activeMeta = LOADOUT_CATALOG[activeLoadoutId];
  const activePaletteHash = useMemo(() => hashPalette(activeEntry.palette), [activeEntry.palette]);
  const activeChapter = useMemo(
    () => CHAPTER_PRESETS.find((p) => hashPalette(p.palette) === activePaletteHash) ?? null,
    [activePaletteHash],
  );

  const constraints = useMemo(
    () => getMissionSquadConstraints(squadEditorMission),
    [squadEditorMission],
  );

  const validation = useMemo(
    () => validateSquadLoadout(loadoutDraft, squadEditorMission),
    [loadoutDraft, squadEditorMission],
  );

  const mandatoryIds = useMemo(
    () => new Set(constraints.requirements.filter((r) => r.mandatory).map((r) => r.loadoutId)),
    [constraints],
  );

  // Générer l'aperçu SVG assemblé (équipement + rôle + chapitre) via Blob + ObjectURL
  useEffect(() => {
    if (!showPaint || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      setPreviewUrl(null);
      return;
    }
    const composed = composeTerminatorSvg(activeLoadoutId, activeEntry.palette);
    const blob = new Blob([composed], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [showPaint, activeLoadoutId, activeEntry.palette]);

  const handleSelectTerminator = (code: string) => {
    const committedName = sanitizeTerminatorName(nameInput, activeSlot.name);
    setPaintDraft((prev) => ({
      ...prev,
      terminators: {
        ...prev.terminators,
        [activeCode]: {
          ...prev.terminators[activeCode],
          name: committedName,
        },
      },
    }));
    setActiveCode(code);
    const nextName =
      code === activeCode
        ? committedName
        : (paintDraft.terminators[code]?.name ?? getDefaultTerminatorName(code));
    setNameInput(nextName);
  };

  const handleNameChange = (value: string) => {
    setNameInput(value);
    setPaintDraft((prev) => ({
      ...prev,
      terminators: {
        ...prev.terminators,
        [activeCode]: {
          ...prev.terminators[activeCode],
          name: value,
        },
      },
    }));
  };

  const handleSelectLoadout = (id: LoadoutId) => {
    setLoadoutDraft((prev) => ({ ...prev, [activeCode]: id }));
    setIsCustomLoadout(true);
  };

  const handleRandomSquad = () => {
    setLoadoutDraft(generateRandomSquadLoadout(squadEditorMission));
    setIsCustomLoadout(true);
  };

  const handleResetDefaultLoadouts = () => {
    setLoadoutDraft(getEffectiveLoadoutMap(squadEditorMission, null));
    setIsCustomLoadout(false);
  };

  const handleEnforceMandatory = () => {
    setLoadoutDraft((prev) => enforceMissionSquadRequirements(prev, squadEditorMission));
    setIsCustomLoadout(true);
  };

  const handleApplyChapterToCurrent = (palette: Readonly<PaintPalette>) => {
    setPaintDraft((prev) => ({
      ...prev,
      terminators: {
        ...prev.terminators,
        [activeCode]: {
          ...prev.terminators[activeCode],
          palette: { ...palette },
        },
      },
    }));
  };

  const handleApplyPaletteToSquad = () => {
    const sourcePalette = { ...activeEntry.palette };
    setPaintDraft((prev) => {
      const nextTerminators = { ...prev.terminators };
      for (const tpl of SQUAD_SLOTS) {
        nextTerminators[tpl.code] = {
          ...nextTerminators[tpl.code],
          palette: { ...sourcePalette },
        };
      }
      return { ...prev, terminators: nextTerminators };
    });
  };

  const handleResetCurrentPaint = () => {
    const defName = getDefaultTerminatorName(activeCode);
    setNameInput(defName);
    setPaintDraft((prev) => ({
      ...prev,
      terminators: {
        ...prev.terminators,
        [activeCode]: {
          name: defName,
          palette: createDefaultPalette(),
        },
      },
    }));
  };

  const handleResetAll = () => {
    const reset = createDefaultSquadPaintConfig();
    setPaintDraft(reset);
    setNameInput(reset.terminators[activeCode]?.name ?? activeSlot.name);
    handleResetDefaultLoadouts();
  };

  const handleApply = () => {
    if (!validation.valid) return;
    const sanitizedPaint = cloneSquadPaintConfig({
      ...paintDraft,
      terminators: {
        ...paintDraft.terminators,
        [activeCode]: {
          ...paintDraft.terminators[activeCode],
          name: sanitizeTerminatorName(nameInput, activeSlot.name),
        },
      },
    });
    applySquadEditorConfig(sanitizedPaint, isCustomLoadout ? { ...loadoutDraft } : null);
    closePaint();
  };

  const fallbackSpriteUrl = buildSpriteUrl(SPRITE_FILES.terminator);
  const displayedPreviewSrc = previewUrl ?? fallbackSpriteUrl;
  const inActivePlay = state.started && state.phase !== 'GAMEOVER';

  return (
    <ModalDialog
      open={showPaint}
      onClose={closePaint}
      titleId="paint-dialog-title"
      descriptionId="paint-dialog-desc"
      maxWidthClass="max-w-3xl"
      borderClass="border-[var(--amber-500)]"
    >
      {/* En-tête */}
      <div className="p-3 sm:p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2
            id="paint-dialog-title"
            className="font-orbitron text-sm sm:text-base font-black text-[var(--text-primary)] tracking-wider truncate"
          >
            ⚔️ ÉDITEUR D&apos;ESCOUADE
          </h2>
          <p id="paint-dialog-desc" className="text-xs text-[var(--amber-300)] font-semibold">
            Choisissez l&apos;armement, le rôle, le nom et le Chapitre de vos Terminators
          </p>
        </div>
        <button
          type="button"
          onClick={closePaint}
          aria-label="Annuler et fermer l'Éditeur d'escouade"
          data-tooltip="Fermer l'éditeur sans enregistrer"
          className="hud-icon-btn text-sm font-bold shrink-0"
        >
          ✕
        </button>
      </div>

      {/* Contenu défilable */}
      <div className="p-3 sm:p-4 overflow-y-auto flex-1 min-h-0 space-y-3">
        {/* Bandeau mission ciblée + composition aléatoire */}
        <div className="p-2.5 rounded-xl bg-slate-950/90 border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-orbitron text-[11px] font-bold px-2 py-0.5 rounded bg-red-950/90 border border-red-700/70 text-red-100">
                {squadEditorMission.code} · {squadEditorMission.title}
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-800 border border-[var(--border-default)] text-[var(--text-secondary)]">
                {isCustomLoadout ? 'Dotation personnalisée' : 'Dotation de mission'}
              </span>
            </div>
            {constraints.notes.length > 0 ? (
              <p className="text-xs text-amber-200/95 leading-snug">
                ⚠ {constraints.notes.join(' · ')}
              </p>
            ) : (
              <p className="text-xs text-[var(--text-muted)] leading-snug">
                Aucun équipement obligatoire imposé ; un Sergent est garanti en composition aléatoire.
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleRandomSquad}
              data-tooltip="Tirer une composition aléatoire pour les 5 Terminators tout en respectant les rôles et armes imposés par la mission"
              className="min-h-[42px] px-3 rounded-lg bg-gradient-to-r from-indigo-700 to-purple-800 hover:from-indigo-600 hover:to-purple-700 border border-indigo-300/70 text-xs font-orbitron font-bold text-white cursor-pointer transition shadow"
            >
              🎲 Aléatoire
            </button>
            <button
              type="button"
              onClick={handleResetDefaultLoadouts}
              data-tooltip={`Rétablir l'armement prévu par défaut pour ${squadEditorMission.code}`}
              className="min-h-[42px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer transition"
            >
              ↺ Défaut
            </button>
          </div>
        </div>

        {/* Alerte si composition invalide pour une mission contrainte */}
        {!validation.valid && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-red-950/90 border border-red-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <div className="text-xs text-red-100 font-semibold leading-snug">
              🚫 Composition invalide pour {squadEditorMission.code} :{' '}
              {validation.warnings.join(' · ')}
            </div>
            <button
              type="button"
              onClick={handleEnforceMandatory}
              data-tooltip="Ajouter automatiquement l'équipement requis pour cette mission"
              className="min-h-[38px] px-3 rounded-lg bg-red-700 hover:bg-red-600 border border-red-300 text-xs font-orbitron font-bold text-white shrink-0 cursor-pointer"
            >
              Corriger automatiquement
            </button>
          </div>
        )}

        {inActivePlay && (
          <div className="px-3 py-2 rounded-lg bg-sky-950/60 border border-sky-700/60 text-xs text-sky-200">
            ℹ Partie en cours : les <strong>noms et couleurs de Chapitre</strong> s&apos;appliquent
            tout de suite ; la nouvelle <strong>composition d&apos;armes</strong> s&apos;appliquera
            à votre prochain déploiement.
          </div>
        )}

        {/* Sélecteur des 5 Terminators */}
        <div
          role="tablist"
          aria-label="Choisir un Terminator à configurer"
          className="grid grid-cols-5 gap-1.5"
        >
          {SQUAD_SLOTS.map((slot) => {
            const entry = paintDraft.terminators[slot.code];
            const isSelected = slot.code === activeCode;
            const troncColor = entry?.palette.tronc ?? '#b91212';
            const trimColor = entry?.palette.bordureEpauliereGauche ?? '#eab308';
            const labelName = sanitizeTerminatorName(entry?.name, slot.name);
            const assignedId = loadoutDraft[slot.code] ?? 'STORM_BOLTER';
            const meta = LOADOUT_CATALOG[assignedId];
            const isReq = mandatoryIds.has(assignedId);

            return (
              <button
                key={slot.code}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`${labelName} (${slot.code}), ${meta.roleLabel}`}
                data-tooltip={`Configurer ${labelName} — ${meta.roleLabel} (${meta.weaponLabel})`}
                onClick={() => handleSelectTerminator(slot.code)}
                className={`min-h-[58px] px-1.5 py-1.5 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                  isSelected
                    ? 'bg-red-950/90 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1">
                  <span
                    aria-hidden="true"
                    className="w-5 h-5 rounded-md font-orbitron text-[10px] font-bold text-slate-950 flex items-center justify-center border-2 shadow-xs"
                    style={{
                      backgroundColor: troncColor,
                      borderColor: trimColor,
                      color:
                        troncColor === '#e5dcc5' ||
                        troncColor === '#eab308' ||
                        troncColor === '#94a3b8'
                          ? '#0f172a'
                          : '#ffffff',
                    }}
                  >
                    {slot.code}
                  </span>
                  <span aria-hidden="true" className="text-sm leading-none">
                    {meta.icon}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[var(--text-primary)] w-full text-center truncate leading-tight">
                  {labelName.replace(/^(Frère|Sgt\.)\s+/i, '')}
                </span>
                <span
                  className={`text-[10px] w-full text-center truncate leading-tight ${
                    isReq ? 'text-orange-300 font-bold' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {meta.shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Fiche du Terminator sélectionné : aperçu dynamique armement + Chapitre */}
        <div className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] flex flex-col sm:flex-row items-center gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl bg-[radial-gradient(circle_at_center,#1e293b_0%,#05080f_82%)] border border-[var(--border-strong)] flex items-center justify-center overflow-hidden">
              <img
                src={displayedPreviewSrc}
                alt={`Aperçu de ${sanitizeTerminatorName(nameInput, activeSlot.name)} équipé de ${activeMeta.weaponLabel} orienté vers le ${PREVIEW_DIR_LABELS[previewDir]}`}
                className="w-20 h-20 sm:w-24 sm:h-24 object-contain select-none"
                style={{
                  transform: `rotate(${PREVIEW_ROTATION_DEG[previewDir]}deg)`,
                }}
                draggable={false}
              />
            </div>
            <button
              type="button"
              onClick={() => setPreviewDir((d) => (((d + 1) % 4) as 0 | 1 | 2 | 3))}
              aria-label={`Pivoter l'aperçu (actuellement orienté ${PREVIEW_DIR_LABELS[previewDir]})`}
              data-tooltip="Faire pivoter l'aperçu du Terminator"
              className="min-h-[40px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              ↻ {PREVIEW_DIR_LABELS[previewDir]}
            </button>
          </div>

          <div className="w-full flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="paint-terminator-name"
                className="text-xs font-orbitron font-bold text-[var(--amber-300)] tracking-wide"
              >
                NOM DU TERMINATOR ({activeSlot.code})
              </label>
              <span className="text-[11px] text-[var(--text-muted)] font-mono">
                {nameInput.length}/{MAX_TERMINATOR_NAME_LENGTH}
              </span>
            </div>
            <input
              id="paint-terminator-name"
              type="text"
              maxLength={MAX_TERMINATOR_NAME_LENGTH}
              value={nameInput}
              placeholder={activeSlot.name}
              onChange={(e) => handleNameChange(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-lg bg-slate-900 border border-[var(--border-strong)] font-orbitron text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <div className="flex items-center gap-1.5 flex-wrap text-xs">
              <span
                className={`px-2 py-0.5 rounded bg-slate-900 border font-bold ${activeMeta.accentClass}`}
              >
                {activeMeta.icon} {activeMeta.roleLabel}
              </span>
              <span className="text-[var(--text-secondary)] font-semibold">
                {activeMeta.weaponLabel}
              </span>
              {activeChapter && (
                <span className="px-2 py-0.5 rounded bg-slate-800/90 border border-[var(--border-default)] text-[11px] text-[var(--text-secondary)]">
                  {activeChapter.name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Sélecteur d'Armement / Rôle */}
        <section aria-label="Choix du rôle et de l'armement" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-orbitron font-bold text-[var(--text-secondary)] uppercase tracking-wider">
              Armement &amp; Rôle de {sanitizeTerminatorName(nameInput, activeSlot.name)}
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              L&apos;aperçu et le pion du plateau reflètent cet équipement
            </span>
          </div>

          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
            role="radiogroup"
            aria-label="Rôles et armements"
          >
            {LOADOUT_ORDER.map((id) => {
              const meta = LOADOUT_CATALOG[id];
              const selected = id === activeLoadoutId;
              const isMandatory = mandatoryIds.has(id);

              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-tooltip={`${meta.roleLabel} (${meta.weaponLabel}) — ${meta.mechanicSummary}`}
                  onClick={() => handleSelectLoadout(id)}
                  className={`min-h-[54px] p-2 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between gap-1 ${
                    selected
                      ? 'bg-red-950/90 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                      : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-orbitron text-[11px] font-bold text-[var(--text-primary)] truncate">
                      {meta.icon} {meta.roleLabel}
                    </span>
                    {isMandatory && (
                      <span className="px-1 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[9px] font-bold text-orange-200 uppercase shrink-0">
                        Requis
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] leading-tight line-clamp-2">
                    {meta.weaponLabel}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Descriptif détaillé des mécaniques et avantages du rôle sélectionné */}
          <div className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[var(--border-subtle)] pb-2">
              <div className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                {activeMeta.icon} {activeMeta.roleLabel} — {activeMeta.weaponLabel}
              </div>
              {mandatoryIds.has(activeMeta.id) && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-orange-950 border border-orange-500/70 text-orange-200 font-semibold">
                  Arme requise par la mission
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <div className="font-orbitron text-[11px] font-bold text-cyan-300 uppercase tracking-wide">
                  ⚙ Mécaniques
                </div>
                <ul className="space-y-1 text-[var(--text-secondary)] leading-snug list-disc pl-4">
                  {activeMeta.mechanics.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1">
                <div className="font-orbitron text-[11px] font-bold text-emerald-300 uppercase tracking-wide">
                  ✦ Avantages tactiques
                </div>
                <ul className="space-y-1 text-[var(--text-secondary)] leading-snug list-disc pl-4">
                  {activeMeta.advantages.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Option dépliable : Chapitres Space Marine */}
        <section
          aria-label="Choix du Chapitre Space Marine (optionnel)"
          className="rounded-xl bg-slate-900/75 border border-[var(--border-default)] overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={showChapterOptions}
            aria-controls="squad-chapter-options-panel"
            data-tooltip="Déplier ou replier la sélection des couleurs de Chapitre Space Marine (Deathwing, Ultramarines, Space Wolves...)"
            onClick={() => setShowChapterOptions((open) => !open)}
            className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left bg-slate-900 hover:bg-slate-800/90 cursor-pointer transition"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span aria-hidden="true" className="text-base leading-none">
                🎨
              </span>
              <span className="font-orbitron text-xs font-bold text-[var(--amber-300)] tracking-wide">
                CHAPITRE SPACE MARINE (OPTIONNEL)
              </span>
              <span className="text-[11px] text-[var(--text-muted)] hidden sm:inline">
                {activeChapter ? `${activeChapter.name} · ` : ''}
                {CHAPTER_PRESETS.length} Chapitres disponibles
              </span>
            </div>
            <span className="text-xs font-bold text-[var(--text-secondary)] shrink-0">
              {showChapterOptions ? '▾ Masquer' : '▸ Choisir Chapitre'}
            </span>
          </button>

          {showChapterOptions && (
            <div
              id="squad-chapter-options-panel"
              className="p-3 border-t border-[var(--border-subtle)] space-y-3"
            >
              <div
                className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
                role="radiogroup"
                aria-label="Chapitres Space Marine"
              >
                {CHAPTER_PRESETS.map((preset) => {
                  const isCurrent = activeChapter?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={isCurrent}
                      data-tooltip={`Peindre ${sanitizeTerminatorName(nameInput, activeSlot.name)} aux couleurs ${preset.name} (${preset.subtitle})`}
                      onClick={() => handleApplyChapterToCurrent(preset.palette)}
                      className={`min-h-[46px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                        isCurrent
                          ? 'bg-red-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                          : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-5 h-5 rounded-full border-2 shrink-0 shadow-xs"
                          style={{
                            backgroundColor: preset.swatch,
                            borderColor: preset.accent,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {preset.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            {preset.subtitle}
                          </div>
                        </div>
                      </div>
                      {isCurrent && (
                        <span className="text-xs font-bold text-[var(--amber-300)] shrink-0">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-tooltip="Appliquer le Chapitre du Terminator sélectionné aux 5 Terminators de l'escouade"
                  onClick={handleApplyPaletteToSquad}
                  className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  Appliquer ce Chapitre aux 5 Marines
                </button>
                <button
                  type="button"
                  data-tooltip={`Rétablir Blood Angels et le nom d'origine de ${activeSlot.code}`}
                  onClick={handleResetCurrentPaint}
                  className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--amber-200)] cursor-pointer"
                >
                  Rétablir {activeSlot.code}
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <button
            type="button"
            data-tooltip="Rétablir les rôles d'origine, les couleurs Blood Angels et les noms de toute l'escouade"
            onClick={handleResetAll}
            className="min-h-[40px] px-3 rounded-lg bg-red-950/70 hover:bg-red-900/70 border border-red-700/70 text-xs font-semibold text-red-200 cursor-pointer"
          >
            Tout réinitialiser (armes, noms &amp; Chapitre)
          </button>
        </div>
      </div>

      {/* Pied de page fixe : Annuler / Appliquer */}
      <div className="p-3 sm:p-4 bg-slate-950/90 border-t border-[var(--border-default)] grid grid-cols-2 gap-2 shrink-0">
        <button
          type="button"
          data-tooltip="Fermer l'éditeur sans enregistrer les modifications"
          onClick={closePaint}
          className="min-h-[46px] py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] font-orbitron text-xs sm:text-sm font-bold text-[var(--text-secondary)] cursor-pointer"
        >
          ANNULER
        </button>
        <button
          type="button"
          disabled={!validation.valid}
          data-tooltip={
            validation.valid
              ? "Enregistrer la composition, les noms et le Chapitre de votre escouade"
              : "Ajoutez l'équipement obligatoire indiqué ci-dessus pour valider cette composition"
          }
          onClick={handleApply}
          className="min-h-[46px] py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 disabled:opacity-45 disabled:cursor-not-allowed border border-amber-300/80 font-orbitron text-xs sm:text-sm font-bold text-slate-950 tracking-wider shadow-lg cursor-pointer"
        >
          ✓ APPLIQUER L&apos;ESCOUADE
        </button>
      </div>
    </ModalDialog>
  );
}
