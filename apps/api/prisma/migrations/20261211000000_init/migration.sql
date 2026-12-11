-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Side" AS ENUM ('BUY', 'SELL');

-- CreateEnum
CREATE TYPE "OptionType" AS ENUM ('CE', 'PE');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "strategies" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "chain_id" VARCHAR(24) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "strategies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "strategy_legs" (
    "id" UUID NOT NULL,
    "strategy_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "side" "Side" NOT NULL,
    "type" "OptionType" NOT NULL,
    "strike" DECIMAL(12,2) NOT NULL,
    "lots" INTEGER NOT NULL,
    "premium" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "strategy_legs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "strategies_user_id_created_at_idx" ON "strategies"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "strategy_legs_strategy_id_position_key" ON "strategy_legs"("strategy_id", "position");

-- AddForeignKey
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "strategy_legs" ADD CONSTRAINT "strategy_legs_strategy_id_fkey" FOREIGN KEY ("strategy_id") REFERENCES "strategies"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-added guards: the database rejects impossible legs even if the API is bypassed.
ALTER TABLE "strategy_legs" ADD CONSTRAINT "strategy_legs_lots_positive" CHECK ("lots" > 0);
ALTER TABLE "strategy_legs" ADD CONSTRAINT "strategy_legs_premium_non_negative" CHECK ("premium" >= 0);
ALTER TABLE "strategy_legs" ADD CONSTRAINT "strategy_legs_strike_positive" CHECK ("strike" > 0);
