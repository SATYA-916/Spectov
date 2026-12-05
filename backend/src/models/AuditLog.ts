import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditLog extends Document {
  auditId: string;
  workflowId: string;
  userId: string;
  userEmail: string;
  userRole: 'ADMIN' | 'MANAGER' | 'ANALYST';
  instruction: string;
  intent: string;
  actionIds: string[];
  decision: 'ALLOWED' | 'REJECTED' | 'CONFIRMED' | 'FAILED' | 'CANCELLED' | 'VERIFIED' | 'CLARIFICATION';
  reason: string;
  targetResource?: string | null;
  verificationStatus: 'VERIFIED' | 'NOT_APPLICABLE' | 'FAILED';
  metadata?: Record<string, unknown>;
  timestamp: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    auditId: { type: String, required: true, unique: true, index: true },
    workflowId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    userEmail: { type: String, required: true },
    userRole: { type: String, enum: ['ADMIN', 'MANAGER', 'ANALYST'], required: true, index: true },
    instruction: { type: String, required: true },
    intent: { type: String, required: true },
    actionIds: { type: [String], default: [] },
    decision: {
      type: String,
      enum: ['ALLOWED', 'REJECTED', 'CONFIRMED', 'FAILED', 'CANCELLED', 'VERIFIED', 'CLARIFICATION'],
      required: true,
      index: true,
    },
    reason: { type: String, required: true },
    targetResource: { type: String, default: null },
    verificationStatus: {
      type: String,
      enum: ['VERIFIED', 'NOT_APPLICABLE', 'FAILED'],
      default: 'NOT_APPLICABLE',
    },
    metadata: { type: Schema.Types.Mixed, default: {} },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
