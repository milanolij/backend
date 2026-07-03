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

describe('Admin (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  let lifeguardToken: string;
  let poolToken: string;
  let adminToken: string;
  let brevetId: string;

  beforeAll(async () => {
    const fakeStorage = {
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

    const lifeguardEmail = uniqueEmail('admin-test-redder');
    await request(app.getHttpServer()).post('/auth/register/lifeguard').send({
      email: lifeguardEmail,
      wachtwoord: 'supersecret1',
      naam: 'Redder Voor Admin Test',
      telefoon: '0470000000',
      woonplaats: 'Gent',
    });
    const lifeguardLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: lifeguardEmail, wachtwoord: 'supersecret1' });
    lifeguardToken = lifeguardLogin.body.access_token;

    const poolEmail = uniqueEmail('admin-test-pool');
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
        email: uniqueEmail('admin-test-admin'),
        wachtwoord: 'not-used-in-this-test',
        naam: 'Admin',
        telefoon: '0470000002',
        role: Role.admin,
      },
    });
    adminToken = jwtService.sign({ sub: admin.id, email: admin.email, role: Role.admin });

    const upload = await request(app.getHttpServer())
      .post('/brevetten')
      .set('Authorization', `Bearer ${lifeguardToken}`)
      .field('type', 'hoger_redder')
      .field('vervaldatum', '2027-01-01')
      .attach('bestand', Buffer.from('%PDF-1.4 fake content'), {
        filename: 'brevet.pdf',
        contentType: 'application/pdf',
      });
    brevetId = upload.body.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('RBAC', () => {
    it('denies a lifeguard from listing admin brevetten', async () => {
      await request(app.getHttpServer())
        .get('/admin/brevetten')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .expect(403);
    });

    it('denies a pool account from listing admin brevetten', async () => {
      await request(app.getHttpServer())
        .get('/admin/brevetten')
        .set('Authorization', `Bearer ${poolToken}`)
        .expect(403);
    });

    it('denies an unauthenticated request', async () => {
      await request(app.getHttpServer()).get('/admin/brevetten').expect(401);
    });

    it('denies a lifeguard from updating a brevet status', async () => {
      await request(app.getHttpServer())
        .patch(`/admin/brevetten/${brevetId}/status`)
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .send({ status: 'geverifieerd' })
        .expect(403);
    });
  });

  describe('GET /admin/brevetten', () => {
    it('lists the uploaded brevet with lifeguard contact info for an admin', async () => {
      const res = await request(app.getHttpServer())
        .get('/admin/brevetten?status=in_behandeling')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const found = res.body.find((b: { id: string }) => b.id === brevetId);
      expect(found).toBeDefined();
      expect(found.lifeguard.naam).toBe('Redder Voor Admin Test');
      expect(found.status).toBe('in_behandeling');
    });

    it('rejects an invalid status filter', async () => {
      await request(app.getHttpServer())
        .get('/admin/brevetten?status=niet-bestaand')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);
    });
  });

  describe('PATCH /admin/brevetten/:id/status', () => {
    it('rejects setting status back to in_behandeling', async () => {
      await request(app.getHttpServer())
        .patch(`/admin/brevetten/${brevetId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'in_behandeling' })
        .expect(400);
    });

    it('approves the brevet and the lifeguard sees the updated status', async () => {
      const patchRes = await request(app.getHttpServer())
        .patch(`/admin/brevetten/${brevetId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'geverifieerd' })
        .expect(200);

      expect(patchRes.body.status).toBe('geverifieerd');

      const mineRes = await request(app.getHttpServer())
        .get('/brevetten/me')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .expect(200);

      const updated = mineRes.body.find((b: { id: string }) => b.id === brevetId);
      expect(updated.status).toBe('geverifieerd');
      expect(['geldig', 'bijna_verlopen']).toContain(updated.weergave_status);

      const brevetRow = await prisma.brevet.findUnique({ where: { id: brevetId } });
      expect(brevetRow?.geverifieerd_door).toBeTruthy();
      expect(brevetRow?.geverifieerd_op).toBeTruthy();
    });

    it('rejects a brevet and reflects that in the weergave_status', async () => {
      const upload = await request(app.getHttpServer())
        .post('/brevetten')
        .set('Authorization', `Bearer ${lifeguardToken}`)
        .field('type', 'basisredder')
        .field('vervaldatum', '2027-06-01')
        .attach('bestand', Buffer.from('%PDF-1.4 fake content'), {
          filename: 'brevet.pdf',
          contentType: 'application/pdf',
        });
      const rejectableBrevetId = upload.body.id;

      const patchRes = await request(app.getHttpServer())
        .patch(`/admin/brevetten/${rejectableBrevetId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'afgekeurd' })
        .expect(200);

      expect(patchRes.body.status).toBe('afgekeurd');
      expect(patchRes.body.weergave_status).toBe('afgekeurd');
    });

    it('returns 404 for a non-existent brevet', async () => {
      await request(app.getHttpServer())
        .patch('/admin/brevetten/00000000-0000-0000-0000-000000000000/status')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'afgekeurd' })
        .expect(404);
    });
  });
});
