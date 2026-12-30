import { Router } from 'express';
import { z } from 'zod';
import type { GoalService } from '../services/goalService.js';
import type { BillService } from '../services/billService.js';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const createGoalSchema = z.object({
  name: z.string().trim().min(1, 'Goal name is required').max(100),
  targetAmount: z.number().int().positive('Target amount must be positive').max(1_000_000_000_000),
  savedAmount: z.number().int().min(0).max(1_000_000_000_000).optional(),
  targetDate: dateStr.nullable().optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const updateGoalSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  targetAmount: z.number().int().positive().max(1_000_000_000_000).optional(),
  savedAmount: z.number().int().min(0).max(1_000_000_000_000).optional(),
  targetDate: dateStr.nullable().optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const progressSchema = z.object({
  amount: z.number().int().positive('Amount must be positive').max(1_000_000_000_000),
  direction: z.enum(['add', 'subtract']).default('add'),
  note: z.string().trim().max(200).nullable().optional(),
});

export function createGoalRouter(goalService: GoalService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const data = await goalService.listGoals(req.session!.user.id);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createGoalSchema.parse(req.body);
      const goal = await goalService.createGoal(req.session!.user.id, parsed);
      res.status(201).json({ goal });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateGoalSchema.parse(req.body);
      const goal = await goalService.updateGoal(req.session!.user.id, req.params.id, parsed);
      res.json({ goal });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/progress', async (req, res, next) => {
    try {
      const parsed = progressSchema.parse(req.body);
      const goal = await goalService.recordProgress(req.session!.user.id, req.params.id, parsed);
      res.json({ goal });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await goalService.deleteGoal(req.session!.user.id, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const createBillSchema = z.object({
  name: z.string().trim().min(1, 'Bill name is required').max(100),
  amount: z.number().int().positive('Bill amount must be positive').max(1_000_000_000_000),
  dueDate: dateStr,
  frequency: z.enum(['once', 'weekly', 'monthly']),
  walletId: z.string().uuid('Valid wallet is required'),
  categoryId: z.string().uuid('Valid expense category is required'),
  icon: z.string().trim().min(1).max(32).optional(),
});

const updateBillSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  amount: z.number().int().positive().max(1_000_000_000_000).optional(),
  dueDate: dateStr.optional(),
  frequency: z.enum(['once', 'weekly', 'monthly']).optional(),
  walletId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  icon: z.string().trim().min(1).max(32).optional(),
});

const payBillSchema = z.object({
  dueDate: dateStr,
  amount: z.number().int().positive().max(1_000_000_000_000).optional(),
  walletId: z.string().uuid().optional(),
  paidDate: dateStr.optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export function createBillRouter(billService: BillService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const data = await billService.listBills(req.session!.user.id, req.session!.user.timezone);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createBillSchema.parse(req.body);
      const bill = await billService.createBill(
        req.session!.user.id,
        parsed,
        req.session!.user.timezone
      );
      res.status(201).json({ bill });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateBillSchema.parse(req.body);
      const bill = await billService.updateBill(
        req.session!.user.id,
        req.params.id,
        parsed,
        req.session!.user.timezone
      );
      res.json({ bill });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/pay', async (req, res, next) => {
    try {
      const parsed = payBillSchema.parse(req.body);
      const result = await billService.payBill(
        req.session!.user.id,
        req.params.id,
        parsed,
        req.session!.user.timezone
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await billService.deleteBill(req.session!.user.id, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
