import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IOtp extends Document {
  email: string;
  otp: string;
  expiresAt: Date;
  attempts: number;
  isUsed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const OtpSchema = new Schema<IOtp>(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    otp: { type: String, required: true, trim: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    attempts: { type: Number, default: 0 },
    isUsed: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

OtpSchema.index({ email: 1, isUsed: 1, expiresAt: 1 });

export const OtpModel: Model<IOtp> =
  (mongoose.models.Otp as Model<IOtp>) || mongoose.model<IOtp>('Otp', OtpSchema);
