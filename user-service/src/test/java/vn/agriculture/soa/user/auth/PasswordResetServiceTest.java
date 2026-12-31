package vn.agriculture.soa.user.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import vn.agriculture.soa.user.auth.AuthDtos.ForgotPassword;
import vn.agriculture.soa.user.auth.AuthDtos.ResetPassword;
import vn.agriculture.soa.user.error.ApiException;
import vn.agriculture.soa.user.outbox.ProfileOutboxWriter;
import vn.agriculture.soa.user.profile.ProfileRepository;

class PasswordResetServiceTest {
    private static final String OTP_SECRET = "test-only-otp-secret-with-32-bytes-minimum";
    private static final Instant NOW = Instant.parse("2026-12-31T07:00:00Z");

    private record Fixture(AuthService service, JdbcTemplate jdbc, OtpMailer mailer, OtpSmsSender sms) {}

    private Fixture fixture(List<Map<String, Object>> accountRows) {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.query(anyString(), any(RowMapper.class), any(Object[].class))).thenAnswer(invocation -> {
            String sql = invocation.getArgument(0, String.class);
            if (sql.contains("FROM accounts")) {
                RowMapper<?> mapper = invocation.getArgument(1);
                return accountRows.stream().map(row -> {
                    try {
                        ResultSet rs = mock(ResultSet.class);
                        when(rs.getObject("account_id", UUID.class)).thenReturn((UUID) row.get("account_id"));
                        when(rs.getString("username")).thenReturn((String) row.get("username"));
                        when(rs.getString("email")).thenReturn((String) row.get("email"));
                        when(rs.getString("phone")).thenReturn((String) row.get("phone"));
                        when(rs.getString("password_hash")).thenReturn((String) row.get("password_hash"));
                        when(rs.getString("role")).thenReturn((String) row.get("role"));
                        when(rs.getString("status")).thenReturn((String) row.get("status"));
                        when(rs.getTimestamp("created_at")).thenReturn(Timestamp.from(NOW));
                        return mapper.mapRow(rs, 0);
                    } catch (Exception ex) {
                        throw new RuntimeException(ex);
                    }
                }).toList();
            }
            return List.of();
        });
        when(jdbc.queryForList(contains("FROM password_reset_otps"), any(Object[].class))).thenReturn(List.of());

        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        when(txManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());

        OtpMailer mailer = mock(OtpMailer.class);
        when(mailer.sendPasswordReset(anyString(), anyString())).thenReturn(true);
        OtpSmsSender sms = mock(OtpSmsSender.class);
        when(sms.sendPasswordReset(anyString(), anyString())).thenReturn(true);

