import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { Model, Types } from 'mongoose';
import { join } from 'path';
import { setting } from '../common/config/env';
import { Device, DeviceDocument } from './schemas/device.schema';

export interface PushMessage {
  title: string;
  body: string;
  /** Tells the app which screen to open. Values must be text. */
  data: { type: string; jobId?: string };
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const KEY_FILE = 'firebase-service-account.json';
const OAUTH_URL = 'https://oauth2.googleapis.com/token';
const PARALLEL = 25;
const ATTEMPTS = 3;

/**
 * Push notifications through Firebase Cloud Messaging. Needs the service account key, as
 * FIREBASE_SERVICE_ACCOUNT or as a file named firebase-service-account.json.
 */
@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private account: ServiceAccount | null = null;
  private access?: { token: string; expires: number };

  constructor(
    @InjectModel(Device.name) private readonly devices: Model<DeviceDocument>,
  ) {}

  onModuleInit() {
    this.account = this.loadAccount();
    if (this.account) {
      this.logger.log(`Push is on for Firebase project ${this.account.project_id}`);
    }
  }

  get isConfigured(): boolean {
    return !!this.account;
  }

  private loadAccount(): ServiceAccount | null {
    let raw = setting('FIREBASE_SERVICE_ACCOUNT');
    if (!raw) {
      // Render keeps secret files in /etc/secrets.
      const file = [join('/etc/secrets', KEY_FILE), join(process.cwd(), KEY_FILE)].find(
        (path) => existsSync(path),
      );
      if (!file) {
        this.logger.warn(
          `Push is OFF. Set FIREBASE_SERVICE_ACCOUNT or add ${KEY_FILE}.`,
        );
        return null;
      }
      raw = readFileSync(file, 'utf8');
    }
    try {
      const json = raw.trim().startsWith('{')
        ? raw
        : Buffer.from(raw, 'base64').toString('utf8');
      const { project_id, client_email, private_key } = JSON.parse(json);
      if (!project_id || !client_email || !private_key) throw new Error();
      const key = String(private_key).replace(/\\n/g, '\n');
      crypto.createPrivateKey(key);
      return { project_id, client_email, private_key: key };
    } catch {
      // The reason is left out: a parser error can quote part of the key.
      this.logger.error(
        'Push is OFF. The Firebase key is not a valid service account file. Download it from Firebase > Project settings > Service accounts.',
      );
      return null;
    }
  }

  // ---- Devices ----

  async register(userId: unknown, token: string) {
    await this.devices.updateOne(
      { token },
      { userId: new Types.ObjectId(String(userId)) },
      { upsert: true },
    );
  }

  async forget(userId: unknown, token?: string) {
    await this.devices.deleteMany({
      userId: new Types.ObjectId(String(userId)),
      ...(token && { token }),
    });
  }

  countDevices(userIds: unknown[]) {
    return this.devices.countDocuments({ userId: { $in: userIds as any[] } });
  }

  // ---- Sending ----

  /** Best effort and never throws, so callers need not wait for it. */
  async send(userIds: unknown[], message: PushMessage): Promise<void> {
    if (!this.account || !userIds.length) return;
    try {
      const queue: string[] = await this.devices.distinct('token', {
        userId: { $in: userIds as any[] },
      });
      const total = queue.length;
      if (!total) return;
      await this.accessToken();
      let sent = 0;
      const gone: string[] = [];
      const worker = async () => {
        for (let token = queue.pop(); token; token = queue.pop()) {
          const result = await this.deliver(token, message);
          if (result === 'sent') sent++;
          if (result === 'gone') gone.push(token);
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, total) }, worker));
      if (gone.length) await this.devices.deleteMany({ token: { $in: gone } });
      this.logger.log(`Push "${message.data.type}" reached ${sent} of ${total} devices`);
    } catch (e) {
      this.logger.error(`Push failed: ${(e as Error).message}`);
    }
  }

  private async deliver(
    token: string,
    { title, body, data }: PushMessage,
  ): Promise<'sent' | 'gone' | 'failed'> {
    const payload = JSON.stringify({
      message: {
        token,
        notification: { title, body },
        data,
        android: {
          priority: 'HIGH',
          // Channels created in the app's MainActivity.
          notification: { channel_id: data.type === 'jobs' ? 'jobs' : 'updates' },
        },
        apns: {
          headers: { 'apns-priority': '10' },
          payload: { aps: { sound: 'default' } },
        },
      },
    });
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const response = await fetch(
          `https://fcm.googleapis.com/v1/projects/${this.account!.project_id}/messages:send`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${await this.accessToken()}`,
              'Content-Type': 'application/json',
            },
            body: payload,
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (response.ok) return 'sent';
        const reason = await response.text();
        // A bare 404 can mean a wrong project, which must not wipe every device.
        if (response.status === 404 && reason.includes('UNREGISTERED')) return 'gone';
        if (response.status !== 429 && response.status < 500) {
          this.logger.error(
            `Firebase returned ${response.status}: ${reason.replace(/\s+/g, ' ').slice(0, 300)}`,
          );
          return 'failed';
        }
      } catch (e) {
        this.logger.warn(`Firebase unreachable: ${(e as Error).message}`);
      }
      if (attempt < ATTEMPTS) {
        await new Promise((done) => setTimeout(done, attempt * 1000));
      }
    }
    return 'failed';
  }

  /** Google access token, signed for with the service account key and reused until it expires. */
  private async accessToken(): Promise<string> {
    if (this.access && this.access.expires > Date.now()) return this.access.token;
    const encode = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
      iss: this.account!.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: OAUTH_URL,
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = crypto
      .createSign('RSA-SHA256')
      .update(unsigned)
      .sign(this.account!.private_key, 'base64url');
    const response = await fetch(OAUTH_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body: any = await response.json().catch(() => ({}));
    if (!response.ok || !body.access_token) {
      throw new Error(
        `Google refused the service account key: ${body.error_description ?? response.status}`,
      );
    }
    this.access = {
      token: body.access_token,
      expires: Date.now() + (body.expires_in - 300) * 1000,
    };
    return body.access_token;
  }
}
