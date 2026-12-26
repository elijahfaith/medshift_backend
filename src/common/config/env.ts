const isProduction = process.env.NODE_ENV === 'production';

/** Signing secret for every JWT. Production refuses to boot without one. */
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (isProduction) {
    throw new Error('JWT_SECRET must be set in production.');
  }
  return 'local-development-only-secret';
}

export function mongoUri(): string {
  return (
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    'mongodb://localhost:27017/medshift'
  );
}

export function appUrl(): string {
  return (
    process.env.APP_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    'https://medshift-backend-aqd6.onrender.com'
  ).replace(/\/$/, '');
}

/** Returning OTPs in API responses is a local testing aid and never allowed in production. */
export function exposeDevOtp(): boolean {
  return !isProduction && process.env.EXPOSE_DEV_OTP === 'true';
}

export function inProduction(): boolean {
  return isProduction;
}

/** Hosting dashboards keep pasted quotes and spaces as part of the value. */
export const setting = (name: string): string =>
  (process.env[name] ?? '').trim().replace(/^(["'])(.*)\1$/s, '$2').trim();
