const { ApiError } = require('./api-error');

const validateBody = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);

  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
    return next(new ApiError(400, 'Validation failed', details));
  }

  req.body = result.data;
  return next();
};

module.exports = { validateBody };
