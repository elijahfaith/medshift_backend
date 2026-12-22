import { actorFromToken } from './session';

describe('actorFromToken', () => {
  const changedAt = new Date('2026-01-01T12:00:00.700Z');
  const second = Math.floor(changedAt.getTime() / 1000);
  const check = (account: object | null, iat: number) =>
    actorFromToken(
      { collection: () => ({ findOne: () => Promise.resolve(account) }) } as any,
      { sub: 'a'.repeat(24), email: 'a@example.com', role: 'user', iat },
    );

  it('rejects a sign-in from before the password change', async () => {
    const account = { status: 'Active', passwordChangedAt: changedAt };
    await expect(check(account, second - 1)).rejects.toThrow('password was changed');
  });

  it('accepts the token issued right after the change', async () => {
    const account = { status: 'Active', passwordChangedAt: changedAt };
    await expect(check(account, second)).resolves.toMatchObject({ role: 'user' });
  });

  it('accepts accounts that never changed their password', async () => {
    await expect(check({ status: 'Active' }, 1)).resolves.toBeDefined();
  });

  it('rejects suspended and deleted accounts', async () => {
    await expect(check({ status: 'Suspended' }, second)).rejects.toThrow('no longer active');
    await expect(check(null, second)).rejects.toThrow('no longer active');
  });
});
