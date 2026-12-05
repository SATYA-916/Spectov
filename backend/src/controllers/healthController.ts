import { Request, Response } from 'express';
import { getDatabaseInfo } from '../config/database.js';
import { env } from '../config/env.js';
import { ensureSeeded } from '../services/seedService.js';
import { User } from '../models/User.js';
import { Customer } from '../models/Customer.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { Transaction } from '../models/Transaction.js';

export async function getHealth(_req: Request, res: Response): Promise<void> {
  try {
    const dbInfo = getDatabaseInfo();
    if (dbInfo.status !== 'connected') {
      res.status(503).json({
        status: 'degraded',
        service: 'nexus-webintentos-api',
        database: { ...dbInfo, seeded: false },
        ai: {
          geminiConfigured: Boolean(env.geminiApiKey),
          model: env.geminiModel,
          mode: env.geminiApiKey ? 'gemini' : 'demo_fallback',
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    let [users, customers, products, orders, transactions] = await Promise.all([
      User.countDocuments(),
      Customer.countDocuments(),
      Product.countDocuments(),
      Order.countDocuments(),
      Transaction.countDocuments(),
    ]);

    if (users < 3 || customers === 0 || products === 0 || orders === 0 || transactions === 0) {
      const seedRes = await ensureSeeded(false);
      users = seedRes.counts.users ?? users;
      customers = seedRes.counts.customers ?? customers;
      products = seedRes.counts.products ?? products;
      orders = seedRes.counts.orders ?? orders;
      transactions = seedRes.counts.transactions ?? transactions;
    }

    const seeded = users >= 3 && customers > 0 && products > 0 && orders > 0 && transactions > 0;

    res.status(seeded ? 200 : 503).json({
      status: seeded ? 'ok' : 'seeding',
      service: 'nexus-webintentos-api',
      database: {
        ...dbInfo,
        seeded,
        counts: { users, customers, products, orders, transactions },
      },
      ai: {
        geminiConfigured: Boolean(env.geminiApiKey),
        model: env.geminiModel,
        mode: env.geminiApiKey ? 'gemini' : 'demo_fallback',
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      service: 'nexus-webintentos-api',
      message: err instanceof Error ? err.message : 'Health check failed',
      timestamp: new Date().toISOString(),
    });
  }
}

export async function resetDemoWorkspace(_req: Request, res: Response): Promise<void> {
  const result = await ensureSeeded(true);
  res.json({
    message: 'Synthetic demo workspace reset cleanly.',
    counts: result.counts,
  });
}
