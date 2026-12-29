import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import type { AuthService } from '../services/authService.js';
import { SESSION_COOKIE_NAME } from '../middleware/auth.js';
import { safeEqual } from '../utils/crypto.js';
import { conflict, forbidden } from '../utils/errors.js';

const loginSchema = z.object({
  username: z.string().min(1, 'Username is required').max(64),
  password: z.string().min(1, 'Password is required').max(256),
});

const setupSchema = z.object({
  setupToken: z.string().min(8, 'Setup token is required').max(256),
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(32),
  password: z.string().min(10, 'Password must be at least 10 characters long').max(256),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(10, 'New password must be at least 10 characters long').max(256),
});

const updateSettingsSchema = z.object({
  defaultWalletId: z.string().uuid().nullable().optional(),
  timezone: z.string().min(2).max(64).optional(),
  theme: z.enum(['dark', 'light']).optional(),
  retainReceipts: z.boolean().optional(),
});

export function createAuthRouter(
  authService: AuthService,
  config: AppConfig,
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'],
  requireCsrf: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireCsrf']
): Router {
  const router = Router();

  const loginLimiter = rateLimit({
    windowMs: config.loginRateLimitWindowMs,
    max: config.loginRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many login attempts. Please wait a few minutes and try again.',
      },
    },
  });

  router.get('/status', async (_req, res, next) => {
    try {
      const initialized = await authService.hasAnyUser();
      res.json({
        initialized,
        webSetupEnabled: !initialized && config.setupToken.length >= 12,
        version: config.appVersion,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * One-time secure account initialization for serverless deployments (e.g. Vercel).
   * Only succeeds when ZERO users exist AND the request supplies the exact MYFIN_SETUP_TOKEN env var.
   */
  router.post('/setup', loginLimiter, async (req, res, next) => {
    try {
      if (!config.setupToken || config.setupToken.length < 12) {
        throw forbidden('Web setup is disabled. Set MYFIN_SETUP_TOKEN or use CLI setup-user.');
      }
      if (await authService.hasAnyUser()) {
        throw conflict('Account is already initialized.');
      }

      const parsed = setupSchema.parse(req.body);
      if (!safeEqual(parsed.setupToken, config.setupToken)) {
        throw forbidden('Invalid setup token.', 'INVALID_SETUP_TOKEN');
      }

      await authService.createInitialUser(parsed.username, parsed.password);
      const loginResult = await authService.login(
        parsed.username,
        parsed.password,
        req.get('user-agent')
      );

      res.cookie(SESSION_COOKIE_NAME, loginResult.sessionToken, {
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: 'lax',
        path: '/',
        expires: new Date(loginResult.expiresAt),
      });

      res.status(201).json({
        user: loginResult.user,
        csrfToken: loginResult.csrfToken,
        expiresAt: loginResult.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.parse(req.body);
      const result = await authService.login(
        parsed.username,
        parsed.password,
        req.get('user-agent')
      );

      res.cookie(SESSION_COOKIE_NAME, result.sessionToken, {
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: 'lax',
        path: '/',
        expires: new Date(result.expiresAt),
      });

      res.json({
        user: result.user,
        csrfToken: result.csrfToken,
        expiresAt: result.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const token = req.cookies?.[SESSION_COOKIE_NAME];
      if (typeof token === 'string') {
        await authService.logout(token);
      }
      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: 'lax',
        path: '/',
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    const session = req.session!;
    res.json({
      user: session.user,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      version: config.appVersion,
    });
  });

  router.post('/change-password', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = changePasswordSchema.parse(req.body);
      const session = req.session!;
      await authService.changePassword(
        session.user.id,
        parsed.currentPassword,
        parsed.newPassword,
        session.tokenHash
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/settings', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = updateSettingsSchema.parse(req.body);
      const updated = await authService.updateSettings(req.session!.user.id, parsed);
      res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
