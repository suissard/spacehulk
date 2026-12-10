import { useMemo, useState } from 'react';
import { SQUAD_SLOTS } from '../../game/missions';
import {
  applyWeaponFinishToPalette,
  getPurchasedConsortiumPresets,
  getPurchasedWeaponFinishes,
} from '../../game/shop';
import { useEconomy, usePlayerProfile } from '../../hooks/useGame';
import {
  CONSORTIUM_PRESETS,
  createDefaultPalette,
  hashPalette,
  type PaintPalette,
} from '../../paint/palette';
import { cloneSquadPaintConfig } from '../../paint/storage';
import { SquadCosmeticsPanel } from './SquadCosmeticsPanel';
import { handleRovingKeyDown } from './ariaRoving';

/**
 * Livrée par Ferrailleur, dans l'Atelier : choix du consortium et des finitions membre
 * par membre (appliqué immédiatement), en plus de l'application à toute l'escouade.
 */
export function WorkshopLiveryPanel() {
  const { paintConfig, applyPaintConfig } = usePlayerProfile();
  const { economy } = useEconomy();
  const [activeCode, setActiveCode] = useState<string>(SQUAD_SLOTS[0].code);
  const [open, setOpen] = useState(false);

  const consortiums = useMemo(
    () => [...CONSORTIUM_PRESETS, ...getPurchasedConsortiumPresets(economy)],
    [economy],
  );
  const finishes = useMemo(() => getPurchasedWeaponFinishes(economy), [economy]);

  const activePalette = paintConfig.salvagers[activeCode]?.palette ?? createDefaultPalette();
  const activeHash = hashPalette(activePalette);
  const activeConsortium = consortiums.find((p) => hashPalette(p.palette) === activeHash) ?? null;

  const updateMember = (code: string, palette: PaintPalette) => {
    const next = cloneSquadPaintConfig(paintConfig);
    next.salvagers[code] = { ...next.salvagers[code], palette: { ...palette } };
    applyPaintConfig(next);
  };

  return (
    <section aria-label="Livrée par Ferrailleur" className="space-y-2">
      <div
        role="radiogroup"
        aria-label="Ferrailleur à personnaliser"
        className="grid grid-cols-1 sm:grid-cols-5 gap-1.5"
      >
        {SQUAD_SLOTS.map((slot, idx) => {
          const active = slot.code === activeCode;
          const name = paintConfig.salvagers[slot.code]?.name ?? slot.name;
          return (
            <button
              key={slot.code}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              title={name}
              onKeyDown={(e) =>
                handleRovingKeyDown(e, SQUAD_SLOTS, idx, (next) => setActiveCode(next.code))
              }
              onClick={() => setActiveCode(slot.code)}
              className={`min-h-[44px] px-1 rounded-lg border text-[11px] font-bold leading-tight break-words transition cursor-pointer ${
                active
                  ? 'bg-amber-950/85 border-amber-400 text-amber-100'
                  : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {slot.code} · {name}
            </button>
          );
        })}
      </div>
      <SquadCosmeticsPanel
        salvagerCode={activeCode}
        availableConsortiums={consortiums}
        availableWeaponFinishes={finishes}
        activeConsortium={activeConsortium}
        showConsortiumOptions={open}
        onToggleConsortiumOptions={() => setOpen((o) => !o)}
        onApplyConsortium={(palette) => updateMember(activeCode, palette)}
        onApplyWeaponFinish={(finish) =>
          updateMember(activeCode, applyWeaponFinishToPalette(activePalette, finish))
        }
        onApplyPaletteToSquad={() => {
          const next = cloneSquadPaintConfig(paintConfig);
          for (const slot of SQUAD_SLOTS) {
            next.salvagers[slot.code] = {
              ...next.salvagers[slot.code],
              palette: { ...activePalette },
            };
          }
          applyPaintConfig(next);
        }}
        onResetCurrentPaint={() => updateMember(activeCode, createDefaultPalette())}
      />
    </section>
  );
}
