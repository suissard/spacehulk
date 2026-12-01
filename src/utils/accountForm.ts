/** Erreur de saisie avant envoi : confirmation du mot de passe à l'inscription. */
export function passwordMismatchError(
  mode: 'login' | 'register',
  password: string,
  passwordConfirm: string,
): string | null {
  if (mode !== 'register') return null;
  return password === passwordConfirm ? null : 'Les mots de passe ne correspondent pas.';
}
