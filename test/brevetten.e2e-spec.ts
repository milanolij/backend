import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { GeocodingService } from '../src/geocoding/geocoding.service';
import { StorageService } from '../src/storage/storage.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

const uniqueEmail = (label: string) =>
  `${label}.${Date.now()}.${Math.random().toString(36).slice(2)}@example.com`;

describe('Brevetten (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let fakeStorage: { upload: jest.Mock; getSignedDownloadUrl: jest.Mock; delete: jest.Mock };

  let lifeguardAToken: string;
  let lifeguardBToken: string;
  let poolToken: string;
  let adminToken: string;

  beforeAll(async () => {
    fakeStorage = {
      upload: jest.fn().mockResolvedValue(undefined),
      getSignedDownloadUrl: jest.fn().mockResolvedValue('https://fake-storage.example.com/signed'),
      delete: jest.fn().mockResolvedValue(undefined),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GeocodingService)
      .useValue({
        geocode: jest.fn().mockResolvedValue({ latitude: 51.05, longitude: 3.72 }),
      })
      .overrideProvider(StorageService)
      .useValue(fakeStorage)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    prisma = moduleFixture.get(PrismaService);
    jwtService = moduleFixture.get(JwtService);

    const registerAndLogin = async (email: string) => {
      await request(app.getHttpServer()).post('/auth/register/lifeguard').send({
        email,
        wachtwoord: 'supersecret1',
        naam: 'Redder',
        telefoon: '0470000000',
        woonplaats: 'Gent',
      });
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, wachtwoord: 'supersecret1' });
      return login.body.access_token as string;
    };

    lifeguardAToken = await registerAndLogin(uniqueEmail('brevet-redder-a'));
    lifeguardBToken = await registerAndLogin(uniqueEmail('brevet-redder-b'));

    const poolEmail = uniqueEmail('brevet-pool');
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

    const admin = await prisma.user.create({
      data: {
        email: uniqueEmail('brevet-admin'),
        wachtwoord: 'not-used-in-this-test',
        naam: 'Admin',
        telefoon: '0470000002',
        role: Role.admin,
      },
    });
    adminToken = jwtService.sign({ sub: admin.id, email: admin.email, role: Role.admin });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('POST /brevetten', () => {
    it('lets a lifeguard upload a brevet and starts it as in_behandeling', async () => {
      const res = await request(app.getHttpServer())
        .post('/brevetten')
        .set('Authorization', `Bearer ${lifeguardAToken}`)
        .field('type', 'hoger_redder')
        .field('vervaldatum', '2027-01-01')
        .attach('bestand', Buffer.from('%PDF-1.4 fake content'), {
          filename: 'brevet.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);

      expect(res.body.status).toBe('in_behandeling');
      expect(res.body.weergave_status).toBe('in_behandeling');
      expect(fakeStorage.upload).toHaveBeenCalled();
    });

    it('rejects a pool account trying to upload a brevet', async () => {
      await request(app.getHttpServer())
        .post('/brevetten')
        .set('Authorization', `Bearer ${poolToken}`)
        .field('type', 'hoger_redder')
        .field('vervaldatum', '2027-01-01')
        .attach('bestand', Buffer.from('%PDF-1.4 fake content'), {
          filename: 'brevet.pdf',
          contentType: 'application/pdf',
        })
        .expect(403);
    });

    it('rejects a request without a file', async () => {
      await request(app.getHttpServer())
        .post('/brevetten')
        .set('Authorization', `Bearer ${lifeguardAToken}`)
        .field('type', 'hoger_redder')
        .field('vervaldatum', '2027-01-01')
        .expect(400);
    });

    it('rejects a disallowed file type', async () => {
      await request(app.getHttpServer())
        .post('/brevetten')
        .set('Authorization', `Bearer ${lifeguardAToken}`)
        .field('type', 'hoger_redder')
        .field('vervaldatum', '2027-01-01')
        .attach('bestand', Buffer.from('not a certificate'), {
          filename: 'brevet.txt',
          contentType: 'text/plain',
        })
        .expect(400);
    });
  });

  describe('GET /brevetten/me', () => {
    it('lists the uploading lifeguard own brevetten', async () => {
      const res = await request(app.getHttpServer())
        .get('/brevetten/me')
        .set('Authorization', `Bearer ${lifeguardAToken}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('denies pool accounts', async () => {
      await request(app.getHttpServer())
        .get('/brevetten/me')
        .set('Authorization', `Bearer ${poolToken}`)
        .expect(403);
    });
  });

  describe('GET /brevetten/:id/download-url', () => {
    let brevetId: string;

    beforeAll(async () => {
      const res = await request(app.getHttpServer())
        .post('/brevetten')
        .set('Authorization', `Bearer ${lifeguardAToken}`)
        .field('type', 'basisredder')
        .field('vervaldatum', '2027-06-01')
        .attach('bestand', Buffer.from('%PDF-1.4 fake content'), {
          filename: 'brevet.pdf',
          contentType: 'application/pdf',
        });
      brevetId = res.body.id;
    });

    it('returns a signed url for the owning lifeguard', async () => {
      const res = await request(app.getHttpServer())
        .get(`/brevetten/${brevetId}/download-url`)
        .set('Authorization', `Bearer ${lifeguardAToken}`)
        .expect(200);

      expect(res.body.url).toBe('https://fake-storage.example.com/signed');
    });

    it('returns a signed url for an admin', async () => {
      await request(app.getHttpServer())
        .get(`/brevetten/${brevetId}/download-url`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
    });

    it('denies a different lifeguard', async () => {
      await request(app.getHttpServer())
        .get(`/brevetten/${brevetId}/download-url`)
        .set('Authorization', `Bearer ${lifeguardBToken}`)
        .expect(403);
    });
  });
});
