import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { MailService } from './mail.service';
import { exposeDevOtp, jwtSecret } from '../config/env';

const OTP_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;

/** What a code is for, as said in the email. A code only works for its own purpose. */
const PURPOSES = {
  verify: 'verify your email address',
  'sign-in': 'sign in to the admin portal',
  reset: 'reset your password',
  'change-password': 'change your password',
};
export type OtpPurpose = keyof typeof PURPOSES;

interface OtpHolder {
  email: string;
  otp?: string;
  otpExpiry?: Date;
  otpAttempts?: number;
  resetToken?: string;
  resetTokenExpiry?: Date;
  save(): Promise<unknown>;
}

/** Issues and checks one-time codes. Codes are random, stored hashed and limited to 5 guesses. */
@Injectable()
export class OtpService {
  constructor(private readonly mail: MailService) {}

  get canDeliver(): boolean {
    return this.mail.isConfigured || exposeDevOtp();
  }

  /** Call before creating records so a sign-up is not stranded without a code. */
  assertCanDeliver() {
    if (!this.canDeliver) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured on the server, so verification codes cannot be sent.',
      );
    }
  }

  /** Returns the code only when EXPOSE_DEV_OTP=true outside production. */
  async issue(
    account: OtpHolder,
    purpose: OtpPurpose,
  ): Promise<string | undefined> {
    this.assertCanDeliver();
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    account.otp = this.hash(account.email, purpose, code);
    account.otpExpiry = new Date(Date.now() + OTP_TTL_MINUTES * 60_000);
    account.otpAttempts = 0;
    // A new code cancels a reset that was already under way.
    account.resetToken = undefined;
    account.resetTokenExpiry = undefined;
    await account.save();

    if (this.mail.isConfigured) {
      await this.mail.send(
        account.email,
        `${code} is your MedShift code`,
        `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px">
          <h2 style="color:#0f766e;margin:0 0 12px">MedShift Africa</h2>
          <p>Use this code to ${PURPOSES[purpose]}:</p>
          <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:16px 0">${code}</p>
          <p style="color:#64748b">It expires in ${OTP_TTL_MINUTES} minutes. If you did not request it, ignore this email.</p>
        </div>`,
      );
    }
    return exposeDevOtp() ? code : undefined;
  }

  /** Throws unless the code is right. Clears it on the document; the caller saves. */
  async consume(
    account: OtpHolder | null,
    code: string,
    purpose: OtpPurpose,
  ): Promise<void> {
    if (!account?.otp || !account.otpExpiry || account.otpExpiry < new Date()) {
      throw new BadRequestException('Invalid or expired code.');
    }
    if ((account.otpAttempts ?? 0) >= MAX_ATTEMPTS) {
      throw new BadRequestException(
        'Too many incorrect attempts. Request a new code.',
      );
    }
    const expected = Buffer.from(account.otp);
    const actual = Buffer.from(this.hash(account.email, purpose, code.trim()));
    if (
      expected.length !== actual.length ||
      !crypto.timingSafeEqual(expected, actual)
    ) {
      account.otpAttempts = (account.otpAttempts ?? 0) + 1;
      await account.save();
      throw new BadRequestException('Invalid or expired code.');
    }
    account.otp = undefined;
    account.otpExpiry = undefined;
    account.otpAttempts = 0;
  }

  /**
   * Swaps a correct reset code for a token that allows one password change. Only its hash
   * is stored.
   */
  async grantReset(account: OtpHolder | null, code: string) {
    await this.consume(account, code, 'reset');
    const token = crypto.randomBytes(32).toString('base64url');
    account!.resetToken = this.hash(account!.email, 'reset-token', token);
    account!.resetTokenExpiry = new Date(Date.now() + OTP_TTL_MINUTES * 60_000);
    await account!.save();
    return { ResetToken: token };
  }

  /** Throws unless the token is right and unused. Clears it; the caller saves. */
  consumeReset(account: OtpHolder | null, token: string): void {
    const expected = Buffer.from(account?.resetToken ?? '');
    const actual = Buffer.from(
      this.hash(account?.email ?? '', 'reset-token', token),
    );
    if (
      !account?.resetTokenExpiry ||
      account.resetTokenExpiry < new Date() ||
      expected.length !== actual.length ||
      !crypto.timingSafeEqual(expected, actual)
    ) {
      throw new BadRequestException(
        'This password reset has expired. Request a new code.',
      );
    }
    account.resetToken = undefined;
    account.resetTokenExpiry = undefined;
  }

  private hash(email: string, purpose: string, code: string): string {
    return crypto
      .createHmac('sha256', jwtSecret())
      .update(`${email}:${purpose}:${code}`)
      .digest('hex');
  }
}
