import crypto from 'crypto';
import { UserModel } from '@/server/models/User';
import { OtpModel } from '@/server/models/Otp';
import { EmailService } from './EmailService';
import { ApiError } from '@/server/utils/ApiError';
import { ENV } from '@/server/config/env';
import { signAuthToken } from '@/server/lib/jwt';

export interface AuthResponse {
  token: string;
  user: {
    id: string;
    username: string;
    email?: string;
    name: string;
    role: string;
  };
}

export class AuthService {
  static async ensureDefaultAdmin(): Promise<void> {
    try {
      const targetEmail = (ENV.ADMIN_USERNAME || 'loginktkd@gmail.com').toLowerCase().trim();
      let admin = await UserModel.findOne({
        $or: [{ email: targetEmail }, { username: targetEmail }, { role: 'ADMIN' }],
      });

      if (!admin) {
        admin = new UserModel({
          username: targetEmail,
          email: targetEmail,
          password: ENV.ADMIN_PASSWORD,
          name: 'Store Administrator',
          role: 'ADMIN',
          isActive: true,
        });
        await admin.save();
      }
    } catch (err) {
      console.error('[Security] Error ensuring default admin:', err);
    }
  }

  static async sendLoginOtp(email: string): Promise<{
    success: boolean;
    message: string;
    emailDelivery: boolean;
    error?: string;
    otp?: string;
  }> {
    await this.ensureDefaultAdmin();
    const formattedEmail = email.toLowerCase().trim();

    const user = await UserModel.findOne({
      $or: [{ email: formattedEmail }, { username: formattedEmail }],
    });

    if (!user) {
      throw ApiError.unauthorized(
        'Access denied: You are not a registered user. Only authorized store accounts can access this terminal.'
      );
    }
    if (!user.isActive) {
      throw ApiError.unauthorized(
        'Your account has been deactivated. Please contact the administrator.'
      );
    }

    await OtpModel.updateMany({ email: formattedEmail, isUsed: false }, { isUsed: true });

    const otp = crypto.randomInt(100000, 999999).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await OtpModel.create({
      email: formattedEmail,
      otp,
      expiresAt,
      attempts: 0,
      isUsed: false,
    });

    const emailResult = await EmailService.sendLoginOtp(formattedEmail, otp);

    if (!emailResult.success && ENV.NODE_ENV === 'production') {
      throw ApiError.internal(emailResult.error || 'Failed to send verification code email');
    }

    return {
      success: true,
      message: emailResult.success
        ? `Verification code sent to ${formattedEmail}`
        : `Verification code generated (logged to server console)`,
      emailDelivery: emailResult.success,
      error: emailResult.error,
      otp: !emailResult.success || ENV.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  static async verifyLoginOtp(email: string, otp: string): Promise<AuthResponse> {
    const formattedEmail = email.toLowerCase().trim();
    const cleanOtp = otp.trim();

    const user = await UserModel.findOne({
      $or: [{ email: formattedEmail }, { username: formattedEmail }],
    });

    if (!user) {
      throw ApiError.unauthorized('Access denied: You are not a registered user.');
    }
    if (!user.isActive) {
      throw ApiError.unauthorized('Your account has been deactivated. Please contact support.');
    }

    const otpRecord = await OtpModel.findOne({
      email: formattedEmail,
      isUsed: false,
      expiresAt: { $gte: new Date() },
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      throw ApiError.badRequest('Invalid or expired verification code. Please request a new OTP.');
    }

    if (otpRecord.otp !== cleanOtp) {
      otpRecord.attempts += 1;
      if (otpRecord.attempts >= 5) {
        otpRecord.isUsed = true;
      }
      await otpRecord.save();
      throw ApiError.badRequest('Incorrect verification code. Please check your email.');
    }

    otpRecord.isUsed = true;
    await otpRecord.save();

    const token = await signAuthToken({
      userId: user._id.toString(),
      username: user.username,
      email: user.email,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }

  static async login(username: string, password: string): Promise<AuthResponse> {
    await this.ensureDefaultAdmin();
    const cleanUsername = username.toLowerCase().trim();

    const user = await UserModel.findOne({
      $or: [{ username: cleanUsername }, { email: cleanUsername }],
    }).select('+password');

    if (!user) {
      throw ApiError.unauthorized('Invalid username or password');
    }
    if (!user.isActive) {
      throw ApiError.unauthorized('Your account has been deactivated. Please contact support.');
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw ApiError.unauthorized('Invalid username or password');
    }

    const token = await signAuthToken({
      userId: user._id.toString(),
      username: user.username,
      email: user.email,
      role: user.role,
    });

    return {
      token,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }

  static async getCurrentUser(userId: string) {
    const user = await UserModel.findById(userId);
    if (!user || !user.isActive) {
      throw ApiError.unauthorized('User session invalid or user not found');
    }

    return {
      id: user._id.toString(),
      username: user.username,
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }
}
