import { describe, it } from "node:test";
import assert from "node:assert";
import { Pool } from "pg";
import {
  DuplicateActiveListingsMigrationError,
  runTradingMigrations,
  TRADING_MIGRATIONS,
} from "./migrations";

class FakePgClient {
  public queries: Array<{ text: string; values?: any[] }> = [];
  public appliedVersions = new Set<string>();
  public duplicates: Array<{ plot_id: string; crop_season_id: string; total: number }> = [];
  public released = false;
  public lockReleased = false;
  public inTx = false;
  public committedVersions = new Set<string>();

  async query(text: string, values?: any[]): Promise<{ rows: any[] }> {
    const normalized = text.replace(/\s+/g, " ").trim();
    this.queries.push({ text: normalized, values });

    if (normalized === "BEGIN") {
      this.inTx = true;
      return { rows: [] };
    }
    if (normalized === "COMMIT") {
      this.inTx = false;
      for (const v of this.appliedVersions) this.committedVersions.add(v);
      return { rows: [] };
    }
    if (normalized === "ROLLBACK") {
      this.inTx = false;
      this.appliedVersions = new Set(this.committedVersions);
      return { rows: [] };
    }
    if (normalized.includes("pg_advisory_unlock")) {
      this.lockReleased = true;
      return { rows: [] };
    }
    if (normalized.startsWith("SELECT version FROM trading_schema_migrations")) {
      return {
        rows: Array.from(this.committedVersions)
          .sort()
          .map((version) => ({ version })),
      };
    }
    if (normalized.startsWith("INSERT INTO trading_schema_migrations")) {
      const version = String(values?.[0]);
      this.appliedVersions.add(version);
      if (!this.inTx) this.committedVersions.add(version);
      return { rows: [] };
    }
    if (normalized.includes("HAVING COUNT(*) > 1")) {
      return { rows: this.duplicates };
    }

    return { rows: [] };
  }

  release(): void {
    this.released = true;
  }
}

describe("T2 Versioned Trading Migrations", () => {
  it("runs 001..004 in order, commits enum migrations outside transactions, and is idempotent on re-run", async () => {
    const client = new FakePgClient();
    const fakePool = { connect: async () => client } as unknown as Pool;

    const first = await runTradingMigrations(fakePool);
    assert.deepStrictEqual(first.applied, [
      "001_initial_schema",
      "002_offer_and_listing_extensions",
      "003_listing_cancelled_and_description",
      "004_active_listing_unique_index",
    ]);
    assert.deepStrictEqual(first.skipped, []);
    assert.strictEqual(client.lockReleased, true);
    assert.strictEqual(client.released, true);

    // Ensure 003 ALTER TYPE executes BEFORE 004 LOCK TABLE / duplicate check / unique index
    const idxAddCancelled = client.queries.findIndex((q) =>
      q.text.includes(`ALTER TYPE "ListingStatus" ADD VALUE IF NOT EXISTS 'CANCELLED'`),
    );
    const idxLockTable = client.queries.findIndex((q) =>
      q.text.includes(`LOCK TABLE listings IN SHARE MODE`),
    );
    const idxCreateUnique = client.queries.findIndex((q) =>
      q.text.includes(`CREATE UNIQUE INDEX IF NOT EXISTS listings_active_plot_season_uidx`),
    );
    assert(idxAddCancelled >= 0);
    assert(idxLockTable > idxAddCancelled);
    assert(idxCreateUnique > idxLockTable);

    // Verify 002 and 003 are non-transactional for PostgreSQL enum safety
    const m2 = TRADING_MIGRATIONS.find((m) => m.version === "002_offer_and_listing_extensions");
    const m3 = TRADING_MIGRATIONS.find((m) => m.version === "003_listing_cancelled_and_description");
    const m4 = TRADING_MIGRATIONS.find((m) => m.version === "004_active_listing_unique_index");
    assert.strictEqual(m2?.transactional, false);
    assert.strictEqual(m3?.transactional, false);
    assert.strictEqual(m4?.transactional, true);

    // Re-running skips all applied migrations cleanly
    client.lockReleased = false;
    client.released = false;
    const second = await runTradingMigrations(fakePool);
    assert.deepStrictEqual(second.applied, []);
    assert.deepStrictEqual(second.skipped, first.applied);
    assert.strictEqual(client.lockReleased, true);
    assert.strictEqual(client.released, true);
  });

  it("stops and rolls back 004 when duplicate active (plot_id, crop_season_id) listings exist", async () => {
    const client = new FakePgClient();
    client.duplicates = [
      {
        plot_id: "11111111-1111-1111-1111-111111111111",
        crop_season_id: "22222222-2222-2222-2222-222222222222",
        total: 2,
      },
    ];
    const fakePool = { connect: async () => client } as unknown as Pool;

    await assert.rejects(
      () => runTradingMigrations(fakePool),
      (err: any) => {
        assert(err instanceof DuplicateActiveListingsMigrationError);
        assert.strictEqual(err.duplicates.length, 1);
        assert.strictEqual(err.duplicates[0].total, 2);
        return true;
      },
    );

    assert.strictEqual(
      client.committedVersions.has("003_listing_cancelled_and_description"),
      true,
    );
    assert.strictEqual(
      client.committedVersions.has("004_active_listing_unique_index"),
      false,
    );
    assert.strictEqual(
      client.queries.some((q) =>
        q.text.includes("CREATE UNIQUE INDEX IF NOT EXISTS listings_active_plot_season_uidx"),
      ),
      false,
    );
    assert.strictEqual(
      client.queries.some((q) => q.text === "ROLLBACK"),
      true,
    );
    assert.strictEqual(client.lockReleased, true);
    assert.strictEqual(client.released, true);

    // Once duplicates are cleared, re-running completes 004 safely
    client.duplicates = [];
    const retry = await runTradingMigrations(fakePool);
    assert.deepStrictEqual(retry.applied, ["004_active_listing_unique_index"]);
    assert.strictEqual(
      client.committedVersions.has("004_active_listing_unique_index"),
      true,
    );
  });
});
