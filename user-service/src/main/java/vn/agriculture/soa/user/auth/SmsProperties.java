package vn.agriculture.soa.user.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("user.sms")
public record SmsProperties(
        String apiKey,
        String secretKey,
        String brandname,
        String smsType,
        String sandbox,
        String apiUrl,
        String contentTemplate
) {
    @Override
    public String toString() {
        return "SmsProperties[redacted]";
    }
}
