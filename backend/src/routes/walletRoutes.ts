import { Router } from 'express';
import { z } from 'zod';
import type { WalletService } from '../services/walletService.js';

const walletTypeEnum = z.enum(['bank', 'ewallet', 'cash', 'savings', 'other']);

const createWalletSchema = z.object({
  name: z.string().trim().min(1, 'Wallet name is required').max(60),
  type: walletTypeEnum,
  openingBalance: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000),
  openingBalanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const updateWalletSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  type: walletTypeEnum.optional(),
  openingBalance: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).optional(),
  openingBalanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const archiveWalletSchema = z.object({
  isArchived: z.boolean().optional(),
});

const adjustBalanceSchema = z.object({
  targetBalance: z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000),
  reason: z.string().trim().min(2, 'Please provide a brief reason for the adjustment').max(200),
  adjustedAt: z.string().datetime().optional(),
});

export function createWalletRouter(walletService: WalletService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const includeArchived = req.query.includeArchived === 'true';
      const wallets = await walletService.listWallets(req.session!.user.id, includeArchived);
      res.json({ wallets });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createWalletSchema.parse(req.body);
      const wallet = await walletService.createWallet(req.session!.user.id, parsed);
      res.status(201).json({ wallet });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const wallet = await walletService.getWalletDetail(req.session!.user.id, req.params.id);
      res.json({ wallet });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const parsed = updateWalletSchema.parse(req.body);
      const wallet = await walletService.updateWallet(req.session!.user.id, req.params.id, parsed);
      res.json({ wallet });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/archive', async (req, res, next) => {
    try {
      const parsed = archiveWalletSchema.parse(req.body ?? {});
      const wallet = await walletService.archiveWallet(
        req.session!.user.id,
        req.params.id,
        parsed.isArchived ?? true
      );
      res.json({ wallet });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/adjust', async (req, res, next) => {
    try {
      const parsed = adjustBalanceSchema.parse(req.body);
      const wallet = await walletService.adjustBalance(req.session!.user.id, req.params.id, parsed);
      res.json({ wallet });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
