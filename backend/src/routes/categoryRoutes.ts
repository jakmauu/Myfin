import { Router } from 'express';
import { z } from 'zod';
import type { CategoryService } from '../services/categoryService.js';
import type { MerchantRuleService } from '../services/merchantRuleService.js';

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(50),
  transactionType: z.enum(['income', 'expense']),
  icon: z.string().trim().min(1).max(32).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  isArchived: z.boolean().optional(),
});

export function createCategoryRouter(categoryService: CategoryService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const includeArchived = req.query.includeArchived === 'true';
      const transactionType =
        req.query.type === 'income' || req.query.type === 'expense' ? req.query.type : undefined;
      const categories = await categoryService.listCategories(req.session!.user.id, {
        includeArchived,
        transactionType,
      });
      res.json({ categories });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createCategorySchema.parse(req.body);
      const category = await categoryService.createCategory(req.session!.user.id, parsed);
      res.status(201).json({ category });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateCategorySchema.parse(req.body);
      const category = await categoryService.updateCategory(
        req.session!.user.id,
        req.params.id,
        parsed
      );
      res.json({ category });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const createRuleSchema = z.object({
  merchantPattern: z.string().trim().min(1, 'Pattern is required').max(100),
  categoryId: z.string().uuid('Valid category is required'),
  matchType: z.enum(['confirmed', 'exact', 'keyword']).default('keyword'),
  priority: z.number().int().min(1).max(1000).optional(),
});

const updateRuleSchema = z.object({
  merchantPattern: z.string().trim().min(1).max(100).optional(),
  categoryId: z.string().uuid().optional(),
  matchType: z.enum(['confirmed', 'exact', 'keyword']).optional(),
  priority: z.number().int().min(1).max(1000).optional(),
});

export function createMerchantRuleRouter(merchantRuleService: MerchantRuleService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const rules = await merchantRuleService.listRules(req.session!.user.id);
      res.json({ rules });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createRuleSchema.parse(req.body);
      const rule = await merchantRuleService.upsertRule(req.session!.user.id, parsed);
      res.status(201).json({ rule });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateRuleSchema.parse(req.body);
      const rule = await merchantRuleService.updateRule(req.session!.user.id, req.params.id, parsed);
      res.json({ rule });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await merchantRuleService.deleteRule(req.session!.user.id, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
