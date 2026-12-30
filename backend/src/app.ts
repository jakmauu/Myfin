import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import { DatabaseManager } from './database/connection.js';
import { runMigrations } from './database/migrate.js';
import { createAuthMiddleware, errorHandler } from './middleware/auth.js';
import { AuthService } from './services/authService.js';
import { WalletService } from './services/walletService.js';
import { CategoryService } from './services/categoryService.js';
import { MerchantRuleService } from './services/merchantRuleService.js';
import { TransactionService } from './services/transactionService.js';
import { BudgetService } from './services/budgetService.js';
import { AnalyticsService } from './services/analyticsService.js';
import { DataService } from './services/dataService.js';
import { GoalService } from './services/goalService.js';
import { BillService } from './services/billService.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createWalletRouter } from './routes/walletRoutes.js';
import { createTransactionRouter } from './routes/transactionRoutes.js';
import { createCategoryRouter, createMerchantRuleRouter } from './routes/categoryRoutes.js';
import { createAnalyticsRouter, createBudgetRouter } from './routes/budgetAndAnalyticsRoutes.js';
import { createDataRouter } from './routes/dataRoutes.js';
import { createBillRouter, createGoalRouter } from './routes/planningRoutes.js';

export interface AppInstance {
  app: express.Express;
  dbManager: DatabaseManager;
  authService: AuthService;
}

export async function createApp(
  config: AppConfig,
  existingDbManager?: DatabaseManager
): Promise<AppInstance> {
  const dbManager =
    existingDbManager ??
    new DatabaseManager({
      databasePath: config.databasePath,
      tursoDatabaseUrl: config.tursoDatabaseUrl,
      tursoAuthToken: config.tursoAuthToken,
    });

  await runMigrations(dbManager);

  const authService = new AuthService(dbManager, config);
  const walletService = new WalletService(dbManager);
  const categoryService = new CategoryService(dbManager);
  const merchantRuleService = new MerchantRuleService(dbManager);
  const transactionService = new TransactionService(dbManager);
  const budgetService = new BudgetService(dbManager);
  const analyticsService = new AnalyticsService(dbManager);
  const dataService = new DataService(dbManager);
  const goalService = new GoalService(dbManager);
  const billService = new BillService(dbManager);

  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', config.trustProxy);
  }

  app.use(
    helmet({
      contentSecurityPolicy: config.isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'wasm-unsafe-eval'", 'blob:'],
              workerSrc: ["'self'", 'blob:'],
              connectSrc: [
                "'self'",
                'https://cdn.jsdelivr.net',
                'https://tessdata.projectnaptha.com',
              ],
              imgSrc: ["'self'", 'data:', 'blob:'],
              styleSrc: ["'self'", "'unsafe-inline'"],
              fontSrc: ["'self'", 'data:'],
              frameAncestors: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await dbManager.queryOne('SELECT 1 AS ok');
      res.json({
        status: 'ok',
        version: config.appVersion,
        storage: dbManager.isRemote ? 'turso-libsql' : 'local-sqlite',
      });
    } catch {
      res.status(503).json({ status: 'error' });
    }
  });

  const { requireAuth, requireCsrf } = createAuthMiddleware(authService);

  app.use('/api/auth', createAuthRouter(authService, config, requireAuth, requireCsrf));
  app.use('/api/wallets', requireAuth, requireCsrf, createWalletRouter(walletService));
  app.use('/api/transactions', requireAuth, requireCsrf, createTransactionRouter(transactionService));
  app.use('/api/categories', requireAuth, requireCsrf, createCategoryRouter(categoryService));
  app.use(
    '/api/merchant-rules',
    requireAuth,
    requireCsrf,
    createMerchantRuleRouter(merchantRuleService)
  );
  app.use('/api/budgets', requireAuth, requireCsrf, createBudgetRouter(budgetService));
  app.use('/api/analytics', requireAuth, requireCsrf, createAnalyticsRouter(analyticsService));
  app.use('/api/goals', requireAuth, requireCsrf, createGoalRouter(goalService));
  app.use('/api/bills', requireAuth, requireCsrf, createBillRouter(billService));
  app.use('/api', requireAuth, requireCsrf, createDataRouter(dataService, config));

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
      },
    });
  });

  // In non-Vercel self-hosted production, Express serves the compiled Vite PWA directly.
  // On Vercel, static assets from frontend/dist are served directly by Vercel's edge CDN.
  if (!config.isVercel) {
    const frontendDistCandidates = [
      path.resolve(process.cwd(), '../frontend/dist'),
      path.resolve(process.cwd(), 'frontend/dist'),
    ];
    const frontendDist = frontendDistCandidates.find((p) =>
      fs.existsSync(path.join(p, 'index.html'))
    );

    if (frontendDist) {
      app.use(
        express.static(frontendDist, {
          index: false,
          maxAge: '7d',
        })
      );

      app.get('*', (_req, res) => {
        res.sendFile(path.join(frontendDist, 'index.html'));
      });
    }
  }

  app.use(errorHandler);

  return { app, dbManager, authService };
}

// Default Express app for Vercel Express Service (auto-detected from src/app.ts)
let cachedVercelApp: Promise<express.Express> | null = null;

function getVercelApp(): Promise<express.Express> {
  if (!cachedVercelApp) {
    cachedVercelApp = (async () => {
      const { loadConfig } = await import('./config.js');
      const config = loadConfig();
      const instance = await createApp(config);
      return instance.app;
    })().catch((err) => {
      cachedVercelApp = null;
      throw err;
    });
  }
  return cachedVercelApp;
}

const vercelApp = express();
vercelApp.use(async (req, res, next) => {
  try {
    const app = await getVercelApp();
    app(req, res, next);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[MYFIN VERCEL INIT ERROR]', msg);
    res.status(500).json({
      error: {
        code: 'SERVER_INIT_ERROR',
        message: msg,
      },
    });
  }
});

export default vercelApp;

