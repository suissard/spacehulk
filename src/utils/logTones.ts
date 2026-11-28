import type { LogTone } from '../game/types';

/** Classes Tailwind associées à chaque ton sémantique du journal de bord. */
export const LOG_TONE_CLASS: Record<LogTone, string> = {
  neutral: 'text-slate-300',
  muted: 'text-slate-400',
  title: 'text-amber-400 font-bold',
  alert: 'text-amber-400 font-bold',
  command: 'text-amber-400',
  warning: 'text-amber-300',
  kill: 'text-emerald-400 font-bold',
  turn: 'text-emerald-400',
  repair: 'text-emerald-300',
  death: 'text-red-500 font-bold',
  danger: 'text-red-400 font-bold',
  alien: 'text-purple-400 font-bold',
  alienMuted: 'text-purple-300 font-bold',
  radar: 'text-purple-300',
  objective: 'text-cyan-400 font-bold',
  door: 'text-cyan-300',
  tactic: 'text-sky-300',
  fire: 'text-orange-400 font-bold',
};

export function logToneClass(tone: LogTone): string {
  return LOG_TONE_CLASS[tone] ?? LOG_TONE_CLASS.neutral;
}
