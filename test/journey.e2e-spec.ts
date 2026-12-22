import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as crypto from 'crypto';
import * as http from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';

/**
 * The whole product story over HTTP: sign-up, licence, fee, job, hire, attendance, payout.
 * Needs an empty throwaway database:
 *   TEST_MONGO_URI=mongodb://localhost:27017/medshift_test npm run test:e2e
 */
const uri = process.env.TEST_MONGO_URI;
const story = uri ? describe : describe.skip;

story('From sign-up to payout', () => {
  const PASSWORD = 'Passw0rd!x';
  const LAGOS = { lat: 6.4281, lng: 3.4219 };
  let app: INestApplication;
  let paystack: http.Server;
  let paystackAmount = 0;
  let paystackOwnerReference = '';
  const id: Record<string, string> = {};
  const token: Record<string, string> = {};

  const call = (
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    who?: string,
    body?: object,
  ) => {
    const r = request(app.getHttpServer())[method](path);
    if (who) r.set('Authorization', `Bearer ${token[who]}`);
    return body ? r.send(body) : r;
  };

  beforeAll(async () => {
    if (!/test/.test(uri!)) throw new Error('Use a database with "test" in its name.');
    // Stand-in for Paystack: remembers the price and reports it as paid.
    paystack = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');
        if (req.url!.includes('initialize')) {
          const body = JSON.parse(raw);
          paystackAmount = body.amount;
          paystackOwnerReference = body.reference;
          res.end(JSON.stringify({ status: true, data: { authorization_url: 'https://checkout.test/x', access_code: 'x' } }));
        } else {
          res.end(JSON.stringify({ status: true, data: { status: 'success', currency: 'NGN', amount: paystackAmount, channel: 'card', reference: paystackOwnerReference } }));
        }
      });
    });
    await new Promise<void>((done) => paystack.listen(0, done));

    Object.assign(process.env, {
      MONGO_URI: uri,
      JWT_SECRET: 'test',
      EXPOSE_DEV_OTP: 'true',
      ADMIN_SETUP_KEY: 'setup',
      PAYSTACK_SECRET_KEY: 'sk_test_local',
      PAYSTACK_BASE_URL: `http://127.0.0.1:${(paystack.address() as AddressInfo).port}`,
    });
    delete process.env.RESEND_API_KEY;
    delete process.env.CLOUDINARY_URL;
    // Loaded late so the settings above apply.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppModule } = require('../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ rawBody: true });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    const db = module.get(getConnectionToken());
    await db.dropDatabase();
    await app.init();
    await Promise.all(Object.values(db.models).map((m: any) => m.syncIndexes()));
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    paystack?.close();
  });

  it('creates the first admin only with the setup key, then never again', async () => {
    const admin = { firstName: 'Ada', lastName: 'Admin', email: 'admin@example.com', password: PASSWORD };
    await call('post', '/auth/admin/register', undefined, { ...admin, setupKey: 'wrong' }).expect(403);
    await call('post', '/auth/admin/register', undefined, { ...admin, setupKey: 'setup' }).expect(201);
    await call('post', '/auth/admin/register', undefined, { ...admin, email: 'b@example.com', setupKey: 'setup' }).expect(403);
    const login = await call('post', '/auth/admin/login', undefined, { email: admin.email, password: PASSWORD }).expect(201);
    expect(login.body.Token).toBeUndefined();
    const verified = await call('post', '/auth/admin/verify-otp', undefined, { email: admin.email, otp: login.body.OTP }).expect(201);
    token.admin = verified.body.Token;
  });

  it('signs up two professionals and a facility, with random codes', async () => {
    for (const name of ['nurse', 'other']) {
      const email = `${name}@example.com`;
      const res = await call('post', '/auth/user/register', undefined, { firstName: 'Nora', lastName: name, email, phone: '08000000000', profession: 'Registered Nurse', password: PASSWORD }).expect(201);
      expect(res.body.Token).toBeUndefined();
      const wrong = res.body.OTP === '123456' ? '654321' : '123456';
      await call('post', '/auth/user/verify-otp', undefined, { email, otp: wrong }).expect(400);
      const ok = await call('post', '/auth/user/verify-otp', undefined, { email, otp: res.body.OTP }).expect(201);
      token[name] = ok.body.Token;
      id[name] = ok.body.UserId;
    }
    const email = 'hospital@example.com';
    const res = await call('post', '/auth/institution/register', undefined, { firstName: 'H', lastName: 'R', email, phone: '0800', name: 'Island Hospital', facilityType: 'Hospital', password: PASSWORD }).expect(201);
    const ok = await call('post', '/auth/institution/verify-otp', undefined, { email, otp: res.body.OTP }).expect(201);
    token.hospital = ok.body.Token;
    id.hospital = ok.body.InstitutionId;
  });

  const locum = (extra = {}) => ({
    listingType: 'Locum',
    department: 'ICU',
    position: 'Registered Nurse',
    hourlyRate: 5000,
    startTime: new Date(Date.now() - 3_600_000).toISOString(),
    endTime: new Date(Date.now() + 7 * 3_600_000).toISOString(),
    description: 'Night cover',
    ...extra,
  });

  it('holds jobs until an admin verifies the facility, then shows them with pay to anyone', async () => {
    await call('post', '/shift', 'hospital', locum()).expect(403);
    await call('put', '/auth/institution/onboard', 'hospital', { facilityType: 'Hospital', name: 'Island Hospital', licenseNumber: 'LG-1', address: 'Victoria Island, Lagos', ...LAGOS }).expect(200);
    const shift = await call('post', '/shift', 'hospital', locum()).expect(201);
    id.shift = shift.body._id;
    expect(shift.body).toMatchObject({ status: 'PendingApproval', estimatedTotal: 40_000 });
    await call('get', `/shift/${id.shift}`).expect(404);

    await call('put', `/auth/admin/institution/${id.hospital}/status`, 'admin', { status: 'Active' }).expect(200);
    const job = await call('post', '/shift', 'hospital', { listingType: 'FullTime', department: 'Wards', position: 'Matron', monthlySalary: 450_000, startTime: new Date().toISOString() }).expect(201);
    id.job = job.body._id;

    const list = await call('get', '/shift').expect(200);
    expect(list.body.data).toHaveLength(2);
    const text = JSON.stringify(list.body);
    expect(text).toContain('450000');
    expect(text).toContain('Island Hospital');
    expect(text).not.toMatch(/accessCode|qrCodeData|passwordHash/);
    const search = await call('get', '/shift?search=island&type=FullTime').expect(200);
    expect(search.body.data).toHaveLength(1);
  });

  it('finds jobs near a map position', async () => {
    const near = await call('get', `/shift/nearby?lat=${LAGOS.lat + 0.01}&lng=${LAGOS.lng}&radius=5000`).expect(200);
    expect(near.body.data).toHaveLength(2);
    expect(near.body.data[0].organizationId.name).toBe('Island Hospital');
    expect(JSON.stringify(near.body)).not.toMatch(/accessCode|qrCodeData/);
    const far = await call('get', '/shift/nearby?lat=9.07&lng=7.4&radius=5000').expect(200);
    expect(far.body.data).toHaveLength(0);
  });

  it('blocks applying until the admin-set fee is paid', async () => {
    const refused = await call('post', `/shift/${id.shift}/apply`, 'nurse').expect(403);
    expect(refused.body.code).toBe('REGISTRATION_FEE_REQUIRED');

    await call('put', '/payment/settings', 'nurse', { registrationFeeAmount: 100 }).expect(403);
    await call('put', '/payment/settings', 'admin', { registrationFeeAmount: 2500, platformCommissionPercent: 10 }).expect(200);
    expect((await call('get', '/payment/registration-fee').expect(200)).body.feeInNaira).toBe(2500);

    const init = await call('post', '/payment/listing/initialize', 'nurse').expect(201);
    expect(init.body.amountNaira).toBe(2500);
    // Someone else cannot claim the payment, and an underpayment does not count.
    await call('get', `/payment/listing/verify/${init.body.reference}`, 'other').expect(403);
    paystackAmount = 100;
    expect((await call('get', `/payment/listing/verify/${init.body.reference}`, 'nurse').expect(200)).body.success).toBe(false);
    paystackAmount = 250_000;
    expect((await call('get', `/payment/listing/verify/${init.body.reference}`, 'nurse').expect(200)).body.success).toBe(true);
    await call('post', '/payment/listing/initialize', 'nurse').expect(400);

    await call('post', `/shift/${id.shift}/apply`, 'nurse').expect(201);
    await call('post', `/shift/${id.shift}/apply`, 'nurse').expect(409);
  });

  it('accepts the fee through a correctly signed webhook only', async () => {
    const init = await call('post', '/payment/listing/initialize', 'other').expect(201);
    const body = JSON.stringify({ event: 'charge.success', data: { status: 'success', currency: 'NGN', amount: 250_000, reference: init.body.reference } });
    const send = (signature: string) =>
      request(app.getHttpServer()).post('/payment/webhook').set('Content-Type', 'application/json').set('x-paystack-signature', signature).send(body);
    await send('00').expect(400);
    await send(crypto.createHmac('sha512', 'sk_test_local').update(body).digest('hex')).expect(200);
    expect((await call('get', '/auth/user/profile', 'other')).body.hasPaidRegistrationFee).toBe(true);
    await call('post', `/shift/${id.shift}/apply`, 'other').expect(201);
  });

  it('hires only a licensed professional, and only once', async () => {
    const applicants = await call('get', `/shift/${id.shift}/applicants`, 'hospital').expect(200);
    expect(applicants.body).toHaveLength(2);
    const application = (who: string) => applicants.body.find((a: any) => a.professionalId._id === id[who])._id;
    await call('post', `/shift/application/${application('nurse')}/hire`, 'hospital').expect(400);

    const councils = await call('get', '/verification/council').expect(200);
    expect(councils.body.data).toHaveLength(5);
    const upload = await request(app.getHttpServer()).post('/verification/upload-document').set('Authorization', `Bearer ${token.nurse}`).attach('file', Buffer.from('%PDF-1.4'), 'licence.pdf').expect(201);
    await call('post', '/verification/request', 'nurse', { licensingCouncilId: councils.body.data[0]._id, licenseNumber: 'RN-1', dateOfBirth: '1990-01-01', documentUrl: upload.body.url }).expect(201);
    const queue = await call('get', '/verification/request?status=Pending', 'admin').expect(200);
    await call('put', `/verification/request/${queue.body.data[0]._id}/status`, 'admin', { status: 'Approved' }).expect(200);

    await call('post', `/shift/application/${application('nurse')}/hire`, 'other').expect(403);
    await call('post', `/shift/application/${application('nurse')}/hire`, 'hospital').expect(201);
    await call('post', `/shift/application/${application('other')}/hire`, 'hospital').expect(400);
    const mine = await call('get', `/shift/upcoming/${id.other}`, 'other').expect(200);
    expect(mine.body[0].status).toBe('Rejected');
    await call('get', `/shift/upcoming/${id.other}`, 'nurse').expect(403);
  });

  it('clocks in and out with the facility code', async () => {
    const jobs = await call('get', `/shift/institution/${id.hospital}`, 'hospital').expect(200);
    const code = jobs.body.data.find((j: any) => j._id === id.shift).accessCode;
    await call('post', '/timesheet/clock-in', 'nurse', { shiftId: id.shift, accessCode: '000000' }).expect(400);
    await call('post', '/timesheet/clock-in', 'other', { shiftId: id.shift, accessCode: code }).expect(404);
    const sheet = await call('post', '/timesheet/clock-in', 'nurse', { shiftId: id.shift, accessCode: code, ...LAGOS }).expect(201);
    expect(sheet.body.locationStatus).toBe('Verified');
    await call('post', '/timesheet/clock-in', 'nurse', { shiftId: id.shift, accessCode: code }).expect(400);
    id.sheet = sheet.body._id;
    await call('put', `/timesheet/${id.sheet}/status`, 'hospital', { status: 'Approved' }).expect(400);
    await call('post', `/timesheet/${id.sheet}/clock-out`, 'nurse', { accessCode: code }).expect(201);
  });

  it('pays approved hours once, into the wallet, and withdraws them once', async () => {
    const approve = () => call('put', `/timesheet/${id.sheet}/status`, 'hospital', { status: 'Approved', approvedHours: 8 });
    const both = await Promise.all([approve(), approve()]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await call('get', '/wallet', 'nurse')).body).toMatchObject({ balance: 0, pending: 40_000 });

    const payouts = await call('get', '/payment', 'admin').expect(200);
    expect(payouts.body.data[0]).toMatchObject({ amount: 40_000, platformFee: 4_000 });
    const settle = () => call('put', `/payment/${payouts.body.data[0]._id}/status`, 'admin', { status: 'Paid' });
    const settled = await Promise.all([settle(), settle()]);
    expect(settled.map((r) => r.status).sort()).toEqual([200, 400]);
    const wallet = (await call('get', '/wallet', 'nurse')).body;
    expect(wallet).toMatchObject({ balance: 40_000, pending: 0 });
    expect(wallet.weeklyEarnings.reduce((a: number, b: number) => a + b, 0)).toBe(40_000);

    const withdraw = () => call('post', '/wallet/withdraw', 'nurse', { amount: 30_000, bankName: 'Test Bank', accountNumber: '0000000000', accountName: 'Nora' });
    const taken = await Promise.all([withdraw(), withdraw()]);
    expect(taken.map((r) => r.status).sort()).toEqual([201, 400]);
    const requested = await call('get', '/wallet/withdrawals', 'admin').expect(200);
    await call('put', `/wallet/withdrawals/${requested.body.data[0]._id}`, 'admin', { status: 'Rejected' }).expect(200);
    expect((await call('get', '/wallet', 'nurse')).body.balance).toBe(40_000);
  });

  it('shows the admin each facility with its jobs and staff', async () => {
    const detail = await call('get', `/auth/admin/institution/${id.hospital}`, 'admin').expect(200);
    expect(detail.body.institution.name).toBe('Island Hospital');
    expect(detail.body.jobs).toHaveLength(2);
    expect(detail.body.staff).toHaveLength(1);
    expect(detail.body.staff[0]).toMatchObject({ hoursWorked: 8, totalEarned: 40_000, professional: { firstName: 'Nora' } });
    expect(JSON.stringify(detail.body)).not.toMatch(/passwordHash|otp/);
    await call('get', `/auth/admin/institution/${id.hospital}`, 'hospital').expect(403);
    const stats = await call('get', '/auth/admin/dashboard/stats', 'admin').expect(200);
    expect(stats.body).toMatchObject({ registrationRevenue: 5000, paidProfessionals: 2, activeInstitutions: 1 });
    await call('get', `/auth/admin/user/${id.nurse}`, 'admin').expect(200);
  });

  it('takes one review from each side, and reports', async () => {
    await call('post', '/review', 'nurse', { shiftId: id.shift, rating: 5, comment: 'Great team' }).expect(201);
    await call('post', '/review', 'nurse', { shiftId: id.shift, rating: 1 }).expect(409);
    await call('post', '/review', 'other', { shiftId: id.shift, rating: 1 }).expect(404);
    await call('post', '/review', 'hospital', { shiftId: id.shift, rating: 4 }).expect(201);
    const received = await call('get', `/review/user/${id.nurse}?type=received`, 'nurse').expect(200);
    expect(received.body.data[0]).toMatchObject({ rating: 4, hospitalName: 'Island Hospital' });
    const report = await call('post', '/report', 'other', { shiftId: id.job, reason: 'Wrong salary' }).expect(201);
    await call('put', `/report/${report.body._id}/status`, 'admin', { status: 'Resolved' }).expect(200);
  });

  it('delivers notifications and erases an account on request', async () => {
    const mine = await call('get', '/notification', 'nurse').expect(200);
    expect(mine.body.unread).toBeGreaterThan(3);
    await call('put', '/notification/read-all', 'nurse').expect(200);
    expect((await call('get', '/notification', 'nurse')).body.unread).toBe(0);

    await call('get', '/auth/user/export', 'other').expect(200);
    await call('delete', '/auth/user/account', 'nurse', { password: PASSWORD }).expect(400);
    await call('delete', '/auth/user/account', 'other', { password: 'wrong' }).expect(400);
    await call('delete', '/auth/user/account', 'other', { password: PASSWORD }).expect(200);
    await call('get', '/auth/user/profile', 'other').expect(401);
  });
});
