import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation error',
      message: 'The submitted request parameters did not match the expected structure.',
      details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'An unexpected error occurred';
  console.error('[NEXUS ERROR]', err);

  res.status(500).json({
    error: 'Internal server error',
    message: 'NEXUS encountered an unexpected issue processing your request. Please retry or review the audit trail.',
  });
}
