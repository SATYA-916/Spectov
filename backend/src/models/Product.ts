import mongoose, { Schema, Document } from 'mongoose';

export interface IProduct extends Document {
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  costPrice: number;
  stockQuantity: number;
  totalSold: number;
  totalRevenue: number;
  rating: number;
  status: 'active' | 'low_stock';
  isSynthetic: boolean;
}

const ProductSchema = new Schema<IProduct>(
  {
    sku: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, index: true },
    category: { type: String, required: true, index: true },
    unitPrice: { type: Number, required: true },
    costPrice: { type: Number, required: true },
    stockQuantity: { type: Number, required: true, default: 0 },
    totalSold: { type: Number, default: 0, index: true },
    totalRevenue: { type: Number, default: 0, index: true },
    rating: { type: Number, default: 4.5 },
    status: { type: String, enum: ['active', 'low_stock'], default: 'active', index: true },
    isSynthetic: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Product = mongoose.model<IProduct>('Product', ProductSchema);
