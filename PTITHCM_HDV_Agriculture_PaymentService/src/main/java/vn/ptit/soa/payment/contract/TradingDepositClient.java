package vn.ptit.soa.payment.contract;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

@Component
@Profile("database-learning")
public class TradingDepositClient {
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(1)).build();
    private final ObjectMapper json;
    private final String baseUrl;
    private final String serviceKey;

    public TradingDepositClient(ObjectMapper json,
            @Value("${TRADING_SERVICE_URL:}") String baseUrl,
            @Value("${TRADING_SERVICE_KEY:}") String serviceKey) {
        this.json = json;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.serviceKey = serviceKey;
    }

    public void requireOfferEligibleForContract(String offerId, String farmerId, String traderId) {
        String offer = uuid(offerId, "offerId");
        String farmer = uuid(farmerId, "farmerId");
        String trader = uuid(traderId, "traderId");
        if (farmer.equals(trader)) {
            throw new IllegalArgumentException("Farmer and trader must be different accounts.");
        }
        if (baseUrl.isBlank() || serviceKey.isBlank()) {
            throw new TradingUnavailableException("Trading service URL and key are required.");
        }
        String path = "/internal/v1/offers/" + offer;
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + path))
                    .timeout(Duration.ofSeconds(2))
                    .header("Accept", "application/json")
                    .header("X-Service-Key", serviceKey)
                    .GET().build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 404) {
                throw new IllegalArgumentException("Offer or listing does not exist.");
            }
            if (response.statusCode() == 400) {
                throw new IllegalArgumentException("Invalid offerId.");
            }
            if (response.statusCode() != 200) {
                throw new TradingUnavailableException("Trading offer verification is unavailable.");
            }
            JsonNode root = json.readTree(response.body());
            JsonNode result = root.hasNonNull("data") ? root.path("data") : root;
            String respOfferId = requiredText(result, "offerId");
            String respListingId = requiredText(result, "listingId");
            String respFarmerId = requiredText(result, "farmerId");
            String respTraderId = requiredText(result, "traderId");
            String offerStatus = requiredText(result, "status");
            String listingStatus = requiredText(result, "listingStatus");
            JsonNode committedNode = result.path("depositCommitted");
            if (!offer.equalsIgnoreCase(respOfferId) || respListingId.isBlank()
                    || !committedNode.isBoolean()) {
                throw new TradingUnavailableException("Trading returned invalid offer state.");
            }
            if (!trader.equalsIgnoreCase(respTraderId)) {
                throw new OfferParticipantForbiddenException("Offer belongs to another trader.");
            }
            if (!farmer.equalsIgnoreCase(respFarmerId)) {
                throw new IllegalArgumentException("Offer farmer does not match request.");
            }
            if (!"ACCEPTED".equals(offerStatus)) {
                throw new OfferNotAcceptedException("Offer must be ACCEPTED before creating a Contract.");
            }
            if (!"OPEN".equals(listingStatus) || committedNode.asBoolean()) {
                throw new ListingNotAvailableException("Listing is already locked or sold.");
            }
        } catch (OfferParticipantForbiddenException | OfferNotAcceptedException
                | ListingNotAvailableException | TradingUnavailableException known) {
            throw known;
        } catch (IllegalArgumentException invalid) {
            throw invalid;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new TradingUnavailableException("Trading offer verification was interrupted.");
        } catch (IOException failure) {
            throw new TradingUnavailableException("Trading offer verification is unavailable.");
        }
    }

    public void commit(Contract contract, PaymentTracking tracking) {
        if (baseUrl.isBlank() || serviceKey.isBlank()) {
            throw new TradingUnavailableException("Trading service URL and key are required.");
        }
        String path = "/internal/v1/offers/" + contract.offerId() + "/deposit-commit";
        try {
            String body = json.writeValueAsString(Map.of(
                    "contractId", contract.contractId(),
                    "paymentTrackingId", tracking.paymentTrackingId(),
                    "depositAmount", tracking.depositAmount().toPlainString(),
                    "currency", "VND"));
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + path))
                    .timeout(Duration.ofSeconds(2))
                    .header("Content-Type", "application/json")
                    .header("X-Service-Key", serviceKey)
                    .header("Idempotency-Key", tracking.paymentTrackingId())
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                requireMatchingResult(response.body(), contract, tracking);
                return;
            }
            if (response.statusCode() == 409) {
                throw new DepositClaimConflictException("Listing was committed to another Contract.");
            }
        } catch (DepositClaimConflictException | TradingUnavailableException known) {
            throw known;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new TradingUnavailableException("Trading claim outcome is unknown; retry this Contract.");
        } catch (IOException | IllegalArgumentException failed) {
            // The POST may have committed at Trading even if its response was lost.
        }
        recover(contract, tracking, path);
    }

    private void recover(Contract contract, PaymentTracking tracking, String path) {
        try {
            String query = "?contractId=" + encode(contract.contractId())
                    + "&paymentTrackingId=" + encode(tracking.paymentTrackingId());
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + path + query))
                    .timeout(Duration.ofSeconds(2)).header("X-Service-Key", serviceKey).GET().build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                requireMatchingResult(response.body(), contract, tracking);
                return;
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (IOException | IllegalArgumentException failed) {
            // Unknown is never treated as a successful simulated payment.
        }
        throw new TradingUnavailableException("Trading claim outcome is unknown; retry this Contract.");
    }

    private void requireMatchingResult(String body, Contract contract, PaymentTracking tracking) {
        try {
            JsonNode root = json.readTree(body);
            JsonNode result = root.hasNonNull("data") ? root.path("data") : root;
            if (!contract.offerId().equals(result.path("offerId").asText())
                    || !contract.contractId().equals(result.path("contractId").asText())
                    || !tracking.paymentTrackingId().equals(result.path("paymentTrackingId").asText())
                    || !"LOCKED".equals(result.path("listingStatus").asText())
                    || result.path("listingId").asText().isBlank()) {
                throw new TradingUnavailableException("Trading returned an inconsistent claim.");
            }
        } catch (IOException invalid) {
            throw new TradingUnavailableException("Trading returned an invalid claim.");
        }
    }

    private String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private String requiredText(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (!value.isTextual() || value.asText().isBlank()) {
            throw new TradingUnavailableException("Trading returned invalid offer field: " + field);
        }
        return value.asText();
    }

    private String uuid(String value, String field) {
        if (value == null) throw new IllegalArgumentException(field + " must be a UUID.");
        try {
            String parsed = UUID.fromString(value).toString();
            if (!parsed.equalsIgnoreCase(value)) throw new IllegalArgumentException();
            return parsed;
        } catch (IllegalArgumentException invalid) {
            throw new IllegalArgumentException(field + " must be a UUID.");
        }
    }

    public static class TradingUnavailableException extends RuntimeException {
        public TradingUnavailableException(String message) { super(message); }
    }

    public static class DepositClaimConflictException extends IllegalStateException {
        public DepositClaimConflictException(String message) { super(message); }
    }

    public static class ListingNotAvailableException extends IllegalStateException {
        public ListingNotAvailableException(String message) { super(message); }
    }

    public static class OfferNotAcceptedException extends IllegalStateException {
        public OfferNotAcceptedException(String message) { super(message); }
    }

    public static class OfferParticipantForbiddenException extends RuntimeException {
        public OfferParticipantForbiddenException(String message) { super(message); }
    }
}
