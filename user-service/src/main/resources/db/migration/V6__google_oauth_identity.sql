ALTER TABLE accounts ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS accounts_google_sub_unique_idx
    ON accounts (google_sub)
    WHERE google_sub IS NOT NULL;
