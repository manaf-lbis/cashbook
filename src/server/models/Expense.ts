import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IExpense extends Document {
  title: string;
  amount: number;
  category: string;
  accountId?: mongoose.Types.ObjectId;
  date: Date;
  expenseDate?: string;
  remarks?: string;
  receiptNumber?: string;
  isDeleted?: boolean;
  deletedAt?: Date;
  deletedReason?: string;
  afterClosing?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ExpenseSchema = new Schema<IExpense>(
  {
    title: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0.01 },
    category: { type: String, required: true, trim: true },
    accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: false },
    date: { type: Date, default: Date.now, required: true },
    expenseDate: { type: String, trim: true, index: true },
    remarks: { type: String, trim: true },
    receiptNumber: { type: String, trim: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
    deletedReason: { type: String, trim: true },
    afterClosing: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

ExpenseSchema.index({ date: -1 });
ExpenseSchema.index({ date: 1, isDeleted: 1 });
ExpenseSchema.index({ expenseDate: 1, isDeleted: 1, createdAt: -1 });
ExpenseSchema.index({ category: 1 });
ExpenseSchema.index({ accountId: 1 });

export const ExpenseModel: Model<IExpense> =
  (mongoose.models.Expense as Model<IExpense>) || mongoose.model<IExpense>('Expense', ExpenseSchema);
