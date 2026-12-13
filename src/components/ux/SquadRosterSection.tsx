import { ARMOR_CATALOG } from '../../game/armors';
import { getSalvagerPrecisionSummary } from '../../game/d100';
import { LOADOUTS } from '../../game/missions';
import {
  compareIndividuals,
  formatAffinityEffect,
  getIndividualLoadoutBonus,
  type Individual,
  type SquadIndividualsState,
} from '../../game/individuals';
import {
  MAX_VETERAN_LEVEL,
  VETERAN_LEVEL_THRESHOLDS,
  describeVeteranBonus,
  getNextVeteranThreshold,
  type VeteranProgressionState,
} from '../../game/veterans';
import { SQUAD_SLOTS } from '../../game/missions';
import type { ConsortiumPreset } from '../../paint/palette';
import {
  MAX_SALVAGER_NAME_LENGTH,
  sanitizeSalvagerName,
  type SquadPaintConfig,
} from '../../paint/storage';
import { LOADOUT_CATALOG } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import type { ProgressionData } from '../../domain/progression';
import { isLoadoutUnlocked } from '../../game/unlocks';
import { ROLE_WEAPON_ACCENT } from '../../utils/uxHelpers';
import { ActionButton } from '../ActionButton';
import { RoleWeaponIcon } from '../RoleWeaponIcon';

const PREVIEW_ROTATION_DEG = [180, -90, 0, 90] as const;
const PREVIEW_DIR_LABELS = ['Nord', 'Est', 'Sud', 'Ouest'] as const;

export interface CatalogCompositionPreview {
  ok: boolean;
  body?: { shortName: string };
  equipment?: {
    right?: { shortName: string } | null;
    left?: { shortName: string } | null;
  };
}

export interface SquadRosterListProps {
  paintDraft: SquadPaintConfig;
  loadoutDraft: Record<string, LoadoutId>;
  armorDraft: Record<string, ArmorId>;
  activeCode: string;
  individualsState: SquadIndividualsState;
  mandatoryIds: ReadonlySet<LoadoutId>;
  progression: ProgressionData;
  purchasedLoadouts: readonly LoadoutId[];
  /** Disposition verticale pour la colonne gauche de la page Escouade. */
  stacked?: boolean;
  onSelectSalvager: (code: string) => void;
  /** Ouvre le sélecteur d'arme filtré pour ce Ferrailleur. */
  onOpenWeaponPicker?: (code: string) => void;
  /** Ouvre le sélecteur d'armure filtré pour ce Ferrailleur. */
  onOpenArmorPicker?: (code: string) => void;
}

