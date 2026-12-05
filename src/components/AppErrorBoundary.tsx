import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  info: string;
}

/**
 * Filet de sécurité de dernier recours : sans lui, une exception pendant le rendu
 * démonte tout l'arbre React et laisse une page blanche muette (aucun message,
 * aucun moyen de revenir en arrière pour un joueur non technicien).
 *
 * Affiche : le message, un bouton de rechargement, la copie du détail technique,
 * et une réinitialisation de l'application (service worker + caches) — qui est la
 * seule issue quand un ancien service worker sert un shell périmé.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({ info: info.componentStack ?? '' });
    // Trace exploitable dans la console du navigateur, même si l'écran est cassé.
    console.error('[Terra Nullius] erreur de rendu non rattrapée', error, info);
  }

  private reload = (): void => {
    window.location.reload();
  };

  private copyDetail = async (): Promise<void> => {
    const { error, info } = this.state;
    const detail = [
      `URL : ${window.location.href}`,
      `Version : ${__APP_VERSION__} (${__APP_BUILD__})`,
      `Message : ${error?.message ?? 'inconnu'}`,
      error?.stack ? `Pile :\n${error.stack}` : '',
      info ? `Composants :\n${info}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(detail);
      this.setState({ info: `${info}\n\n[détail copié dans le presse-papiers]` });
    } catch {
      // Presse-papiers indisponible : le détail reste dans la console.
    }
  };

  private resetApp = async (): Promise<void> => {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((reg) => reg.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch {
      // On recharge quand même : c'est la dernière tentative.
    }
    window.location.reload();
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="min-h-[100dvh] w-full flex items-center justify-center p-4 bg-[#08090a] text-[var(--text-primary)]">
        <div className="w-full max-w-[560px] rounded-lg border border-red-500/60 bg-red-950/30 p-4 sm:p-6">
          <h1 className="font-orbitron text-base sm:text-lg font-black text-red-200">
            ⚠️ L’application s’est arrêtée
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-red-100/90">
            Une erreur inattendue a interrompu l’affichage. Tes données locales ne sont pas
            perdues : recharge simplement l’application.
          </p>
          <p className="mt-3 rounded border border-red-500/30 bg-black/40 p-2 text-[11px] font-mono break-words text-red-200/90">
            {error.message || 'Erreur sans message'}
          </p>
          <div className="mt-4 flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={this.reload}
              className="min-h-11 flex-1 rounded border border-emerald-400/70 bg-emerald-900/40 px-3 py-2 text-sm font-bold text-emerald-100"
            >
              ↻ Recharger
            </button>
            <button
              type="button"
              onClick={() => void this.copyDetail()}
              className="min-h-11 flex-1 rounded border border-slate-400/60 bg-slate-800/60 px-3 py-2 text-sm font-bold text-slate-100"
            >
              ⧉ Copier le détail
            </button>
            <button
              type="button"
              onClick={() => void this.resetApp()}
              className="min-h-11 flex-1 rounded border border-amber-400/70 bg-amber-900/30 px-3 py-2 text-sm font-bold text-amber-100"
            >
              ⟲ Réinitialiser l’app
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
            « Réinitialiser l’app » supprime le cache hors-ligne (utile après une mise à jour) puis
            recharge. Les préférences et la progression ne sont pas effacées.
          </p>
        </div>
      </div>
    );
  }
}
