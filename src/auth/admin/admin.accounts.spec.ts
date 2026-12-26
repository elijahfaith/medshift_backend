import { Logger, ValidationPipe } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AdminAuthService } from './admin.service';
import { AdminForgotPasswordDto, AdminRegisterDto } from './dto/admin.dto';

describe('Admin accounts', () => {
  const PASSWORD = 'Passw0rd!x';
  const person = { firstName: 'Ada', lastName: 'Obi', email: 'ada@example.com', password: PASSWORD };
  let admins: any, otp: any, notifications: any, service: AdminAuthService;

  beforeEach(() => {
    process.env.PORTAL_SECRET = ' open-sesame ';
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    admins = {
      exists: jest.fn().mockResolvedValue(null),
      create: jest.fn((a) => ({ _id: '1', ...a })),
      findOne: jest.fn().mockResolvedValue({ email: person.email, save: jest.fn() }),
    };
    otp = { issue: jest.fn(), consume: jest.fn(), grantReset: jest.fn(() => ({ ResetToken: 't' })), consumeReset: jest.fn() };
    notifications = { notify: jest.fn() };
    const none = undefined as any;
    service = new AdminAuthService(admins, none, none, none, none, none, none, none, none, none, none, none, otp, notifications, none);
  });
  afterEach(() => {
    delete process.env.PORTAL_SECRET;
    jest.restoreAllMocks();
  });

  it('lets anyone with the secret sign up, and tells the other admins', async () => {
    const admin = await service.register({ ...person, portalSecret: 'open-sesame' });
    expect(admin).toMatchObject({ Email: person.email, Status: 'Active' });
    expect(admins.create.mock.calls[0][0].passwordHash).not.toContain(PASSWORD);
    expect(notifications.notify).toHaveBeenCalledWith('admin', null, 'New admin', expect.stringContaining(person.email), 'admins');
  });

  it.each(['wrong', ''])('refuses everything with the secret "%s"', async (portalSecret) => {
    const refused = 'The portal secret is not correct';
    await expect(service.register({ ...person, portalSecret })).rejects.toThrow(refused);
    await expect(service.forgotPassword({ email: person.email, portalSecret })).rejects.toThrow(refused);
    await expect(service.resetPassword({ email: person.email, resetToken: 't', newPassword: PASSWORD, portalSecret })).rejects.toThrow(refused);
    await expect(service.verifyResetCode({ email: person.email, otp: '123456', portalSecret })).rejects.toThrow(refused);
    expect(admins.create).not.toHaveBeenCalled();
    expect(otp.grantReset).not.toHaveBeenCalled();
    expect(otp.issue).not.toHaveBeenCalled();
    expect(otp.consumeReset).not.toHaveBeenCalled();
  });

  it('stays closed until the server has a secret', async () => {
    delete process.env.PORTAL_SECRET;
    await expect(service.register({ ...person, portalSecret: '' })).rejects.toThrow('not correct');
  });

  it('emails a code and changes the password with the secret', async () => {
    await service.forgotPassword({ email: person.email, portalSecret: 'open-sesame' });
    expect(otp.issue).toHaveBeenCalled();
    await service.verifyResetCode({ email: person.email, otp: '123456', portalSecret: 'open-sesame' });
    await service.resetPassword({ email: person.email, resetToken: 't', newPassword: PASSWORD, portalSecret: 'open-sesame' });
    expect(otp.consumeReset).toHaveBeenCalledWith(expect.anything(), 't');
  });

  it('changes a password only with the current one and an emailed code', async () => {
    const admin: any = { email: person.email, passwordHash: await bcrypt.hash(PASSWORD, 4), save: jest.fn() };
    const before = admin.passwordHash;
    admins.findById = jest.fn().mockResolvedValue(admin);
    (service as any).jwt = { sign: () => 'new-token' };
    const change = { currentPassword: PASSWORD, newPassword: 'N3wPassw0rd!' };

    await expect(service.sendChangePasswordCode('1', { ...change, currentPassword: 'wrong' })).rejects.toThrow('current password');
    expect(otp.issue).not.toHaveBeenCalled();
    await service.sendChangePasswordCode('1', change);
    expect(otp.issue).toHaveBeenCalledTimes(1);

    otp.consume.mockRejectedValueOnce(new Error('Invalid or expired code.'));
    await expect(service.changePassword('1', { ...change, otp: '000000' })).rejects.toThrow('expired code');
    expect(admin.passwordHash).toBe(before);
    expect(await service.changePassword('1', { ...change, otp: '123456' })).toMatchObject({ Token: 'new-token' });
    expect(admin.passwordHash).not.toBe(before);
  });

  it('accepts exactly the fields the portal sends', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const check = (value: object, metatype: any) => pipe.transform(value, { type: 'body', metatype });
    await expect(check({ ...person, portalSecret: 's' }, AdminRegisterDto)).resolves.toBeTruthy();
    await expect(check(person, AdminRegisterDto)).rejects.toBeTruthy();
    await expect(check({ email: person.email, portalSecret: 's' }, AdminForgotPasswordDto)).resolves.toBeTruthy();
  });
});
