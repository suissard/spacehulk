import { useEffect, useMemo, useState } from 'react';
import {
  MAX_DIFFICULTY_LADDER_LENGTH,
  MIN_DIFFICULTY_LADDER_LENGTH,
  countEntriesByLadder,
  createNextLadderStep,
  getLadderTierRangeLabel,
  validateDifficultyLadder,
  type DifficultyLadder,
  type DifficultyLadderValidationResult,
  type DifficultyTierStep,
} from '../game/difficultyLadder';
import { validateSeedCatalog, type SeedCatalog } from '../game/seedCatalog';
import { ActionButton } from './ActionButton';
import { getTierVisual } from './CampaignDifficulty';

export interface DifficultyLadderEditorProps {
  ladder: DifficultyLadder;
  tierStepMaps: number;
  catalog: SeedCatalog | unknown | null;
  catalogLoaded?: boolean;
  onSave: (next: DifficultyLadder) => DifficultyLadderValidationResult;
  onReset: () => void;
}

function areLaddersEqual(a: DifficultyLadder, b: DifficultyLadder): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].key.trim() !== b[i].key.trim() ||
      a[i].label.trim() !== b[i].label.trim() ||
      a[i].minDanger !== b[i].minDanger
    ) {
      return false;
    }
  }
  return true;
}

