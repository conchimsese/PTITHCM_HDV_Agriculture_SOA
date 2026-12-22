package vn.agriculture.soa.user.auth;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;
import vn.agriculture.soa.user.account.AccountRole;
import vn.agriculture.soa.user.auth.AuthDtos.GoogleAuth;
import vn.agriculture.soa.user.auth.GoogleIdTokenVerifier.GoogleIdentity;
import vn.agriculture.soa.user.auth.GoogleIdTokenVerifier.JwksGoogleIdTokenVerifier;
import vn.agriculture.soa.user.error.ApiException;
import vn.agriculture.soa.user.outbox.ProfileOutboxWriter;
import vn.agriculture.soa.user.profile.ProfileRepository;

class GoogleAuthServiceTest {
    private AuthService serviceWith(GoogleIdTokenVerifier verifier) {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.query(anyString(), any(RowMapper.class), any(Object[].class))).thenReturn(List.of());
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        TransactionStatus txStatus = new SimpleTransactionStatus();
        when(txManager.getTransaction(any())).thenReturn(txStatus);
        AuthProperties settings = new AuthProperties(
                "test-only-otp-secret-with-32-bytes-minimum",
                "", "local-key", "", "", "", "noreply@example.test", false, List.of());
        return new AuthService(
                jdbc, txManager, new BCryptPasswordEncoder(4),
                mock(OtpMailer.class), mock(OtpSmsSender.class), verifier, mock(JwtTokens.class),
                Clock.fixed(Instant.parse("2026-12-22T00:00:00Z"), ZoneOffset.UTC),
                settings, mock(ProfileRepository.class), mock(ProfileOutboxWriter.class));
    }

    @Test
    void jwksVerifierReturns503WhenClientIdMissing() {
        var verifier = new JwksGoogleIdTokenVerifier(new GoogleAuthProperties(""));
        assertThatThrownBy(() -> verifier.verify("dummy-token"))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assert api.status() == HttpStatus.SERVICE_UNAVAILABLE;
                    assert "GOOGLE_AUTH_DISABLED".equals(api.code());
                });
    }

    @Test
    void newGoogleUserWithoutRoleReturns409RoleRequired() {
        GoogleIdTokenVerifier verifier = token -> new GoogleIdentity("sub-123", "newuser@gmail.com", "New User");
        AuthService service = serviceWith(verifier);
        assertThatThrownBy(() -> service.authenticateWithGoogle(new GoogleAuth("token", null)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assert api.status() == HttpStatus.CONFLICT;
                    assert "GOOGLE_ROLE_REQUIRED".equals(api.code());
                });
    }

    @Test
    void newGoogleUserWithAdminRoleRejected() {
        GoogleIdTokenVerifier verifier = token -> new GoogleIdentity("sub-999", "admin@gmail.com", "Fake Admin");
        AuthService service = serviceWith(verifier);
        assertThatThrownBy(() -> service.authenticateWithGoogle(new GoogleAuth("token", AccountRole.ADMIN)))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assert api.status() == HttpStatus.BAD_REQUEST;
                });
    }
}
