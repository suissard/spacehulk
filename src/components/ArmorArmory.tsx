import { useMemo } from 'react';
import { ActionButton } from './ActionButton';
import { ARMOR_CATALOG, ARMOR_ORDER } from '../game/armors';
import { CURRENCY_SYMBOL } from '../game/shop';
import type { ArmorId, LoadoutId } from '../game/types';
import { ARMOR_LIMITS, armorCount, evaluateArmorPurchase } from '../economy/armors';
import { useEconomy, usePreferences } from '../hooks/useGame';
import { DEFAULT_SALVAGE_PALETTE } from '../paint/palette';
import { composeSalvagerSvg } from '../paint/salvagerSvg';
import { getCompletedLevelsCount } from '../utils/progression';

const SHOWCASE_LOADOUT_BY_ARMOR: Readonly<Record<ArmorId, LoadoutId>> = {
  LIGHT: 'PULSE_CARBINE',
  MEDIUM: 'FOREMAN_CUTTER',
  HEAVY: 'ROTARY_AUTOCANNON',
  SUPER_HEAVY: 'SWARM_MISSILES',
};

function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface ArmorArmoryProps {
  onFeedback: (text: string, tone: 'neutral' | 'success' | 'warn') => void;
}

export function ArmorArmory({ onFeedback }: ArmorArmoryProps) {
  const { economy, economyMode, economyBusy, shopProgression, armorStock, buyArmor } = useEconomy();
  const { playSounds } = usePreferences();

  const completedLevels = getCompletedLevelsCount(shopProgression);
  const canTransact = economyMode === 'local' || economyMode === 'online';

  const previews = useMemo(() => {
    const out: Record<ArmorId, string> = {
      LIGHT: toSvgDataUri(
        composeSalvagerSvg(SHOWCASE_LOADOUT_BY_ARMOR.LIGHT, DEFAULT_SALVAGE_PALETTE, 'LIGHT'),
      ),
      MEDIUM: toSvgDataUri(
        composeSalvagerSvg(SHOWCASE_LOADOUT_BY_ARMOR.MEDIUM, DEFAULT_SALVAGE_PALETTE, 'MEDIUM'),
      ),
      HEAVY: toSvgDataUri(
        composeSalvagerSvg(SHOWCASE_LOADOUT_BY_ARMOR.HEAVY, DEFAULT_SALVAGE_PALETTE, 'HEAVY'),
      ),
      SUPER_HEAVY: toSvgDataUri(
        composeSalvagerSvg(
          SHOWCASE_LOADOUT_BY_ARMOR.SUPER_HEAVY,
          DEFAULT_SALVAGE_PALETTE,
          'SUPER_HEAVY',
        ),
      ),
    };
    return out;
  }, []);

  const handleBuy = async (armorId: ArmorId, qty: number) => {
    if (economyBusy) return;
    const res = await buyArmor(armorId, qty);
    playSounds([res.ok ? 'PURCHASE' : 'JAM']);
    onFeedback(res.message, res.ok ? 'success' : 'warn');
  };

  return (
    <div className="space-y-3 mb-2">
      <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-[var(--text-secondary)]">
        <strong className="text-amber-300">Châssis &amp; Servomoteurs :</strong> les armures
        spécialisées sont <strong>consommables</strong> (récupérées si le Ferrailleur survit,
        perdues s&apos;il tombe). Le Scaphandre Standard <strong>« Bastion »</strong> reste gratuit
        et illimité. Les armes les plus lourdes exigent des servomoteurs lourds ou industriels.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {ARMOR_ORDER.map((armorId) => {
          const def = ARMOR_CATALOG[armorId];
          const isStandard = def.price === 0;
          const owned = armorCount(armorStock, armorId);
          const eval1 = isStandard
            ? null
            : evaluateArmorPurchase(armorId, 1, economy.balance, armorStock, completedLevels);
          const eval3 = isStandard
            ? null
            : evaluateArmorPurchase(armorId, 3, economy.balance, armorStock, completedLevels);

          return (
            <article
              key={armorId}
              className="rounded-xl border border-[var(--border-default)] bg-slate-950/90 p-3 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start gap-3">
                <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center p-1 overflow-hidden">
                  <img
                    src={previews[armorId]}
                    alt={def.name}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                    <span className="font-orbitron text-xs font-bold text-white truncate">
                      {def.icon} {def.name}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded border sh-tabular ${
                        isStandard
                          ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                          : owned > 0
                            ? 'bg-cyan-950/80 border-cyan-500/60 text-cyan-200'
                            : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      {isStandard ? 'Illimité' : `Stock : ${owned}/${ARMOR_LIMITS.maxStockPerArmor}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1 text-[10px] font-semibold">
                    <span className={`px-1.5 py-0.5 rounded border bg-slate-900/90 ${def.accentClass}`}>
                      ⚙ {def.servoLabel}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                      ⚡ {def.ap} PA
                    </span>
                    {def.meleeBonus > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-600/60 text-amber-200">
                        🥊 +{def.meleeBonus} Mêlée
                      </span>
                    )}
                    {def.defenseDiceMod < 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-600/60 text-cyan-200">
                        🛡️ {def.defenseDiceMod} dé ennemi
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {def.description}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                {isStandard ? (
                  <span className="text-[11px] font-semibold text-emerald-300">
                    ✓ Dotation réglementaire gratuite
                  </span>
                ) : (
                  <>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {eval1 && !eval1.ok && eval1.errorCode === 'LEVEL_LOCKED' ? (
                        <span className="text-amber-300">{eval1.message}</span>
                      ) : (
                        <span>
                          Prix unitaire :{' '}
                          <strong className="text-amber-300">
                            {def.price} {CURRENCY_SYMBOL}
                          </strong>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ActionButton
                        variant="valider"
                        size="sm"
                        disabled={!canTransact || economyBusy || !eval1?.ok}
                        onClick={() => void handleBuy(armorId, 1)}
                        className="font-orbitron text-[10px]"
                      >
                        ×1 ({def.price} {CURRENCY_SYMBOL})
                      </ActionButton>
                      <ActionButton
                        variant="neutre"
                        size="sm"
                        disabled={!canTransact || economyBusy || !eval3?.ok}
                        onClick={() => void handleBuy(armorId, 3)}
                        className="font-orbitron text-[10px]"
                      >
                        ×3 ({def.price * 3} {CURRENCY_SYMBOL})
                      </ActionButton>
                    </div>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
