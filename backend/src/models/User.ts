import mongoose, { Schema, Document } from 'mongoose';

export type UserRole = 'ADMIN' | 'MANAGER' | 'ANALYST';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  department: string;
  workspaceName: string;
  isDemoUser: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['ADMIN', 'MANAGER', 'ANALYST'], required: true, default: 'ANALYST' },
    department: { type: String, default: 'Operations' },
    workspaceName: { type: String, default: 'Meridian Commerce India' },
    isDemoUser: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', UserSchema);
