import { useState, type FormEvent } from 'react';
import { ActionButton } from './ActionButton';
import { useCloud, type CloudStatus } from '../hooks/useCloudSync';

const STATUS_LABELS: Record<CloudStatus, string> = {
  disabled: 'Aucun serveur',
  guest: 'Non connecté',
  syncing: 'Synchronisation…',
  synced: 'Synchronisé',
  offline: 'Hors ligne — en attente',
  error: 'Erreur de synchro',
};

function statusBadgeClass(status: CloudStatus): string {
  switch (status) {
    case 'synced':
      return 'bg-emerald-950/85 border-emerald-500/70 text-emerald-200';
    case 'syncing':
      return 'bg-slate-800 border-slate-500/70 text-slate-200';
    case 'offline':
      return 'bg-amber-950/85 border-amber-400/80 text-amber-200';
    case 'error':
      return 'bg-red-950/85 border-red-400/80 text-red-200';
    default:
      return 'bg-slate-900 border-slate-600 text-slate-300';
  }
}

function formatTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(ts);
  } catch {
    return '';
  }
}

const inputClass =
  'w-full min-h-[44px] px-3 rounded-lg bg-slate-950 border border-[var(--border-default)] text-[var(--text-primary)] text-sm focus:outline-none focus:border-amber-400';

/** Compte joueur : connexion / inscription et état de la synchronisation. */
export function AccountSection() {
  const cloud = useCloud();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  if (!cloud.enabled) return null;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const ok =
      mode === 'login' ? await cloud.login(email, password) : await cloud.register(email, password);
    setBusy(false);
    if (ok) setPassword('');
  };

  return (
    <section aria-labelledby="settings-account-heading" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3
          id="settings-account-heading"
          className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-200)]"
        >
          Compte &amp; sauvegarde en ligne
        </h3>
        <span
          role="status"
          className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${statusBadgeClass(cloud.status)}`}
        >
          {STATUS_LABELS[cloud.status]}
        </span>
      </div>

      <div className="p-3 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] space-y-2.5">
        {cloud.email ? (
          <>
            <p className="text-xs text-[var(--text-secondary)]">
              Connecté en tant que{' '}
              <strong className="text-[var(--text-primary)] break-all">{cloud.email}</strong>.
              Progression, escouade et peinture sont sauvegardées et partagées entre vos appareils.
              {cloud.lastSyncAt !== null && (
                <> Dernière synchro à {formatTime(cloud.lastSyncAt)}.</>
              )}
            </p>
            {cloud.error && (
              <p role="alert" className="text-xs text-red-300">
                {cloud.error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <ActionButton
                variant="valider"
                size="sm"
                onClick={cloud.syncNow}
                disabled={cloud.status === 'syncing'}
              >
                Synchroniser
              </ActionButton>
              <ActionButton variant="neutre" size="sm" onClick={cloud.logout}>
                Se déconnecter
              </ActionButton>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void onSubmit(e)} className="space-y-2.5">
            <p className="text-xs text-[var(--text-secondary)]">
              Le jeu reste entièrement jouable sans compte. Un compte sauvegarde votre progression
              en ligne et, bientôt, permettra de gagner des {'⚜'} Sceaux de Pureté.
            </p>
            <div
              role="radiogroup"
              aria-label="Connexion ou création de compte"
              className="grid grid-cols-2 gap-1.5"
            >
              {(['login', 'register'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={`min-h-[44px] px-2 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                    mode === m
                      ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                      : 'bg-slate-800 border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-slate-700'
                  }`}
                >
                  {m === 'login' ? 'Se connecter' : 'Créer un compte'}
                </button>
              ))}
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Email
              </span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                Mot de passe
              </span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </label>
            {cloud.error && (
              <p role="alert" className="text-xs text-red-300">
                {cloud.error}
              </p>
            )}
            <ActionButton
              type="submit"
              variant="valider"
              size="md"
              fullWidth
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? 'Patientez…' : mode === 'login' ? 'Se connecter' : 'Créer le compte'}
            </ActionButton>
          </form>
        )}
      </div>
    </section>
  );
}
