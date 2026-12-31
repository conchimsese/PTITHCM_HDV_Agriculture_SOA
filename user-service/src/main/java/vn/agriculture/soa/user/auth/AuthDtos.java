package vn.agriculture.soa.user.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import vn.agriculture.soa.user.account.AccountRole;

public final class AuthDtos {
    private static final java.util.regex.Pattern PHONE_PATTERN =
            java.util.regex.Pattern.compile("^0[35789][0-9]{8}$");

    private AuthDtos() { }

    public enum VerificationChannel { EMAIL, SMS }

    public static String normalize(String value) {
        return value == null ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    public static String normalizeNullable(String value) {
        if (value == null) return null;
        String trimmed = value.trim().toLowerCase(Locale.ROOT);
        return trimmed.isEmpty() ? null : trimmed;
    }

    public static String normalizePhone(String value) {
        if (value == null) return null;
        String cleaned = value.trim().replaceAll("[\\s().-]", "");
        if (cleaned.isEmpty()) return null;
        if (cleaned.startsWith("+84")) {
            cleaned = "0" + cleaned.substring(3);
        }
        return cleaned;
    }

    public static boolean isValidPhone(String value) {
        return value != null && PHONE_PATTERN.matcher(value).matches();
    }

    public static String resolveDestination(String destination, String phone, String email) {
        String candidate = firstNonBlank(destination, phone, email);
        if (candidate == null) return null;
        String normalizedPhone = normalizePhone(candidate);
        if (isValidPhone(normalizedPhone)) {
            return normalizedPhone;
        }
        return normalizeNullable(candidate);
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) return v;
        }
        return null;
    }

    public record Profile(@Size(max=150) String fullName, @Size(max=200) String businessName,
                          @Size(max=20) String phone, @Size(max=255) String address,
                          @Size(max=100) String province, @Size(max=100) String district,
                          @Size(max=500) String avatarUrl, @Size(max=255) String buyingArea) { }

    public record Register(@Size(max=100) String username,
                           @Size(max=254) String email,
                           @Size(max=20) String phone,
                           @Size(max=10) String verificationChannel,
                           @NotNull String password, @NotNull AccountRole role,
                           @NotNull @Valid Profile profile) {
        public Register {
            username = normalizeNullable(username);
            email = normalizeNullable(email);
            phone = normalizePhone(phone);
            verificationChannel = verificationChannel == null || verificationChannel.isBlank()
                    ? null : verificationChannel.trim().toUpperCase(Locale.ROOT);
        }
        public Register(String username, String email, String password, AccountRole role, Profile profile) {
            this(username, email, profile == null ? null : profile.phone(), null, password, role, profile);
        }
        @Override public String toString() { return "Register[redacted]"; }
    }

    public record Verify(@Size(max=254) String email,
                         @Size(max=20) String phone,
                         @Size(max=254) String destination,
                         @NotNull @Pattern(regexp="[0-9]{6}") String otp) {
        public Verify {
            email = normalizeNullable(email);
            phone = normalizePhone(phone);
            destination = resolveDestination(destination, phone, email);
        }
        public Verify(String email, String otp) {
            this(email, null, email, otp);
        }
        public String resolvedDestination() {
            return resolveDestination(destination, phone, email);
        }
        @Override public String toString() { return "Verify[redacted]"; }
    }

    public record Resend(@Size(max=254) String email,
                         @Size(max=20) String phone,
                         @Size(max=254) String destination,
                         @Size(max=10) String channel) {
        public Resend {
            email = normalizeNullable(email);
            phone = normalizePhone(phone);
            destination = resolveDestination(destination, phone, email);
            channel = channel == null || channel.isBlank() ? null : channel.trim().toUpperCase(Locale.ROOT);
        }
        public Resend(String email) {
            this(email, null, email, null);
        }
        public String resolvedDestination() {
            return resolveDestination(destination, phone, email);
        }
        @Override public String toString() { return "Resend[redacted]"; }
    }

    public record ForgotPassword(@Size(max=254) String email,
                                 @Size(max=20) String phone,
                                 @Size(max=254) String destination,
                                 @Size(max=10) String channel) {
        public ForgotPassword {
            email = normalizeNullable(email);
            phone = normalizePhone(phone);
            destination = resolveDestination(destination, phone, email);
            channel = channel == null || channel.isBlank() ? null : channel.trim().toUpperCase(Locale.ROOT);
        }
        public ForgotPassword(String destination) {
            this(null, null, destination, null);
        }
        public String resolvedDestination() {
            return resolveDestination(destination, phone, email);
        }
        @Override public String toString() { return "ForgotPassword[redacted]"; }
    }

    public record ResetPassword(@Size(max=254) String email,
                                @Size(max=20) String phone,
                                @Size(max=254) String destination,
                                @NotNull @Pattern(regexp="[0-9]{6}") String otp,
                                @NotNull @Size(max=72) String newPassword) {
        public ResetPassword {
            email = normalizeNullable(email);
            phone = normalizePhone(phone);
            destination = resolveDestination(destination, phone, email);
        }
        public ResetPassword(String destination, String otp, String newPassword) {
            this(null, null, destination, otp, newPassword);
        }
        public String resolvedDestination() {
            return resolveDestination(destination, phone, email);
        }
        @Override public String toString() { return "ResetPassword[redacted]"; }
    }

    public record Login(@NotBlank @Size(min=3,max=254) String username, @NotNull @Size(max=72) String password) {
        public Login { username = normalize(username); }
        @Override public String toString() { return "Login[redacted]"; }
    }
    public record GoogleAuth(@NotBlank @Size(max=4096) String credential, AccountRole role) {
        @Override public String toString() { return "GoogleAuth[redacted]"; }
    }
    public record Refresh(@NotBlank @Size(max=256) String refreshToken) {
        @Override public String toString() { return "Refresh[redacted]"; }
    }
    public record Registered(UUID accountId, String username, String email, AccountRole role,
                             String status, Instant createdAt, String verificationEmailStatus,
                             String phone, String verificationChannel,
                             String verificationDestination, String verificationStatus) {
        public Registered(UUID accountId, String username, String email, AccountRole role,
                          String status, Instant createdAt, String verificationEmailStatus) {
            this(accountId, username, email, role, status, createdAt, verificationEmailStatus,
                    null, "EMAIL", email, verificationEmailStatus);
        }
    }
    public record TokenPair(String accessToken, String refreshToken, String tokenType,
                            int expiresIn, UUID accountId, AccountRole role) {
        @Override public String toString() { return "TokenPair[redacted]"; }
    }
}
