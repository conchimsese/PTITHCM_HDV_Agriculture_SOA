import { Pool, PoolClient } from "pg";

export interface Queryable {
  query<R = any>(text: string, values?: any[]): Promise<{ rows: R[] }>;
}

export interface DuplicateActiveListingGroup {
  plotId: string;
  cropSeasonId: string;
  total: number;
}

export interface TradingMigration {
  version: string;
  description: string;
  /**
   * PostgreSQL forbids using a newly added enum value in the same transaction
   * that ran ALTER TYPE ... ADD VALUE. Such migrations run non-transactionally
   * so enum values are committed before subsequent migrations reference them.
   */
  transactional: boolean;
  up(client: Queryable): Promise<void>;
}

export class DuplicateActiveListingsMigrationError extends Error {
  constructor(public readonly duplicates: DuplicateActiveListingGroup[]) {
    const details = duplicates
      .map(
        (group) =>
          `(plot_id=${group.plotId}, crop_season_id=${group.cropSeasonId}, total=${group.total})`,
      )
      .join(", ");
    super(
      `Migration stopped: found ${duplicates.length} duplicate active (non-CANCELLED) listing group(s): ${details}. ` +
        `No data was modified and the unique index was not created. Review and resolve duplicates before re-running migrations.`,
    );
    this.name = "DuplicateActiveListingsMigrationError";
  }
}

export const DUPLICATE_ACTIVE_LISTINGS_SQL = `
  SELECT plot_id, crop_season_id, COUNT(*)::int AS total
  FROM listings
  WHERE status::text <> 'CANCELLED'
  GROUP BY plot_id, crop_season_id
  HAVING COUNT(*) > 1
  ORDER BY total DESC, plot_id ASC, crop_season_id ASC
`;

export async function findDuplicateActiveListings(
  queryable: Queryable,
): Promise<DuplicateActiveListingGroup[]> {
  const result = await queryable.query<{
    plot_id: string;
    crop_season_id: string;
    total: number | string;
  }>(DUPLICATE_ACTIVE_LISTINGS_SQL);

  return result.rows.map((row) => ({
    plotId: row.plot_id,
    cropSeasonId: row.crop_season_id,
    total: Number(row.total),
  }));
}

