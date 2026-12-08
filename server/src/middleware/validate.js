import { badRequest } from '../errors.js';

/**
 * Valide req[source] avec un schéma Zod. Les données nettoyées sont placées dans req.valid[source].
 * @param {'body' | 'query' | 'params'} source
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return next(badRequest('Certaines données sont invalides.', details));
    }
    req.valid = { ...req.valid, [source]: result.data };
    return next();
  };
}
