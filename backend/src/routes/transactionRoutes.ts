import { Router } from 'express';
import { z } from 'zod';
import type { TransactionService } from '../services/transactionService.js';

const createTxSchema = z.object({
  transactionType: z.enum(['income', 'expense', 'transfer']),
  amount: z.number().int().positive('Amount must be greater than Rp0').max(1_000_000_000_000),
  walletId: z.string().uuid('Valid wallet is required'),
  destinationWalletId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  merchant: z.string().trim().max(120).default(''),
  description: z.string().trim().max(240).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  transactionDatetime: z.string().datetime().optional(),
  inputSource: z.enum(['manual', 'receipt_scan', 'screenshot_scan', 'csv_import']).optional(),
  idempotencyKey: z.string().trim().min(4).max(128).nullable().optional(),
  receiptReference: z.string().trim().max(120).nullable().optional(),
  transferFee: z.number().int().min(0).max(100_000_000).optional(),
  feeCategoryId: z.string().uuid().nullable().optional(),
  rememberMerchantRule: z.boolean().optional(),
});

const updateTxSchema = z.object({
  transactionType: z.enum(['income', 'expense', 'transfer']).optional(),
  amount: z.number().int().positive('Amount must be greater than Rp0').max(1_000_000_000_000).optional(),
  walletId: z.string().uuid().optional(),
  destinationWalletId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  merchant: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(240).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  transactionDatetime: z.string().datetime().optional(),
});

export function createTransactionRouter(transactionService: TransactionService): Router {
  const router = Router();

  router.get('/suggestions', async (req, res, next) => {
    try {
      const suggestions = await transactionService.getQuickSuggestions(req.session!.user.id);
      res.json(suggestions);
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const q = req.query;
      const result = await transactionService.listTransactions(req.session!.user.id, {
        search: typeof q.search === 'string' ? q.search : undefined,
        type:
          q.type === 'income' || q.type === 'expense' || q.type === 'transfer'
            ? q.type
            : undefined,
        walletId: typeof q.walletId === 'string' && q.walletId ? q.walletId : undefined,
        categoryId: typeof q.categoryId === 'string' && q.categoryId ? q.categoryId : undefined,
        startDate:
          typeof q.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.startDate)
            ? q.startDate
            : undefined,
        endDate:
          typeof q.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.endDate)
            ? q.endDate
            : undefined,
        sort:
          q.sort === 'newest' ||
          q.sort === 'oldest' ||
          q.sort === 'amount_desc' ||
          q.sort === 'amount_asc'
            ? q.sort
            : 'newest',
        limit: typeof q.limit === 'string' ? Number.parseInt(q.limit, 10) || 30 : 30,
        offset: typeof q.offset === 'string' ? Number.parseInt(q.offset, 10) || 0 : 0,
        timezone: req.session!.user.timezone,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createTxSchema.parse(req.body);
      const result = await transactionService.createTransaction(req.session!.user.id, parsed);
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const transaction = await transactionService.getById(req.session!.user.id, req.params.id);
      res.json({ transaction });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateTxSchema.parse(req.body);
      const transaction = await transactionService.updateTransaction(
        req.session!.user.id,
        req.params.id,
        parsed
      );
      res.json({ transaction });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      await transactionService.deleteTransaction(req.session!.user.id, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
