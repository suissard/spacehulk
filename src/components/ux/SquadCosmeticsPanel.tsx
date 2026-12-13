import { SQUAD_SLOTS } from '../../game/missions';
import type { WeaponFinishDef } from '../../game/shop';
import type { ConsortiumPreset, PaintPalette } from '../../paint/palette';
import { ActionButton } from '../ActionButton';

export interface SquadCosmeticsPanelProps {
  salvagerCode: string;
  availableConsortiums: readonly ConsortiumPreset[];
  availableWeaponFinishes: readonly WeaponFinishDef[];
  activeConsortium: ConsortiumPreset | null;
  showConsortiumOptions: boolean;
  onToggleConsortiumOptions: () => void;
  onApplyConsortium: (palette: Readonly<PaintPalette>) => void;
  onApplyWeaponFinish: (finish: WeaponFinishDef) => void;
  onApplyPaletteToSquad: () => void;
  onResetCurrentPaint: () => void;
}

/** Panneau dépliable des livrées de Consortium et finitions d'armes dans l'Escouade. */
export function SquadCosmeticsPanel({
  salvagerCode,
  availableConsortiums,
  availableWeaponFinishes,
  activeConsortium,
  showConsortiumOptions,
  onToggleConsortiumOptions,
  onApplyConsortium,
  onApplyWeaponFinish,
  onApplyPaletteToSquad,
  onResetCurrentPaint,
}: SquadCosmeticsPanelProps) {
  return (
    <section
      aria-label="Choix de la livrée Consortium (optionnel)"
      className="rounded-xl bg-slate-900/75 border border-[var(--border-default)] overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={showConsortiumOptions}
        aria-controls="squad-consortium-options-panel"
        onClick={onToggleConsortiumOptions}
        className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left bg-slate-900 hover:bg-slate-800/90 cursor-pointer transition"
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span aria-hidden="true" className="text-base leading-none">
            🎨
          </span>
          <span className="font-orbitron text-xs font-bold text-[var(--amber-300)] tracking-wide">
            LIVRÉE &amp; FINITIONS PAR FERRAILLEUR
          </span>
          <span className="text-xs text-[var(--text-muted)] sh-tabular">
            {activeConsortium ? `${activeConsortium.name} · ` : ''}
            {availableConsortiums.length} disponibles
          </span>
        </div>
        <span className="text-xs font-bold text-[var(--text-secondary)] shrink-0">
          {showConsortiumOptions ? '▾ Masquer' : '▸ Choisir Livrée'}
        </span>
      </button>

      {showConsortiumOptions && (
        <div
          id="squad-consortium-options-panel"
          className="p-3 border-t border-[var(--border-subtle)] space-y-3"
        >
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2"
            role="radiogroup"
            aria-label="Consortiums de Salvage"
          >
            {availableConsortiums.map((preset) => {
              const isCurrent = activeConsortium?.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={isCurrent}
                  onClick={() => onApplyConsortium(preset.palette)}
                  className={`min-h-[48px] px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left cursor-pointer transition ${
                    isCurrent
                      ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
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
                      <div className="text-xs font-bold text-[var(--text-primary)] break-words">
                        {preset.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] break-words">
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

          {availableWeaponFinishes.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div className="text-xs font-orbitron font-bold text-[var(--amber-200)] uppercase">
                ✨ Finitions d&apos;armes acquises
              </div>
              <div className="flex flex-wrap gap-2">
                {availableWeaponFinishes.map((finish) => (
                  <ActionButton
                    key={finish.id}
                    variant="deplacement"
                    size="sm"
                    onClick={() => onApplyWeaponFinish(finish)}
                  >
                    <span
                      aria-hidden="true"
                      className="w-3 h-3 rounded-full border shrink-0"
                      style={{ backgroundColor: finish.swatch, borderColor: finish.accent }}
                    />
                    <span>{finish.name}</span>
                  </ActionButton>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <ActionButton variant="deplacement" size="sm" onClick={onApplyPaletteToSquad}>
              Appliquer cette livrée aux {SQUAD_SLOTS.length} Ferrailleurs
            </ActionButton>
            <ActionButton variant="neutre" size="sm" onClick={onResetCurrentPaint}>
              Rétablir {salvagerCode}
            </ActionButton>
          </div>
        </div>
      )}
    </section>
  );
}
