import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IEditLog {
  editedAt: Date;
  previousAmount: number;
  newAmount: number;
  previousRemarks?: string;
  newRemarks?: string;
  previousCustomerName?: string;
  newCustomerName?: string;
  previousBillNumber?: string;
  newBillNumber?: string;
  reason?: string;
}

export interface IDayBookEntry extends Document {
  billerId: mongoose.Types.ObjectId;
  amount: number;
  accountId: mongoose.Types.ObjectId;
  paymentMode: 'CASH' | 'BANK' | 'UPI';
  date: Date;
  monthKey: string;
  billNumber?: string;
  customerName?: string;
  remarks?: string;
  isEdited?: boolean;
  editLogs?: IEditLog[];
  isDeleted?: boolean;
  deletedAt?: Date;
  deletedReason?: string;
  afterClosing?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const EditLogSchema = new Schema<IEditLog>(
  {
    editedAt: { type: Date, default: Date.now },
    previousAmount: { type: Number, required: true },
    newAmount: { type: Number, required: true },
    previousRemarks: { type: String },
    newRemarks: { type: String },
    previousCustomerName: { type: String },
    newCustomerName: { type: String },
    previousBillNumber: { type: String },
    newBillNumber: { type: String },
    reason: { type: String },
  },
  { _id: false }
);

const DayBookEntrySchema = new Schema<IDayBookEntry>(
  {
    billerId: { type: Schema.Types.ObjectId, ref: 'Biller', required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    accountId: { type: Schema.Types.ObjectId, ref: 'Account', required: true },
    paymentMode: { type: String, enum: ['CASH', 'BANK', 'UPI'], default: 'CASH', required: true },
    date: { type: Date, default: Date.now, required: true },
    monthKey: { type: String, required: true, index: true },
    billNumber: { type: String, trim: true },
    customerName: { type: String, trim: true },
    remarks: { type: String, trim: true },
    isEdited: { type: Boolean, default: false },
    editLogs: { type: [EditLogSchema], default: [] },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
    deletedReason: { type: String, trim: true },
    afterClosing: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

DayBookEntrySchema.index({ monthKey: 1, billerId: 1 });
DayBookEntrySchema.index({ billerId: 1, monthKey: 1, isDeleted: 1, date: -1, createdAt: -1 });
DayBookEntrySchema.index({ date: -1 });
DayBookEntrySchema.index({ date: 1, isDeleted: 1 });
DayBookEntrySchema.index({ billerId: 1, date: -1, isDeleted: 1 });

export const DayBookEntryModel: Model<IDayBookEntry> =
  (mongoose.models.DayBookEntry as Model<IDayBookEntry>) ||
  mongoose.model<IDayBookEntry>('DayBookEntry', DayBookEntrySchema);
