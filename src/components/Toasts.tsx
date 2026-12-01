import { useUiOverlay, type ToastTone } from '../hooks/useGame';

const TONE_CLASSES: Record<ToastTone, string> = {
  info: 'bg-slate-900/95 border-[var(--amber-400)] text-[var(--amber-200)]',
  warning: 'bg-amber-950/95 border-[var(--amber-400)] text-amber-100',
  error: 'bg-red-950/95 border-[var(--blood-400)] text-red-100',
  success: 'bg-emerald-950/95 border-[var(--auspex-400)] text-emerald-100',
};

export function Toasts() {
  const { toast } = useUiOverlay();

  return (
    <div
      id="toastBox"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none absolute bottom-14 sm:bottom-3 left-1/2 -translate-x-1/2 w-[min(92%,28rem)] min-h-[38px] flex items-center justify-center z-30"
    >
      {toast && (
        <div
          key={toast.id}
          className={`px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold text-center shadow-xl ${TONE_CLASSES[toast.tone]}`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
