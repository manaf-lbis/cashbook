import mongoose, { Document, Schema, Model } from 'mongoose';
import type { SplitCategory } from './DailyCashLog';

export interface ISplitPreset extends Document {
  category: SplitCategory;
  label: string;
  createdAt: Date;
  updatedAt: Date;
}

const SplitPresetSchema = new Schema<ISplitPreset>(
  {
    category: { type: String, enum: ['BANK', 'WALLET', 'HAND', 'OTHER'], required: true },
    label: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

SplitPresetSchema.index({ category: 1, label: 1 }, { unique: true });

export const SplitPresetModel: Model<ISplitPreset> =
  (mongoose.models.SplitPreset as Model<ISplitPreset>) ||
  mongoose.model<ISplitPreset>('SplitPreset', SplitPresetSchema);
