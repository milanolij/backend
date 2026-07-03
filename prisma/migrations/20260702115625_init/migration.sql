-- CreateEnum
CREATE TYPE "Role" AS ENUM ('pool', 'lifeguard', 'admin');

-- CreateEnum
CREATE TYPE "BrevetType" AS ENUM ('hoger_redder', 'basisredder');

-- CreateEnum
CREATE TYPE "BrevetStatus" AS ENUM ('in_behandeling', 'geverifieerd', 'verlopen', 'afgekeurd');

-- CreateEnum
CREATE TYPE "Weekday" AS ENUM ('ma', 'di', 'wo', 'do', 'vr', 'za', 'zo');

-- CreateEnum
CREATE TYPE "CallOutReason" AS ENUM ('tekort', 'ziekte', 'drukte', 'anders');

-- CreateEnum
CREATE TYPE "CallOutStatus" AS ENUM ('open', 'bevestigd', 'geannuleerd', 'verlopen');

-- CreateEnum
CREATE TYPE "ResponseStatus" AS ENUM ('uitgenodigd', 'geaccepteerd', 'geweigerd');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "wachtwoord" TEXT NOT NULL,
    "naam" TEXT NOT NULL,
    "telefoon" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "aangemaakt_op" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lifeguard_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "woonplaats" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "actiestraal_km" INTEGER NOT NULL DEFAULT 10,
    "beschikbare_dagen" "Weekday"[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lifeguard_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brevetten" (
    "id" TEXT NOT NULL,
    "lifeguard_id" TEXT NOT NULL,
    "type" "BrevetType" NOT NULL,
    "bestand_url" TEXT NOT NULL,
    "vervaldatum" TIMESTAMP(3) NOT NULL,
    "status" "BrevetStatus" NOT NULL DEFAULT 'in_behandeling',
    "geverifieerd_door" TEXT,
    "geverifieerd_op" TIMESTAMP(3),
    "aangemaakt_op" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "brevetten_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pools" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "naam" TEXT NOT NULL,
    "adres" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "max_diepte_m" DECIMAL(4,2) NOT NULL,
    "oppervlakte_m2" DECIMAL(8,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pools_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "callouts" (
    "id" TEXT NOT NULL,
    "pool_id" TEXT NOT NULL,
    "reden" "CallOutReason" NOT NULL,
    "aantal_redders_nodig" INTEGER NOT NULL DEFAULT 1,
    "vereist_brevet_type" "BrevetType" NOT NULL,
    "start_tijd" TIMESTAMP(3) NOT NULL,
    "eind_tijd" TIMESTAMP(3) NOT NULL,
    "vergoeding" DECIMAL(8,2) NOT NULL,
    "status" "CallOutStatus" NOT NULL DEFAULT 'open',
    "aangemaakt_op" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "callouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "callout_responses" (
    "id" TEXT NOT NULL,
    "callout_id" TEXT NOT NULL,
    "lifeguard_id" TEXT NOT NULL,
    "status" "ResponseStatus" NOT NULL DEFAULT 'uitgenodigd',
    "gereageerd_op" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "callout_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "lifeguard_profiles_user_id_key" ON "lifeguard_profiles"("user_id");

-- CreateIndex
CREATE INDEX "brevetten_lifeguard_id_idx" ON "brevetten"("lifeguard_id");

-- CreateIndex
CREATE UNIQUE INDEX "pools_user_id_key" ON "pools"("user_id");

-- CreateIndex
CREATE INDEX "callouts_pool_id_idx" ON "callouts"("pool_id");

-- CreateIndex
CREATE INDEX "callouts_status_idx" ON "callouts"("status");

-- CreateIndex
CREATE INDEX "callout_responses_callout_id_idx" ON "callout_responses"("callout_id");

-- CreateIndex
CREATE INDEX "callout_responses_lifeguard_id_idx" ON "callout_responses"("lifeguard_id");

-- CreateIndex
CREATE UNIQUE INDEX "callout_responses_callout_id_lifeguard_id_key" ON "callout_responses"("callout_id", "lifeguard_id");

-- AddForeignKey
ALTER TABLE "lifeguard_profiles" ADD CONSTRAINT "lifeguard_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brevetten" ADD CONSTRAINT "brevetten_lifeguard_id_fkey" FOREIGN KEY ("lifeguard_id") REFERENCES "lifeguard_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pools" ADD CONSTRAINT "pools_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "callouts" ADD CONSTRAINT "callouts_pool_id_fkey" FOREIGN KEY ("pool_id") REFERENCES "pools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "callout_responses" ADD CONSTRAINT "callout_responses_callout_id_fkey" FOREIGN KEY ("callout_id") REFERENCES "callouts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "callout_responses" ADD CONSTRAINT "callout_responses_lifeguard_id_fkey" FOREIGN KEY ("lifeguard_id") REFERENCES "lifeguard_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