export function DifficultyLadderEditor({
  ladder,
  tierStepMaps,
  catalog,
  catalogLoaded = true,
  onSave,
  onReset,
}: DifficultyLadderEditorProps) {
  const [draft, setDraft] = useState<DifficultyTierStep[]>(() => ladder.map((s) => ({ ...s })));
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(ladder.map((s) => ({ ...s })));
  }, [ladder]);

  const validation = useMemo(() => validateDifficultyLadder(draft), [draft]);
  const isDirty = useMemo(() => !areLaddersEqual(draft, ladder), [draft, ladder]);

  const validCatalogEntries = useMemo(() => {
    if (!catalog) return null;
    const status = validateSeedCatalog(catalog);
    if (!status.valid) return null;
    return (catalog as SeedCatalog).entries;
  }, [catalog]);

  const distribution = useMemo(() => {
    if (!validCatalogEntries || !validation.valid) return null;
    return countEntriesByLadder(validCatalogEntries, draft);
  }, [validCatalogEntries, validation.valid, draft]);

  const totalMaps = draft.length * tierStepMaps;
  const mapsBeforeLast = Math.max(0, (draft.length - 1) * tierStepMaps);
  const errorRegionId = 'difficulty-ladder-errors';
  const invalidIndexSet = useMemo(
    () => new Set(validation.invalidIndices),
    [validation.invalidIndices],
  );

  const handleLabelChange = (index: number, nextLabel: string) => {
    setStatusMessage(null);
    setSaveError(null);
    setDraft((prev) => prev.map((step, i) => (i === index ? { ...step, label: nextLabel } : step)));
  };

  const handleBoundChange = (index: number, rawValue: string) => {
    setStatusMessage(null);
    setSaveError(null);
    const parsed = rawValue.trim() === '' ? Number.NaN : Number(rawValue);
    setDraft((prev) =>
      prev.map((step, i) => (i === index ? { ...step, minDanger: parsed } : step)),
    );
  };

  const handleAddTier = () => {
    if (draft.length >= MAX_DIFFICULTY_LADDER_LENGTH) return;
    setStatusMessage(null);
    setSaveError(null);
    setDraft((prev) => [...prev, createNextLadderStep(prev)]);
  };

  const handleRemoveTier = (index: number) => {
    if (draft.length <= MIN_DIFFICULTY_LADDER_LENGTH) return;
    setStatusMessage(null);
    setSaveError(null);
    setDraft((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = () => {
    if (!validation.valid) {
      setSaveError(validation.message ?? 'Échelle invalide.');
      setStatusMessage(null);
      return;
    }
    const res = onSave(draft);
    if (!res.valid) {
      setSaveError(res.message ?? 'Impossible d’enregistrer une échelle invalide.');
      setStatusMessage(null);
      return;
    }
    setSaveError(null);
    setStatusMessage(
      `Échelle enregistrée (${draft.length} paliers · ${totalMaps} cartes sur la campagne).`,
    );
  };

  const handleReset = () => {
    setSaveError(null);
    onReset();
    setStatusMessage('Échelle réinitialisée aux 5 paliers par défaut.');
  };

  const displayedErrors = validation.errors.length > 0 ? validation.errors : saveError ? [saveError] : [];

  return (
    <div
      role="region"
      aria-labelledby="settings-difficulty-ladder-heading"
      className="p-3 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3
            id="settings-difficulty-ladder-heading"
            className="text-xs font-bold text-[var(--text-primary)]"
          >
            Échelle des paliers de difficulté
          </h3>
          <p className="text-[11px] text-[var(--text-muted)]">
            {MIN_DIFFICULTY_LADDER_LENGTH} à {MAX_DIFFICULTY_LADDER_LENGTH} paliers. Chaque palier
            couvre [borne basse, borne suivante[ ; le dernier est ouvert vers le haut.
          </p>
        </div>
        <ActionButton
          variant="neutre"
          size="sm"
          onClick={handleReset}
          className="shrink-0"
        >
          Réinitialiser par défaut
        </ActionButton>
      </div>

      {/* Feedback immédiat de durée de campagne */}
      <div
        role="status"
        className="px-2.5 py-2 rounded-lg bg-slate-950/90 border border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2 text-xs sh-tabular"
      >
        <span className="font-semibold text-[var(--amber-200)]">
          Durée : {draft.length} paliers × {tierStepMaps} = {totalMaps} cartes ({mapsBeforeLast} avant
          le dernier)
        </span>
        {validCatalogEntries ? (
          <span className="text-[11px] text-[var(--text-muted)]">
            Catalogue : {validCatalogEntries.length} cartes analysées
            {distribution && distribution.belowMinCount > 0
              ? ` · ${distribution.belowMinCount} sous le seuil du palier 1`
              : ''}
          </span>
        ) : (
          <span className="text-[11px] text-[var(--text-muted)]">
            {catalogLoaded ? 'Catalogue indisponible' : 'Chargement du catalogue…'}
          </span>
        )}
      </div>

      {/* Liste éditable des paliers */}
      <div className="space-y-2">
        {draft.map((step, index) => {
          const tierNumber = index + 1;
          const visual = getTierVisual(tierNumber, draft);
          const hasRowError = invalidIndexSet.has(index);
          const labelEmpty = step.label.trim().length === 0;
          const boundInvalid =
            !Number.isFinite(step.minDanger) ||
            step.minDanger < 0 ||
            (index > 0 &&
              Number.isFinite(draft[index - 1].minDanger) &&
              step.minDanger <= draft[index - 1].minDanger);
          const count = distribution ? (distribution.byTier[tierNumber] ?? 0) : null;
          const rangeText = validation.valid ? getLadderTierRangeLabel(draft, index) : 'Plage à corriger';
          const labelId = `ladder-step-label-${index}`;
          const boundId = `ladder-step-bound-${index}`;

          return (
            <div
              key={`${step.key}-${index}`}
              className={`p-2 rounded-lg border flex flex-wrap items-end gap-2 text-xs ${
                hasRowError
                  ? 'bg-red-950/30 border-red-500/80'
                  : 'bg-slate-950/80 border-[var(--border-subtle)]'
              }`}
            >
              <div className="w-full sm:w-auto sm:min-w-[145px] flex items-center justify-between sm:flex-col sm:items-start gap-1">
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold sh-tabular ${visual.badgeClass}`}
                >
                  Palier {tierNumber}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] sh-tabular">
                  {rangeText}
                  {count !== null ? ` · ${count} carte${count > 1 ? 's' : ''}` : ''}
                </span>
              </div>

              <div className="flex-1 min-w-[130px] space-y-1">
                <label htmlFor={labelId} className="block text-[11px] text-[var(--text-muted)]">
                  Libellé du palier {tierNumber}
                </label>
                <input
                  id={labelId}
                  type="text"
                  value={step.label}
                  aria-invalid={labelEmpty || hasRowError}
                  aria-describedby={displayedErrors.length > 0 ? errorRegionId : undefined}
                  onChange={(e) => handleLabelChange(index, e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg bg-slate-900 border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)]"
                />
              </div>

              <div className="w-28 space-y-1">
                <label htmlFor={boundId} className="block text-[11px] text-[var(--text-muted)]">
                  Borne basse (D)
                </label>
                <input
                  id={boundId}
                  type="number"
                  min={0}
                  step={1}
                  inputMode="decimal"
                  value={Number.isFinite(step.minDanger) ? step.minDanger : ''}
                  aria-invalid={boundInvalid || hasRowError}
                  aria-describedby={displayedErrors.length > 0 ? errorRegionId : undefined}
                  onChange={(e) => handleBoundChange(index, e.target.value)}
                  className="w-full min-h-[44px] px-2 rounded-lg bg-slate-900 border border-[var(--border-strong)] font-orbitron text-xs font-bold text-[var(--text-primary)] text-right sh-tabular"
                />
              </div>

              <button
                type="button"
                disabled={draft.length <= MIN_DIFFICULTY_LADDER_LENGTH}
                onClick={() => handleRemoveTier(index)}
                aria-label={`Supprimer le palier ${tierNumber}${step.label.trim() ? ` (${step.label.trim()})` : ''}`}
                className="min-h-[44px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer disabled:cursor-not-allowed"
              >
                Supprimer
              </button>
            </div>
          );
        })}
      </div>

      {/* Erreurs bloquantes annoncées par texte */}
      {displayedErrors.length > 0 && (
        <div
          id={errorRegionId}
          role="alert"
          aria-live="polite"
          className="p-2.5 rounded-lg bg-red-950/55 border border-red-500/80 text-xs text-red-100 space-y-1"
        >
          <div className="font-bold text-red-200">
            Enregistrement bloqué — corrigez les erreurs suivantes :
          </div>
          <ul className="list-disc pl-4 space-y-0.5">
            {displayedErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {statusMessage && displayedErrors.length === 0 && (
        <div
          role="status"
          aria-live="polite"
          className="p-2 rounded-lg bg-cyan-950/50 border border-cyan-500/70 text-xs text-cyan-100"
        >
          {statusMessage}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <ActionButton
          variant="neutre"
          size="sm"
          disabled={draft.length >= MAX_DIFFICULTY_LADDER_LENGTH}
          onClick={handleAddTier}
        >
          + Ajouter un palier
        </ActionButton>
        <ActionButton
          variant="valider"
          size="sm"
          disabled={!validation.valid || !isDirty}
          aria-describedby={displayedErrors.length > 0 ? errorRegionId : undefined}
          onClick={handleSave}
          className="font-orbitron"
        >
          Enregistrer l&apos;échelle
        </ActionButton>
      </div>
    </div>
  );
}
