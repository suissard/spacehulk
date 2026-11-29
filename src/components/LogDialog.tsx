import { useGame } from '../hooks/useGame';
import { logToneClass } from '../utils/logTones';
import { ActionButton } from './ActionButton';
import { ModalDialog } from './ModalDialog';

export function LogDialog() {
  const { state, showLog, closeLog } = useGame();

  return (
    <ModalDialog
      open={showLog}
      onClose={closeLog}
      titleId="log-dialog-title"
      maxWidthClass="max-w-md"
      borderClass="border-emerald-700/80"
    >
      <div className="p-3 bg-slate-950 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <h2
          id="log-dialog-title"
          className="font-orbitron text-xs sm:text-sm font-bold text-[var(--auspex-400)] tracking-wider sh-tabular"
        >
          HISTORIQUE AUSPEX ({state.logs.length})
        </h2>
        <ActionButton
          variant="neutre"
          size="icon"
          onClick={closeLog}
          aria-label="Fermer le journal Auspex"
          data-tooltip="Fermer l'historique Auspex"
        >
          ✕
        </ActionButton>
      </div>
      <div className="p-3.5 overflow-y-auto space-y-2 text-sm flex-1">
        {state.logs.length === 0 ? (
          <p className="text-[var(--text-muted)]">Aucun événement enregistré pour l&apos;instant.</p>
        ) : (
          state.logs.map((l) => (
            <div key={l.id} className={`${logToneClass(l.tone)} leading-snug`}>
              {l.msg}
            </div>
          ))
        )}
      </div>
    </ModalDialog>
  );
}
