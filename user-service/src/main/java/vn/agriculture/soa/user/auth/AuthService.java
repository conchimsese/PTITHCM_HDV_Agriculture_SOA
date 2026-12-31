package vn.agriculture.soa.user.auth;

import static vn.agriculture.soa.user.auth.AuthDtos.*;
import static vn.agriculture.soa.user.auth.AuthSupport.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import vn.agriculture.soa.user.account.AccountRole;
import vn.agriculture.soa.user.error.ApiException;

@Service
@ConditionalOnProperty(name="user.auth.enabled",havingValue="true",matchIfMissing=true)
public class AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final PasswordEncoder passwords;
    private final OtpMailer mail;
    private final OtpSmsSender sms;
    private final GoogleIdTokenVerifier googleVerifier;
    private final JwtTokens jwt;
    private final Clock clock;
    private final String otpSecret;
    private final String dummyHash;
    private final vn.agriculture.soa.user.profile.ProfileRepository profiles;
    private final vn.agriculture.soa.user.outbox.ProfileOutboxWriter profileOutbox;
    private record Account(UUID id, String username, String email, String phone, String passwordHash,
                           AccountRole role, String status, Instant createdAt) { }
    private record Delivery(Account account, VerificationChannel channel, String destination, String code) {
        @Override public String toString() { return "Delivery[redacted]"; }
    }
    private record Outcome<T>(T value, ApiException error) {
        static <T> Outcome<T> ok(T value) { return new Outcome<>(value,null); }
        static <T> Outcome<T> fail(ApiException error) { return new Outcome<>(null,error); }
        T require() { if (error != null) { throw error; } return value; }
    }
    public AuthService(JdbcTemplate jdbc, PlatformTransactionManager manager, PasswordEncoder passwords,
                       OtpMailer mail, OtpSmsSender sms, GoogleIdTokenVerifier googleVerifier, JwtTokens jwt,
                       Clock clock, AuthProperties settings,
                       vn.agriculture.soa.user.profile.ProfileRepository profiles,
                       vn.agriculture.soa.user.outbox.ProfileOutboxWriter profileOutbox) {
        this.jdbc=jdbc; this.tx=new TransactionTemplate(manager); this.passwords=passwords;
        this.mail=mail; this.sms=sms; this.googleVerifier=googleVerifier; this.jwt=jwt; this.clock=clock; this.otpSecret=settings.otpHmacSecret();
        this.profiles=profiles; this.profileOutbox=profileOutbox;
        if (otpSecret == null || otpSecret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("OTP_HMAC_SECRET must contain at least 32 bytes");
        }
        dummyHash=passwords.encode(UUID.randomUUID().toString());
    }
    private static Account account(ResultSet rs,int row) throws SQLException {
        return new Account(rs.getObject("account_id",UUID.class),rs.getString("username"),rs.getString("email"),
                rs.getString("phone"),rs.getString("password_hash"),AccountRole.valueOf(rs.getString("role")),
                rs.getString("status"),rs.getTimestamp("created_at").toInstant());
    }
    private Account byContact(String contact) {
        return jdbc.query("SELECT * FROM accounts WHERE email=? OR phone=? FOR UPDATE",AuthService::account,contact,contact).stream().findFirst().orElse(null);
    }
    private Account byContactOrUsername(String contact) {
        return jdbc.query("SELECT * FROM accounts WHERE email=? OR phone=? OR username=? FOR UPDATE",
                AuthService::account,contact,contact,contact).stream().findFirst().orElse(null);
    }
    private Account lock(UUID id) {
        return jdbc.query("SELECT * FROM accounts WHERE account_id=? FOR UPDATE",AuthService::account,id).stream().findFirst().orElse(null);
    }
    private Account insert(String username,String email,String phone,String passwordHash,AccountRole role) {
        UUID id=UUID.randomUUID(); Instant now=clock.instant();
        jdbc.update("""
                INSERT INTO accounts(account_id,username,email,phone,password_hash,role,reputation_score,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?)
                """,id,username,email,phone,passwordHash,role.name(),role==AccountRole.ADMIN?null:10,Timestamp.from(now),Timestamp.from(now));
        return new Account(id,username,email,phone,passwordHash,role,"UNVERIFIED",now);
    }
    public Registered register(Register request) {
        return register(request, null);
    }
    private static String validateEmail(String email) {
        if (email == null) { return null; }
        if (email.length() > 254 || !email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
            throw invalid("Invalid email address");
        }
        try {
            new jakarta.mail.internet.InternetAddress(email, true).validate();
        } catch (jakarta.mail.internet.AddressException ex) {
            throw invalid("Invalid email address");
        }
        return email;
    }
    private static VerificationChannel resolveChannel(String requested, String email, String phone) {
        if (requested == null) {
            return email != null ? VerificationChannel.EMAIL : VerificationChannel.SMS;
        }
        VerificationChannel channel;
        try {
            channel = VerificationChannel.valueOf(requested);
        } catch (IllegalArgumentException ex) {
            throw invalid("Unsupported verification channel");
        }
        if (channel == VerificationChannel.SMS && phone == null) {
            throw invalid("Phone number is required for SMS verification");
        }
        if (channel == VerificationChannel.EMAIL && email == null) {
            throw invalid("Email is required for email verification");
        }
        return channel;
    }
    private Registered register(Register request, UUID adminId) {
        if (request.role()==AccountRole.ADMIN) { throw invalid("Public registration supports FARMER and TRADER only"); }
        passwordPolicy(request.password());
        var profile=request.profile();
        if (profile==null) { throw invalid("Profile is required"); }
        boolean farmer=request.role()==AccountRole.FARMER;
        String name=farmer?profile.fullName():profile.businessName();
        if (name==null || name.isBlank() || (farmer && (profile.businessName()!=null || profile.buyingArea()!=null))
                || (!farmer && profile.fullName()!=null) || profile.avatarUrl()!=null) {
            throw invalid("Profile fields must match the selected role; register avatarUrl must be null");
        }
        String email = validateEmail(request.email());
        String topPhone = request.phone();
        String profilePhone = normalizePhone(profile.phone());
        if (topPhone != null && profilePhone != null && !topPhone.equals(profilePhone)) {
            throw invalid("Phone number mismatch between account and profile");
        }
        String phone = topPhone != null ? topPhone : profilePhone;
        if (phone != null && !isValidPhone(phone)) {
            throw invalid("Invalid Vietnamese mobile phone number");
        }
        if (email == null && phone == null) {
            throw invalid("Phone number or email is required");
        }
        VerificationChannel channel = resolveChannel(request.verificationChannel(), email, phone);
        String username = request.username() != null ? request.username() : (phone != null ? phone : email);
        if (username == null || username.length() < 3 || username.length() > 100) {
            throw invalid("Username must be between 3 and 100 characters");
        }
        String encoded=passwords.encode(request.password());
        Delivery delivery;
        try {
            delivery=tx.execute(status -> {
                if (adminId != null) {
                    jdbc.execute("SELECT pg_advisory_xact_lock(hashtext('user-service-admin-mutations'))");
                    Account admin = lock(adminId);
                    if (admin == null || admin.role() != AccountRole.ADMIN || !admin.status().equals("ACTIVE")) {
                        throw new ApiException(HttpStatus.CONFLICT,"INVALID_STATE_TRANSITION","Administrator is no longer active");
                    }
                }
                Account a=insert(username,email,phone,encoded,request.role());
                if (farmer) {
                    jdbc.update("INSERT INTO farmer_profiles(farmer_id,full_name,phone,address,province,district) VALUES (?,?,?,?,?,?)",
                            a.id(),name.trim(),phone,profile.address(),profile.province(),profile.district());
                } else {
                    jdbc.update("INSERT INTO trader_profiles(trader_id,business_name,phone,address,province,district,buying_area) VALUES (?,?,?,?,?,?,?)",
                            a.id(),name.trim(),phone,profile.address(),profile.province(),profile.district(),profile.buyingArea());
                }
                return issueOtp(a, channel);
            });
        } catch (DataIntegrityViolationException ex) {
            throw new ApiException(HttpStatus.CONFLICT,"ACCOUNT_ALREADY_EXISTS","Username, phone or email already exists");
        }
        Account a=delivery.account();
        String deliveryStatus = deliver(delivery) ? "SENT" : "FAILED";
        return new Registered(a.id(),a.username(),a.email(),a.role(),a.status(),a.createdAt(),
                deliveryStatus,a.phone(),delivery.channel().name(),delivery.destination(),deliveryStatus);
    }
    public Registered registerByAdmin(Register request, UUID adminId) {
        if (request.role() == AccountRole.ADMIN) {
            throw invalid("Admin cannot create ADMIN accounts via API; use seed configuration");
        }
        Registered registered = register(request, adminId);
        log.info("SECURITY AUDIT: Admin [{}] created account [{}] with role [{}]", adminId, registered.accountId(), registered.role());
        return registered;
    }
    private boolean deliver(Delivery delivery) {
        try {
            return delivery.channel() == VerificationChannel.SMS
                    ? sms.send(delivery.destination(), delivery.code())
                    : mail.send(delivery.destination(), delivery.code());
        }
        catch (RuntimeException ex) { return false; } // Delivery failure must not undo committed registration.
    }
    private boolean deliverPasswordReset(Delivery delivery) {
        try {
            return delivery.channel() == VerificationChannel.SMS
                    ? sms.sendPasswordReset(delivery.destination(), delivery.code())
                    : mail.sendPasswordReset(delivery.destination(), delivery.code());
        }
        catch (RuntimeException ex) { return false; }
    }
    private String otpHash(Account a,UUID otpId,String destination,String code) {
        return hmac(otpSecret,a.id()+":"+otpId+":"+destination+":"+code);
    }
    private String resetOtpHash(Account a,UUID otpId,String destination,String code) {
        return hmac(otpSecret,a.id()+":reset:"+otpId+":"+destination+":"+code);
    }
    private Delivery issueOtp(Account a, VerificationChannel channel) {
        String destination = channel == VerificationChannel.SMS ? a.phone() : a.email();
        if (destination == null || destination.isBlank()) {
            throw invalid("Missing verification destination for " + channel.name());
        }
        Instant now=clock.instant();
        var issuance=jdbc.query("SELECT issued_at FROM otp_issuances WHERE email=? AND issued_at>? ORDER BY issued_at DESC",
                (rs,row)->rs.getTimestamp(1).toInstant(),destination,Timestamp.from(now.minusSeconds(3600)));
        if (!issuance.isEmpty()) {
            long elapsed=Duration.between(issuance.getFirst(),now).getSeconds();
            if (elapsed<60) { throw new RateLimitedException(60-elapsed); }
            if (issuance.size()>=5) { throw new RateLimitedException(3600-Duration.between(issuance.getLast(),now).getSeconds()); }
        }
        var previous=jdbc.queryForList("SELECT otp_id,code_hash,email FROM email_verification_otps WHERE account_id=? ORDER BY created_at DESC LIMIT 1",a.id());
        String code;
        do { code=otp(); }
        while (!previous.isEmpty() && previous.getFirst().get("code_hash").equals(
                otpHash(a,(UUID)previous.getFirst().get("otp_id"),String.valueOf(previous.getFirst().get("email")),code)));
        jdbc.update("UPDATE email_verification_otps SET invalidated_at=? WHERE account_id=? AND used_at IS NULL AND invalidated_at IS NULL",
                Timestamp.from(now),a.id());
        UUID otpId=UUID.randomUUID();
        jdbc.update("""
                INSERT INTO email_verification_otps(otp_id,account_id,email,channel,code_hash,expires_at,created_at)
                VALUES (?,?,?,?,?,?,?)
                """,otpId,a.id(),destination,channel.name(),otpHash(a,otpId,destination,code),Timestamp.from(now.plusSeconds(600)),Timestamp.from(now));
        jdbc.update("INSERT INTO otp_issuances(issuance_id,account_id,email,channel,issued_at) VALUES (?,?,?,?,?)",
                UUID.randomUUID(),a.id(),destination,channel.name(),Timestamp.from(now));
        return new Delivery(a,channel,destination,code);
    }
    public void resend(String email) {
        resend(new Resend(email));
    }
    public void resend(Resend request) {
        String destination = request.resolvedDestination();
        if (destination == null) { throw invalid("Phone number or email is required"); }
        Delivery delivery=tx.execute(status -> {
            Account a=byContact(destination);
            if (a==null || !"UNVERIFIED".equals(a.status())) { return null; }
            VerificationChannel channel;
            if (request.channel() != null) {
                channel = resolveChannel(request.channel(), a.email(), a.phone());
            } else {
                channel = destination.equals(a.phone()) ? VerificationChannel.SMS : VerificationChannel.EMAIL;
            }
            return issueOtp(a, channel);
        });
        if (delivery!=null && !deliver(delivery)) {
            boolean isSms = delivery.channel() == VerificationChannel.SMS;
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    isSms ? "SMS_DELIVERY_UNAVAILABLE" : "EMAIL_DELIVERY_UNAVAILABLE",
                    isSms ? "Verification SMS could not be sent" : "Verification email could not be sent");
        }
    }
    private ApiException badOtp() { return new ApiException(HttpStatus.BAD_REQUEST,"OTP_INVALID_OR_EXPIRED","Invalid or expired verification code"); }
    public void verify(Verify request) {
        String destination = request.resolvedDestination();
        if (destination == null) { throw badOtp(); }
        // Return the error, commit failed-attempt counters, THEN throw outside the transaction.
        ApiException error;
        try { error=tx.execute(status -> {
            Account a=byContact(destination);
            if (a==null || !"UNVERIFIED".equals(a.status())) { return badOtp(); }
            var codes=jdbc.queryForList("SELECT * FROM email_verification_otps WHERE account_id=? AND used_at IS NULL AND invalidated_at IS NULL FOR UPDATE",a.id());
            if (codes.isEmpty()) { return badOtp(); }
            var code=codes.getFirst(); Instant now=clock.instant();
            String otpDestination = (String) code.get("email");
            if (!destination.equals(otpDestination) || !((Timestamp)code.get("expires_at")).toInstant().isAfter(now)
                    || ((Number)code.get("attempt_count")).intValue()>=5) { return badOtp(); }
            UUID otpId=(UUID)code.get("otp_id");
            if (!MessageDigest.isEqual(((String)code.get("code_hash")).getBytes(StandardCharsets.US_ASCII),
                    otpHash(a,otpId,otpDestination,request.otp()).getBytes(StandardCharsets.US_ASCII))) {
                jdbc.update("UPDATE email_verification_otps SET attempt_count=attempt_count+1 WHERE otp_id=?",otpId);
                return badOtp();
            }
            jdbc.update("UPDATE email_verification_otps SET used_at=? WHERE otp_id=?",Timestamp.from(now),otpId);
            jdbc.update("UPDATE accounts SET status='ACTIVE',email_verified_at=?,updated_at=?,account_version=account_version+1 WHERE account_id=?",
                    Timestamp.from(now),Timestamp.from(now),a.id());
            if (a.role() != AccountRole.ADMIN) {
                var account=profiles.account(a.id(),false).orElseThrow();
                var details=profiles.details(account).orElseThrow();
                long version=profiles.touchAccount(a.id(),true,now);
                profileOutbox.append(a.id(),a.role(),version,
                        vn.agriculture.soa.user.profile.ProfileDtos.snapshot(details,account.createdAt()),now,a.id());
            }
            return null;
        }); } catch (org.springframework.dao.DataAccessException | org.springframework.transaction.TransactionException ex) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,"DEPENDENCY_UNAVAILABLE","Account storage is temporarily unavailable");
        }
        if (error!=null) { throw error; }
    }
    private Delivery issuePasswordResetOtp(Account a, VerificationChannel channel) {
        String destination = channel == VerificationChannel.SMS ? a.phone() : a.email();
        if (destination == null || destination.isBlank()) {
            throw invalid("Missing reset destination for " + channel.name());
        }
        Instant now=clock.instant();
        var issuance=jdbc.query("SELECT issued_at FROM otp_issuances WHERE email=? AND issued_at>? ORDER BY issued_at DESC",
                (rs,row)->rs.getTimestamp(1).toInstant(),destination,Timestamp.from(now.minusSeconds(3600)));
        if (!issuance.isEmpty()) {
            long elapsed=Duration.between(issuance.getFirst(),now).getSeconds();
            if (elapsed<60) { throw new RateLimitedException(60-elapsed); }
            if (issuance.size()>=5) { throw new RateLimitedException(3600-Duration.between(issuance.getLast(),now).getSeconds()); }
        }
        var previous=jdbc.queryForList("SELECT otp_id,code_hash,destination FROM password_reset_otps WHERE account_id=? ORDER BY created_at DESC LIMIT 1",a.id());
        String code;
        do { code=otp(); }
        while (!previous.isEmpty() && previous.getFirst().get("code_hash").equals(
                resetOtpHash(a,(UUID)previous.getFirst().get("otp_id"),String.valueOf(previous.getFirst().get("destination")),code)));
        jdbc.update("UPDATE password_reset_otps SET invalidated_at=? WHERE account_id=? AND used_at IS NULL AND invalidated_at IS NULL",
                Timestamp.from(now),a.id());
        UUID otpId=UUID.randomUUID();
        jdbc.update("""
                INSERT INTO password_reset_otps(otp_id,account_id,destination,channel,code_hash,expires_at,created_at)
                VALUES (?,?,?,?,?,?,?)
                """,otpId,a.id(),destination,channel.name(),resetOtpHash(a,otpId,destination,code),Timestamp.from(now.plusSeconds(600)),Timestamp.from(now));
        jdbc.update("INSERT INTO otp_issuances(issuance_id,account_id,email,channel,issued_at) VALUES (?,?,?,?,?)",
                UUID.randomUUID(),a.id(),destination,channel.name(),Timestamp.from(now));
        return new Delivery(a,channel,destination,code);
    }
    public void requestPasswordReset(ForgotPassword request) {
        String destination = request.resolvedDestination();
        if (destination == null) { throw invalid("Phone number or email is required"); }
        Delivery delivery = tx.execute(status -> {
            Account a = byContactOrUsername(destination);
            if (a == null || !"ACTIVE".equals(a.status())) { return null; }
            VerificationChannel channel;
            if (request.channel() != null) {
                channel = resolveChannel(request.channel(), a.email(), a.phone());
            } else if (destination.equals(a.phone())) {
                channel = VerificationChannel.SMS;
            } else if (destination.equals(a.email())) {
                channel = VerificationChannel.EMAIL;
            } else {
                channel = a.email() != null ? VerificationChannel.EMAIL : VerificationChannel.SMS;
            }
            return issuePasswordResetOtp(a, channel);
        });
        if (delivery != null && !deliverPasswordReset(delivery)) {
            boolean isSms = delivery.channel() == VerificationChannel.SMS;
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,
                    isSms ? "SMS_DELIVERY_UNAVAILABLE" : "EMAIL_DELIVERY_UNAVAILABLE",
                    isSms ? "Password reset SMS could not be sent" : "Password reset email could not be sent");
        }
    }
    public void resetPassword(ResetPassword request) {
        passwordPolicy(request.newPassword());
        String destination = request.resolvedDestination();
        if (destination == null) { throw badOtp(); }
        String encoded = passwords.encode(request.newPassword());
        // Return the error, commit failed-attempt counters, THEN throw outside the transaction.
        ApiException error;
        try { error = tx.execute(status -> {
            Account a = byContactOrUsername(destination);
            if (a == null || !"ACTIVE".equals(a.status())) { return badOtp(); }
            var codes = jdbc.queryForList("SELECT * FROM password_reset_otps WHERE account_id=? AND used_at IS NULL AND invalidated_at IS NULL FOR UPDATE", a.id());
            if (codes.isEmpty()) { return badOtp(); }
            var code = codes.getFirst();
            Instant now = clock.instant();
            String otpDestination = (String) code.get("destination");
            boolean destinationMatches = destination.equals(otpDestination)
                    || destination.equals(a.username())
                    || destination.equals(a.email())
                    || destination.equals(a.phone());
            if (!destinationMatches
                    || !((Timestamp) code.get("expires_at")).toInstant().isAfter(now)
                    || ((Number) code.get("attempt_count")).intValue() >= 5) {
                return badOtp();
            }
            UUID otpId = (UUID) code.get("otp_id");
            if (!MessageDigest.isEqual(((String) code.get("code_hash")).getBytes(StandardCharsets.US_ASCII),
                    resetOtpHash(a, otpId, otpDestination, request.otp()).getBytes(StandardCharsets.US_ASCII))) {
                jdbc.update("UPDATE password_reset_otps SET attempt_count=attempt_count+1 WHERE otp_id=?", otpId);
                return badOtp();
            }
            jdbc.update("UPDATE password_reset_otps SET used_at=? WHERE otp_id=?", Timestamp.from(now), otpId);
            jdbc.update("UPDATE accounts SET password_hash=?,updated_at=?,account_version=account_version+1 WHERE account_id=?",
                    encoded, Timestamp.from(now), a.id());
            jdbc.update("UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,?) WHERE account_id=? AND revoked_at IS NULL",
                    Timestamp.from(now), a.id());
            return null;
        }); } catch (org.springframework.dao.DataAccessException | org.springframework.transaction.TransactionException ex) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "DEPENDENCY_UNAVAILABLE", "Account storage is temporarily unavailable");
        }
        if (error != null) { throw error; }
    }
    public TokenPair login(Login request,String ip) {
        if (request.password().getBytes(StandardCharsets.UTF_8).length>72) { throw invalid("Password exceeds 72 UTF-8 bytes"); }
        Outcome<TokenPair> result=tx.execute(status -> {
            String bucket=hmac(otpSecret,ip+"\0"+request.username()); Instant now=clock.instant();
            jdbc.update("INSERT INTO login_attempt_windows(bucket_hash,window_started_at) VALUES (?,?) ON CONFLICT DO NOTHING",bucket,Timestamp.from(now));
            var window=jdbc.queryForMap("SELECT * FROM login_attempt_windows WHERE bucket_hash=? FOR UPDATE",bucket);
            Instant began=((Timestamp)window.get("window_started_at")).toInstant();
            int failures=((Number)window.get("failure_count")).intValue();
            if (!began.plusSeconds(900).isAfter(now)) {
                jdbc.update("UPDATE login_attempt_windows SET window_started_at=?,failure_count=0 WHERE bucket_hash=?",Timestamp.from(now),bucket);
                failures=0; began=now;
            }
            if (failures>=10) { return Outcome.fail(new RateLimitedException(Duration.between(now,began.plusSeconds(900)).getSeconds())); }
            String identifier = request.username();
            String phoneCandidate = normalizePhone(identifier);
            String phoneMatch = phoneCandidate != null ? phoneCandidate : identifier;
            Account a=jdbc.query("SELECT * FROM accounts WHERE username=? OR email=? OR phone=? FOR UPDATE",
                    AuthService::account,identifier,identifier,phoneMatch).stream().findFirst().orElse(null);
            boolean matches=passwords.matches(request.password(),a==null?dummyHash:a.passwordHash());
            if (a==null || !matches) {
                jdbc.update("UPDATE login_attempt_windows SET failure_count=failure_count+1 WHERE bucket_hash=?",bucket);
                return Outcome.fail(unauthorized("INVALID_CREDENTIALS"));
            }
            if (!"ACTIVE".equals(a.status())) { return Outcome.fail(inactive()); }
            jdbc.update("UPDATE login_attempt_windows SET failure_count=0,window_started_at=? WHERE bucket_hash=?",Timestamp.from(now),bucket);
            return Outcome.ok(tokens(a));
        });
        return result.require();
    }
    public TokenPair authenticateWithGoogle(GoogleAuth request) {
        GoogleIdTokenVerifier.GoogleIdentity identity = googleVerifier.verify(request.credential());
        try {
            return tx.execute(status -> {
                Account a = jdbc.query("SELECT * FROM accounts WHERE google_sub=? FOR UPDATE",
                        AuthService::account, identity.subject()).stream().findFirst().orElse(null);
                if (a == null) {
                    a = jdbc.query("SELECT * FROM accounts WHERE email=? FOR UPDATE",
                            AuthService::account, identity.email()).stream().findFirst().orElse(null);
                }
                Instant now = clock.instant();
                if (a != null) {
                    if (a.role() == AccountRole.ADMIN) {
                        throw new ApiException(HttpStatus.FORBIDDEN, "GOOGLE_ADMIN_NOT_ALLOWED",
                                "Admin accounts cannot use Google authentication");
                    }
                    if ("LOCKED".equals(a.status()) || "INACTIVE".equals(a.status())) {
                        throw inactive();
                    }
                    if ("UNVERIFIED".equals(a.status())) {
                        jdbc.update("""
                                UPDATE accounts
                                SET status='ACTIVE', email_verified_at=?, google_sub=COALESCE(google_sub, ?),
                                    updated_at=?, account_version=account_version+1
                                WHERE account_id=?
                                """, Timestamp.from(now), identity.subject(), Timestamp.from(now), a.id());
                        var account = profiles.account(a.id(), false).orElseThrow();
                        var details = profiles.details(account).orElseThrow();
                        long version = profiles.touchAccount(a.id(), true, now);
                        profileOutbox.append(a.id(), a.role(), version,
                                vn.agriculture.soa.user.profile.ProfileDtos.snapshot(details, account.createdAt()), now, a.id());
                    } else {
                        jdbc.update("UPDATE accounts SET google_sub=?, updated_at=? WHERE account_id=? AND google_sub IS NULL",
                                identity.subject(), Timestamp.from(now), a.id());
                    }
                    return tokens(a);
                }
                if (request.role() == AccountRole.ADMIN) {
                    throw invalid("Public registration supports FARMER and TRADER only");
                }
                if (request.role() == null) {
                    throw new ApiException(HttpStatus.CONFLICT, "GOOGLE_ROLE_REQUIRED",
                            "Select FARMER or TRADER role to complete Google sign up");
                }
                String username = identity.email();
                if (username.length() > 100) {
                    username = "g_" + hash(identity.subject()).substring(0, 24);
                }
                String displayName = identity.name() == null || identity.name().isBlank()
                        ? identity.email().substring(0, Math.max(1, identity.email().indexOf('@')))
                        : identity.name().trim();
                if (displayName.length() > 150) {
                    displayName = displayName.substring(0, 150);
                }
                UUID id = UUID.randomUUID();
                String randomHash = passwords.encode(UUID.randomUUID() + ":" + UUID.randomUUID());
                jdbc.update("""
                        INSERT INTO accounts(account_id,username,email,phone,google_sub,password_hash,role,status,
                                             email_verified_at,reputation_score,account_version,created_at,updated_at)
                        VALUES (?,?,?,?,?,?,?,'ACTIVE',?,10,1,?,?)
                        """, id, username, identity.email(), null, identity.subject(), randomHash,
                        request.role().name(), Timestamp.from(now), Timestamp.from(now), Timestamp.from(now));
                if (request.role() == AccountRole.FARMER) {
                    jdbc.update("INSERT INTO farmer_profiles(farmer_id,full_name) VALUES (?,?)", id, displayName);
                } else {
                    jdbc.update("INSERT INTO trader_profiles(trader_id,business_name) VALUES (?,?)", id, displayName);
                }
                var account = profiles.account(id, false).orElseThrow();
                var details = profiles.details(account).orElseThrow();
                long version = profiles.touchAccount(id, true, now);
                profileOutbox.append(id, request.role(), version,
                        vn.agriculture.soa.user.profile.ProfileDtos.snapshot(details, account.createdAt()), now, id);
                Account created = new Account(id, username, identity.email(), null, randomHash, request.role(), "ACTIVE", now);
                return tokens(created);
            });
        } catch (DataIntegrityViolationException ex) {
            throw new ApiException(HttpStatus.CONFLICT, "ACCOUNT_ALREADY_EXISTS",
                    "Account with this Google identity or email already exists");
        }
    }
    private TokenPair tokens(Account a) {
        String refresh=refresh(); Instant now=clock.instant();
        // Signing failure rolls back refresh insert and previous-token rotation.
        String access=jwt.issue(a.id(),a.role());
        jdbc.update("INSERT INTO refresh_tokens(refresh_token_id,account_id,token_hash,expires_at,created_at) VALUES (?,?,?,?,?)",
                UUID.randomUUID(),a.id(),hash(refresh),Timestamp.from(now.plusSeconds(7*86400)),Timestamp.from(now));
        return new TokenPair(access,refresh,"Bearer",900,a.id(),a.role());
    }
    public TokenPair refreshToken(String token) {
        return tx.execute(status -> {
            String digest=hash(token);
            var owners=jdbc.queryForList("SELECT account_id FROM refresh_tokens WHERE token_hash=?",UUID.class,digest);
            if (owners.isEmpty()) { throw unauthorized("INVALID_REFRESH_TOKEN"); }
            Account a=lock(owners.getFirst());
            if (a==null) { throw unauthorized("INVALID_REFRESH_TOKEN"); }
            if (!"ACTIVE".equals(a.status())) { throw inactive(); }
            var rows=jdbc.queryForList("SELECT * FROM refresh_tokens WHERE token_hash=? AND account_id=? FOR UPDATE",digest,a.id());
            if (rows.isEmpty()) { throw unauthorized("INVALID_REFRESH_TOKEN"); }
            var row=rows.getFirst(); Instant now=clock.instant();
            if (row.get("revoked_at")!=null || !((Timestamp)row.get("expires_at")).toInstant().isAfter(now)) { throw unauthorized("INVALID_REFRESH_TOKEN"); }
            jdbc.update("UPDATE refresh_tokens SET revoked_at=?,last_used_at=? WHERE refresh_token_id=?",
                    Timestamp.from(now),Timestamp.from(now),row.get("refresh_token_id"));
            return tokens(a);
        });
    }
    public void logout(UUID owner,String token) {
        tx.executeWithoutResult(status -> {
            Account a=lock(owner);
            if (a==null || !"ACTIVE".equals(a.status())) { throw inactive(); }
            var rows=jdbc.queryForList("SELECT refresh_token_id FROM refresh_tokens WHERE token_hash=? AND account_id=? FOR UPDATE",UUID.class,hash(token),owner);
            if (rows.isEmpty()) { throw unauthorized("INVALID_REFRESH_TOKEN"); }
            jdbc.update("UPDATE refresh_tokens SET revoked_at=coalesce(revoked_at,?) WHERE refresh_token_id=?",Timestamp.from(clock.instant()),rows.getFirst());
        });
    }
    public void seedAdmin(AuthProperties.SeedAccount seed) {
        passwordPolicy(seed.password());
        String username=normalize(seed.username()),email=normalize(seed.email());
        String encoded=passwords.encode(seed.password());
        Delivery delivery=tx.execute(status -> {
            jdbc.execute("SELECT pg_advisory_xact_lock(hashtext('user-service-admin-seed'))");
            var existing=jdbc.query("SELECT * FROM accounts WHERE username=? OR email=? FOR UPDATE",AuthService::account,username,email);
            if (!existing.isEmpty()) {
                Account a=existing.getFirst();
                if (existing.size()!=1 || a.role()!=AccountRole.ADMIN || !a.username().equals(username) || !a.email().equals(email)) {
                    throw new IllegalStateException("Admin seed identity conflicts with existing account; no automatic merge");
                }
                return null; // Idempotent: never reset password/status or send an OTP on every restart.
            }
            Account a=insert(username,email,null,encoded,AccountRole.ADMIN);
            return issueOtp(a, VerificationChannel.EMAIL);
        });
        if (delivery!=null) { deliver(delivery); } // User may request resend if SMTP failed.
    }
}
