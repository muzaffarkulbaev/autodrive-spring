-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('operator', 'manager', 'head', 'admin');

-- CreateEnum
CREATE TYPE "DealStage" AS ENUM ('NEW', 'MEETING', 'TEST_DRIVE', 'PROCESS', 'SOLD', 'LOST');

-- CreateEnum
CREATE TYPE "DealSubStage" AS ENUM ('FINANCE', 'CONTRACT', 'PAYMENT', 'PREPARATION', 'HANDOVER');

-- CreateEnum
CREATE TYPE "AppointmentKind" AS ENUM ('MEETING', 'TEST_DRIVE', 'HANDOVER');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InventoryStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD', 'SERVICE');

-- CreateEnum
CREATE TYPE "CreditStatus" AS ENUM ('draft', 'pending', 'approved', 'declined', 'manual_review', 'expired', 'cancelled', 'provider_error');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('pending', 'succeeded', 'declined', 'cancelled');

-- CreateEnum
CREATE TYPE "SignatureStatus" AS ENUM ('pending', 'signed', 'declined', 'expired');

-- CreateEnum
CREATE TYPE "ExternalEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'REJECTED');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('queued', 'sent_simulated', 'failed_simulated');

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" "RoleCode" NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "login" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cars" (
    "id" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "photo_key" TEXT NOT NULL,
    "specs" JSONB NOT NULL DEFAULT '{}',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trims" (
    "id" UUID NOT NULL,
    "car_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(18,0) NOT NULL,
    "specs" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "colors" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "hex" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "colors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "car_colors" (
    "car_id" UUID NOT NULL,
    "color_id" UUID NOT NULL,

    CONSTRAINT "car_colors_pkey" PRIMARY KEY ("car_id","color_id")
);

