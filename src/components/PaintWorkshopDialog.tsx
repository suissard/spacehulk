import { useEffect, useMemo, useState } from 'react';
import { SQUAD_TEMPLATES } from '../game/missions';
import { useGame } from '../hooks/useGame';
import {
  CHAPTER_PRESETS,
  createDefaultPalette,
  isValidHexColor,
  PAINT_SLOT_GROUPS,
  PAINT_SLOTS,
  type PaintPalette,
  type PaintSlot,
  type PaintSlotGroup,
} from '../paint/palette';
import {
  cloneSquadPaintConfig,
  createDefaultSquadPaintConfig,
  getDefaultTerminatorName,
  MAX_TERMINATOR_NAME_LENGTH,
  sanitizeTerminatorName,
  type SquadPaintConfig,
} from '../paint/storage';
import { recolorTerminatorSvg } from '../paint/svgRecolor';
import {
  buildSpriteUrl,
  getCachedTerminatorSvgSource,
  loadTerminatorSvgSource,
  SPRITE_FILES,
} from '../render/sprites';
import { ModalDialog } from './ModalDialog';

type FilterGroup = 'all' | PaintSlotGroup;

const PREVIEW_ROTATION_DEG = [180, -90, 0, 90] as const;
const PREVIEW_DIR_LABELS = ['Nord', 'Est', 'Sud', 'Ouest'] as const;

