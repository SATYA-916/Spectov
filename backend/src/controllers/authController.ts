import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, UserRole } from '../models/User.js';
import { AuthenticatedRequest, signAuthToken } from '../middleware/auth.js';
import { ROLE_CAPABILITIES } from '../middleware/rbac.js';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

const DemoSwitchSchema = z.object({
  role: z.enum(['ANALYST', 'MANAGER', 'ADMIN']).default('ANALYST'),
});

export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = LoginSchema.parse(req.body);
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    res.status(401).json({
      error: 'Invalid credentials',
      message: 'No account matched that email and password combination.',
    });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({
      error: 'Invalid credentials',
      message: 'No account matched that email and password combination.',
    });
    return;
  }

  const authUser = {
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    workspaceName: user.workspaceName,
  };
  const token = signAuthToken(authUser);

  res.json({
    token,
    user: {
      ...authUser,
      department: user.department,
      capabilities: ROLE_CAPABILITIES[user.role],
    },
  });
}

export async function demoSession(req: Request, res: Response): Promise<void> {
  const { role } = DemoSwitchSchema.parse(req.body || {});
  const user = await User.findOne({ role: role as UserRole, isDemoUser: true });
  if (!user) {
    res.status(404).json({
      error: 'Demo user unavailable',
      message: 'Demo accounts have not been seeded yet.',
    });
    return;
  }

  const authUser = {
    userId: user._id.toString(),
    email: user.email,
    name: user.name,
    role: user.role,
    workspaceName: user.workspaceName,
  };
  const token = signAuthToken(authUser);

  res.json({
    token,
    user: {
      ...authUser,
      department: user.department,
      capabilities: ROLE_CAPABILITIES[user.role],
    },
  });
}

export async function getMe(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const user = await User.findById(req.user.userId).lean();
  const role = user?.role || req.user.role;
  res.json({
    user: {
      userId: req.user.userId,
      email: user?.email || req.user.email,
      name: user?.name || req.user.name,
      role,
      department: user?.department || 'Operations',
      workspaceName: user?.workspaceName || req.user.workspaceName,
      capabilities: ROLE_CAPABILITIES[role],
    },
  });
}
