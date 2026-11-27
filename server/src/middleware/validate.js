/**
 * Validates req.body, req.query, and/or req.params against Zod schemas
 * and replaces them with the parsed (trimmed, coerced) values.
 */
export function validate(schemas) {
  return async (req, _res, next) => {
    try {
      if (schemas.params) {
        req.params = await schemas.params.parseAsync(req.params);
      }
      if (schemas.query) {
        req.query = await schemas.query.parseAsync(req.query);
      }
      if (schemas.body) {
        req.body = await schemas.body.parseAsync(req.body);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
