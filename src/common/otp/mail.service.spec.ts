import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { MailService } from './mail.service';

describe('MailService', () => {
  const mail = new MailService();
  let fetchMock: jest.SpyInstance;
  const reply = (status: number) => new Response('{}', { status });

  beforeEach(() => {
    process.env.RESEND_API_KEY = 're_test';
    process.env.MAIL_FROM = 'MedShift <no-reply@example.com>';
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.RESEND_API_KEY;
    delete process.env.MAIL_FROM;
  });

  it('sends what Resend requires', async () => {
    fetchMock.mockResolvedValue(reply(200));
    await mail.send('a@example.com', 'Hi', '<p>Hi</p>');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_test',
      'User-Agent': expect.any(String),
    });
    expect(JSON.parse(init.body)).toEqual({
      from: 'MedShift <no-reply@example.com>',
      to: 'a@example.com',
      subject: 'Hi',
      html: '<p>Hi</p>',
    });
  });

  it('ignores quotes and spaces pasted around the settings', async () => {
    process.env.RESEND_API_KEY = ' re_test ';
    process.env.MAIL_FROM = '"MedShift <no-reply@example.com>"';
    fetchMock.mockResolvedValue(reply(200));
    await mail.send('a@example.com', 'Hi', 'x');
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers.Authorization).toBe('Bearer re_test');
    expect(JSON.parse(init.body).from).toBe('MedShift <no-reply@example.com>');
  });

  it('retries a rate limit with the same idempotency key', async () => {
    fetchMock.mockResolvedValueOnce(reply(429)).mockResolvedValueOnce(reply(200));
    await mail.send('a@example.com', 'Hi', 'x');
    const keys = fetchMock.mock.calls.map((c) => c[1].headers['Idempotency-Key']);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('gives up at once when Resend refuses the key or domain', async () => {
    fetchMock.mockResolvedValue(reply(403));
    await expect(mail.send('a@example.com', 'Hi', 'x')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
