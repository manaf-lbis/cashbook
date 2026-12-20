import mongoose, { Document, Schema, Model } from 'mongoose';
import { CreditTransactionType } from '@/shared/constants/enums';

export interface ICreditEntryDoc extends Document {
  creditId: mongoose.Types.ObjectId;
  type: CreditTransactionType;
  amount: number;
  accountId?: mongoose.Types.ObjectId;
  date: Date;
  remarks?: string;
  isDeleted?: boolean;
  deletedAt?: Date;
  afterClosing?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CreditEntrySchema = new Schema<ICreditEntryDoc>(
  {
    creditId: { type: Schema.Types.ObjectId, ref: 'Credit', required: true, index: true },
    type: { type: String, enum: Object.values(CreditTransactionType), required: true },
    amount: { type: Number, required: true, min: 0.01 },
    accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: false },
    date: { type: Date, default: Date.now, required: true },
    remarks: { type: String, trim: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
    afterClosing: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

CreditEntrySchema.index({ creditId: 1, isDeleted: 1, date: -1, createdAt: -1 });
CreditEntrySchema.index({ isDeleted: 1, date: 1 });
CreditEntrySchema.index({ isDeleted: 1, afterClosing: 1, date: 1 });

export const CreditEntryModel: Model<ICreditEntryDoc> =
  (mongoose.models.CreditEntry as Model<ICreditEntryDoc>) ||
  mongoose.model<ICreditEntryDoc>('CreditEntry', CreditEntrySchema);
