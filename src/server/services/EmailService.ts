import { Resend } from 'resend';
import nodemailer, { Transporter } from 'nodemailer';
import { ENV } from '@/server/config/env';

export class EmailService {
  private static resendClient: Resend | null = null;
  private static nodemailerTransporter: Transporter | null = null;

  private static getResendClient(): Resend | null {
    if (!this.resendClient && ENV.RESEND_API_KEY && ENV.RESEND_API_KEY.startsWith('re_')) {
      this.resendClient = new Resend(ENV.RESEND_API_KEY.trim());
    }
    return this.resendClient;
  }

  private static getNodemailerTransporter(): Transporter | null {
    if (!this.nodemailerTransporter && ENV.SMTP_USER && ENV.SMTP_PASS) {
      this.nodemailerTransporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: ENV.SMTP_USER,
          pass: ENV.SMTP_PASS,
        },
      });
    }
    return this.nodemailerTransporter;
  }

  static async sendLoginOtp(
    email: string,
    otp: string
  ): Promise<{ success: boolean; id?: string; error?: string }> {
    const formattedEmail = email.toLowerCase().trim();

    if (ENV.NODE_ENV !== 'production') {
      console.log(`\n[AUTH OTP] ${formattedEmail} -> ${otp}\n`);
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #020617; margin: 0; padding: 30px 15px;">
          <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 520px; background-color: #0e1223; border: 1px solid #334155; border-radius: 16px; overflow: hidden;">
            <tr>
              <td style="padding: 32px 30px; text-align: center; border-bottom: 1px solid #1e293b;">
                <h1 style="color: #f8fafc; margin: 0; font-size: 22px; font-weight: 700;">CashBook <span style="color: #22c55e;">PRO</span></h1>
                <p style="color: #94a3b8; margin: 6px 0 0 0; font-size: 13px;">Shop Ledger & Terminal Authentication</p>
              </td>
            </tr>
            <tr>
              <td style="padding: 32px 30px;">
                <p style="color: #cbd5e1; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
                  Use this one-time verification code to sign in to your CashBook terminal. Valid for <strong>10 minutes</strong>.
                </p>
                <div style="background-color: #020617; border: 1px dashed #334155; border-radius: 12px; padding: 20px; text-align: center;">
                  <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #22c55e; font-family: monospace;">${otp}</div>
                </div>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const transporter = this.getNodemailerTransporter();
    if (transporter && ENV.SMTP_USER) {
      try {
        const info = await transporter.sendMail({
          from: `"Cashbook Pro" <${ENV.SMTP_USER}>`,
          to: formattedEmail,
          subject: `Your Cashbook Verification Code: ${otp}`,
          text: `Your Cashbook verification code is: ${otp}. It is valid for 10 minutes.`,
          html: htmlContent,
        });
        return { success: true, id: info.messageId };
      } catch (err) {
        console.warn('[SMTP Warning]', (err as Error)?.message);
      }
    }

    const resend = this.getResendClient();
    if (resend) {
      try {
        const response = await resend.emails.send({
          from: ENV.EMAIL_FROM,
          to: [formattedEmail],
          subject: `Your Cashbook Verification Code: ${otp}`,
          html: htmlContent,
        });
        if (response.error) {
          return { success: false, error: response.error.message };
        }
        return { success: true, id: response.data?.id };
      } catch (err) {
        return { success: false, error: (err as Error)?.message || 'Email delivery failed' };
      }
    }

    return { success: false, error: 'No email transport configured' };
  }
}
