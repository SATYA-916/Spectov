import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { ensureSeeded } from './services/seedService.js';

async function bootstrap() {
  try {
    const db = await connectDatabase();
    const seedResult = await ensureSeeded(false);
    console.log(
      `[NEXUS] Database ready (${db.uriLabel}). Seeded=${seedResult.seeded}. Counts=`,
      seedResult.counts
    );

    const app = createApp();
    app.listen(env.port, () => {
      console.log(`[NEXUS API] Listening on http://localhost:${env.port}`);
      console.log(
        `[NEXUS AI] Mode: ${env.geminiApiKey ? `Google Gemini (${env.geminiModel})` : 'Demo Intent Engine (Fallback)'}`
      );
    });
  } catch (err) {
    console.error('[NEXUS] Failed to start server:', err);
    process.exit(1);
  }
}

bootstrap();
