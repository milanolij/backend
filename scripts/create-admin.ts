import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

async function main(): Promise<void> {
  const email = process.env.ADMIN_EMAIL;
  const wachtwoord = process.env.ADMIN_PASSWORD;
  const naam = process.env.ADMIN_NAAM ?? 'Admin';
  const telefoon = process.env.ADMIN_TELEFOON ?? '';

  if (!email || !wachtwoord) {
    console.error('ADMIN_EMAIL en ADMIN_PASSWORD zijn verplicht, bv.:');
    console.error(
      '  ADMIN_EMAIL=admin@reddersnet.be ADMIN_PASSWORD=changeme123 npm run admin:create',
    );
    process.exit(1);
  }

  if (wachtwoord.length < 8) {
    console.error('ADMIN_PASSWORD moet minstens 8 tekens lang zijn.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const hashed = await bcrypt.hash(wachtwoord, 10);

  const admin = await prisma.user.upsert({
    where: { email },
    update: { wachtwoord: hashed, naam, telefoon, role: Role.admin },
    create: { email, wachtwoord: hashed, naam, telefoon, role: Role.admin },
  });

  console.log(`Admin klaar: ${admin.email} (id: ${admin.id})`);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error('Aanmaken van admin mislukt:', error);
  process.exit(1);
});
