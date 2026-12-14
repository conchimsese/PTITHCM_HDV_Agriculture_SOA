DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT c.conname INTO constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'accounts'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%email%'
      AND pg_get_constraintdef(c.oid) LIKE '%length(email)%';
    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE accounts DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE accounts ALTER COLUMN email DROP NOT NULL;

ALTER TABLE accounts
    ADD CONSTRAINT accounts_email_normalized_check
    CHECK (email IS NULL OR (email = lower(btrim(email)) AND length(email) > 0));

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS phone VARCHAR(20);

UPDATE accounts a
SET phone = COALESCE(
    (SELECT NULLIF(btrim(fp.phone), '') FROM farmer_profiles fp WHERE fp.farmer_id = a.account_id),
    (SELECT NULLIF(btrim(tp.phone), '') FROM trader_profiles tp WHERE tp.trader_id = a.account_id)
)
WHERE a.phone IS NULL;

ALTER TABLE accounts
    ADD CONSTRAINT accounts_phone_format_check
    CHECK (phone IS NULL OR phone ~ '^0[35789][0-9]{8}$');

CREATE UNIQUE INDEX IF NOT EXISTS accounts_phone_unique_idx
    ON accounts (phone)
    WHERE phone IS NOT NULL;

ALTER TABLE accounts
    ADD CONSTRAINT accounts_contact_required_check
    CHECK (email IS NOT NULL OR phone IS NOT NULL);

ALTER TABLE email_verification_otps
    ADD COLUMN IF NOT EXISTS channel VARCHAR(10) NOT NULL DEFAULT 'EMAIL'
    CHECK (channel IN ('EMAIL', 'SMS'));

ALTER TABLE otp_issuances
    ADD COLUMN IF NOT EXISTS channel VARCHAR(10) NOT NULL DEFAULT 'EMAIL'
    CHECK (channel IN ('EMAIL', 'SMS'));
