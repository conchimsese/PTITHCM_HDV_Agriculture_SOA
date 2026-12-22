import "module-alias/register";
import { config as dotenvConfig } from "dotenv";
import { Pool } from "pg";
import { findDuplicateActiveListings } from "./migrations";

dotenvConfig();

interface DuplicateListingDetailRow {
  listing_id: string;
  plot_id: string;
  crop_season_id: string;
  status: string;
  created_at: Date | string;
  offer_count: number | string;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("[check-duplicates] DATABASE_URL is required.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const groups = await findDuplicateActiveListings(pool);
    if (groups.length === 0) {
      console.log(
        "[check-duplicates] OK: 0 duplicate active (non-CANCELLED) listing groups found.",
      );
      return;
    }

    console.warn(
      `[check-duplicates] FOUND ${groups.length} duplicate active (non-CANCELLED) listing group(s):`,
    );
    for (const group of groups) {
      const details = await pool.query<DuplicateListingDetailRow>(
        `
        SELECT
          l.listing_id,
          l.plot_id,
          l.crop_season_id,
          l.status::text AS status,
          l.created_at,
          COUNT(o.offer_id)::int AS offer_count
        FROM listings l
        LEFT JOIN offers o ON o.listing_id = l.listing_id
        WHERE l.plot_id = $1::uuid
          AND l.crop_season_id = $2::uuid
          AND l.status::text <> 'CANCELLED'
        GROUP BY l.listing_id, l.plot_id, l.crop_season_id, l.status, l.created_at
        ORDER BY l.created_at ASC, l.listing_id ASC
        `,
        [group.plotId, group.cropSeasonId],
      );
      console.warn(JSON.stringify({ group, listings: details.rows }, null, 2));
    }
    process.exitCode = 2;
  } finally {
    await pool.end();
  }
}

void main();
