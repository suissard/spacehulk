import { useState } from 'react';
import { useEconomy } from '../hooks/useEconomyContext';
import { useUiOverlay } from '../hooks/useUiOverlayContext';
import { EconomyError, economyApi, newIdempotencyKey } from '../net/economyApi';
import { pb } from '../net/pocketbase';

/** Montant d'un paquet (doit rester aligné sur `ADMIN_GRANT_AMOUNT`, server/pb_hooks/lib/admin.cjs). */
const PACK = 10000;

const fmt = (n: number) => n.toLocaleString('fr-FR');

/**
 * Crédits de test des administrateurs : +10 000 ¤ par clic, ou remise du solde à zéro.
 * Le serveur revérifie le rôle et n'agit que sur le portefeuille du compte connecté.
 */
export function AdminCreditsPanel() {
  const { economy, economyMode, serverEconomyRef } = useEconomy();
  const { notify } = useUiOverlay();
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const online = economyMode === 'online' && !!pb;

  const run = async (action: 'grant' | 'reset') => {
    if (!pb || busy) return;
    setBusy(true);
    try {
      const key = newIdempotencyKey();
      const res =
        action === 'grant'
          ? await economyApi.adminGrant(pb, 1, key)
          : await economyApi.adminReset(pb, key);
      serverEconomyRef.current.refresh();
      notify(
        action === 'grant'
          ? `💰 +${fmt(PACK)} ¤ — solde : ${fmt(res.state.balance)} ¤`
          : `Solde remis à zéro.`,
        'success',
      );
    } catch (err) {
      notify(
        err instanceof EconomyError ? err.message : 'Action refusée par le serveur.',
        'warning',
      );
    } finally {
      setBusy(false);
      setConfirmReset(false);
    }
  };

  return (
    <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-slate-950/40 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">Crédits de test</span>
        <span className="font-orbitron text-sm text-[var(--amber-200)] sh-tabular">
          {fmt(economy.balance)} ¤
        </span>
      </div>
      {online ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="sh-btn sh-btn--valider sh-btn--sm"
            disabled={busy}
            onClick={() => void run('grant')}
          >
            +{fmt(PACK)} ¤
          </button>
          {confirmReset ? (
            <>
              <button
                type="button"
                className="sh-btn sh-btn--defense sh-btn--sm"
                disabled={busy}
                onClick={() => void run('reset')}
              >
                Confirmer la remise à zéro
              </button>
              <button
                type="button"
                className="sh-btn sh-btn--neutre sh-btn--sm"
                disabled={busy}
                onClick={() => setConfirmReset(false)}
              >
                Annuler
              </button>
            </>
          ) : (
            <button
              type="button"
              className="sh-btn sh-btn--neutre sh-btn--sm"
              disabled={busy || economy.balance === 0}
              onClick={() => setConfirmReset(true)}
            >
              Remettre à zéro
            </button>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-[var(--text-muted)]">
          Serveur injoignable : les crédits de test sont indisponibles.
        </p>
      )}
      <p className="text-[11px] text-[var(--text-muted)]">
        Sur votre compte uniquement, tracé dans le journal serveur. Ne compte pas comme gain de jeu.
      </p>
    </div>
  );
}
