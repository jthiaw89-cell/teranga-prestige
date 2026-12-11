import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export class AppApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function requestContextAndLogger(req: Request, res: Response, next: NextFunction): void {
  const existingId =
    typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()
      ? req.headers['x-request-id'].trim().slice(0, 64)
      : '';
  const requestId = existingId || crypto.randomUUID();
  (req as Request & { requestId?: string }).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startMs = Date.now();
  res.on('finish', () => {
    if (!req.path.startsWith('/api') && req.path !== '/health') return;
    if (process.env.NODE_ENV === 'test' || process.env.QUIET_API_LOGS === 'true') return;
    const durationMs = Date.now() - startMs;
    const status = res.statusCode;
    // Never log query strings with tokens, authorization headers, or request bodies
    if (status >= 500 || process.env.LOG_ALL_API_REQUESTS === 'true') {
      console.log(
        JSON.stringify({
          level: status >= 500 ? 'error' : 'info',
          requestId,
          method: req.method,
          path: req.path,
          status,
          durationMs,
          timestamp: new Date().toISOString(),
        }),
      );
    }
  });

  next();
}

export function jsonSyntaxErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (
    err instanceof SyntaxError &&
    typeof (err as { status?: number }).status === 'number' &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      ok: false,
      error: 'Corps JSON malformé ou invalide.',
      code: 'INVALID_JSON',
    });
    return;
  }
  next(err);
}

export function centralErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  const requestId = (req as Request & { requestId?: string }).requestId;
  if (err instanceof AppApiError) {
    res.status(err.status).json({
      ok: false,
      error: err.message,
      code: err.code,
      requestId,
    });
    return;
  }

  console.error('[Server Error]', {
    requestId,
    path: req.path,
    method: req.method,
    message: err instanceof Error ? err.message : String(err),
  });

  res.status(500).json({
    ok: false,
    error: 'Erreur interne du serveur.',
    code: 'INTERNAL_SERVER_ERROR',
    requestId,
  });
}
