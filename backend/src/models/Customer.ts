import mongoose, { Schema, Document } from 'mongoose';

export interface ICustomer extends Document {
  customerId: string;
  name: string;
  email: string;
  company: string;
  segment: 'Enterprise' | 'Mid-Market' | 'SMB';
  city: string;
  state: string;
  totalOrders: number;
  lifetimeValue: number;
  joinedAt: Date;
  isSynthetic: boolean;
}

const CustomerSchema = new Schema<ICustomer>(
  {
    customerId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, index: true },
    email: { type: String, required: true, index: true },
    company: { type: String, required: true },
    segment: { type: String, enum: ['Enterprise', 'Mid-Market', 'SMB'], required: true, index: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    totalOrders: { type: Number, default: 0 },
    lifetimeValue: { type: Number, default: 0 },
    joinedAt: { type: Date, required: true },
    isSynthetic: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Customer = mongoose.model<ICustomer>('Customer', CustomerSchema);