/** Liste sélectionnable des 3 Ferrailleurs de l'escouade, chacun muni de ses boutons Arme et Armure. */
export function SquadRosterList({
  paintDraft,
  loadoutDraft,
  armorDraft,
  activeCode,
  individualsState,
  mandatoryIds,
  progression,
  purchasedLoadouts,
  stacked = false,
  onSelectSalvager,
  onOpenWeaponPicker,
  onOpenArmorPicker,
}: SquadRosterListProps) {
  return (
    <section aria-label="Membres de l'escouade" className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="font-orbitron text-xs sm:text-sm font-bold uppercase tracking-wider text-[var(--amber-300)]">
          Escouade ({SQUAD_SLOTS.length} Ferrailleurs)
        </h2>
      </div>

      <div
        role="tablist"
        aria-label="Choisir un Ferrailleur à configurer"
        aria-orientation={stacked ? 'vertical' : 'horizontal'}
        data-squad-roster-list="true"
        className={
          stacked
            ? 'grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2'
            : 'grid grid-cols-1 md:grid-cols-3 gap-2.5'
        }
      >
        {SQUAD_SLOTS.map((slot) => {
          const entry = paintDraft.salvagers[slot.code];
          const isSelected = slot.code === activeCode;
          const troncColor = entry?.palette.tronc ?? '#52525b';
          const trimColor = entry?.palette.bordureEpauliereGauche ?? '#f59e0b';
          const labelName = sanitizeSalvagerName(entry?.name, slot.name);
          const assignedId = loadoutDraft[slot.code] ?? 'HEAVY_RIVETER';
          const assignedArmor = ARMOR_CATALOG[armorDraft[slot.code] ?? 'MEDIUM'];
          const meta = LOADOUT_CATALOG[assignedId];
          const isReq = mandatoryIds.has(assignedId);
          const isLoan = !isLoadoutUnlocked(assignedId, progression, purchasedLoadouts);
          const slotInd = individualsState.assignedByCode[slot.code];
          const slotBonus = getIndividualLoadoutBonus(slotInd, assignedId);
          const slotAffText =
            slotBonus.rangedHitMod !== 0
              ? `${slotBonus.rangedHitMod > 0 ? '+1' : '-1'} Tir`
              : slotBonus.meleeMod !== 0
                ? `${slotBonus.meleeMod > 0 ? '+1' : '-1'} Mêlée`
                : 'Neutre';
          const affPositive = slotBonus.rangedHitMod > 0 || slotBonus.meleeMod > 0;
          const affNegative = slotBonus.rangedHitMod < 0 || slotBonus.meleeMod < 0;

          return (
            <div
              key={slot.code}
              data-salvager-slot={slot.code}
              className={`rounded-xl border transition flex flex-col justify-between gap-2 p-2.5 ${
                isSelected
                  ? 'bg-amber-950/80 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                  : 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`${labelName} (${slot.code}), ${meta.roleLabel}, ${assignedArmor.shortName}`}
                onClick={() => onSelectSalvager(slot.code)}
                className="w-full min-h-[48px] text-left flex items-center gap-2.5 cursor-pointer bg-transparent border-0 p-0 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] rounded-lg"
              >
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-lg font-orbitron text-xs font-bold flex items-center justify-center border-2 shadow-xs shrink-0"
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
                  <span className={`shrink-0 ${ROLE_WEAPON_ACCENT[assignedId]}`}>
                    <RoleWeaponIcon loadout={assignedId} className="w-4 h-4" />
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-1 flex-wrap">
                    <span className="font-orbitron text-xs font-bold text-[var(--text-primary)] leading-tight break-words">
                      {labelName}
                    </span>
                    {(isReq || isLoan) && (
                      <span className="px-1.5 py-0.5 rounded bg-orange-950 border border-orange-500/80 text-[10px] font-bold text-orange-200 uppercase">
                        {isLoan ? 'Prêt' : 'Requis'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-[11px] leading-snug">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {meta.shortLabel}
                    </span>
                    <span className="px-1 py-0.5 rounded bg-slate-950/80 border border-slate-700 text-slate-200 font-semibold">
                      {assignedArmor.icon} {assignedArmor.shortName}
                    </span>
                    {(affPositive || affNegative) && (
                      <span
                        className={`px-1 py-0.5 rounded border font-bold sh-tabular ${
                          affPositive
                            ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                            : 'bg-orange-950/80 border-orange-500/60 text-orange-200'
                        }`}
                      >
                        {slotAffText}
                      </span>
                    )}
                  </div>
                </div>
              </button>

              {(onOpenWeaponPicker || onOpenArmorPicker) && (
                <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-[var(--border-subtle)]">
                  {onOpenWeaponPicker && (
                    <button
                      type="button"
                      data-member-weapon-btn={slot.code}
                      aria-label={`Arme de ${labelName} (${meta.shortLabel})`}
                      onClick={() => onOpenWeaponPicker(slot.code)}
                      className="min-h-[44px] px-2 rounded-lg bg-slate-950/90 hover:bg-amber-950/80 border border-[var(--border-default)] hover:border-amber-400/80 text-xs font-orbitron font-bold text-[var(--amber-200)] flex items-center justify-center gap-1 cursor-pointer transition focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
                    >
                      <span aria-hidden="true">⚔️</span>
                      <span>Arme</span>
                    </button>
                  )}
                  {onOpenArmorPicker && (
                    <button
                      type="button"
                      data-member-armor-btn={slot.code}
                      aria-label={`Armure de ${labelName} (${assignedArmor.shortName})`}
                      onClick={() => onOpenArmorPicker(slot.code)}
                      className="min-h-[44px] px-2 rounded-lg bg-slate-950/90 hover:bg-cyan-950/80 border border-[var(--border-default)] hover:border-cyan-400/80 text-xs font-orbitron font-bold text-cyan-200 flex items-center justify-center gap-1 cursor-pointer transition focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
                    >
                      <span aria-hidden="true">🛡️</span>
                      <span>Armure</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export interface SquadMemberHeaderProps {
  activeCode: string;
  activeLoadoutId: LoadoutId;
  activeArmorId: ArmorId;
  nameInput: string;
  previewDir: 0 | 1 | 2 | 3;
  displayedPreviewSrc: string;
  activeConsortium: ConsortiumPreset | null;
  activeIndividual: Individual | undefined;
  catalogComposition: CatalogCompositionPreview;
  onRotatePreview: () => void;
  onNameChange: (value: string) => void;
}

/** Fiche compacte du Ferrailleur sélectionné (renommage, aperçu, affinités). */
export function SquadMemberHeader({
  activeCode,
  activeLoadoutId,
  activeArmorId,
  nameInput,
  previewDir,
  displayedPreviewSrc,
  activeConsortium,
  activeIndividual,
  catalogComposition,
  onRotatePreview,
  onNameChange,
}: SquadMemberHeaderProps) {
  const activeSlot = SQUAD_SLOTS.find((s) => s.code === activeCode) ?? SQUAD_SLOTS[0];
  const activeMeta = LOADOUT_CATALOG[activeLoadoutId];
  const activeLoadoutDef = LOADOUTS[activeLoadoutId];
  const activeArmorDef = ARMOR_CATALOG[activeArmorId];
  const activeAff = getIndividualLoadoutBonus(activeIndividual, activeLoadoutId);
  const precisionSummary = getSalvagerPrecisionSummary({
    role: activeLoadoutDef.role,
    loadout: activeLoadoutId,
    armor: activeArmorId,
    ranged: activeLoadoutDef.ranged,
    melee: activeLoadoutDef.melee,
    isTorch: activeLoadoutDef.ranged === 'TORCH_PURGER',
    meleeBonus: activeLoadoutDef.meleeBonus,
    affinityHitMod: activeAff.rangedHitMod,
    affinityMeleeMod: activeAff.meleeMod,
    rangedSkillBonus: activeIndividual?.rangedSkillBonus,
    meleeSkillBonus: activeIndividual?.meleeSkillBonus,
  });

  return (
    <section
      aria-label="Ferrailleur sélectionné"
      className="p-2.5 sm:p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] flex flex-col sm:flex-row items-start sm:items-center gap-3"
    >
      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-start">
        <div className="relative w-20 h-20 rounded-xl bg-[radial-gradient(circle_at_center,#1e293b_0%,#05080f_82%)] border border-[var(--border-strong)] flex items-center justify-center overflow-hidden">
          <img
            src={displayedPreviewSrc}
            alt={`Aperçu de ${sanitizeSalvagerName(nameInput, activeSlot.name)} équipé de ${activeMeta.weaponLabel} orienté vers le ${PREVIEW_DIR_LABELS[previewDir]}`}
            className="w-16 h-16 object-contain select-none"
            style={{
              transform: `rotate(${PREVIEW_ROTATION_DEG[previewDir]}deg)`,
            }}
            draggable={false}
          />
        </div>
        <button
          type="button"
          onClick={onRotatePreview}
          aria-label={`Pivoter l'aperçu (actuellement orienté ${PREVIEW_DIR_LABELS[previewDir]})`}
          className="min-h-[44px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
        >
          ↻ {PREVIEW_DIR_LABELS[previewDir]}
        </button>
      </div>

      <div className="w-full flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center gap-2 flex-wrap">
          <label
            htmlFor="paint-salvager-name"
            className="text-[11px] font-orbitron font-bold text-[var(--amber-300)] tracking-wide shrink-0"
          >
            FERRAILLEUR ({activeSlot.code})
          </label>
          <input
            id="paint-salvager-name"
            type="text"
            maxLength={MAX_SALVAGER_NAME_LENGTH}
            value={nameInput}
            placeholder={activeSlot.name}
            onChange={(e) => onNameChange(e.target.value)}
            className="flex-1 min-w-[140px] min-h-[44px] px-2.5 rounded-lg bg-slate-900 border border-[var(--border-strong)] font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <span className="text-[11px] text-[var(--text-muted)] font-mono sh-tabular">
            {nameInput.length}/{MAX_SALVAGER_NAME_LENGTH}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          <span
            className={`px-2 py-0.5 rounded bg-slate-900 border font-bold ${activeMeta.accentClass}`}
          >
            {activeMeta.icon} {activeMeta.roleLabel} · {activeMeta.weaponLabel}
          </span>
          <span
            className={`px-2 py-0.5 rounded bg-slate-900 border font-bold ${activeArmorDef.accentClass}`}
          >
            {activeArmorDef.icon} {activeArmorDef.shortName} ({activeArmorDef.ap} PA)
          </span>
          <span
            data-member-precision="true"
            className="px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-500/60 font-bold text-cyan-200 sh-tabular"
          >
            🎯{' '}
            {precisionSummary.rangedHitChance !== null
              ? `Tir ${precisionSummary.rangedHitChance}% · `
              : ''}
            Mêlée {precisionSummary.meleeHitChance}% (+{precisionSummary.salvagerBonus}%
            {precisionSummary.armorStabilizerBonus > 0
              ? ` · +${precisionSummary.armorStabilizerBonus}% châssis`
              : ''}
            )
          </span>
          {activeConsortium && (
            <span className="px-2 py-0.5 rounded bg-slate-800/90 border border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
              {activeConsortium.name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {activeIndividual && (
            <>
              <span className="text-[var(--text-secondary)]">
                Recrue : <strong className="text-[var(--text-primary)]">{activeIndividual.name}</strong>{' '}
                <span className="text-[var(--text-muted)]">· {activeIndividual.trait}</span>
              </span>
              {(activeIndividual.rangedSkillBonus || activeIndividual.meleeSkillBonus) && (
                <span className="px-1.5 py-0.5 rounded border border-cyan-500/60 bg-cyan-950/75 text-cyan-200 font-semibold sh-tabular">
                  Vétéran niv. {activeIndividual.veteranLevel ?? 1} : +
                  {activeIndividual.rangedSkillBonus ?? 0} Tir · +
                  {activeIndividual.meleeSkillBonus ?? 0} Mêlée
                </span>
              )}
              {activeIndividual.affinities.map((aff) => {
                const wMeta = LOADOUT_CATALOG[aff.loadoutId];
                const isPositive = aff.rangedHitMod > 0 || aff.meleeMod > 0;
                return (
                  <span
                    key={aff.loadoutId}
                    className={`px-1.5 py-0.5 rounded border font-semibold sh-tabular ${
                      isPositive
                        ? 'bg-emerald-950/75 border-emerald-500/60 text-emerald-200'
                        : 'bg-orange-950/75 border-orange-500/60 text-orange-200'
                    }`}
                  >
                    {wMeta.shortLabel} : {formatAffinityEffect(aff)}
                  </span>
                );
              })}
            </>
          )}
          {catalogComposition.ok && catalogComposition.body && (
            <span className="px-1.5 py-0.5 rounded bg-slate-900/90 border border-[var(--border-subtle)] text-[var(--text-muted)]">
              Châssis :{' '}
              <strong className="text-[var(--text-secondary)]">
                {catalogComposition.body.shortName}
              </strong>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

export interface SquadIndividualsPanelProps {
  activeCode: string;
  activeLoadoutId: LoadoutId;
  individualsState: SquadIndividualsState;
  veteranState?: VeteranProgressionState;
  comparedRecruit: Individual | null;
  onSelectRecruit: (recruitId: string) => void;
  onRotatePool: () => void;
  onAssignRecruit: (recruit: Individual) => void;
}

/** Vivier de Ferrailleurs, niveau vétéran et comparaison d'affinités (affiché en onglet dans Escouade). */
export function SquadIndividualsPanel({
  activeCode,
  activeLoadoutId,
  individualsState,
  veteranState,
  comparedRecruit,
  onSelectRecruit,
  onRotatePool,
  onAssignRecruit,
}: SquadIndividualsPanelProps) {
  const activeSlot = SQUAD_SLOTS.find((s) => s.code === activeCode) ?? SQUAD_SLOTS[0];
  const activeMeta = LOADOUT_CATALOG[activeLoadoutId];
  const activeIndividual = individualsState.assignedByCode[activeCode];

  return (
    <section
      aria-label="Vivier de recrues et comparaison d'affinités"
      className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-xs sm:text-sm font-orbitron font-bold text-cyan-300 uppercase tracking-wider">
            2. Vivier de Ferrailleurs
          </h2>
          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-xs text-[var(--text-muted)] sh-tabular">
            Cycle #{individualsState.rotationEpoch + 1}
          </span>
        </div>
        <ActionButton
          variant="neutre"
          size="sm"
          onClick={onRotatePool}
          className="font-orbitron"
        >
          ↻ Renouveler le vivier
        </ActionButton>
      </div>

      {veteranState && (
        <div
          data-veteran-panel="true"
          className="p-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/40 space-y-1.5 text-xs"
        >
          {(() => {
            const nextThreshold = getNextVeteranThreshold(veteranState.baseLevel);
            const curFloor = VETERAN_LEVEL_THRESHOLDS[veteranState.baseLevel] ?? 0;
            const progressPct =
              nextThreshold === null
                ? 100
                : Math.max(
                    0,
                    Math.min(
                      100,
                      Math.round(
                        ((veteranState.totalData - curFloor) /
                          Math.max(1, nextThreshold - curFloor)) *
                          100,
                      ),
                    ),
                  );
            return (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-orbitron font-bold text-cyan-200">
                    Données de combat &amp; Vétérans · Niveau de base{' '}
                    <span className="text-[var(--amber-300)] sh-tabular">
                      {veteranState.baseLevel}/{MAX_VETERAN_LEVEL}
                    </span>
                  </span>
                  <span className="text-[11px] font-semibold text-cyan-100/90 sh-tabular">
                    {nextThreshold === null
                      ? `${veteranState.totalData} données · Plafond atteint`
                      : `${veteranState.totalData} / ${nextThreshold} données`}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-[var(--text-secondary)]">
                  <span>
                    Effet :{' '}
                    <strong className="text-emerald-300">
                      {describeVeteranBonus(veteranState.baseLevel)}
                    </strong>
                  </span>
                  {nextThreshold !== null && (
                    <span className="text-[var(--text-muted)] sh-tabular">
                      Palier suivant ({nextThreshold} données) :{' '}
                      {describeVeteranBonus(veteranState.baseLevel + 1)}
                    </span>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {individualsState.pool.map((recruit) => {
          const selected = comparedRecruit?.id === recruit.id;
          const recBonus = getIndividualLoadoutBonus(recruit, activeLoadoutId);
          const recMatch =
            recBonus.rangedHitMod !== 0
              ? `${recBonus.rangedHitMod > 0 ? '+1' : '-1'} Tir`
              : recBonus.meleeMod !== 0
                ? `${recBonus.meleeMod > 0 ? '+1' : '-1'} Mêlée`
                : 'Neutre';
          const matchPositive = recBonus.rangedHitMod > 0 || recBonus.meleeMod > 0;
          const matchNegative = recBonus.rangedHitMod < 0 || recBonus.meleeMod < 0;

          return (
            <button
              key={recruit.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectRecruit(recruit.id)}
              className={`min-h-[56px] p-2.5 rounded-xl border text-left transition cursor-pointer space-y-1.5 ${
                selected
                  ? 'bg-cyan-950/60 border-cyan-400'
                  : 'bg-slate-900/80 border-[var(--border-default)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-orbitron text-xs font-bold text-white leading-tight break-words">
                    {recruit.name}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] leading-snug">
                    {recruit.trait}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-bold shrink-0 sh-tabular ${
                    matchPositive
                      ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                      : matchNegative
                        ? 'bg-orange-950/80 border-orange-500/60 text-orange-200'
                        : 'bg-slate-950 border-slate-700 text-cyan-200'
                  }`}
                >
                  {recMatch}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {(recruit.rangedSkillBonus || recruit.meleeSkillBonus) && (
                  <span className="px-1.5 py-0.5 rounded border border-cyan-500/60 bg-cyan-950/70 text-cyan-200 text-[11px] font-semibold sh-tabular">
                    +{recruit.rangedSkillBonus ?? 0} Tir · +{recruit.meleeSkillBonus ?? 0} Mêlée
                  </span>
                )}
                {recruit.affinities.map((aff) => {
                  const pos = aff.rangedHitMod > 0 || aff.meleeMod > 0;
                  return (
                    <span
                      key={aff.loadoutId}
                      className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold sh-tabular ${
                        pos
                          ? 'bg-emerald-950/65 border-emerald-600/50 text-emerald-200'
                          : 'bg-orange-950/65 border-orange-600/50 text-orange-200'
                      }`}
                    >
                      {LOADOUT_CATALOG[aff.loadoutId].shortLabel} : {formatAffinityEffect(aff)}
                    </span>
                  );
                })}
              </div>
            </button>
          );
        })}
      </div>

      {activeIndividual && comparedRecruit && (
        <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            <span className="font-semibold text-amber-200">
              Comparaison sur {activeMeta.shortLabel} :{' '}
              {compareIndividuals(comparedRecruit, activeIndividual, activeLoadoutId).summary}
            </span>
            <ActionButton
              variant="valider"
              size="sm"
              onClick={() => onAssignRecruit(comparedRecruit)}
              className="font-orbitron"
            >
              ✓ Affecter à {activeSlot.code}
            </ActionButton>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {[
              { label: 'Titulaire actuel', ind: activeIndividual },
              { label: 'Recrue comparée', ind: comparedRecruit },
            ].map(({ label, ind }) => (
              <div
                key={`${label}-${ind.id}`}
                className="p-2 rounded-lg border border-slate-800 bg-slate-950/75 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-semibold">
                    {label}
                  </span>
                  <span className="font-orbitron font-bold text-white">{ind.name}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(ind.rangedSkillBonus || ind.meleeSkillBonus) && (
                    <span className="px-1.5 py-0.5 rounded border border-cyan-500/60 bg-cyan-950/70 text-cyan-200 text-[11px] font-semibold sh-tabular">
                      +{ind.rangedSkillBonus ?? 0} Tir · +{ind.meleeSkillBonus ?? 0} Mêlée
                    </span>
                  )}
                  {ind.affinities.map((aff) => {
                    const pos = aff.rangedHitMod > 0 || aff.meleeMod > 0;
                    return (
                      <span
                        key={aff.loadoutId}
                        className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold sh-tabular ${
                          pos
                            ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
                            : 'bg-orange-950/70 border-orange-500/50 text-orange-200'
                        }`}
                      >
                        {LOADOUT_CATALOG[aff.loadoutId].shortLabel} : {formatAffinityEffect(aff)}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export interface SquadRosterSectionProps {
  paintDraft: SquadPaintConfig;
  loadoutDraft: Record<string, LoadoutId>;
  armorDraft: Record<string, ArmorId>;
  activeCode: string;
  nameInput: string;
  previewDir: 0 | 1 | 2 | 3;
  displayedPreviewSrc: string;
  activeConsortium: ConsortiumPreset | null;
  individualsState: SquadIndividualsState;
  veteranState?: VeteranProgressionState;
  comparedRecruit: Individual | null;
  mandatoryIds: ReadonlySet<LoadoutId>;
  progression: ProgressionData;
  purchasedLoadouts: readonly LoadoutId[];
  catalogComposition: CatalogCompositionPreview;
  showIndividuals?: boolean;
  onSelectSalvager: (code: string) => void;
  onRotatePreview: () => void;
  onNameChange: (value: string) => void;
  onSelectRecruit: (recruitId: string) => void;
  onRotatePool: () => void;
  onAssignRecruit: (recruit: Individual) => void;
}

/** Composition complète historique conservée pour rétrocompatibilité des tests unitaires. */
export function SquadRosterSection({
  paintDraft,
  loadoutDraft,
  armorDraft,
  activeCode,
  nameInput,
  previewDir,
  displayedPreviewSrc,
  activeConsortium,
  individualsState,
  veteranState,
  comparedRecruit,
  mandatoryIds,
  progression,
  purchasedLoadouts,
  catalogComposition,
  showIndividuals = true,
  onSelectSalvager,
  onRotatePreview,
  onNameChange,
  onSelectRecruit,
  onRotatePool,
  onAssignRecruit,
}: SquadRosterSectionProps) {
  const activeLoadoutId: LoadoutId = loadoutDraft[activeCode] ?? 'HEAVY_RIVETER';
  const activeArmorId: ArmorId = armorDraft[activeCode] ?? 'MEDIUM';
  const activeIndividual = individualsState.assignedByCode[activeCode];

  return (
    <div className="space-y-4">
      <SquadRosterList
        paintDraft={paintDraft}
        loadoutDraft={loadoutDraft}
        armorDraft={armorDraft}
        activeCode={activeCode}
        individualsState={individualsState}
        mandatoryIds={mandatoryIds}
        progression={progression}
        purchasedLoadouts={purchasedLoadouts}
        onSelectSalvager={onSelectSalvager}
      />

      <SquadMemberHeader
        activeCode={activeCode}
        activeLoadoutId={activeLoadoutId}
        activeArmorId={activeArmorId}
        nameInput={nameInput}
        previewDir={previewDir}
        displayedPreviewSrc={displayedPreviewSrc}
        activeConsortium={activeConsortium}
        activeIndividual={activeIndividual}
        catalogComposition={catalogComposition}
        onRotatePreview={onRotatePreview}
        onNameChange={onNameChange}
      />

      {showIndividuals && (
        <SquadIndividualsPanel
          activeCode={activeCode}
          activeLoadoutId={activeLoadoutId}
          individualsState={individualsState}
          veteranState={veteranState}
          comparedRecruit={comparedRecruit}
          onSelectRecruit={onSelectRecruit}
          onRotatePool={onRotatePool}
          onAssignRecruit={onAssignRecruit}
        />
      )}
    </div>
  );
}
