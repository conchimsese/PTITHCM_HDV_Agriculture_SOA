package vn.agriculture.soa.user.auth;

import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import vn.agriculture.soa.user.error.ApiException;

public interface GoogleIdTokenVerifier {
    record GoogleIdentity(String subject, String email, String name) { }

    GoogleIdentity verify(String idToken);

    final class JwksGoogleIdTokenVerifier implements GoogleIdTokenVerifier {
        private static final String GOOGLE_JWKS_URI = "https://www.googleapis.com/oauth2/v3/certs";
        private static final List<String> ALLOWED_ISSUERS = List.of(
                "https://accounts.google.com",
                "accounts.google.com"
        );

        private final GoogleAuthProperties properties;
        private volatile JwtDecoder decoder;

        public JwksGoogleIdTokenVerifier(GoogleAuthProperties properties) {
            this.properties = properties;
        }

        @Override
        public GoogleIdentity verify(String idToken) {
            if (!properties.isEnabled()) {
                throw new ApiException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "GOOGLE_AUTH_DISABLED",
                        "Google authentication is not configured"
                );
            }
            if (idToken == null || idToken.isBlank()) {
                throw invalidToken();
            }
            try {
                Jwt jwt = getDecoder().decode(idToken.trim());
                String sub = jwt.getSubject();
                String rawEmail = jwt.getClaimAsString("email");
                Object verifiedClaim = jwt.getClaim("email_verified");
                boolean emailVerified = Boolean.TRUE.equals(verifiedClaim)
                        || "true".equalsIgnoreCase(String.valueOf(verifiedClaim));
                if (sub == null || sub.isBlank() || rawEmail == null || rawEmail.isBlank() || !emailVerified) {
                    throw invalidToken();
                }
                String email = rawEmail.trim().toLowerCase(Locale.ROOT);
                String rawName = jwt.getClaimAsString("name");
                String name = sanitizeName(rawName, email);
                return new GoogleIdentity(sub.trim(), email, name);
            } catch (JwtException ex) {
                throw invalidToken();
            }
        }

        private JwtDecoder getDecoder() {
            JwtDecoder local = decoder;
            if (local == null) {
                synchronized (this) {
                    local = decoder;
                    if (local == null) {
                        String expectedClientId = properties.clientId().trim();
                        NimbusJwtDecoder built = NimbusJwtDecoder.withJwkSetUri(GOOGLE_JWKS_URI).build();
                        OAuth2TokenValidator<Jwt> claimsValidator = jwt -> {
                            String iss = jwt.getIssuer() == null ? null : jwt.getIssuer().toString();
                            List<String> aud = jwt.getAudience();
                            if (iss == null || !ALLOWED_ISSUERS.contains(iss)) {
                                return OAuth2TokenValidatorResult.failure(
                                        new OAuth2Error("invalid_token", "Untrusted Google token issuer", null));
                            }
                            if (aud == null || !aud.contains(expectedClientId)) {
                                return OAuth2TokenValidatorResult.failure(
                                        new OAuth2Error("invalid_token", "Google token audience mismatch", null));
                            }
                            return OAuth2TokenValidatorResult.success();
                        };
                        built.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                                new JwtTimestampValidator(),
                                claimsValidator
                        ));
                        decoder = built;
                        local = built;
                    }
                }
            }
            return local;
        }

        private static String sanitizeName(String rawName, String email) {
            String candidate = rawName == null ? "" : rawName.trim();
            if (candidate.isEmpty()) {
                int at = email.indexOf('@');
                candidate = at > 0 ? email.substring(0, at) : "Nguoi dung Google";
            }
            return candidate.length() > 150 ? candidate.substring(0, 150) : candidate;
        }

        private static ApiException invalidToken() {
            return new ApiException(
                    HttpStatus.UNAUTHORIZED,
                    "GOOGLE_TOKEN_INVALID",
                    "Invalid or expired Google credential"
            );
        }
    }
}
