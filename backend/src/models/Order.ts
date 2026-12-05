import mongoose, { Schema, Document } from 'mongoose';

export interface IOrderItem {
  productId: string;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface IOrder extends Document {
  orderNumber: number;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerCompany: string;
  items: IOrderItem[];
  totalAmount: number;
  status: 'processing' | 'shipped' | 'delivered' | 'delayed' | 'refunded' | 'cancelled';
  orderedAt: Date;
  expectedDeliveryAt: Date;
  deliveredAt?: Date | null;
  delayDays: number;
  delayReason?: string | null;
  refundStatus: 'none' | 'refunded';
  refundedAt?: Date | null;
  refundedBy?: string | null;
  refundReason?: string | null;
  isSynthetic: boolean;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    productId: { type: String, required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitPrice: { type: Number, required: true },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderNumber: { type: Number, required: true, unique: true, index: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    customerCompany: { type: String, required: true },
    items: { type: [OrderItemSchema], required: true },
    totalAmount: { type: Number, required: true },
    status: {
      type: String,
      enum: ['processing', 'shipped', 'delivered', 'delayed', 'refunded', 'cancelled'],
      required: true,
      index: true,
    },
    orderedAt: { type: Date, required: true, index: true },
    expectedDeliveryAt: { type: Date, required: true },
    deliveredAt: { type: Date, default: null },
    delayDays: { type: Number, default: 0, index: true },
    delayReason: { type: String, default: null },
    refundStatus: { type: String, enum: ['none', 'refunded'], default: 'none' },
    refundedAt: { type: Date, default: null },
    refundedBy: { type: String, default: null },
    refundReason: { type: String, default: null },
    isSynthetic: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Order = mongoose.model<IOrder>('Order', OrderSchema);
