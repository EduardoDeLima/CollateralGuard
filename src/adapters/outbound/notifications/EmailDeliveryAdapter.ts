import nodemailer from 'nodemailer';
import type { ChannelDeliveryOutcome, EmailDeliveryPort } from '../../../core/ports/outbound';
import { fetchWithTimeout } from '../http/fetchWithTimeout';

export interface EmailEnvProvider {
  resendApiKey?: string;
  smtpHost?: string;
  smtpPort?: string;
  smtpUser?: string;
  smtpPass?: string;
  smtpFrom?: string;
}

export class EmailDeliveryAdapter implements EmailDeliveryPort {
  constructor(private readonly getEnv: () => EmailEnvProvider) {}

  providerName(): 'resend' | 'smtp' | 'none' {
    const env = this.getEnv();
    if (env.resendApiKey?.trim()) return 'resend';
    if (env.smtpHost?.trim() && env.smtpUser?.trim() && env.smtpPass?.trim()) return 'smtp';
    return 'none';
  }

  isConfigured(): boolean {
    return this.providerName() !== 'none';
  }

  async send(params: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<ChannelDeliveryOutcome> {
    const env = this.getEnv();
    const resendKey = env.resendApiKey?.trim();
    const smtpHost = env.smtpHost?.trim();
    const smtpUser = env.smtpUser?.trim();
    const smtpPass = env.smtpPass?.trim();
    const smtpPort = Number(env.smtpPort || 587);
    const smtpFrom = env.smtpFrom?.trim() || smtpUser || 'alerts@collateralguard.app';

    if (resendKey) {
      return this.sendViaResend(resendKey, smtpFrom, params);
    }

    if (smtpHost && smtpUser && smtpPass) {
      return this.sendViaSmtp(
        { host: smtpHost, port: smtpPort, user: smtpUser, pass: smtpPass, from: smtpFrom },
        params
      );
    }

    return {
      delivered: false,
      mode: 'simulated',
      detail:
        'Simulated delivery: add RESEND_API_KEY or SMTP credentials in server Secrets to send live emails.',
    };
  }

  private async sendViaResend(
    apiKey: string,
    from: string,
    params: { to: string; subject: string; text: string; html: string }
  ): Promise<ChannelDeliveryOutcome> {
    try {
      const emailRes = await fetchWithTimeout(
        'https://api.resend.com/emails',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to: [params.to],
            subject: params.subject,
            text: params.text,
            html: params.html,
          }),
        },
        5000
      );

      if (emailRes.ok) {
        return {
          delivered: true,
          mode: 'live',
          detail: `Email sent via Resend to ${params.to}.`,
        };
      }

      return {
        delivered: false,
        mode: 'failed',
        detail: `Resend rejected email (${emailRes.status}). Verify RESEND_API_KEY and sender domain.`,
      };
    } catch {
      return {
        delivered: false,
        mode: 'failed',
        detail: 'Could not reach Resend email service.',
      };
    }
  }

  private async sendViaSmtp(
    smtp: { host: string; port: number; user: string; pass: string; from: string },
    params: { to: string; subject: string; text: string; html: string }
  ): Promise<ChannelDeliveryOutcome> {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: Number.isFinite(smtp.port) ? smtp.port : 587,
        secure: smtp.port === 465,
        auth: { user: smtp.user, pass: smtp.pass },
      });
      await transporter.sendMail({
        from: smtp.from,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return {
        delivered: true,
        mode: 'live',
        detail: `Email sent via SMTP to ${params.to}.`,
      };
    } catch {
      return {
        delivered: false,
        mode: 'failed',
        detail: 'SMTP delivery failed. Verify SMTP host, credentials, and port.',
      };
    }
  }
}
