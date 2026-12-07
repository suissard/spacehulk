import { useState } from 'react';
import type { MissingSupplies } from '../../economy/deployment';
import { useEconomy, useUiPreferences } from '../../hooks/useGame';
import { formatCurrencyAmount } from '../../utils/layoutStability';
import { ActionButton } from '../ActionButton';

export interface MissingSuppliesBannerProps {
  missing: MissingSupplies;
}

/**
 * Bandeau « il manque du matériel » : liste ce qui serait rétrogradé au déploiement et
 * l'achète en un geste, sans ouvrir le Ravitaillement. Les achats restent validés par
 * l'économie (serveur ou locale), ligne par ligne.
 */
export function MissingSuppliesBanner({ missing }: MissingSuppliesBannerProps) {
  const { economy, economyMode, economyBusy, buyKit, buyArmor } = useEconomy();
  const { playSounds } = useUiPreferences();
  const [buying, setBuying] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  if (missing.count === 0) {
    return feedback?.ok ? (
      <div
        role="status"
        className="p-3 rounded-xl border bg-cyan-950/85 border-cyan-500/70 text-xs font-semibold text-cyan-100"
      >
        {feedback.text}
      </div>
    ) : null;
  }

  // Les dotations exigent l'économie serveur ; les armures acceptent aussi le mode local.
  const kitsBlocked = missing.kits.length > 0 && economyMode !== 'online';
  const armorsBlocked =
    missing.armors.length > 0 && economyMode !== 'online' && economyMode !== 'local';
  const blockedReason =
    kitsBlocked || armorsBlocked
      ? economyMode === 'offline'
        ? 'Hors ligne : achats indisponibles.'
        : 'Connectez-vous (Paramètres) pour acheter.'
      : economy.balance < missing.total
        ? `Solde insuffisant (${formatCurrencyAmount(economy.balance)} / ${formatCurrencyAmount(missing.total)}).`
        : null;

  const summary = [...missing.kits, ...missing.armors]
    .map((l) => `${l.quantity} × ${l.name}`)
    .join(' · ');

  const buyAll = async () => {
    if (buying || economyBusy || blockedReason) return;
    setBuying(true);
    const failures: string[] = [];
    let bought = 0;
    for (const line of missing.kits) {
      const res = await buyKit(line.id, line.quantity);
      if (res.ok) bought += line.quantity;
      else failures.push(`${line.name} : ${res.message}`);
    }
    for (const line of missing.armors) {
      const res = await buyArmor(line.id, line.quantity);
      if (res.ok) bought += line.quantity;
      else failures.push(`${line.name} : ${res.message}`);
    }
    setBuying(false);
    playSounds([failures.length === 0 ? 'PURCHASE' : 'JAM']);
    setFeedback(
      failures.length === 0
        ? {
            ok: true,
            text: `✓ ${bought} équipement${bought > 1 ? 's' : ''} acheté${bought > 1 ? 's' : ''} : l’escouade partira au complet.`,
          }
        : {
            ok: false,
            text: `Achat partiel (${bought} acheté${bought > 1 ? 's' : ''}). ${failures.join(' · ')}`,
          },
    );
  };

  return (
    <div
      role="alert"
      aria-label="Équipement manquant"
      className="p-3 rounded-xl border bg-amber-950/90 border-amber-400 text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs leading-snug"
    >
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">
          🧰 Il manque {missing.count} équipement{missing.count > 1 ? 's' : ''} pour cette
          composition : {summary}.
        </p>
        {(feedback && !feedback.ok) || blockedReason ? (
          <p className="text-amber-200/90">
            {feedback && !feedback.ok ? feedback.text : blockedReason}
          </p>
        ) : (
          <p className="text-amber-200/80">
            Sans achat, ces Ferrailleurs partiront en équipement standard.
          </p>
        )}
      </div>
      <ActionButton
        variant={blockedReason ? 'neutre' : 'valider'}
        size="sm"
        disabled={Boolean(blockedReason) || buying || economyBusy}
        aria-busy={buying}
        onClick={() => void buyAll()}
        className="shrink-0 font-orbitron"
      >
        {buying ? 'Achat en cours…' : `🛒 Tout acheter · ${formatCurrencyAmount(missing.total)}`}
      </ActionButton>
    </div>
  );
}
