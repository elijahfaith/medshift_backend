import { OtpService } from './otp.service';

describe('OtpService', () => {
  const account = () => ({ email: 'ada@example.com', save: jest.fn() }) as any;
  let codes: string[];
  let otp: OtpService;

  beforeEach(() => {
    codes = [];
    otp = new OtpService({
      isConfigured: true,
      send: (_to: string, subject: string) => codes.push(subject.slice(0, 6)),
    } as any);
  });
  afterEach(() => jest.useRealTimers());

  it('accepts a code once, and only for what it was sent for', async () => {
    const ada = account();
    await otp.issue(ada, 'sign-in');
    await expect(otp.grantReset(ada, codes[0])).rejects.toThrow('Invalid');
    await otp.consume(ada, codes[0], 'sign-in');
    await expect(otp.consume(ada, codes[0], 'sign-in')).rejects.toThrow('Invalid');
  });

  it('stops after five wrong guesses', async () => {
    const ada = account();
    await otp.issue(ada, 'reset');
    const wrong = codes[0] === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await expect(otp.grantReset(ada, wrong)).rejects.toThrow('Invalid');
    await expect(otp.grantReset(ada, codes[0])).rejects.toThrow('Too many');
  });

  it('allows one password change per correct code', async () => {
    const ada = account();
    await otp.issue(ada, 'reset');
    const { ResetToken } = await otp.grantReset(ada, codes[0]);
    expect(ada.resetToken).not.toContain(ResetToken);
    expect(() => otp.consumeReset(ada, 'guess')).toThrow('expired');
    expect(() => otp.consumeReset({ ...ada, email: 'other@example.com' }, ResetToken)).toThrow('expired');
    otp.consumeReset(ada, ResetToken);
    expect(() => otp.consumeReset(ada, ResetToken)).toThrow('expired');
    expect(() => otp.consumeReset(null, ResetToken)).toThrow('expired');
  });

  it('drops the reset token after ten minutes or when a new code is sent', async () => {
    const ada = account();
    await otp.issue(ada, 'reset');
    const first = await otp.grantReset(ada, codes[0]);
    await otp.issue(ada, 'reset');
    expect(() => otp.consumeReset(ada, first.ResetToken)).toThrow('expired');
    const second = await otp.grantReset(ada, codes[1]);
    jest.useFakeTimers({ now: Date.now() + 11 * 60_000 });
    expect(() => otp.consumeReset(ada, second.ResetToken)).toThrow('expired');
  });
});
