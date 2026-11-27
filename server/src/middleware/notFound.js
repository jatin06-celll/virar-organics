/**
 * Catch-all middleware for unknown routes; returns the contract JSON 404.
 */
export function notFound(req, res) {
  res.status(404).json({
    message: `Route ${req.method} ${req.originalUrl} not found`,
    code: 'NOT_FOUND',
  });
}
