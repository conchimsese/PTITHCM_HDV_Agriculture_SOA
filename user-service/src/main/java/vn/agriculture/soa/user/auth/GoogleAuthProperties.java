package vn.agriculture.soa.user.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("user.google")
public record GoogleAuthProperties(String clientId) {
    public boolean isEnabled() {
        return clientId != null && !clientId.isBlank();
    }
}
