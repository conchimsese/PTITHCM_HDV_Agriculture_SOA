package vn.agriculture.soa.user.auth;

public interface OtpSmsSender {
    /** Called only after the account/OTP transaction commits. Never log the code. */
    boolean send(String phone, String otp);
}
