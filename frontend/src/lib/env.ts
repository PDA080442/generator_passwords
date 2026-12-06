/** НФТ-СОВ-01, ФТ-01.6: без secure context и WebCrypto генерация не выполняется. */
export function environmentProblem(): 'insecure-context' | 'no-crypto' | null {
  if (typeof window === 'undefined') return null;
  if (window.isSecureContext === false) return 'insecure-context';
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function')
    return 'no-crypto';
  return null;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}
