import { ShiftService } from './shift.service';

describe('Job alerts', () => {
  const facility = { _id: 'f1', name: 'Harbour Hospital' };
  const job = (id: string, isUrgent: boolean) => ({
    _id: id,
    isUrgent,
    position: 'ICU Nurse',
    listingType: 'Locum',
    hourlyRate: 5000,
    announced: 'none',
  });
  const announce = async (jobs: object[], claims: number[] = []) => {
    const pushToProfessionals = jest.fn();
    const shifts = {
      find: () => ({ limit: () => Promise.resolve(jobs) }),
      updateOne: jest.fn(() => Promise.resolve({ modifiedCount: claims.shift() ?? 1 })),
    };
    const none = undefined as any;
    const service = new ShiftService(shifts as any, none, none, none, none, none, { pushToProfessionals } as any, none);
    await (service as any).announce(facility);
    return pushToProfessionals.mock.calls.map(([m]) => m);
  };

  it('names a single job with its pay and links to it', async () => {
    expect(await announce([job('j1', true)])).toEqual([
      { title: 'Urgent: ICU Nurse', body: 'Harbour Hospital, ₦5,000 an hour', data: { type: 'jobs', jobId: 'j1' } },
    ]);
  });

  it('sends one alert for several jobs, urgent ones first', async () => {
    const sent = await announce([job('1', false), job('2', false), job('3', true)]);
    expect(sent.map((m) => m.title)).toEqual(['Urgent: ICU Nurse', '2 new jobs']);
  });

  it('does not alert twice when another request got there first', async () => {
    expect(await announce([job('j1', false)], [0])).toEqual([]);
  });
});