export const TRADING_MIGRATIONS: TradingMigration[] = [
  {
    version: "001_initial_schema",
    description: "Create baseline enums, tables, and outbox index",
    transactional: true,
    async up(client) {
      await client.query(`
        DO $$
        BEGIN
          CREATE TYPE "ListingStatus" AS ENUM ('OPEN', 'LOCKED', 'SOLD', 'CANCELLED');
        EXCEPTION
          WHEN duplicate_object THEN NULL;
        END $$;
      `);

      await client.query(`
        DO $$
        BEGIN
          CREATE TYPE "OfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');
        EXCEPTION
          WHEN duplicate_object THEN NULL;
        END $$;
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS listings (
          listing_id UUID PRIMARY KEY,
          farmer_id UUID NOT NULL,
          plot_id UUID NOT NULL,
          crop_season_id UUID NOT NULL,
          seed_type VARCHAR(100) NOT NULL,
          estimated_yield DECIMAL(12, 2) NOT NULL,
          area DECIMAL(12, 2) NOT NULL,
          latitude DECIMAL(9, 6) NOT NULL,
          longitude DECIMAL(9, 6) NOT NULL,
          expected_price DECIMAL(18, 2) NOT NULL,
          description TEXT,
          images TEXT[] NOT NULL DEFAULT '{}',
          status "ListingStatus" NOT NULL DEFAULT 'OPEN',
          winning_contract_id UUID,
          winning_payment_tracking_id UUID,
          created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS offers (
          offer_id UUID PRIMARY KEY,
          listing_id UUID NOT NULL REFERENCES listings(listing_id),
          farmer_id UUID NOT NULL,
          trader_id UUID NOT NULL,
          offered_price DECIMAL(18, 2) NOT NULL DEFAULT 0,
          deposit_amount DECIMAL(18, 2) NOT NULL DEFAULT 0,
          status "OfferStatus" NOT NULL DEFAULT 'PENDING',
          created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS farmer_replicas (
          account_id UUID PRIMARY KEY,
          display_name VARCHAR(255) NOT NULL,
          avatar_url TEXT,
          province VARCHAR(100),
          district VARCHAR(100),
          joined_at TIMESTAMPTZ(6) NOT NULL,
          profile_version BIGINT NOT NULL DEFAULT 0,
          public_visible BOOLEAN NOT NULL DEFAULT true,
          updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS trader_replicas (
          account_id UUID PRIMARY KEY,
          display_name VARCHAR(255) NOT NULL,
          avatar_url TEXT,
          province VARCHAR(100),
          district VARCHAR(100),
          joined_at TIMESTAMPTZ(6) NOT NULL,
          profile_version BIGINT NOT NULL DEFAULT 0,
          public_visible BOOLEAN NOT NULL DEFAULT true,
          updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS outbox_events (
          event_id UUID PRIMARY KEY,
          event_type VARCHAR(100) NOT NULL,
          topic VARCHAR(255) NOT NULL,
          partition_key VARCHAR(255) NOT NULL,
          payload JSONB NOT NULL,
          published_at TIMESTAMPTZ(6),
          created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await client.query(`
        CREATE INDEX IF NOT EXISTS outbox_events_published_at_idx
        ON outbox_events(published_at);
      `);
    },
  },
  {
    version: "002_offer_and_listing_extensions",
    description:
      "Ensure OfferStatus enum extensions, listings.images, and offers.offered_price exist",
    transactional: false,
    async up(client) {
      await client.query(
        `ALTER TYPE "OfferStatus" ADD VALUE IF NOT EXISTS 'REJECTED'`,
      );
      await client.query(
        `ALTER TYPE "OfferStatus" ADD VALUE IF NOT EXISTS 'CANCELLED'`,
      );
      await client.query(
        `ALTER TABLE listings ADD COLUMN IF NOT EXISTS images TEXT[] NOT NULL DEFAULT '{}'`,
      );
      await client.query(
        `ALTER TABLE offers ADD COLUMN IF NOT EXISTS offered_price DECIMAL(18, 2) NOT NULL DEFAULT 0`,
      );
      await client.query(
        `UPDATE offers o SET offered_price = l.expected_price FROM listings l WHERE o.listing_id = l.listing_id AND o.offered_price = 0`,
      );
    },
  },
  {
    version: "003_listing_cancelled_and_description",
    description:
      "Commit ListingStatus CANCELLED enum value and add listings.description column",
    transactional: false,
    async up(client) {
      await client.query(
        `ALTER TYPE "ListingStatus" ADD VALUE IF NOT EXISTS 'CANCELLED'`,
      );
      await client.query(
        `ALTER TABLE listings ADD COLUMN IF NOT EXISTS description TEXT`,
      );
    },
  },
  {
    version: "004_active_listing_unique_index",
    description:
      "Validate no active duplicate (plot_id, crop_season_id) listings exist and create partial unique index",
    transactional: true,
    async up(client) {
      // Pause concurrent writes while checking duplicates and creating the partial unique index
      await client.query(`LOCK TABLE listings IN SHARE MODE`);

      const duplicates = await findDuplicateActiveListings(client);
      if (duplicates.length > 0) {
        throw new DuplicateActiveListingsMigrationError(duplicates);
      }

      await client.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS listings_active_plot_season_uidx
        ON listings (plot_id, crop_season_id)
        WHERE status <> 'CANCELLED'
      `);
    },
  },
];

const MIGRATION_LOCK_KEY = "trading_service_schema_migrations";

export async function runTradingMigrations(
  pool: Pool,
): Promise<{ applied: string[]; skipped: string[] }> {
  const client: PoolClient = await pool.connect();
  const applied: string[] = [];
  const skipped: string[] = [];
  let lockHeld = false;

  try {
    await client.query(`SELECT pg_advisory_lock(hashtext($1))`, [
      MIGRATION_LOCK_KEY,
    ]);
    lockHeld = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS trading_schema_migrations (
        version VARCHAR(100) PRIMARY KEY,
        description TEXT NOT NULL,
        applied_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const existingRows = await client.query<{ version: string }>(
      `SELECT version FROM trading_schema_migrations ORDER BY version ASC`,
    );
    const appliedSet = new Set(existingRows.rows.map((row) => row.version));

    for (const migration of TRADING_MIGRATIONS) {
      if (appliedSet.has(migration.version)) {
        skipped.push(migration.version);
        continue;
      }

      if (migration.transactional) {
        await client.query("BEGIN");
        try {
          await migration.up(client);
          await client.query(
            `INSERT INTO trading_schema_migrations (version, description) VALUES ($1, $2)`,
            [migration.version, migration.description],
          );
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      } else {
        await migration.up(client);
        await client.query(
          `INSERT INTO trading_schema_migrations (version, description) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING`,
          [migration.version, migration.description],
        );
      }

      applied.push(migration.version);
    }

    return { applied, skipped };
  } finally {
    if (lockHeld) {
      try {
        await client.query(`SELECT pg_advisory_unlock(hashtext($1))`, [
          MIGRATION_LOCK_KEY,
        ]);
      } catch {
        // Ignore unlock errors if connection dropped
      }
    }
    client.release();
  }
}
