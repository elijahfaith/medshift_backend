import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { createConnection } from 'mongoose';
import { AppModule } from '../src/app.module';
import { VerificationService } from '../src/verification/verification.service';

/** Needs no database: proves that every module resolves and every route is reachable. */
describe('Application wiring', () => {
  let app: INestApplication;

  beforeAll(async () => {
    jest
      .spyOn(VerificationService.prototype, 'onModuleInit')
      .mockResolvedValue(undefined);
    const offline = createConnection();
    offline.set('autoIndex', false);
    offline.set('autoCreate', false);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getConnectionToken())
      .useValue(offline)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app?.close());

  function routes(): { method: string; path: string }[] {
    return app
      .getHttpAdapter()
      .getInstance()
      .router.stack.filter((layer: any) => layer.route)
      .map((layer: any) => ({
        method: Object.keys(layer.route.methods)[0].toUpperCase(),
        path: layer.route.path,
      }));
  }

  it('does not let a parameter route swallow a fixed one', () => {
    const all = routes();
    if (process.env.PRINT_ROUTES) {
      console.log(all.map((r) => `${r.method} ${r.path}`).join('\n'));
    }
    expect(all.length).toBeGreaterThan(70);
    all.forEach((route, index) => {
      if (route.path.includes(':')) return;
      const swallowed = all.slice(0, index).find((earlier) => {
        const pattern = new RegExp(
          `^${earlier.path.replace(/:[^/]+/g, '[^/]+')}$`,
        );
        return (
          earlier.path.includes(':') &&
          earlier.method === route.method &&
          pattern.test(route.path)
        );
      });
      expect(swallowed && `${swallowed.path} hides ${route.path}`).toBeUndefined();
    });
  });
});
