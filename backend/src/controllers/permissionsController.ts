import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { ROLE_CAPABILITIES } from '../middleware/rbac.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';

const UpdateRoleSchema = z.object({
  role: z.enum(['ADMIN', 'MANAGER', 'ANALYST']),
});

export async function getPermissionsOverview(req: AuthenticatedRequest, res: Response): Promise<void> {
  const users = await User.find({})
    .select('_id name email role department workspaceName isDemoUser')
    .sort({ role: 1 })
    .lean();

  res.json({
    currentRole: req.user?.role,
    roles: ROLE_CAPABILITIES,
    users: users.map((u) => ({
      userId: u._id.toString(),
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department,
      workspaceName: u.workspaceName,
      isDemoUser: u.isDemoUser,
    })),
  });
}

export async function updateUserRole(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { userId } = req.params;
  const { role } = UpdateRoleSchema.parse(req.body);

  const target = await User.findById(userId);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const previousRole = target.role;
  target.role = role;
  await target.save();

  await AuditLog.create({
    auditId: `AUD-ROLE-${Date.now().toString().slice(-6)}`,
    workflowId: 'RBAC-GOVERNANCE',
    userId: req.user?.userId || 'system',
    userEmail: req.user?.email || 'system',
    userRole: req.user?.role || 'ADMIN',
    instruction: `Role update for ${target.email}: ${previousRole} -> ${role}`,
    intent: 'admin_manage_roles',
    actionIds: ['admin:manage_roles'],
    decision: 'ALLOWED',
    reason: `Administrator updated ${target.name} from ${previousRole} to ${role}.`,
    targetResource: target.email,
    verificationStatus: 'VERIFIED',
    timestamp: new Date(),
  });

  res.json({
    user: {
      userId: target._id.toString(),
      name: target.name,
      email: target.email,
      role: target.role,
      department: target.department,
    },
  });
}
