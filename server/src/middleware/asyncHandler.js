/**
 * Wraps an async Express handler so rejected promises are passed to next()
 * instead of becoming unhandled rejections in Express 4.
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
