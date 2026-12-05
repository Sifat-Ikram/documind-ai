import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';

/**
 * HTTP end-to-end tests against the real Nest application and a real Postgres
 * database, with the AI provider and Cloudinary left as dummies (nothing in
 * this suite calls them).
 *
 * Requirements:
 *   - a disposable database with the schema applied:
 *       DATABASE_URL=<throwaway> npx prisma db push
 *   - run with that connection string:
 *       E2E_DATABASE_URL=<throwaway> npm run test:e2e
 *
 * Without E2E_DATABASE_URL the suite is skipped instead of touching `.env`.
 * On CI it is skipped as well (no database service is provisioned).
 */
const hasDatabase = Boolean(process.env.E2E_DATABASE_URL);
const describeWithDb = hasDatabase ? describe : describe.skip;

describeWithDb('DocuMind API (e2e)', () => {
  let app: INestApplication;
  const allowedOrigin = process.env.FRONTEND_URL as string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    // `main.ts` installs cookieParser, and the auth guard reads session cookies
    // from `req.cookies`; without it every authenticated request is a 401.
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/health reports the database is reachable', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('protects the agents API with authentication', async () => {
    await request(app.getHttpServer()).get('/api/agents').expect(401);
  });

  it('rejects a mutating request from a foreign origin', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Origin', 'https://evil.example')
      .expect(403);
  });

  it('accepts the same request from the app origin', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Origin', allowedOrigin)
      .expect(401);
  });

  it('closes the cron endpoint without its secret', async () => {
    await request(app.getHttpServer()).get('/api/cron/purge').expect(401);
  });

  it('registers a user and lets them list the available agents', async () => {
    const agent = request.agent(app.getHttpServer());
    const email = `e2e-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;

    const registered = await agent
      .post('/api/auth/register')
      .set('Origin', allowedOrigin)
      .send({ name: 'E2E User', email, password: 'e2e-Password-123' })
      .expect(201);

    expect(registered.body.user.email).toBe(email);

    const agents = await agent
      .get('/api/agents')
      .set('Origin', allowedOrigin)
      .expect(200);

    expect(Array.isArray(agents.body.agents)).toBe(true);
    expect(agents.body.agents.length).toBeGreaterThan(0);
  });
});
