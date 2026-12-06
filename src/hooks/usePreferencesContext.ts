import { createElement, useMemo, type ReactNode } from 'react';
import {
  PlayerProfileProvider,
  usePlayerProfile,
  type PlayerProfileContextValue,
} from './usePlayerProfileContext';
import {
  UiPreferencesProvider,
  useUiPreferences,
  type UiPreferencesContextValue,
} from './useUiPreferencesContext';

export {
  PlayerProfileProvider,
  UiPreferencesProvider,
  usePlayerProfile,
  useUiPreferences,
  type PlayerProfileContextValue,
  type UiPreferencesContextValue,
};

export interface PreferencesContextValue
  extends UiPreferencesContextValue,
    PlayerProfileContextValue {}

/**
 * Monte les deux contextes séparés : préférences UI/audio locales (`UiPreferencesProvider`)
 * et profil joueur synchronisé (`PlayerProfileProvider`).
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  return createElement(
    UiPreferencesProvider,
    null,
    createElement(PlayerProfileProvider, null, children),
  );
}

/**
 * @deprecated Façade de compatibilité combinant `useUiPreferences()` et `usePlayerProfile()`.
 * Tout composant ou page applicatif doit consommer directement le contexte granulaire requis.
 */
export function usePreferences(): PreferencesContextValue {
  const uiPrefs = useUiPreferences();
  const profile = usePlayerProfile();
  return useMemo<PreferencesContextValue>(
    () => ({ ...uiPrefs, ...profile }),
    [uiPrefs, profile],
  );
}
