import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ensureSeeded } from '../services/seedService.js';

async function runSeed() {
  try {
    await connectDatabase();
    const result = await ensureSeeded(true);
    console.log('[NEXUS SEED] Synthetic dataset initialized:', result.counts);
  } catch (err) {
    console.error('[NEXUS SEED] Failed:', err);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

runSeed();
