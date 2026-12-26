import { ValidationPipe } from '@nestjs/common';
import { AdminCreateShiftDto } from './dto/shift.dto';
import { ShiftService } from './shift.service';

const later = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const job = { listingType: 'Locum', department: 'ICU', position: 'ICU Nurse', hourlyRate: 5000, startTime: later(24), endTime: later(36) } as const;
const typed = { name: 'Hope Clinic', address: '5 Allen Avenue, Ikeja', facilityType: 'Clinic' };

describe('Jobs posted by an admin', () => {
  let saved: any[], known: any, geocoding: any, notifications: any, shifts: any, service: ShiftService;

  beforeEach(() => {
    saved = [];
    known = null;
    class Institutions {
      constructor(fields: object) {
        Object.assign(this, { _id: `f${saved.length + 1}`, lat: 0, lng: 0 }, fields);
      }
      async save() {
        if (!saved.includes(this)) saved.push(this);
        return this;
      }
      static findOne = async () => known;
      static findById = async (id: string) => saved.find((f) => f._id === id) ?? null;
    }
    shifts = {
      create: jest.fn(async (fields) => ({ ...fields, toJSON: () => fields })),
      find: () => ({ limit: async () => [] }),
    };
    geocoding = {
      geocode: jest.fn().mockResolvedValue(null),
      searchPlaces: jest.fn().mockResolvedValue([{ id: 'p1' }]),
      placeLocation: jest.fn().mockResolvedValue({ lat: 6.6, lng: 3.35 }),
    };
    notifications = { notify: jest.fn(), pushToProfessionals: jest.fn() };
    const none = undefined as any;
    service = new ShiftService(shifts, none, none, Institutions as any, none, none, notifications, geocoding);
  });

  it('puts a job for a typed-in hospital live and on the map', async () => {
    const result = await service.createForFacility({ ...job, facility: typed });
    expect(saved[0]).toMatchObject({ name: 'Hope Clinic', managedByAdmin: true, status: 'Active' });
    expect(saved[0].email).toMatch(/@medshift\.invalid$/);
    expect(shifts.create.mock.calls[0][0]).toMatchObject({
      organizationId: 'f1', status: 'Open', postedByAdmin: true, estimatedTotal: 60000,
      location: { coordinates: [3.35, 6.6] },
    });
    expect(shifts.create.mock.calls[0][0]).not.toHaveProperty('facility');
    expect(result.onMap).toBe(true);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('still posts when the address cannot be found', async () => {
    geocoding.searchPlaces.mockResolvedValue([]);
    expect((await service.createForFacility({ ...job, facility: typed })).onMap).toBe(false);
  });

  it('saves no hospital when the times are wrong', async () => {
    await expect(service.createForFacility({ ...job, endTime: job.startTime, facility: typed })).rejects.toThrow('end after');
    expect(saved).toHaveLength(0);
  });

  it('does not duplicate a hospital that is already registered', async () => {
    known = { name: 'Hope Clinic', managedByAdmin: false };
    await expect(service.createForFacility({ ...job, facility: typed })).rejects.toThrow('already on MedShift');
  });

  it('posts for a registered hospital and tells it', async () => {
    saved.push({ _id: 'r1', name: 'Harbour', status: 'Active', lat: 1, lng: 1 }, { _id: 'r2', name: 'Shut', status: 'Suspended' });
    await service.createForFacility({ ...job, institutionId: 'r1' });
    expect(notifications.notify).toHaveBeenCalledWith('institution', 'r1', expect.any(String), expect.stringContaining('ICU Nurse'), 'jobs');
    await expect(service.createForFacility({ ...job, institutionId: 'r2' })).rejects.toThrow('Shut cannot have jobs');
  });

  it('needs a hospital, chosen or typed', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const check = (extra: object) => pipe.transform({ ...job, ...extra }, { type: 'body', metatype: AdminCreateShiftDto });
    await expect(check({ institutionId: '64b000000000000000000010' })).resolves.toBeTruthy();
    await expect(check({ facility: typed })).resolves.toBeTruthy();
    await expect(check({})).rejects.toBeTruthy();
    await expect(check({ facility: { ...typed, address: ' ' } })).rejects.toBeTruthy();
    await expect(check({ facility: { ...typed, status: 'Active' } })).rejects.toBeTruthy();
  });
});