export function PaintWorkshopDialog() {
  const { showPaint, closePaint, paintConfig, applyPaintConfig } = useGame();

  const [draft, setDraft] = useState<SquadPaintConfig>(() => cloneSquadPaintConfig(paintConfig));
  const [activeCode, setActiveCode] = useState<string>(SQUAD_TEMPLATES[0].code);
  const [nameInput, setNameInput] = useState<string>(
    () => paintConfig.terminators[SQUAD_TEMPLATES[0].code]?.name ?? SQUAD_TEMPLATES[0].name,
  );
  const [hexDrafts, setHexDrafts] = useState<Partial<Record<PaintSlot, string>>>({});
  const [activeGroup, setActiveGroup] = useState<FilterGroup>('all');
  const [previewDir, setPreviewDir] = useState<0 | 1 | 2 | 3>(2);
  const [svgSource, setSvgSource] = useState<string | null>(() => getCachedTerminatorSvgSource());
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Synchroniser le brouillon à chaque ouverture de l'atelier
  useEffect(() => {
    if (!showPaint) return;
    const fresh = cloneSquadPaintConfig(paintConfig);
    setDraft(fresh);
    const firstCode = SQUAD_TEMPLATES[0].code;
    setActiveCode(firstCode);
    setNameInput(fresh.terminators[firstCode]?.name ?? SQUAD_TEMPLATES[0].name);
    setHexDrafts({});
    setActiveGroup('all');
    setPreviewDir(2);
  }, [showPaint, paintConfig]);

  // Charger le texte source SVG une seule fois (cache partagé avec sprites.ts)
  useEffect(() => {
    if (!showPaint || svgSource !== null) return;
    let cancelled = false;
    void loadTerminatorSvgSource().then((text) => {
      if (!cancelled && text) {
        setSvgSource(text);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showPaint, svgSource]);

  const activeTemplate = useMemo(
    () => SQUAD_TEMPLATES.find((t) => t.code === activeCode) ?? SQUAD_TEMPLATES[0],
    [activeCode],
  );

  const activeEntry = draft.terminators[activeCode] ?? {
    name: activeTemplate.name,
    palette: createDefaultPalette(),
  };

  // Générer l'aperçu SVG recoloré via Blob + ObjectURL et libérer l'URL au nettoyage
  useEffect(() => {
    if (!showPaint || !svgSource || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      setPreviewUrl(null);
      return;
    }
    const recolored = recolorTerminatorSvg(svgSource, activeEntry.palette);
    const blob = new Blob([recolored], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [showPaint, svgSource, activeEntry.palette]);

  const visibleSlots = useMemo(
    () =>
      activeGroup === 'all'
        ? PAINT_SLOTS
        : PAINT_SLOTS.filter((slot) => slot.group === activeGroup),
    [activeGroup],
  );

  const handleSelectTerminator = (code: string) => {
    // Valider le nom saisi pour le Terminator courant avant de basculer
    const committedName = sanitizeTerminatorName(nameInput, activeTemplate.name);
    setDraft((prev) => ({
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
        : (draft.terminators[code]?.name ?? getDefaultTerminatorName(code));
    setNameInput(nextName);
    setHexDrafts({});
  };

  const handleNameChange = (value: string) => {
    setNameInput(value);
    setDraft((prev) => ({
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

  const handleSlotColorChange = (slot: PaintSlot, color: string) => {
    if (!isValidHexColor(color)) return;
    const normalized = color.toLowerCase();
    setHexDrafts((prev) => {
      if (!(slot in prev)) return prev;
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    setDraft((prev) => ({
      ...prev,
      terminators: {
        ...prev.terminators,
        [activeCode]: {
          ...prev.terminators[activeCode],
          palette: {
            ...prev.terminators[activeCode].palette,
            [slot]: normalized,
          },
        },
      },
    }));
  };

  const handleHexTextChange = (slot: PaintSlot, raw: string) => {
    const trimmed = raw.trim();
    const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    setHexDrafts((prev) => ({ ...prev, [slot]: raw }));
    if (isValidHexColor(withHash)) {
      handleSlotColorChange(slot, withHash);
    }
  };

  const handleHexTextBlur = (slot: PaintSlot) => {
    setHexDrafts((prev) => {
      if (!(slot in prev)) return prev;
      const next = { ...prev };
      delete next[slot];
      return next;
    });
  };

  const handleApplyPreset = (presetPalette: Readonly<PaintPalette>) => {
    setHexDrafts({});
    setDraft((prev) => ({
      ...prev,
      terminators: {
        ...prev.terminators,
        [activeCode]: {
          ...prev.terminators[activeCode],
          palette: { ...presetPalette },
        },
      },
    }));
  };

  const handleApplyPaletteToSquad = () => {
    const currentPalette = { ...activeEntry.palette };
    setDraft((prev) => {
      const nextTerminators = { ...prev.terminators };
      for (const tpl of SQUAD_TEMPLATES) {
        nextTerminators[tpl.code] = {
          ...nextTerminators[tpl.code],
          palette: { ...currentPalette },
        };
      }
      return {
        ...prev,
        terminators: nextTerminators,
      };
    });
  };

  const handleResetCurrent = () => {
    const defaultName = activeTemplate.name;
    setNameInput(defaultName);
    setHexDrafts({});
    setDraft((prev) => ({
      ...prev,
      terminators: {
        ...prev.terminators,
        [activeCode]: {
          name: defaultName,
          palette: createDefaultPalette(),
        },
      },
    }));
  };

  const handleResetAll = () => {
    const reset = createDefaultSquadPaintConfig();
    setDraft(reset);
    setNameInput(reset.terminators[activeCode]?.name ?? activeTemplate.name);
    setHexDrafts({});
  };

  const handleApply = () => {
    const sanitized = cloneSquadPaintConfig({
      ...draft,
      terminators: {
        ...draft.terminators,
        [activeCode]: {
          ...draft.terminators[activeCode],
          name: sanitizeTerminatorName(nameInput, activeTemplate.name),
        },
      },
    });
    applyPaintConfig(sanitized);
    closePaint();
  };

  const fallbackSpriteUrl = buildSpriteUrl(SPRITE_FILES.terminator);
  const displayedPreviewSrc = previewUrl ?? fallbackSpriteUrl;

  return (
    <ModalDialog
      open={showPaint}
      onClose={closePaint}
      titleId="paint-dialog-title"
      descriptionId="paint-dialog-desc"
      maxWidthClass="max-w-2xl"
      borderClass="border-[var(--amber-500)]"
    >
      {/* En-tête */}
      <div className="p-3 sm:p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2
            id="paint-dialog-title"
            className="font-orbitron text-sm sm:text-base font-black text-[var(--text-primary)] tracking-wider truncate"
          >
            🎨 ATELIER DE PEINTURE
          </h2>
          <p id="paint-dialog-desc" className="text-xs text-[var(--amber-300)] font-semibold">
            Personnalisez l&apos;armure et le nom de chaque Terminator
          </p>
        </div>
        <button
          type="button"
          onClick={closePaint}
          aria-label="Annuler et fermer l'Atelier de peinture"
          className="hud-icon-btn text-sm font-bold shrink-0"
        >
          ✕
        </button>
      </div>

      {/* Contenu défilable */}
      <div className="p-3 sm:p-4 overflow-y-auto flex-1 min-h-0 space-y-3">
        {/* Sélecteur des 5 Terminators */}
        <div
          role="tablist"
          aria-label="Choisir un Terminator à personnaliser"
          className="grid grid-cols-5 gap-1.5"
        >
          {SQUAD_TEMPLATES.map((tpl) => {
            const entry = draft.terminators[tpl.code];
            const isSelected = tpl.code === activeCode;
            const troncColor = entry?.palette.tronc ?? '#b91212';
            const trimColor = entry?.palette.bordureEpauliereGauche ?? '#eab308';
            const labelName = sanitizeTerminatorName(entry?.name, tpl.name);

            return (
              <button
                key={tpl.code}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`${labelName} (${tpl.code})`}
                onClick={() => handleSelectTerminator(tpl.code)}
                className={`min-h-[48px] px-1.5 py-1.5 rounded-lg border flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  isSelected
                    ? 'bg-red-950/90 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-md font-orbitron text-[11px] font-bold text-white flex items-center justify-center border-2 shadow-xs"
                  style={{
                    backgroundColor: troncColor,
                    borderColor: trimColor,
                  }}
                >
                  {tpl.code}
                </span>
                <span className="text-[11px] font-semibold text-[var(--text-primary)] w-full text-center truncate leading-tight">
                  {labelName.replace(/^(Frère|Sgt\.)\s+/i, '')}
                </span>
              </button>
            );
          })}
        </div>

        {/* Aperçu live du sprite recoloré + Champ nom */}
        <div className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] flex flex-col sm:flex-row items-center gap-3">
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-xl bg-[radial-gradient(circle_at_center,#1e293b_0%,#05080f_82%)] border border-[var(--border-strong)] flex items-center justify-center overflow-hidden">
              <img
                src={displayedPreviewSrc}
                alt={`Aperçu de ${sanitizeTerminatorName(nameInput, activeTemplate.name)} orienté vers le ${PREVIEW_DIR_LABELS[previewDir]}`}
                className="w-24 h-24 sm:w-28 sm:h-28 object-contain select-none"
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
              className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              ↻ {PREVIEW_DIR_LABELS[previewDir]}
            </button>
          </div>

          <div className="w-full flex-1 min-w-0 space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="paint-terminator-name"
                  className="text-xs font-orbitron font-bold text-[var(--amber-300)] tracking-wide"
                >
                  NOM DU TERMINATOR ({activeTemplate.code})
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
                placeholder={activeTemplate.name}
                onChange={(e) => handleNameChange(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-slate-900 border border-[var(--border-strong)] font-orbitron text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <p className="text-xs text-[var(--text-muted)]">
                {activeTemplate.role === 'SERGEANT'
                  ? 'Sergent (+1 CàC)'
                  : activeTemplate.isFlamer
                    ? 'Spécialiste Lance-Flammes'
                    : 'Terminator Tactique'}{' '}
                · {activeTemplate.weapon}
              </p>
            </div>

            {/* Préréglages de Chapitre */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-orbitron font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                Préréglages de Chapitre
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Préréglages de Chapitre">
                {CHAPTER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset.palette)}
                    className="min-h-[44px] px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-[var(--border-default)] hover:border-[var(--border-strong)] flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition"
                  >
                    <span
                      aria-hidden="true"
                      className="w-3.5 h-3.5 rounded-full border-2 shrink-0"
                      style={{
                        backgroundColor: preset.swatch,
                        borderColor: preset.accent,
                      }}
                    />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Filtres par partie d'armure */}
        <div
          role="group"
          aria-label="Filtrer les emplacements de peinture"
          className="flex flex-wrap gap-1.5"
        >
          <button
            type="button"
            aria-pressed={activeGroup === 'all'}
            onClick={() => setActiveGroup('all')}
            className={`min-h-[44px] px-3 rounded-lg border text-xs font-orbitron font-bold cursor-pointer transition ${
              activeGroup === 'all'
                ? 'bg-red-900/90 border-[var(--amber-400)] text-white'
                : 'bg-slate-800/80 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            Tout ({PAINT_SLOTS.length})
          </button>
          {PAINT_SLOT_GROUPS.map((grp) => (
            <button
              key={grp.id}
              type="button"
              aria-pressed={activeGroup === grp.id}
              onClick={() => setActiveGroup(grp.id)}
              className={`min-h-[44px] px-3 rounded-lg border text-xs font-orbitron font-bold cursor-pointer transition ${
                activeGroup === grp.id
                  ? 'bg-red-900/90 border-[var(--amber-400)] text-white'
                  : 'bg-slate-800/80 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {grp.label}
            </button>
          ))}
        </div>

        {/* Emplacements de couleur (input type=color + code hex) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {visibleSlots.map((def) => {
            const currentHex = activeEntry.palette[def.slot] ?? def.defaultColor;
            const displayedHex = hexDrafts[def.slot] ?? currentHex.toUpperCase();
            const colorInputId = `paint-color-${def.slot}`;

            return (
              <div
                key={def.slot}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-[var(--border-subtle)]"
              >
                <label
                  htmlFor={colorInputId}
                  className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] leading-tight min-w-0 truncate cursor-pointer"
                >
                  {def.label}
                </label>

                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="text"
                    inputMode="text"
                    aria-label={`Code hexadécimal pour ${def.label}`}
                    maxLength={7}
                    value={displayedHex}
                    onChange={(e) => handleHexTextChange(def.slot, e.target.value)}
                    onBlur={() => handleHexTextBlur(def.slot)}
                    className="w-[78px] min-h-[44px] px-2 rounded-md bg-slate-950 border border-[var(--border-default)] font-mono text-xs font-bold text-[var(--text-secondary)] text-center uppercase"
                  />
                  <input
                    id={colorInputId}
                    type="color"
                    aria-label={`Choisir la couleur : ${def.label}`}
                    value={currentHex}
                    onChange={(e) => handleSlotColorChange(def.slot, e.target.value)}
                    className="w-11 h-11 p-0.5 rounded-md bg-slate-950 border border-[var(--border-strong)] cursor-pointer shrink-0"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Actions secondaires (propagation escouade & réinitialisations) */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleApplyPaletteToSquad}
            className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
          >
            Copier la palette aux 5 Marines
          </button>
          <button
            type="button"
            onClick={handleResetCurrent}
            className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--amber-200)] cursor-pointer"
          >
            Réinitialiser {activeTemplate.code}
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            className="min-h-[44px] px-3 rounded-lg bg-red-950/70 hover:bg-red-900/70 border border-red-700/70 text-xs font-semibold text-red-200 cursor-pointer"
          >
            Tout réinitialiser
          </button>
        </div>
      </div>

      {/* Pied de page fixe : Annuler / Appliquer */}
      <div className="p-3 sm:p-4 bg-slate-950/90 border-t border-[var(--border-default)] grid grid-cols-2 gap-2 shrink-0">
        <button
          type="button"
          onClick={closePaint}
          className="min-h-[46px] py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] font-orbitron text-xs sm:text-sm font-bold text-[var(--text-secondary)] cursor-pointer"
        >
          ANNULER
        </button>
        <button
          type="button"
          onClick={handleApply}
          className="min-h-[46px] py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 border border-amber-300/80 font-orbitron text-xs sm:text-sm font-bold text-slate-950 tracking-wider shadow-lg cursor-pointer"
        >
          ✓ APPLIQUER
        </button>
      </div>
    </ModalDialog>
  );
}
