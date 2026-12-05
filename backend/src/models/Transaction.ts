import mongoose, { Schema, Document } from 'mongoose';

export interface ITransaction extends Document {
  transactionId: string;
  orderNumber: number;
  customerId: string;
  customerName: string;
  amount: number;
  currency: string;
  paymentMethod: 'UPI' | 'Corporate Card' | 'NetBanking' | 'Credit Card' | 'NEFT/RTGS';
  gateway: 'Razorpay' | 'Stripe India' | 'PayU' | 'Cashfree';
  status: 'succeeded' | 'failed' | 'refunded';
  failureReason?: string | null;
  failureCode?: string | null;
  createdAt: Date;
  isSynthetic: boolean;
}

const TransactionSchema = new Schema<ITransaction>(
  {
    transactionId: { type: String, required: true, unique: true, index: true },
    orderNumber: { type: Number, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    amount: { type: Number, required: true, index: true },
    currency: { type: String, default: 'INR' },
    paymentMethod: {
      type: String,
      enum: ['UPI', 'Corporate Card', 'NetBanking', 'Credit Card', 'NEFT/RTGS'],
      required: true,
    },
    gateway: {
      type: String,
      enum: ['Razorpay', 'Stripe India', 'PayU', 'Cashfree'],
      required: true,
    },
    status: { type: String, enum: ['succeeded', 'failed', 'refunded'], required: true, index: true },
    failureReason: { type: String, default: null, index: true },
    failureCode: { type: String, default: null },
    createdAt: { type: Date, required: true, index: true },
    isSynthetic: { type: Boolean, default: true },
  },
  { timestamps: false }
);

export const Transaction = mongoose.model<ITransaction>('Transaction', TransactionSchema);
