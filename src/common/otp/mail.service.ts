import {
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { inProduction } from '../config/env';

const ATTEMPTS = 3;

/** Hosting dashboards keep pasted quotes and spaces as part of the value. */
const setting = (name: string) =>
  (process.env[name] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();

/** Sends transactional email through Resend. Needs RESEND_API_KEY and MAIL_FROM. */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);

  get isConfigured(): boolean {
    return Boolean(setting('RESEND_API_KEY') && setting('MAIL_FROM'));
  }

  onModuleInit() {
    if (this.isConfigured) {
      this.logger.log(`Email is on, sending as ${setting('MAIL_FROM')}`);
    } else if (inProduction()) {
      this.logger.error(
        `Email is OFF, so sign-up and password reset will fail. Missing: ${['RESEND_API_KEY', 'MAIL_FROM'].filter((name) => !setting(name)).join(', ')}`,
      );
    }
  }

  async send(to: string, subject: string, html: string): Promise<void> {
    // The same key on every attempt, so a retry can never deliver twice.
    const idempotencyKey = randomUUID();
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const result = await this.attempt(to, subject, html, idempotencyKey);
      if (result === 'sent') return;
      if (result === 'rejected') break;
      if (attempt < ATTEMPTS) {
        await new Promise((done) => setTimeout(done, attempt * 500));
      }
    }
    throw new ServiceUnavailableException(
      'We could not send the email right now. Please try again shortly.',
    );
  }

  private async attempt(
    to: string,
    subject: string,
    html: string,
    idempotencyKey: string,
  ): Promise<'sent' | 'retry' | 'rejected'> {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${setting('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
          // Resend answers 403 to requests without a User-Agent.
          'User-Agent': 'medshift-backend/1.0',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ from: setting('MAIL_FROM'), to, subject, html }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return 'sent';
      // Resend's reason (unverified domain, bad key...) is for the log, never the customer.
      this.logger.error(
        `Resend returned ${response.status}: ${(await response.text()).slice(0, 300)}`,
      );
      return response.status === 429 || response.status >= 500
        ? 'retry'
        : 'rejected';
    } catch (e) {
      this.logger.error(`Resend unreachable: ${(e as Error).message}`);
      return 'retry';
    }
  }
}
