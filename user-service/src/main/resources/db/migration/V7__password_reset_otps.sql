CREATE TABLE password_reset_otps (
    otp_id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts (account_id),
    destination VARCHAR(254) NOT NULL,
    channel VARCHAR(10) NOT NULL DEFAULT 'EMAIL' CHECK (channel IN ('EMAIL', 'SMS')),
    code_hash VARCHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ NULL,
    invalidated_at TIMESTAMPTZ NULL,
    attempt_count SMALLINT NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
    created_at TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX password_reset_otp_one_current_per_account_idx
    ON password_reset_otps (account_id)
    WHERE used_at IS NULL AND invalidated_at IS NULL;

CREATE INDEX password_reset_otp_cleanup_idx
    ON password_reset_otps (expires_at);
