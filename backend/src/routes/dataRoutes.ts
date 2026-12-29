import { Router } from 'express';
import multer from 'multer';
import { getPeriodInTz } from '@myfin/shared';
import type { AppConfig } from '../config.js';
import type { DataService } from '../services/dataService.js';
import { SESSION_COOKIE_NAME } from '../middleware/auth.js';
import { badRequest } from '../utils/errors.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB max backup snapshot
    files: 1,
  },
});

export function createDataRouter(dataService: DataService, config: AppConfig): Router {
  const router = Router();

  router.get('/export/transactions', async (req, res, next) => {
    try {
      const startDate =
        typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
          ? req.query.startDate
          : undefined;
      const endDate =
        typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
          ? req.query.endDate
          : undefined;
      const period =
        typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period)
          ? req.query.period
          : undefined;

      const csv = await dataService.exportTransactionsCsv(
        req.session!.user.id,
        req.session!.user.timezone,
        { startDate, endDate, period }
      );

      const suffix = period || (startDate && endDate ? `${startDate}_to_${endDate}` : 'all');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="myfin-transactions-${suffix}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  router.get('/export/monthly-report', async (req, res, next) => {
    try {
      const period =
        typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period)
          ? req.query.period
          : getPeriodInTz(new Date(), req.session!.user.timezone);

      const csv = await dataService.exportMonthlyReportCsv(
        req.session!.user.id,
        req.session!.user.timezone,
        period
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="myfin-monthly-report-${period}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  router.get('/backup', async (_req, res, next) => {
    try {
      const { payload, filename } = await dataService.createBackupSnapshot();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(payload);
    } catch (err) {
      next(err);
    }
  });

  router.post('/restore', upload.single('backup'), async (req, res, next) => {
    try {
      const confirmed =
        req.body?.confirm === 'RESTORE' || req.get('x-confirm-restore') === 'RESTORE';
      if (!confirmed) {
        throw badRequest('Explicit restore confirmation ("RESTORE") is required.');
      }

      const fileBuffer = req.file?.buffer;
      if (!fileBuffer) {
        throw badRequest('Please upload a MYFIN JSON backup file.');
      }

      const result = await dataService.restoreFromBackupBuffer(fileBuffer);

      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: 'lax',
        path: '/',
      });

      res.json({
        ok: true,
        message: 'Database restored successfully. Please sign in again.',
        restoredSchemaVersion: result.restoredSchemaVersion,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
