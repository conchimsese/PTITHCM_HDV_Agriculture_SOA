import "module-alias/register";
import { config as dotenvConfig } from "dotenv";
import { Pool } from "pg";
import {
  DuplicateActiveListingsMigrationError,
  runTradingMigrations,
} from "./migrations";

dotenvConfig();

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("[migrate] DATABASE_URL is required.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const result = await runTradingMigrations(pool);
    console.log(
      `[migrate] Done. Applied: [${result.applied.join(", ") || "none"}], Skipped: [${result.skipped.join(", ") || "none"}].`,
    );
  } catch (error) {
    if (error instanceof DuplicateActiveListingsMigrationError) {
      console.error("[migrate] STOP-GATE TRIGGERED:", error.message);
      console.error(
        JSON.stringify({ duplicates: error.duplicates }, null, 2),
      );
      process.exitCode = 2;
      return;
    }
    console.error("[migrate] Migration failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
