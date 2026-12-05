import mongoose from 'mongoose';
import type { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from './env.js';

let memoryServer: MongoMemoryServer | null = null;
let connectionMode: 'atlas' | 'memory' = 'memory';

export async function connectDatabase(): Promise<{ mode: 'atlas' | 'memory'; uriLabel: string }> {
  if (mongoose.connection.readyState === 1) {
    return { mode: connectionMode, uriLabel: connectionMode === 'atlas' ? 'MongoDB Atlas' : 'Local MongoDB Engine' };
  }

  const useMemory = !env.mongodbUri || env.mongodbUri === 'memory';

  if (useMemory) {
    if (env.nodeEnv === 'production') {
      console.warn('[NEXUS DB] WARNING: MONGODB_URI not set in production; starting ephemeral memory MongoDB instance.');
    }
    const { MongoMemoryServer: MemServer } = await import('mongodb-memory-server');
    memoryServer = await MemServer.create({
      instance: {
        dbName: 'nexus_webintentos',
      },
    });
    const uri = memoryServer.getUri();
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
    });
    connectionMode = 'memory';
    console.log('[NEXUS DB] Connected to local MongoDB instance (mongodb-memory-server)');
    return { mode: 'memory', uriLabel: 'Local MongoDB Instance (Synthetic Demo)' };
  }

  await mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
  });
  connectionMode = 'atlas';
  console.log('[NEXUS DB] Connected to MongoDB Atlas');
  return { mode: 'atlas', uriLabel: 'MongoDB Atlas' };
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}

export function getDatabaseInfo() {
  const stateMap: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    status: stateMap[mongoose.connection.readyState] || 'unknown',
    mode: connectionMode,
    dbName: mongoose.connection.name || 'nexus_webintentos',
  };
}
