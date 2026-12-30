import { Router } from 'express';
import { z } from 'zod';
import type { BudgetService } from '../services/budgetService.js';
import type { AnalyticsService, AnalyticsRangeParams } from '../services/analyticsService.js';

const upsertBudgetSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/, 'Period must be YYYY-MM'),
  categoryId: z.string().uuid().nullable().optional(),
  amount: z.number().int().positive('Budget amount must be positive').max(1_000_000_000_000),
});

const updateBudgetSchema = z.object({
  amount: z.number().int().positive('Budget amount must be positive').max(1_000_000_000_000),
});

export function createBudgetRouter(budgetService: BudgetService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const period = typeof req.query.period === 'string' ? req.query.period : undefined;
      const data = await budgetService.getBudgetsForPeriod(
        req.session!.user.id,
        period,
        req.session!.user.timezone
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = upsertBudgetSchema.parse(req.body);
      const budget = await budgetService.upsertBudget(
        req.session!.user.id,
        parsed,
        req.session!.user.timezone
      );
      res.status(201).json({ budget });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateBudgetSchema.parse(req.body);
      const budget = await budgetService.updateBudget(
        req.session!.user.id,
        req.params.id,
        parsed.amount,
        req.session!.user.timezone
      );
      res.json({ budget });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await budgetService.deleteBudget(req.session!.user.id, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

function parseAnalyticsParams(query: Record<string, unknown>): AnalyticsRangeParams {
  const range =
    query.range === 'week' ||
    query.range === 'month' ||
    query.range === 'year' ||
    query.range === 'custom'
      ? query.range
      : 'month';

  const granularity =
    query.granularity === 'daily' ||
    query.granularity === 'weekly' ||
    query.granularity === 'monthly'
      ? query.granularity
      : undefined;

  return {
    range,
    period: typeof query.period === 'string' ? query.period : undefined,
    startDate:
      typeof query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.startDate)
        ? query.startDate
        : undefined,
    endDate:
      typeof query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.endDate)
        ? query.endDate
        : undefined,
    granularity,
  };
}

export function createAnalyticsRouter(analyticsService: AnalyticsService): Router {
  const router = Router();

  router.get('/overview', async (req, res, next) => {
    try {
      const params = parseAnalyticsParams(req.query as Record<string, unknown>);
      const overview = await analyticsService.getOverview(
        req.session!.user.id,
        req.session!.user.timezone,
        params
      );
      res.json(overview);
    } catch (err) {
      next(err);
    }
  });

  router.get('/categories', async (req, res, next) => {
    try {
      const params = parseAnalyticsParams(req.query as Record<string, unknown>);
      const data = await analyticsService.getCategoryBreakdown(
        req.session!.user.id,
        req.session!.user.timezone,
        params
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/trends', async (req, res, next) => {
    try {
      const params = parseAnalyticsParams(req.query as Record<string, unknown>);
      const data = await analyticsService.getTrends(
        req.session!.user.id,
        req.session!.user.timezone,
        params
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/wallets', async (req, res, next) => {
    try {
      const params = parseAnalyticsParams(req.query as Record<string, unknown>);
      const wallets = await analyticsService.getWalletAnalytics(
        req.session!.user.id,
        req.session!.user.timezone,
        params
      );
      res.json({ wallets });
    } catch (err) {
      next(err);
    }
  });

  router.get('/calendar', async (req, res, next) => {
    try {
      const period = typeof req.query.period === 'string' ? req.query.period : undefined;
      const data = await analyticsService.getSpendingCalendar(
        req.session!.user.id,
        req.session!.user.timezone,
        period
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/pace', async (req, res, next) => {
    try {
      const period = typeof req.query.period === 'string' ? req.query.period : undefined;
      const data = await analyticsService.getSpendingPace(
        req.session!.user.id,
        req.session!.user.timezone,
        period
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/flow', async (req, res, next) => {
    try {
      const period = typeof req.query.period === 'string' ? req.query.period : undefined;
      const data = await analyticsService.getMoneyFlow(
        req.session!.user.id,
        req.session!.user.timezone,
        period
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.get('/recap', async (req, res, next) => {
    try {
      const period = typeof req.query.period === 'string' ? req.query.period : undefined;
      const data = await analyticsService.getMonthlyRecap(
        req.session!.user.id,
        req.session!.user.timezone,
        period
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