        AuthProperties settings = new AuthProperties(
                OTP_SECRET, "", "local-key", "", "", "", "noreply@example.test", false, List.of());
        AuthService service = new AuthService(
                jdbc, txManager, new BCryptPasswordEncoder(4),
                mailer, sms, token -> { throw new UnsupportedOperationException(); }, mock(JwtTokens.class),
                Clock.fixed(NOW, ZoneOffset.UTC),
                settings, mock(ProfileRepository.class), mock(ProfileOutboxWriter.class));
        return new Fixture(service, jdbc, mailer, sms);
    }

    private Map<String, Object> accountRow(UUID id, String username, String email, String phone, String status) {
        Map<String, Object> row = new java.util.HashMap<>();
        row.put("account_id", id);
        row.put("username", username);
        row.put("email", email);
        row.put("phone", phone);
        row.put("password_hash", "$2a$04$dummyhashdummyhashdummyhashdummyhashdummyhashdummyha");
        row.put("role", "FARMER");
        row.put("status", status);
        return row;
    }

    @Test
    void requestPasswordResetSilentlyIgnoresUnknownOrInactiveAccounts() {
        var unknown = fixture(List.of());
        unknown.service().requestPasswordReset(new ForgotPassword("missing@example.com"));
        verify(unknown.mailer(), never()).sendPasswordReset(anyString(), anyString());
        verify(unknown.sms(), never()).sendPasswordReset(anyString(), anyString());

        var unverified = fixture(List.of(accountRow(UUID.randomUUID(), "u1", "u1@example.com", null, "UNVERIFIED")));
        unverified.service().requestPasswordReset(new ForgotPassword("u1@example.com"));
        verify(unverified.mailer(), never()).sendPasswordReset(anyString(), anyString());

        var locked = fixture(List.of(accountRow(UUID.randomUUID(), "u2", null, "0912345678", "LOCKED")));
        locked.service().requestPasswordReset(new ForgotPassword("0912345678"));
        verify(locked.sms(), never()).sendPasswordReset(anyString(), anyString());
    }

    @Test
    void requestPasswordResetSendsEmailForActiveEmailAccount() {
        UUID id = UUID.randomUUID();
        var f = fixture(List.of(accountRow(id, "farmer1", "farmer1@example.com", null, "ACTIVE")));
        f.service().requestPasswordReset(new ForgotPassword("farmer1@example.com"));
        verify(f.mailer()).sendPasswordReset(eq("farmer1@example.com"), anyString());
        verify(f.sms(), never()).sendPasswordReset(anyString(), anyString());
    }

    @Test
    void requestPasswordResetSendsSmsForActivePhoneAccount() {
        UUID id = UUID.randomUUID();
        var f = fixture(List.of(accountRow(id, "0912345678", null, "0912345678", "ACTIVE")));
        f.service().requestPasswordReset(new ForgotPassword("0912 345 678"));
        verify(f.sms()).sendPasswordReset(eq("0912345678"), anyString());
        verify(f.mailer(), never()).sendPasswordReset(anyString(), anyString());
    }

    @Test
    void resetPasswordRejectsWeakPassword() {
        var f = fixture(List.of());
        assertThatThrownBy(() -> f.service().resetPassword(new ResetPassword("farmer1@example.com", "123456", "weak")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> assertThat(((ApiException) ex).status()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void resetPasswordWithWrongOtpIncrementsAttemptCount() {
        UUID accountId = UUID.randomUUID();
        UUID otpId = UUID.randomUUID();
        var f = fixture(List.of(accountRow(accountId, "farmer1", "farmer1@example.com", null, "ACTIVE")));
        String validHash = AuthSupport.hmac(OTP_SECRET, accountId + ":reset:" + otpId + ":farmer1@example.com:654321");
        when(f.jdbc().queryForList(contains("FROM password_reset_otps WHERE account_id=?"), eq(accountId)))
                .thenReturn(List.of(Map.of(
                        "otp_id", otpId,
                        "destination", "farmer1@example.com",
                        "code_hash", validHash,
                        "expires_at", Timestamp.from(NOW.plusSeconds(600)),
                        "attempt_count", 0)));

        assertThatThrownBy(() -> f.service().resetPassword(
                new ResetPassword("farmer1@example.com", "000000", "NewPass@123")))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.status()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(api.code()).isEqualTo("OTP_INVALID_OR_EXPIRED");
                });

        verify(f.jdbc()).update(contains("UPDATE password_reset_otps SET attempt_count=attempt_count+1"), eq(otpId));
        verify(f.jdbc(), never()).update(contains("UPDATE accounts SET password_hash=?"), any(), any(), any());
    }

    @Test
    void resetPasswordWithValidOtpUpdatesPasswordAndRevokesRefreshTokens() {
        UUID accountId = UUID.randomUUID();
        var f = fixture(List.of(accountRow(accountId, "farmer1", "farmer1@example.com", null, "ACTIVE")));

        AtomicReference<String> capturedOtp = new AtomicReference<>();
        when(f.mailer().sendPasswordReset(eq("farmer1@example.com"), anyString())).thenAnswer(inv -> {
            capturedOtp.set(inv.getArgument(1, String.class));
            return true;
        });

        f.service().requestPasswordReset(new ForgotPassword("farmer1@example.com"));
        assertThat(capturedOtp.get()).matches("[0-9]{6}");

        ArgumentCaptor<UUID> otpIdCaptor = ArgumentCaptor.forClass(UUID.class);
        ArgumentCaptor<String> hashCaptor = ArgumentCaptor.forClass(String.class);
        verify(f.jdbc()).update(
                contains("INSERT INTO password_reset_otps"),
                otpIdCaptor.capture(),
                eq(accountId),
                eq("farmer1@example.com"),
                eq("EMAIL"),
                hashCaptor.capture(),
                any(Timestamp.class),
                any(Timestamp.class));

        when(f.jdbc().queryForList(contains("FROM password_reset_otps WHERE account_id=?"), eq(accountId)))
                .thenReturn(List.of(Map.of(
                        "otp_id", otpIdCaptor.getValue(),
                        "destination", "farmer1@example.com",
                        "code_hash", hashCaptor.getValue(),
                        "expires_at", Timestamp.from(NOW.plusSeconds(600)),
                        "attempt_count", 0)));

        f.service().resetPassword(new ResetPassword("farmer1@example.com", capturedOtp.get(), "NewPass@123"));

        verify(f.jdbc()).update(contains("UPDATE password_reset_otps SET used_at=?"), any(Timestamp.class), eq(otpIdCaptor.getValue()));
        verify(f.jdbc()).update(contains("UPDATE accounts SET password_hash=?"), anyString(), any(Timestamp.class), eq(accountId));
        verify(f.jdbc()).update(contains("UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,?)"), any(Timestamp.class), eq(accountId));
    }
}
