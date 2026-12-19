import mongoose, { Document, Schema, Model } from 'mongoose';

export type SplitCategory = 'BANK' | 'WALLET' | 'HAND' | 'OTHER';

export interface ISplitUpItem {
  category: SplitCategory;
  label: string;
  amount: number;
  notes?: string;
}

export interface IOpeningSplit {
  bank: number;
  hand: number;
  wallet: number;
  other?: number;
}

export interface IOverrideAuditLog {
  editedAt: Date;
  field: 'OPENING' | 'CLOSING';
  previousValue: number;
  newValue: number;
  reason?: string;
}

export interface IOpeningSnapshot {
  previousClosedCash: number;
  previousClosedDate: string | null;
  unreconciledSales: number;
  unreconciledPaymentsGiven: number;
  unreconciledPaymentsGot: number;
  unreconciledPaymentsNet: number;
  unreconciledExpenses: number;
  expectedOpeningCash: number;
}

export interface IClosedSnapshot {
  totalSales: number;
  paymentsGiven: number;
  paymentsGot: number;
  paymentsNet: number;
  totalExpenses: number;
  expectedClosingCash: number;
  actualClosingBalance: number;
  variance: number;
  paymentsBookTotal?: number;
  myMoney?: number;
}

export interface IDailyCashLog extends Document {
  logId: string;
  date: string; // 'YYYY-MM-DD'
  isOpened: boolean;
  openedAt?: Date;
  isClosed: boolean;
  closedAt?: Date;
  openingSplit: IOpeningSplit;
  openingSplitItems: ISplitUpItem[];
  openingBalance: number;
  expectedOpeningBalance?: number;
  openingVariance?: number;
  openingSnapshot?: IOpeningSnapshot;
  closingSplit: IOpeningSplit;
  closingSplitItems: ISplitUpItem[];
  actualClosingBalance?: number;
  variance?: number;
  closedSnapshot?: IClosedSnapshot;
  isOpeningManual: boolean;
  isClosingOverridden: boolean;
  closingOverrideAmount?: number;
  overrideNotes?: string;
  cachedSales: number;
  cachedPaymentsGiven: number;
  cachedPaymentsGot: number;
  cachedPaymentsNet: number;
  cachedExpenses: number;
  cachedNetBalance: number;
  expectedClosingCash: number;
  cachedClosingCash: number;
  overrideHistory: IOverrideAuditLog[];
  createdAt: Date;
  updatedAt: Date;
}

const SplitUpItemSchema = new Schema<ISplitUpItem>(
  {
    category: { type: String, enum: ['BANK', 'WALLET', 'HAND', 'OTHER'], required: true },
    label: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, default: 0, min: 0 },
    notes: { type: String, trim: true },
  },
  { _id: false }
);

const OpeningSplitSchema = new Schema<IOpeningSplit>(
  {
    bank: { type: Number, required: true, default: 0 },
    hand: { type: Number, required: true, default: 0 },
    wallet: { type: Number, required: true, default: 0 },
    other: { type: Number, default: 0 },
  },
  { _id: false }
);

const OverrideAuditLogSchema = new Schema<IOverrideAuditLog>(
  {
    editedAt: { type: Date, default: Date.now },
    field: { type: String, enum: ['OPENING', 'CLOSING'], required: true },
    previousValue: { type: Number, required: true },
    newValue: { type: Number, required: true },
    reason: { type: String, trim: true },
  },
  { _id: false }
);

const OpeningSnapshotSchema = new Schema<IOpeningSnapshot>(
  {
    previousClosedCash: { type: Number, required: true, default: 0 },
    previousClosedDate: { type: String, default: null },
    unreconciledSales: { type: Number, required: true, default: 0 },
    unreconciledPaymentsGiven: { type: Number, required: true, default: 0 },
    unreconciledPaymentsGot: { type: Number, required: true, default: 0 },
    unreconciledPaymentsNet: { type: Number, required: true, default: 0 },
    unreconciledExpenses: { type: Number, required: true, default: 0 },
    expectedOpeningCash: { type: Number, required: true, default: 0 },
  },
  { _id: false }
);

const ClosedSnapshotSchema = new Schema<IClosedSnapshot>(
  {
    totalSales: { type: Number, required: true, default: 0 },
    paymentsGiven: { type: Number, required: true, default: 0 },
    paymentsGot: { type: Number, required: true, default: 0 },
    paymentsNet: { type: Number, required: true, default: 0 },
    totalExpenses: { type: Number, required: true, default: 0 },
    expectedClosingCash: { type: Number, required: true, default: 0 },
    actualClosingBalance: { type: Number, required: true, default: 0 },
    variance: { type: Number, required: true, default: 0 },
    paymentsBookTotal: { type: Number },
    myMoney: { type: Number },
  },
  { _id: false }
);

const DailyCashLogSchema = new Schema<IDailyCashLog>(
  {
    logId: { type: String, required: true, unique: true, trim: true },
    date: { type: String, required: true, unique: true, index: true, trim: true },
    isOpened: { type: Boolean, default: false, index: true },
    openedAt: { type: Date },
    isClosed: { type: Boolean, default: false, index: true },
    closedAt: { type: Date },
    openingSplit: {
      type: OpeningSplitSchema,
      default: () => ({ bank: 0, hand: 0, wallet: 0, other: 0 }),
    },
    openingSplitItems: { type: [SplitUpItemSchema], default: [] },
    openingBalance: { type: Number, required: true, default: 0 },
    expectedOpeningBalance: { type: Number },
    openingVariance: { type: Number },
    openingSnapshot: { type: OpeningSnapshotSchema },
    closingSplit: {
      type: OpeningSplitSchema,
      default: () => ({ bank: 0, hand: 0, wallet: 0, other: 0 }),
    },
    closingSplitItems: { type: [SplitUpItemSchema], default: [] },
    actualClosingBalance: { type: Number },
    variance: { type: Number },
    closedSnapshot: { type: ClosedSnapshotSchema },
    isOpeningManual: { type: Boolean, default: false },
    isClosingOverridden: { type: Boolean, default: false },
    closingOverrideAmount: { type: Number },
    overrideNotes: { type: String, trim: true },
    cachedSales: { type: Number, default: 0 },
    cachedPaymentsGiven: { type: Number, default: 0 },
    cachedPaymentsGot: { type: Number, default: 0 },
    cachedPaymentsNet: { type: Number, default: 0 },
    cachedExpenses: { type: Number, default: 0 },
    cachedNetBalance: { type: Number, default: 0 },
    expectedClosingCash: { type: Number, default: 0 },
    cachedClosingCash: { type: Number, default: 0 },
    overrideHistory: { type: [OverrideAuditLogSchema], default: [] },
  },
  { timestamps: true }
);

export const DailyCashLogModel: Model<IDailyCashLog> =
  (mongoose.models.DailyCashLog as Model<IDailyCashLog>) ||
  mongoose.model<IDailyCashLog>('DailyCashLog', DailyCashLogSchema);
