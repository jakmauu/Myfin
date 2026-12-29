import { loadConfig } from '../backend/dist/config.js';
import { createApp } from '../backend/dist/app.js';

let appPromise;

function getApp() {
  if (!appPromise) {
    const config = loadConfig();
    appPromise = createApp(config).then((instance) => instance.app);
  }
  return appPromise;
}

export default async function handler(req, res) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (err) {
    console.error('[MYFIN VERCEL INIT ERROR]', err instanceof Error ? err.message : err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: {
          code: 'SERVER_MISCONFIGURED',
          message:
            err instanceof Error
              ? err.message
              : 'Server initialization failed. Check Vercel environment variables.',
        },
      })
    );
  }
}
