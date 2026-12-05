import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UserRole } from '../models/User.js';

export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  workspaceName: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function signAuthToken(payload: AuthUser): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '24h' });
}

export function authenticateJWT(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required',
      message: 'Please sign in or activate a demo session to access NEXUS.',
    });
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthUser;
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({
      error: 'Invalid or expired session',
      message: 'Your session expired. Reconnecting to your workspace session.',
    });
  }
}
