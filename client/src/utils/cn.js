/**
 * Joins truthy class names into a single space-separated string.
 */
export function cn(...classes) {
  return classes.flat().filter(Boolean).join(' ');
}
