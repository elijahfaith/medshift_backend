import { Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { PushService } from './push.service';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const account = JSON.stringify({
  project_id: 'demo',
  client_email: 'push@demo.example',
  private_key: privateKey,
});
const message = { title: 'Hi', body: 'There', data: { type: 'jobs', jobId: 'j1' } };

describe('PushService', () => {
  let fetchMock: jest.SpyInstance;
  let errors: jest.SpyInstance;
  let devices: any;
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });
  const start = (key: string) => {
    process.env.FIREBASE_SERVICE_ACCOUNT = key;
    const service = new PushService(devices);
    service.onModuleInit();
    return service;
  };
  /** Answers sign-in, and each phone by its token. */
  const google = (answers: Record<string, () => Response>) =>
    fetchMock.mockImplementation((url: string, init: any) => {
      if (url.includes('oauth2')) {
        return Promise.resolve(reply({ access_token: 'at', expires_in: 3600 }));
      }
      return Promise.resolve(answers[JSON.parse(init.body).message.token]());
    });

  beforeEach(() => {
    devices = {
      distinct: jest.fn().mockResolvedValue(['a', 'b']),
      deleteMany: jest.fn().mockResolvedValue({}),
    };
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    errors = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
  });

  it('signs in once and sends what Firebase expects', async () => {
    google({ a: () => reply({}), b: () => reply({}) });
    const push = start(account);
    await push.send(['u1'], message);
    await push.send(['u1'], message);

    const signIns = fetchMock.mock.calls.filter(([url]) => url.includes('oauth2'));
    expect(signIns).toHaveLength(1);
    const jwt: string = signIns[0][1].body.get('assertion');
    const [head, claims, signature] = jwt.split('.');
    expect(
      crypto
        .createVerify('RSA-SHA256')
        .update(`${head}.${claims}`)
        .verify(publicKey, signature, 'base64url'),
    ).toBe(true);

    const [url, init] = fetchMock.mock.calls.find(([u]) => u.includes('fcm'))!;
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/demo/messages:send');
    expect(init.headers.Authorization).toBe('Bearer at');
    expect(JSON.parse(init.body).message).toMatchObject({
      notification: { title: 'Hi', body: 'There' },
      data: { type: 'jobs', jobId: 'j1' },
      android: { priority: 'HIGH', notification: { channel_id: 'jobs' } },
    });
  });

  it('forgets only the phones Firebase says are gone', async () => {
    google({
      a: () => reply({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, 404),
      b: () => reply({ error: { message: 'Project not found' } }, 404),
    });
    await start(account).send(['u1'], message);
    expect(devices.deleteMany).toHaveBeenCalledTimes(1);
    expect(devices.deleteMany).toHaveBeenCalledWith({ token: { $in: ['a'] } });
  });

  it('accepts the key as base64 or with escaped line breaks', () => {
    expect(start(Buffer.from(account).toString('base64')).isConfigured).toBe(true);
    expect(start(account.replace(/\\n/g, '\\\\n')).isConfigured).toBe(true);
  });

  it('stays off, without revealing the key, when it is wrong', async () => {
    const push = start('{"private_key":"secret-value"}');
    expect(push.isConfigured).toBe(false);
    expect(JSON.stringify(errors.mock.calls)).not.toContain('secret-value');
    await push.send(['u1'], message);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never throws when Google cannot be reached', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(start(account).send(['u1'], message)).resolves.toBeUndefined();
  });
});
