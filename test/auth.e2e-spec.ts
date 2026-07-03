import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { GeocodingService } from '../src/geocoding/geocoding.service';
import { StorageService } from '../src/storage/storage.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

const uniqueEmail = (label: string) =>
  `${label}.${Date.now()}.${Math.random().toString(36).slice(2)}@example.com`;

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GeocodingService)
      .useValue({
        geocode: jest.fn().mockResolvedValue({ latitude: 51.05, longitude: 3.72 }),
      })
      .overrideProvider(StorageService)
      .useValue({
        upload: jest.fn().mockResolvedValue(undefined),
        getSignedDownloadUrl: jest.fn().mockResolvedValue('https://fake-storage.example.com/x'),
        delete: jest.fn().mockResolvedValue(undefined),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    prisma = moduleFixture.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('POST /auth/register/lifeguard', () => {
    it('registers a lifeguard and never returns the password', async () => {
      const email = uniqueEmail('redder');
      const res = await request(app.getHttpServer())
        .post('/auth/register/lifeguard')
        .send({
          email,
          wachtwoord: 'supersecret1',
          naam: 'Jan Redder',
          telefoon: '0470000000',
          woonplaats: 'Gent',
        })
        .expect(201);

      expect(res.body).not.toHaveProperty('wachtwoord');
      expect(res.body.email).toBe(email);
      expect(res.body.role).toBe('lifeguard');
    });

    it('rejects registration with a missing naam field with a clear message', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/register/lifeguard')
        .send({
          email: uniqueEmail('redder'),
          wachtwoord: 'supersecret1',
          telefoon: '0470000000',
          woonplaats: 'Gent',
        })
        .expect(400);

      expect(res.body.message).toBeDefined();
    });

    it('rejects a duplicate email with a conflict', async () => {
      const email = uniqueEmail('dupe');
      const payload = {
        email,
        wachtwoord: 'supersecret1',
        naam: 'Jan Redder',
        telefoon: '0470000000',
        woonplaats: 'Gent',
      };

      await request(app.getHttpServer()).post('/auth/register/lifeguard').send(payload).expect(201);
      await request(app.getHttpServer()).post('/auth/register/lifeguard').send(payload).expect(409);
    });
  });

  describe('POST /auth/register/pool', () => {
    it('registers a pool with facility fields separate from the contact naam', async () => {
      const email = uniqueEmail('pool');
      const res = await request(app.getHttpServer())
        .post('/auth/register/pool')
        .send({
          email,
          wachtwoord: 'supersecret1',
          naam: 'Marie Contact',
          telefoon: '0470000001',
          zwembad_naam: 'Zwembad De Golf',
          adres: 'Kerkstraat 1, Gent',
          max_diepte_m: 1.4,
          oppervlakte_m2: 180,
        })
        .expect(201);

      expect(res.body.naam).toBe('Marie Contact');
      expect(res.body.role).toBe('pool');

      const poolRow = await prisma.pool.findUnique({ where: { user_id: res.body.id } });
      expect(poolRow?.naam).toBe('Zwembad De Golf');
      expect(Number(poolRow?.max_diepte_m)).toBe(1.4);
    });
  });

  describe('POST /auth/login', () => {
    const email = uniqueEmail('login');
    const wachtwoord = 'supersecret1';

    beforeAll(async () => {
      await request(app.getHttpServer()).post('/auth/register/lifeguard').send({
        email,
        wachtwoord,
        naam: 'Login Tester',
        telefoon: '0470000002',
        woonplaats: 'Gent',
      });
    });

    it('returns a JWT for correct credentials', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, wachtwoord })
        .expect(200);

      expect(res.body.access_token).toBeDefined();
      expect(res.body.user.email).toBe(email);
    });

    it('rejects incorrect credentials', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, wachtwoord: 'wrong-password' })
        .expect(401);
    });
  });

  describe('Role-based access control', () => {
    let lifeguardToken: string;
    let poolToken: string;

    beforeAll(async () => {
      const lifeguardEmail = uniqueEmail('rbac-redder');
      const poolEmail = uniqueEmail('rbac-pool');

      await request(app.getHttpServer()).post('/auth/register/lifeguard').send({
        email: lifeguardEmail,
        wachtwoord: 'supersecret1',
        naam: 'RBAC Redder',
        telefoon: '0470000003',
        woonplaats: 'Gent',
      });
      await request(app.getHttpServer()).post('/auth/register/pool').send({
        email: poolEmail,
        wachtwoord: 'supersecret1',
        naam: 'RBAC Contact',
        telefoon: '0470000004',
        zwembad_naam: 'Zwembad RBAC',
        adres: 'Teststraat 1, Gent',
        max_diepte_m: 1.2,
        oppervlakte_m2: 100,
      });

      const lifeguardLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: lifeguardEmail, wachtwoord: 'supersecret1' });
      lifeguardToken = lifeguardLogin.body.access_token;

      const poolLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: poolEmail, wachtwoord: 'supersecret1' });
      poolToken = poolLogin.body.access_token;
    });

    it('GET /users/me requires a valid token', async () => {
      await request(app.getHttpServer()).get('/users/me').expect(401);

      const res = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .expect(200);

      expect(res.body.role).toBe('lifeguard');
    });

    it('allows a lifeguard to access a @Roles(lifeguard) route', async () => {
      await request(app.getHttpServer())
        .get('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .expect(200);
    });

    it('denies a pool user access to a @Roles(lifeguard) route', async () => {
      await request(app.getHttpServer())
        .get('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${poolToken}`)
        .expect(403);
    });
  });

  describe('DELETE /users/me (GDPR)', () => {
    it('deletes the account and cascades the lifeguard profile', async () => {
      const email = uniqueEmail('gdpr');
      await request(app.getHttpServer()).post('/auth/register/lifeguard').send({
        email,
        wachtwoord: 'supersecret1',
        naam: 'GDPR Tester',
        telefoon: '0470000005',
        woonplaats: 'Gent',
      });

      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, wachtwoord: 'supersecret1' });
      const token = login.body.access_token;
      const userId = login.body.user.id;

      await request(app.getHttpServer())
        .delete('/users/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      const userRow = await prisma.user.findUnique({ where: { id: userId } });
      const profileRow = await prisma.lifeguardProfile.findUnique({ where: { user_id: userId } });
      expect(userRow).toBeNull();
      expect(profileRow).toBeNull();
    });
  });
});
