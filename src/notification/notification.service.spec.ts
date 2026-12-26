import { Types } from 'mongoose';
import { BroadcastDto } from './dto/notification.dto';
import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  const nurse = new Types.ObjectId();
  const hospital = new Types.ObjectId();
  let notifications: any, broadcasts: any, users: any, institutions: any, push: any;
  let service: NotificationService;

  beforeEach(() => {
    notifications = { create: jest.fn(), insertMany: jest.fn() };
    broadcasts = { create: jest.fn((b) => b) };
    users = { distinct: jest.fn().mockResolvedValue([nurse]) };
    institutions = { distinct: jest.fn().mockResolvedValue([hospital]), exists: jest.fn().mockResolvedValue(null) };
    push = { isConfigured: true, send: jest.fn(), countDevices: jest.fn().mockResolvedValue(1) };
    service = new NotificationService(notifications, broadcasts, users, institutions, push);
  });
  const broadcast = (dto: Partial<BroadcastDto>) =>
    service.broadcast({ title: 'T', body: 'B', ...dto } as BroadcastDto);

  it('pushes to professionals but not to facilities or admins', async () => {
    await service.notify('user', nurse, 'Paid', 'Money', 'wallet');
    await service.notify('institution', hospital, 'Applicant', 'New');
    await service.notify('admin', null, 'Payout', 'Due');
    expect(notifications.create).toHaveBeenCalledTimes(3);
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(push.send).toHaveBeenCalledWith([nurse], { title: 'Paid', body: 'Money', data: { type: 'wallet' } });
  });

  it('sends a managed facility\'s alerts to the admins', async () => {
    institutions.exists.mockResolvedValue({ _id: hospital });
    await service.notify('institution', hospital, 'New applicant', 'Ada applied', 'applications');
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ recipientRole: 'admin', recipientId: undefined }));
  });

  it('reaches everyone', async () => {
    expect(await broadcast({ audience: 'all' })).toMatchObject({ recipients: 2, devices: 1 });
    expect(push.send.mock.calls[0][0]).toEqual([nurse]);
  });

  it('narrows professionals down and records how', async () => {
    const sent: any = await broadcast({ audience: 'users', profession: 'Midwife', city: 'Lagos', licenseStatus: 'Approved', feePaid: false });
    const filter = users.distinct.mock.calls[0][1];
    expect(filter).toMatchObject({ licenseStatus: 'Approved', hasPaidRegistrationFee: { $ne: true } });
    const profession = new RegExp(filter.profession.$regex, 'i');
    expect(profession.test('midwife ')).toBe(true);
    expect(profession.test('Senior Midwife')).toBe(false);
    expect(institutions.distinct).not.toHaveBeenCalled();
    expect(sent.filter).toBe('Midwife, Lagos, licence approved, fee not paid');
  });

  it('sends to chosen people only', async () => {
    await broadcast({ audience: 'selected', userIds: [String(nurse)] });
    expect(users.distinct.mock.calls[0][1]._id).toEqual({ $in: [nurse] });
    expect(institutions.distinct).not.toHaveBeenCalled();
  });

  it('refuses to record a message nobody would get', async () => {
    users.distinct.mockResolvedValue([]);
    await expect(broadcast({ audience: 'users' })).rejects.toThrow('Nobody matches');
    expect(broadcasts.create).not.toHaveBeenCalled();
  });
});
