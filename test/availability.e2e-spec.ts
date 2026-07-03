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

describe('Availability (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let lifeguardToken: string;
  let poolToken: string;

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

    const lifeguardEmail = uniqueEmail('availability-redder');
    await request(app.getHttpServer()).post('/auth/register/lifeguard').send({
      email: lifeguardEmail,
      wachtwoord: 'supersecret1',
      naam: 'Redder Beschikbaarheid',
      telefoon: '0470000000',
      woonplaats: 'Gent',
    });
    const lifeguardLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: lifeguardEmail, wachtwoord: 'supersecret1' });
    lifeguardToken = lifeguardLogin.body.access_token;

    const poolEmail = uniqueEmail('availability-pool');
    await request(app.getHttpServer()).post('/auth/register/pool').send({
      email: poolEmail,
      wachtwoord: 'supersecret1',
      naam: 'Pool Contact',
      telefoon: '0470000001',
      zwembad_naam: 'Zwembad Test',
      adres: 'Teststraat 1, Gent',
      max_diepte_m: 1.2,
      oppervlakte_m2: 100,
    });
    const poolLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: poolEmail, wachtwoord: 'supersecret1' });
    poolToken = poolLogin.body.access_token;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('PATCH /users/me/lifeguard-profile', () => {
    it('updates the actiestraal and beschikbare dagen, up to the 100km ceiling', async () => {
      const res = await request(app.getHttpServer())
        .patch('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .send({ actiestraal_km: 100, beschikbare_dagen: ['za', 'zo'] })
        .expect(200);

      expect(res.body.actiestraal_km).toBe(100);
      expect(res.body.beschikbare_dagen).toEqual(['za', 'zo']);

      const getRes = await request(app.getHttpServer())
        .get('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .expect(200);
      expect(getRes.body.actiestraal_km).toBe(100);
    });

    it('allows a partial update of only the radius', async () => {
      const res = await request(app.getHttpServer())
        .patch('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .send({ actiestraal_km: 42 })
        .expect(200);

      expect(res.body.actiestraal_km).toBe(42);
      expect(res.body.beschikbare_dagen).toEqual(['za', 'zo']);
    });

    it('rejects a radius above the 100km ceiling', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .send({ actiestraal_km: 101 })
        .expect(400);
    });

    it('rejects a radius below 1km', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .send({ actiestraal_km: 0 })
        .expect(400);
    });

    it('rejects an invalid weekday value', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .send({ beschikbare_dagen: ['maandag'] })
        .expect(400);
    });

    it('denies a pool account', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/lifeguard-profile')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({ actiestraal_km: 10 })
        .expect(403);
    });

    it('denies an unauthenticated request', async () => {
      await request(app.getHttpServer())
        .patch('/users/me/lifeguard-profile')
        .send({ actiestraal_km: 10 })
        .expect(401);
    });
  });
});
