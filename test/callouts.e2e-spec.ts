import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { BrevetStatus } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { GeocodingService } from '../src/geocoding/geocoding.service';
import { StorageService } from '../src/storage/storage.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

const uniqueEmail = (label: string) =>
  `${label.replace(/\s+/g, '-')}.${Date.now()}.${Math.random().toString(36).slice(2)}@example.com`;

// Deterministic coordinates per "address" so the matching engine's radius filter is testable.
// Each test scenario below uses its own city pair so leftover fixtures from earlier
// tests in this file (the shared e2e database is only reset once per full run) can
// never accidentally match a later scenario's callout.
const GEOCODE_MAP: Record<string, { latitude: number; longitude: number }> = {
  Gent: { latitude: 51.0538, longitude: 3.725 },
  'Gent-Nabij': { latitude: 51.06, longitude: 3.73 },
  Brussel: { latitude: 50.8503, longitude: 4.3517 },
  Antwerpen: { latitude: 51.2194, longitude: 4.4025 },
  'Antwerpen-Nabij': { latitude: 51.22, longitude: 4.41 },
  Oostende: { latitude: 51.2213, longitude: 2.9217 },
  Brugge: { latitude: 51.2093, longitude: 3.2247 },
  'Brugge-Nabij': { latitude: 51.21, longitude: 3.23 },
  Kortrijk: { latitude: 50.828, longitude: 3.2649 },
  Leuven: { latitude: 50.8798, longitude: 4.7005 },
  'Leuven-Nabij': { latitude: 50.88, longitude: 4.71 },
  Hasselt: { latitude: 50.9307, longitude: 5.3325 },
  'Hasselt-Nabij': { latitude: 50.935, longitude: 5.34 },
  Mechelen: { latitude: 51.0259, longitude: 4.4776 },
  'Mechelen-Nabij-A': { latitude: 51.03, longitude: 4.48 },
  'Mechelen-Nabij-B': { latitude: 51.028, longitude: 4.478 },
  Turnhout: { latitude: 51.3227, longitude: 4.9447 },
  'Turnhout-Nabij': { latitude: 51.325, longitude: 4.95 },
  Namen: { latitude: 50.4674, longitude: 4.8718 },
  'Namen-Nabij-A': { latitude: 50.47, longitude: 4.875 },
  'Namen-Nabij-B': { latitude: 50.465, longitude: 4.87 },
  Genk: { latitude: 50.9654, longitude: 5.5044 },
  'Genk-Nabij': { latitude: 50.968, longitude: 5.51 },
};

// 2026-07-06 is a Monday (UTC), 2026-07-07 is a Tuesday.
const MONDAY_START = '2026-07-06T10:00:00Z';
const MONDAY_END = '2026-07-06T14:00:00Z';

