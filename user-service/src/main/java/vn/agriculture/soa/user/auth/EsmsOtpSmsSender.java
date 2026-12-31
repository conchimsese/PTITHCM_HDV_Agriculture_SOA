package vn.agriculture.soa.user.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

public class EsmsOtpSmsSender implements OtpSmsSender {
    private static final Logger log = LoggerFactory.getLogger(EsmsOtpSmsSender.class);
    private static final String DEFAULT_API_URL =
            "https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/";
    private static final String DEFAULT_TEMPLATE =
            "{otp} la ma xac minh tai khoan Ruong Lua Viet cua ban. Ma co hieu luc trong 10 phut.";
    private static final String DEFAULT_RESET_TEMPLATE =
            "{otp} la ma dat lai mat khau tai khoan Ruong Lua Viet cua ban. Ma co hieu luc trong 10 phut.";

    private final SmsProperties properties;
    private final ObjectMapper objectMapper;
    private final JavaMailSender mailSender;
    private final String mailFrom;
    private final HttpClient httpClient;

    public EsmsOtpSmsSender(
            SmsProperties properties,
            ObjectMapper objectMapper,
            JavaMailSender mailSender,
            String mailFrom
    ) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.mailSender = mailSender;
        this.mailFrom = mailFrom;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    @Override
    public boolean send(String phone, String otp) {
        return sendWithTemplate(phone, otp, DEFAULT_TEMPLATE);
    }

    @Override
    public boolean sendPasswordReset(String phone, String otp) {
        return sendWithTemplate(phone, otp, DEFAULT_RESET_TEMPLATE);
    }

    private boolean sendWithTemplate(String phone, String otp, String fallbackTemplate) {
        if (phone == null || phone.isBlank() || otp == null || otp.isBlank()) {
            return false;
        }
        String template = isBlank(properties.contentTemplate()) ? fallbackTemplate : properties.contentTemplate();
        String content = template.replace("{otp}", otp);

        if (isBlank(properties.apiKey()) || isBlank(properties.secretKey())) {
            log.warn("ESMS_API_KEY/ESMS_SECRET_KEY are not configured; routing SMS OTP preview for [{}] to Mailpit", phone);
            return sendDevFallback(phone, content);
        }

        String apiUrl = isBlank(properties.apiUrl()) ? DEFAULT_API_URL : properties.apiUrl().trim();
        String brandname = properties.brandname() == null ? "" : properties.brandname().trim();
        String smsType = isBlank(properties.smsType()) ? (brandname.isEmpty() ? "8" : "2") : properties.smsType().trim();
        String sandbox = isBlank(properties.sandbox()) ? "0" : properties.sandbox().trim();

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("ApiKey", properties.apiKey().trim());
        payload.put("SecretKey", properties.secretKey().trim());
        payload.put("Phone", phone);
        payload.put("Content", content);
        payload.put("SmsType", smsType);
        payload.put("IsUnicode", "0");
        payload.put("Sandbox", sandbox);
        payload.put("RequestId", UUID.randomUUID().toString());
        if (!brandname.isEmpty()) {
            payload.put("Brandname", brandname);
        }

        try {
            String body = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder(URI.create(apiUrl))
                    .timeout(Duration.ofSeconds(10))
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                log.warn("eSMS HTTP delivery failed with status {}", response.statusCode());
                return false;
            }
            JsonNode root = objectMapper.readTree(response.body());
            String codeResult = root.path("CodeResult").asText("");
            if ("100".equals(codeResult)) {
                return true;
            }
            log.warn("eSMS delivery rejected: CodeResult={}, ErrorMessage={}",
                    codeResult, root.path("ErrorMessage").asText(""));
            return false;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            log.warn("eSMS HTTP request interrupted");
            return false;
        } catch (IOException | RuntimeException ex) {
            log.warn("eSMS HTTP request failed: {}", ex.getClass().getSimpleName());
            return false;
        }
    }

    private boolean sendDevFallback(String phone, String content) {
        if (mailSender == null || isBlank(mailFrom)) {
            return false;
        }
        var message = new SimpleMailMessage();
        message.setFrom(mailFrom);
        message.setTo(phone + "@sms.local");
        message.setSubject("[SMS OTP] " + phone);
        message.setText(content);
        try {
            mailSender.send(message);
            return true;
        } catch (MailException ex) {
            return false;
        }
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
