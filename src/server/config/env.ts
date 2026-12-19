import 'server-only';

export const ENV = {
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/shop_cashbook',
  NODE_ENV: process.env.NODE_ENV || 'development',
  JWT_SECRET: process.env.JWT_SECRET || 'cashbook_super_secure_jwt_secret_key_2026_!',
  ADMIN_USERNAME: process.env.ADMIN_USERNAME || 'loginktkd@gmail.com',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'Login@8520',
  RESEND_API_KEY: process.env.RESEND_API_KEY || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'Cashbook Pro <onboarding@resend.dev>',
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
};