describe('CallOuts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const registerLifeguard = async (
    label: string,
    woonplaats: string,
  ): Promise<{ token: string; userId: string; profileId: string }> => {
    const email = uniqueEmail(label);
    await request(app.getHttpServer()).post('/auth/register/lifeguard').send({
      email,
      wachtwoord: 'supersecret1',
      naam: label,
      telefoon: '0470000000',
      woonplaats,
    });
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, wachtwoord: 'supersecret1' });
    const token = login.body.access_token as string;
    const userId = login.body.user.id as string;
    const profile = await prisma.lifeguardProfile.findUnique({ where: { user_id: userId } });
    return { token, userId, profileId: profile!.id };
  };

  const uploadAndVerifyBrevet = async (
    token: string,
    type: 'hoger_redder' | 'basisredder',
    verified = true,
  ): Promise<void> => {
    const upload = await request(app.getHttpServer())
      .post('/brevetten')
      .set('Authorization', `Bearer ${token}`)
      .field('type', type)
      .field('vervaldatum', '2030-01-01')
      .attach('bestand', Buffer.from('%PDF-1.4 fake content'), {
        filename: 'brevet.pdf',
        contentType: 'application/pdf',
      });

    if (verified) {
      await prisma.brevet.update({
        where: { id: upload.body.id },
        data: { status: BrevetStatus.geverifieerd, geverifieerd_op: new Date() },
      });
    }
  };

  const setAvailability = async (
    token: string,
    actiestraal_km: number,
    beschikbare_dagen: string[],
  ): Promise<void> => {
    await request(app.getHttpServer())
      .patch('/users/me/lifeguard-profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ actiestraal_km, beschikbare_dagen });
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GeocodingService)
      .useValue({
        geocode: jest.fn(async (query: string) => GEOCODE_MAP[query] ?? GEOCODE_MAP.Gent),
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

  const registerPool = async (
    label: string,
    adres: string,
    max_diepte_m: number,
    oppervlakte_m2: number,
  ): Promise<string> => {
    const email = uniqueEmail(label);
    await request(app.getHttpServer()).post('/auth/register/pool').send({
      email,
      wachtwoord: 'supersecret1',
      naam: 'Contactpersoon',
      telefoon: '0470000000',
      zwembad_naam: label,
      adres,
      max_diepte_m,
      oppervlakte_m2,
    });
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, wachtwoord: 'supersecret1' });
    return login.body.access_token as string;
  };

  describe('RBAC and validation', () => {
    it('rejects an unauthenticated request', async () => {
      await request(app.getHttpServer()).post('/callouts').send({}).expect(401);
    });

    it('rejects a lifeguard trying to create a callout', async () => {
      const { token } = await registerLifeguard('rbac-redder', 'Gent');
      await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${token}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 50,
        })
        .expect(403);
    });

    it('rejects eind_tijd before start_tijd', async () => {
      const poolToken = await registerPool('validation-pool', 'Gent', 1.0, 100);
      await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_END,
          eind_tijd: MONDAY_START,
          vergoeding: 50,
        })
        .expect(400);
    });
  });

  describe('matching engine', () => {
    it('invites only lifeguards who are available, in range, and properly certified', async () => {
      // Pool: deep + large -> auto-suggests hoger_redder
      const poolToken = await registerPool('Zwembad Matching', 'Gent', 2.0, 300);

      const eligible = await registerLifeguard('match-eligible', 'Gent-Nabij');
      await uploadAndVerifyBrevet(eligible.token, 'hoger_redder');
      await setAvailability(eligible.token, 20, ['ma']);

      const wrongDay = await registerLifeguard('match-wrongday', 'Gent-Nabij');
      await uploadAndVerifyBrevet(wrongDay.token, 'hoger_redder');
      await setAvailability(wrongDay.token, 20, ['di']);

      const unverified = await registerLifeguard('match-unverified', 'Gent-Nabij');
      await uploadAndVerifyBrevet(unverified.token, 'hoger_redder', false);
      await setAvailability(unverified.token, 20, ['ma']);

      const tooFar = await registerLifeguard('match-toofar', 'Brussel');
      await uploadAndVerifyBrevet(tooFar.token, 'hoger_redder');
      await setAvailability(tooFar.token, 5, ['ma']);

      const wrongBrevet = await registerLifeguard('match-wrongbrevet', 'Gent-Nabij');
      await uploadAndVerifyBrevet(wrongBrevet.token, 'basisredder');
      await setAvailability(wrongBrevet.token, 20, ['ma']);

      const res = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 75,
        })
        .expect(201);

      expect(res.body.vereist_brevet_type).toBe('hoger_redder');

      const invites = await prisma.callOutResponse.findMany({
        where: { callout_id: res.body.id },
      });
      const invitedProfileIds = invites.map((invite) => invite.lifeguard_id);
      expect(invitedProfileIds).toContain(eligible.profileId);
      expect(invitedProfileIds).not.toContain(wrongDay.profileId);
      expect(invitedProfileIds).not.toContain(unverified.profileId);
      expect(invitedProfileIds).not.toContain(tooFar.profileId);
      expect(invitedProfileIds).not.toContain(wrongBrevet.profileId);
    });

    it('respects an explicit vereist_brevet_type override even for a large pool', async () => {
      const poolToken = await registerPool('Zwembad Override', 'Antwerpen', 2.0, 300);

      const basisredder = await registerLifeguard('override-basisredder', 'Antwerpen-Nabij');
      await uploadAndVerifyBrevet(basisredder.token, 'basisredder');
      await setAvailability(basisredder.token, 20, ['ma']);

      const res = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'ziekte',
          aantal_redders_nodig: 1,
          vereist_brevet_type: 'basisredder',
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 50,
        })
        .expect(201);

      expect(res.body.vereist_brevet_type).toBe('basisredder');

      const invites = await prisma.callOutResponse.findMany({
        where: { callout_id: res.body.id },
      });
      expect(invites.map((invite) => invite.lifeguard_id)).toContain(basisredder.profileId);
    });

    it('invites zero lifeguards and still succeeds when nobody qualifies', async () => {
      const poolToken = await registerPool('Zwembad Leeg', 'Oostende', 2.0, 300);

      const res = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'drukte',
          aantal_redders_nodig: 2,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 50,
        })
        .expect(201);

      expect(res.body.redders_uitgenodigd).toBe(0);
      expect(res.body.status).toBe('open');
    });
  });

  describe('GET /callouts/me', () => {
    it('lists open invitations sorted by distance, with the required card fields', async () => {
      const lifeguard = await registerLifeguard('list-redder', 'Brugge-Nabij');
      await uploadAndVerifyBrevet(lifeguard.token, 'basisredder');
      await setAvailability(lifeguard.token, 60, ['ma']);

      const nearPoolToken = await registerPool('Zwembad Nabij', 'Brugge', 1.0, 100);
      const farPoolToken = await registerPool('Zwembad Ver', 'Kortrijk', 1.0, 100);

      const nearCallout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${nearPoolToken}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 40,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${farPoolToken}`)
        .send({
          reden: 'ziekte',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 40,
        })
        .expect(201);

      const res = await request(app.getHttpServer())
        .get('/callouts/me')
        .set('Authorization', `Bearer ${lifeguard.token}`)
        .expect(200);

      expect(res.body.length).toBeGreaterThanOrEqual(2);
      const [first, second] = res.body;
      expect(first.afstand_km).toBeLessThanOrEqual(second.afstand_km);
      expect(first.id).toBe(nearCallout.body.id);
      expect(first.zwembad).toBe('Zwembad Nabij');
      expect(first).toHaveProperty('start_tijd');
      expect(first).toHaveProperty('eind_tijd');
      expect(first).toHaveProperty('reden');
      expect(first).toHaveProperty('vereist_brevet_type');
    });

    it('denies a pool account', async () => {
      const poolToken = await registerPool('list-rbac-pool', 'Gent', 1.0, 100);
      await request(app.getHttpServer())
        .get('/callouts/me')
        .set('Authorization', `Bearer ${poolToken}`)
        .expect(403);
    });
  });

  describe('POST /callouts/:id/accept', () => {
    it('confirms the callout and removes it from the invitee list afterwards', async () => {
      const poolToken = await registerPool('Zwembad Accept', 'Leuven', 1.0, 100);
      const lifeguard = await registerLifeguard('accept-redder', 'Leuven-Nabij');
      await uploadAndVerifyBrevet(lifeguard.token, 'basisredder');
      await setAvailability(lifeguard.token, 20, ['ma']);

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 45,
        })
        .expect(201);

      const acceptRes = await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/accept`)
        .set('Authorization', `Bearer ${lifeguard.token}`)
        .expect(201);
      expect(acceptRes.body.status).toBe('bevestigd');

      const calloutRow = await prisma.callOut.findUnique({ where: { id: callout.body.id } });
      expect(calloutRow?.status).toBe('bevestigd');

      const listRes = await request(app.getHttpServer())
        .get('/callouts/me')
        .set('Authorization', `Bearer ${lifeguard.token}`)
        .expect(200);
      expect(listRes.body.map((c: { id: string }) => c.id)).not.toContain(callout.body.id);

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/accept`)
        .set('Authorization', `Bearer ${lifeguard.token}`)
        .expect(409);
    });

    it('rejects a pool account trying to accept', async () => {
      const poolToken = await registerPool('accept-rbac-pool', 'Gent', 1.0, 100);
      await request(app.getHttpServer())
        .post('/callouts/00000000-0000-0000-0000-000000000000/accept')
        .set('Authorization', `Bearer ${poolToken}`)
        .expect(403);
    });

    it('rejects a lifeguard who was never invited', async () => {
      const poolToken = await registerPool('Zwembad Uninvited', 'Leuven', 1.0, 100);
      const outsider = await registerLifeguard('accept-outsider', 'Leuven-Nabij');

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 45,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/accept`)
        .set('Authorization', `Bearer ${outsider.token}`)
        .expect(404);
    });
  });

  describe('POST /callouts/:id/decline', () => {
    it('marks the invitation declined and blocks a later accept', async () => {
      const poolToken = await registerPool('Zwembad Decline', 'Hasselt', 1.0, 100);
      const lifeguard = await registerLifeguard('decline-redder', 'Hasselt-Nabij');
      await uploadAndVerifyBrevet(lifeguard.token, 'basisredder');
      await setAvailability(lifeguard.token, 20, ['ma']);

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'drukte',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 30,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/decline`)
        .set('Authorization', `Bearer ${lifeguard.token}`)
        .expect(200);

      const response = await prisma.callOutResponse.findFirst({
        where: { callout_id: callout.body.id, lifeguard_id: lifeguard.profileId },
      });
      expect(response?.status).toBe('geweigerd');

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/accept`)
        .set('Authorization', `Bearer ${lifeguard.token}`)
        .expect(409);

      const calloutRow = await prisma.callOut.findUnique({ where: { id: callout.body.id } });
      expect(calloutRow?.status).toBe('open');
    });
  });

  describe('first-accept-wins under concurrency', () => {
    it('lets exactly one of two simultaneously accepting lifeguards win', async () => {
      const poolToken = await registerPool('Zwembad Race', 'Mechelen', 1.0, 100);

      const lifeguardA = await registerLifeguard('race-redder-a', 'Mechelen-Nabij-A');
      await uploadAndVerifyBrevet(lifeguardA.token, 'basisredder');
      await setAvailability(lifeguardA.token, 20, ['ma']);

      const lifeguardB = await registerLifeguard('race-redder-b', 'Mechelen-Nabij-B');
      await uploadAndVerifyBrevet(lifeguardB.token, 'basisredder');
      await setAvailability(lifeguardB.token, 20, ['ma']);

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 55,
        })
        .expect(201);
      expect(callout.body.redders_uitgenodigd).toBe(2);

      const [resA, resB] = await Promise.all([
        request(app.getHttpServer())
          .post(`/callouts/${callout.body.id}/accept`)
          .set('Authorization', `Bearer ${lifeguardA.token}`),
        request(app.getHttpServer())
          .post(`/callouts/${callout.body.id}/accept`)
          .set('Authorization', `Bearer ${lifeguardB.token}`),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([201, 409]);

      const calloutRow = await prisma.callOut.findUnique({ where: { id: callout.body.id } });
      expect(calloutRow?.status).toBe('bevestigd');

      const responses = await prisma.callOutResponse.findMany({
        where: { callout_id: callout.body.id },
      });
      const accepted = responses.filter((r) => r.status === 'geaccepteerd');
      const stillInvited = responses.filter((r) => r.status === 'uitgenodigd');
      expect(accepted).toHaveLength(1);
      expect(stillInvited).toHaveLength(1);
    });
  });

  describe('GET /callouts/:id (confirmation)', () => {
    it('shows contact details only to the lifeguard who actually accepted', async () => {
      const poolToken = await registerPool('Zwembad Confirm', 'Turnhout', 1.0, 100);

      const accepter = await registerLifeguard('confirm-accepter', 'Turnhout-Nabij');
      await uploadAndVerifyBrevet(accepter.token, 'basisredder');
      await setAvailability(accepter.token, 20, ['ma']);

      const bystander = await registerLifeguard('confirm-bystander', 'Turnhout-Nabij');
      await uploadAndVerifyBrevet(bystander.token, 'basisredder');
      await setAvailability(bystander.token, 20, ['ma']);

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'tekort',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 65,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/accept`)
        .set('Authorization', `Bearer ${accepter.token}`)
        .expect(201);

      const confirmRes = await request(app.getHttpServer())
        .get(`/callouts/${callout.body.id}`)
        .set('Authorization', `Bearer ${accepter.token}`)
        .expect(200);
      expect(confirmRes.body.adres).toBe('Turnhout');
      expect(confirmRes.body.contactpersoon).toBe('Contactpersoon');
      expect(confirmRes.body.vergoeding).toBe('65');

      await request(app.getHttpServer())
        .get(`/callouts/${callout.body.id}`)
        .set('Authorization', `Bearer ${bystander.token}`)
        .expect(403);
    });
  });

  describe('POST /callouts/:id/cancel', () => {
    it('reopens the callout and invites a lifeguard who only became eligible afterwards', async () => {
      const poolToken = await registerPool('Zwembad Cancel', 'Namen', 1.0, 100);

      const original = await registerLifeguard('cancel-original', 'Namen-Nabij-A');
      await uploadAndVerifyBrevet(original.token, 'basisredder');
      await setAvailability(original.token, 20, ['ma']);

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'ziekte',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 70,
        })
        .expect(201);
      expect(callout.body.redders_uitgenodigd).toBe(1);

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/accept`)
        .set('Authorization', `Bearer ${original.token}`)
        .expect(201);

      // Registered only after the callout already existed -- was never part of the initial matching run.
      const latecomer = await registerLifeguard('cancel-latecomer', 'Namen-Nabij-B');
      await uploadAndVerifyBrevet(latecomer.token, 'basisredder');
      await setAvailability(latecomer.token, 20, ['ma']);

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/cancel`)
        .set('Authorization', `Bearer ${original.token}`)
        .expect(201);

      const calloutRow = await prisma.callOut.findUnique({ where: { id: callout.body.id } });
      expect(calloutRow?.status).toBe('open');

      const originalListRes = await request(app.getHttpServer())
        .get('/callouts/me')
        .set('Authorization', `Bearer ${original.token}`)
        .expect(200);
      expect(originalListRes.body.map((c: { id: string }) => c.id)).not.toContain(callout.body.id);

      const latecomerListRes = await request(app.getHttpServer())
        .get('/callouts/me')
        .set('Authorization', `Bearer ${latecomer.token}`)
        .expect(200);
      expect(latecomerListRes.body.map((c: { id: string }) => c.id)).toContain(callout.body.id);

      // Cancelling again should fail -- the original lifeguard is no longer the accepter.
      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/cancel`)
        .set('Authorization', `Bearer ${original.token}`)
        .expect(409);
    });
  });

  describe('GET /callouts/:id (pool view)', () => {
    it('shows no redder before acceptance and the redder naam+telefoon after', async () => {
      const poolToken = await registerPool('Zwembad Poolview', 'Genk', 1.0, 100);
      const lifeguard = await registerLifeguard('poolview-redder', 'Genk-Nabij');
      await uploadAndVerifyBrevet(lifeguard.token, 'basisredder');
      await setAvailability(lifeguard.token, 20, ['ma']);

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${poolToken}`)
        .send({
          reden: 'anders',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 90,
        })
        .expect(201);

      const beforeRes = await request(app.getHttpServer())
        .get(`/callouts/${callout.body.id}`)
        .set('Authorization', `Bearer ${poolToken}`)
        .expect(200);
      expect(beforeRes.body.redder).toBeNull();
      expect(beforeRes.body.status).toBe('open');

      await request(app.getHttpServer())
        .post(`/callouts/${callout.body.id}/accept`)
        .set('Authorization', `Bearer ${lifeguard.token}`)
        .expect(201);

      const afterRes = await request(app.getHttpServer())
        .get(`/callouts/${callout.body.id}`)
        .set('Authorization', `Bearer ${poolToken}`)
        .expect(200);
      expect(afterRes.body.redder).toEqual({ naam: 'poolview-redder', telefoon: '0470000000' });
      expect(afterRes.body.status).toBe('bevestigd');
    });

    it('denies a pool that does not own the callout', async () => {
      const ownerToken = await registerPool('Zwembad Owner', 'Genk', 1.0, 100);
      const otherPoolToken = await registerPool('Zwembad Other', 'Genk', 1.0, 100);

      const callout = await request(app.getHttpServer())
        .post('/callouts')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          reden: 'anders',
          aantal_redders_nodig: 1,
          start_tijd: MONDAY_START,
          eind_tijd: MONDAY_END,
          vergoeding: 90,
        })
        .expect(201);

      await request(app.getHttpServer())
        .get(`/callouts/${callout.body.id}`)
        .set('Authorization', `Bearer ${otherPoolToken}`)
        .expect(404);
    });
  });
});
