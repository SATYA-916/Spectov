import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth.js';
import { UserRole } from '../models/User.js';

export const ROLE_CAPABILITIES: Record<
  UserRole,
  {
    label: string;
    description: string;
    permissions: string[];
    restricted: string[];
  }
> = {
  ADMIN: {
    label: 'Workspace Administrator',
    description: 'Full operational control across analytics, order lifecycle, refunds, and user role governance.',
    permissions: [
      'read:transactions',
      'read:orders',
      'read:products',
      'read:customers',
      'analyze:data',
      'report:generate',
      'report:export',
      'write:order_status',
      'write:refund',
      'admin:manage_roles',
    ],
    restricted: [],
  },
  MANAGER: {
    label: 'Operations Manager',
    description: 'Authorized to investigate records, generate reports, update order statuses, and approve refunds.',
    permissions: [
      'read:transactions',
      'read:orders',
      'read:products',
      'read:customers',
      'analyze:data',
      'report:generate',
      'report:export',
      'write:order_status',
      'write:refund',
    ],
    restricted: ['admin:manage_roles'],
  },
  ANALYST: {
    label: 'Business Analyst',
    description: 'Read-only analytical access to investigate transactions, compare products, and export reports. Cannot alter orders or issue refunds.',
    permissions: [
      'read:transactions',
      'read:orders',
      'read:products',
      'read:customers',
      'analyze:data',
      'report:generate',
      'report:export',
    ],
    restricted: ['write:order_status', 'write:refund', 'admin:manage_roles'],
  },
};

export function hasPermission(role: UserRole, requiredPermissions: string[]): boolean {
  const userPerms = ROLE_CAPABILITIES[role]?.permissions || [];
  return requiredPermissions.every((perm) => userPerms.includes(perm));
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required', message: 'Please sign in first.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: 'Insufficient permissions',
        message: `Your current role (${req.user.role}) does not have permission for this action.`,
      });
      return;
    }
    next();
  };
}
