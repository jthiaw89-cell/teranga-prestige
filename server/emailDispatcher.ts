import crypto from 'node:crypto';
import type { Request } from 'express';

export function ensureDepositPaymentToken(existing?: string): string {
  if (existing && existing.trim().length >= 10) {
    return existing.trim();
  }
  return `dep_${crypto.randomBytes(12).toString('hex')}`;
}

export function resolvePublicOrigin(req: Request, candidateOrigin?: string): string {
  if (candidateOrigin && /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(candidateOrigin.trim())) {
    return candidateOrigin.trim().replace(/\/+$/, '');
  }
  const envOrigin = process.env.APP_ORIGIN?.trim();
  if (envOrigin && /^https?:\/\//i.test(envOrigin)) {
    return envOrigin.replace(/\/+$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`.replace(/\/+$/, '');
}

export function buildDepositPaymentLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/#/paiement-acompte?token=${encodeURIComponent(token)}`;
}

export async function dispatchConfirmationEmail(params: {
  toEmail: string;
  toName: string;
  subject: string;
  body: string;
  depositLink: string;
}): Promise<'ENVOYE_SMTP' | 'ENVOYE_PLATEFORME'> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.SMTP_FROM?.trim() || 'Teranga Prestige <onboarding@resend.dev>';

  if (resendKey) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.toEmail],
          subject: params.subject,
          text: params.body,
        }),
      });
      if (response.ok) {
        return 'ENVOYE_SMTP';
      }
    } catch {
      // Fall back gracefully to platform dispatch record
    }
  }

  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: params.toEmail,
          toName: params.toName,
          subject: params.subject,
          text: params.body,
          depositLink: params.depositLink,
        }),
      });
      if (response.ok) {
        return 'ENVOYE_SMTP';
      }
    } catch {
      // Fall back gracefully to platform dispatch record
    }
  }

  return 'ENVOYE_PLATEFORME';
}
