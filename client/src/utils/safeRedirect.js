/**
 * Validates a redirect `next` query parameter to prevent open-redirect attacks.
 * Only internal paths starting with a single '/' (and not '//' or '/\') are allowed.
 */
export function getSafeNextPath(nextParam, fallback = '/') {
  if (typeof nextParam !== 'string') return fallback;
  const trimmed = nextParam.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  return trimmed;
}

export function getDefaultRouteForRole(role, nextParam = null) {
  if (role === 'ADMIN') return '/admin';
  if (role === 'SALES') return '/admin/leads';
  return getSafeNextPath(nextParam, '/');
}