-- CreateTable
CREATE TABLE "inventory_vehicles" (
    "id" UUID NOT NULL,
    "vin" VARCHAR(17) NOT NULL,
    "trim_id" UUID NOT NULL,
    "color_id" UUID NOT NULL,
    "status" "InventoryStatus" NOT NULL DEFAULT 'AVAILABLE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "normalized_phone" TEXT NOT NULL,
    "email" TEXT,
    "passport" TEXT,
    "tax_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deals" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "manager_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "interested_car_id" UUID,
    "trim_id" UUID,
    "color_id" UUID,
    "inventory_vehicle_id" UUID,
    "stage" "DealStage" NOT NULL DEFAULT 'NEW',
    "sub_stage" "DealSubStage",
    "source" TEXT NOT NULL,
    "price" DECIMAL(18,0),
    "payment_type" TEXT,
    "delivery_step" TEXT,
    "debt_deadline" TIMESTAMPTZ(3),
    "lost_reason" TEXT,
    "lost_comment" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "closed_at" TIMESTAMPTZ(3),
    "sold_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_events" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "stage" "DealStage" NOT NULL,
    "sub_stage" "DealSubStage",
    "actor_id" UUID,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deal_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "manager_id" UUID NOT NULL,
    "vehicle_id" UUID,
    "kind" "AppointmentKind" NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_applications" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "previous_application_id" UUID,
    "external_application_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "CreditStatus" NOT NULL,
    "scenario" TEXT NOT NULL,
    "payment_type" TEXT NOT NULL,
    "requested_amount" DECIMAL(18,0) NOT NULL,
    "term_months" INTEGER,
    "down_payment_percent" INTEGER,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "credit_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_decisions" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "status" "CreditStatus" NOT NULL,
    "reason_code" TEXT,
    "reason" TEXT,
    "approved_amount" DECIMAL(18,0),
    "annual_rate" DECIMAL(7,4),
    "term_months" INTEGER,
    "down_payment_percent" INTEGER,
    "valid_until" TIMESTAMPTZ(3),
    "decided_at" TIMESTAMPTZ(3) NOT NULL,
    "raw" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "credit_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_operations" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "external_payment_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "amount" DECIMAL(18,0) NOT NULL,
    "scenario" TEXT NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contracts" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "signed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signature_requests" (
    "id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "external_request_id" TEXT NOT NULL,
    "status" "SignatureStatus" NOT NULL,
    "fake_signature" TEXT,
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "signature_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ratings" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "deal_score" INTEGER NOT NULL,
    "manager_score" INTEGER NOT NULL,
    "process_score" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ratings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_events" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "correlation_id" TEXT,
    "signature_valid" BOOLEAN NOT NULL,
    "status" "ExternalEventStatus" NOT NULL,
    "payload" JSONB NOT NULL,
    "processed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "external_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "operation" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "status_code" INTEGER NOT NULL,
    "response" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_outbox" (
    "id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "request_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_login_key" ON "users"("login");

-- CreateIndex
CREATE INDEX "users_role_id_active_idx" ON "users"("role_id", "active");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_expires_at_idx" ON "sessions"("user_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "cars_model_key" ON "cars"("model");

-- CreateIndex
CREATE INDEX "trims_car_id_idx" ON "trims"("car_id");

-- CreateIndex
CREATE UNIQUE INDEX "trims_car_id_name_key" ON "trims"("car_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "colors_name_key" ON "colors"("name");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_vehicles_vin_key" ON "inventory_vehicles"("vin");

-- CreateIndex
CREATE INDEX "inventory_vehicles_trim_id_status_idx" ON "inventory_vehicles"("trim_id", "status");

-- CreateIndex
CREATE INDEX "clients_normalized_phone_idx" ON "clients"("normalized_phone");

-- CreateIndex
CREATE INDEX "clients_full_name_idx" ON "clients"("full_name");

-- CreateIndex
CREATE UNIQUE INDEX "deals_inventory_vehicle_id_key" ON "deals"("inventory_vehicle_id");

-- CreateIndex
CREATE INDEX "deals_manager_id_stage_sub_stage_idx" ON "deals"("manager_id", "stage", "sub_stage");

-- CreateIndex
CREATE INDEX "deals_created_by_id_created_at_idx" ON "deals"("created_by_id", "created_at");

-- CreateIndex
CREATE INDEX "deals_stage_archived_at_idx" ON "deals"("stage", "archived_at");

-- CreateIndex
CREATE INDEX "deals_debt_deadline_idx" ON "deals"("debt_deadline");

-- CreateIndex
CREATE INDEX "deals_created_at_idx" ON "deals"("created_at");

-- CreateIndex
CREATE INDEX "deals_closed_at_idx" ON "deals"("closed_at");

-- CreateIndex
CREATE INDEX "deal_events_deal_id_occurred_at_idx" ON "deal_events"("deal_id", "occurred_at");

-- CreateIndex
CREATE INDEX "appointments_manager_id_starts_at_idx" ON "appointments"("manager_id", "starts_at");

-- CreateIndex
CREATE INDEX "appointments_deal_id_status_idx" ON "appointments"("deal_id", "status");

-- CreateIndex
CREATE INDEX "appointments_vehicle_id_starts_at_idx" ON "appointments"("vehicle_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "credit_applications_external_application_id_key" ON "credit_applications"("external_application_id");

-- CreateIndex
CREATE INDEX "credit_applications_deal_id_status_idx" ON "credit_applications"("deal_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "credit_applications_deal_id_idempotency_key_key" ON "credit_applications"("deal_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "credit_decisions_application_id_decided_at_idx" ON "credit_decisions"("application_id", "decided_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_operations_external_payment_id_key" ON "payment_operations"("external_payment_id");

-- CreateIndex
CREATE INDEX "payment_operations_deal_id_status_idx" ON "payment_operations"("deal_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_operations_deal_id_idempotency_key_key" ON "payment_operations"("deal_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "contracts_deal_id_key" ON "contracts"("deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "contracts_number_key" ON "contracts"("number");

-- CreateIndex
CREATE UNIQUE INDEX "signature_requests_contract_id_key" ON "signature_requests"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "signature_requests_external_request_id_key" ON "signature_requests"("external_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "ratings_deal_id_key" ON "ratings"("deal_id");

-- CreateIndex
CREATE INDEX "external_events_provider_status_idx" ON "external_events"("provider", "status");

-- CreateIndex
CREATE UNIQUE INDEX "external_events_provider_event_id_key" ON "external_events"("provider", "event_id");

-- CreateIndex
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_actor_id_operation_key_key" ON "idempotency_records"("actor_id", "operation", "key");

-- CreateIndex
CREATE INDEX "notification_outbox_status_available_at_idx" ON "notification_outbox"("status", "available_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_created_at_idx" ON "audit_logs"("entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trims" ADD CONSTRAINT "trims_car_id_fkey" FOREIGN KEY ("car_id") REFERENCES "cars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "car_colors" ADD CONSTRAINT "car_colors_car_id_fkey" FOREIGN KEY ("car_id") REFERENCES "cars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "car_colors" ADD CONSTRAINT "car_colors_color_id_fkey" FOREIGN KEY ("color_id") REFERENCES "colors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_vehicles" ADD CONSTRAINT "inventory_vehicles_trim_id_fkey" FOREIGN KEY ("trim_id") REFERENCES "trims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_vehicles" ADD CONSTRAINT "inventory_vehicles_color_id_fkey" FOREIGN KEY ("color_id") REFERENCES "colors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_interested_car_id_fkey" FOREIGN KEY ("interested_car_id") REFERENCES "cars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_trim_id_fkey" FOREIGN KEY ("trim_id") REFERENCES "trims"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_color_id_fkey" FOREIGN KEY ("color_id") REFERENCES "colors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_inventory_vehicle_id_fkey" FOREIGN KEY ("inventory_vehicle_id") REFERENCES "inventory_vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_applications" ADD CONSTRAINT "credit_applications_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_applications" ADD CONSTRAINT "credit_applications_previous_application_id_fkey" FOREIGN KEY ("previous_application_id") REFERENCES "credit_applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_decisions" ADD CONSTRAINT "credit_decisions_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "credit_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_operations" ADD CONSTRAINT "payment_operations_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AutoDrive invariants that Prisma cannot express.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "deals"
  ADD CONSTRAINT "deals_version_positive" CHECK ("version" >= 1),
  ADD CONSTRAINT "deals_price_non_negative" CHECK ("price" IS NULL OR "price" >= 0),
  ADD CONSTRAINT "deals_process_has_sub_stage" CHECK (
    ("stage" = 'PROCESS' AND "sub_stage" IS NOT NULL AND "closed_at" IS NULL)
    OR ("stage" IN ('NEW', 'MEETING', 'TEST_DRIVE') AND "sub_stage" IS NULL AND "closed_at" IS NULL)
    OR ("stage" = 'SOLD' AND "sub_stage" IS NULL AND "closed_at" IS NOT NULL AND "sold_at" IS NOT NULL AND "archived_at" IS NOT NULL)
    OR ("stage" = 'LOST' AND "closed_at" IS NOT NULL AND "archived_at" IS NOT NULL)
  );

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_positive_duration" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "appointments_manager_no_overlap"
    EXCLUDE USING gist (
      "manager_id" WITH =,
      tstzrange("starts_at", "ends_at", '[)') WITH &&
    ) WHERE ("status" = 'SCHEDULED'),
  ADD CONSTRAINT "appointments_vehicle_no_overlap"
    EXCLUDE USING gist (
      "vehicle_id" WITH =,
      tstzrange("starts_at", "ends_at", '[)') WITH &&
    ) WHERE ("status" = 'SCHEDULED' AND "vehicle_id" IS NOT NULL);

ALTER TABLE "ratings"
  ADD CONSTRAINT "ratings_scores_range" CHECK (
    "deal_score" BETWEEN 1 AND 5
    AND "manager_score" BETWEEN 1 AND 5
    AND "process_score" BETWEEN 1 AND 5
  );

ALTER TABLE "credit_applications"
  ADD CONSTRAINT "credit_amount_non_negative" CHECK ("requested_amount" >= 0),
  ADD CONSTRAINT "credit_term_positive" CHECK ("term_months" IS NULL OR "term_months" > 0),
  ADD CONSTRAINT "credit_down_payment_range" CHECK ("down_payment_percent" IS NULL OR "down_payment_percent" BETWEEN 0 AND 100);

ALTER TABLE "payment_operations"
  ADD CONSTRAINT "payment_amount_non_negative" CHECK ("amount" >= 0);

CREATE UNIQUE INDEX "credit_applications_one_active_per_deal"
  ON "credit_applications"("deal_id")
  WHERE "status" IN ('draft', 'pending', 'manual_review');

CREATE OR REPLACE FUNCTION autodrive_reject_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "deal_events_append_only"
BEFORE UPDATE OR DELETE ON "deal_events"
FOR EACH ROW EXECUTE FUNCTION autodrive_reject_mutation();

CREATE TRIGGER "audit_logs_append_only"
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION autodrive_reject_mutation();
