import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { AuthService, SessionContext } from '../services/authService.js';
import { safeEqual } from '../utils/crypto.js';
import { forbidden, HttpError, unauthorized } from '../utils/errors.js';

export const SESSION_COOKIE_NAME = 'myfin_session';

declare global {
  namespace Express {
    interface Request {
      session?: SessionContext;
    }
  }
}

export function createAuthMiddleware(authService: AuthService) {
  async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
      const token = req.cookies?.[SESSION_COOKIE_NAME];
      if (!token || typeof token !== 'string') {
        next(unauthorized('Authentication required.'));
        return;
      }
      const session = await authService.getSession(token);
      if (!session) {
        next(unauthorized('Session expired or invalid. Please sign in again.', 'SESSION_EXPIRED'));
        return;
      }
      req.session = session;
      next();
    } catch (err) {
      next(err);
    }
  }

  function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    const session = req.session;
    if (!session) {
      next(unauthorized('Authentication required.'));
      return;
    }
    const headerToken = req.get('x-csrf-token');
    if (!headerToken || !safeEqual(headerToken, session.csrfToken)) {
      next(forbidden('Invalid or missing CSRF token.', 'INVALID_CSRF'));
      return;
    }
    next();
  }

  return { requireAuth, requireCsrf };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: err.errors[0]?.message || 'Validation failed.',
        details: err.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        })),
      },
    });
    return;
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === 'LIMIT_FILE_SIZE'
  ) {
    res.status(413).json({
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded file exceeds the maximum allowed size.',
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error';
  if (process.env.NODE_ENV !== 'test') {
    console.error('[MYFIN API ERROR]', message);
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    },
  });
}
