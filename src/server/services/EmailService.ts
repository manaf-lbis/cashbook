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
    const user = ENV.SMTP_USER.trim();
    const pass = ENV.SMTP_PASS.trim();
    if (!this.nodemailerTransporter && user && pass) {
      this.nodemailerTransporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user,
          pass,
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
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f8fafc; margin: 0; padding: 30px 15px;">
          <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 520px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
            <tr>
              <td style="padding: 28px 30px; text-align: center; background-color: #059669;">
                <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700;">CSC CashBook</h1>
                <p style="color: #d1fae5; margin: 6px 0 0 0; font-size: 13px;">CSC Ammaveedu — Verification Code</p>
              </td>
            </tr>
            <tr>
              <td style="padding: 32px 30px;">
                <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
                  Use this one-time verification code to sign in to <strong>CSC CashBook</strong>. Valid for <strong>10 minutes</strong>.
                </p>
                <div style="background-color: #f1f5f9; border: 1px dashed #94a3b8; border-radius: 12px; padding: 20px; text-align: center;">
                  <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #059669; font-family: monospace;">${otp}</div>
                </div>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;

    let lastError = 'No email transport configured';

    const transporter = this.getNodemailerTransporter();
    if (transporter && ENV.SMTP_USER.trim()) {
      try {
        const info = await transporter.sendMail({
          from: `"CSC CashBook" <${ENV.SMTP_USER.trim()}>`,
          to: formattedEmail,
          subject: `CSC CashBook Verification Code: ${otp}`,
          text: `Your CSC CashBook verification code is: ${otp}. It is valid for 10 minutes.`,
          html: htmlContent,
        });
        return { success: true, id: info.messageId };
      } catch (err) {
        lastError = (err as Error)?.message || 'SMTP delivery failed';
        console.warn('[SMTP Warning]', lastError);
      }
    }

    const resend = this.getResendClient();
    if (resend) {
      try {
        const response = await resend.emails.send({
          from: ENV.EMAIL_FROM,
          to: [formattedEmail],
          subject: `CSC CashBook Verification Code: ${otp}`,
          html: htmlContent,
        });
        if (response.error) {
          return { success: false, error: response.error.message };
        }
        return { success: true, id: response.data?.id };
      } catch (err) {
        lastError = (err as Error)?.message || 'Email delivery failed';
      }
    }

    return { success: false, error: lastError };
  }
}
