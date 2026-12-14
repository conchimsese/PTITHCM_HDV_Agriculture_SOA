package vn.ptit.soa.payment.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import vn.ptit.soa.payment.contract.Contract;
import vn.ptit.soa.payment.contract.ContractRepository;
import vn.ptit.soa.payment.contract.ContractService;
import vn.ptit.soa.payment.contract.TradingDepositClient;

class SecurePaymentContractControllerTest {
    private static final String ID = "d25c8106-a76f-4480-a747-6f0c7e2a042d";
    private static final String OFFER = "202fe3fd-626a-41c8-80fd-70af82c1f256";
    private static final String ROOM = "f72a08bd-33d7-4221-9e55-55d5d7f2e2f0";
    private static final String FARMER = "233196d7-d149-451d-8006-91e6563be4f0";
    private static final String TRADER = "e14961fb-7e5a-4613-8837-8cadf6a887de";
    private ContractService contracts;
    private ContractRepository repository;
    private ChatConversationClient chat;
    private TradingDepositClient trading;
    private SecurePaymentContractController controller;
    private Jwt activeJwt;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        contracts = mock(ContractService.class);
        repository = mock(ContractRepository.class);
        chat = mock(ChatConversationClient.class);
        trading = mock(TradingDepositClient.class);
        controller = new SecurePaymentContractController(contracts, repository, chat, trading);
        activeJwt = jwt(TRADER, "TRADER");
        mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new SecurePaymentExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                                && parameter.getParameterType().equals(Jwt.class);
                    }

                    @Override
                    public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                            NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                        return activeJwt;
                    }
                })
                .build();
        Instant now = Instant.parse("2026-10-19T00:00:00Z");
        Contract contract = new Contract(ID, OFFER, ROOM, FARMER, TRADER,
                new BigDecimal("10000010.00"), "Terms", now.plusSeconds(86400),
                "CREATED", new BigDecimal("20.00"), null, 1, now, now);
        when(repository.findById(ID)).thenReturn(Optional.of(contract));
    }

    @Test
    void traderCreatesDraftWithJwtIdentityAfterChatAndTradingVerification() {
        Jwt trader = jwt(TRADER, "TRADER");
        Instant now = Instant.parse("2026-10-19T00:00:00Z");
        Contract created = new Contract(ID, OFFER, ROOM, FARMER, TRADER,
                new BigDecimal("10000010.00"), "Terms", now.plusSeconds(86400),
                "CREATED", new BigDecimal("20.00"), null, 1, now, now);
        var request = new SecurePaymentContractController.CreateRequest(OFFER, ROOM, FARMER,
                "10000010.00", "2026-10-20T00:00:00Z", "Terms");
        when(contracts.create(OFFER, ROOM, FARMER, TRADER, "10000010.00", "2026-10-20T00:00:00Z", "Terms"))
                .thenReturn(created);

        Contract result = controller.create(request, trader);
        assertEquals("CREATED", result.status());
        InOrder order = inOrder(chat, trading, contracts);
        order.verify(chat).requireAcceptedRoom(ROOM, OFFER, FARMER, TRADER, trader.getTokenValue());
        order.verify(trading).requireOfferEligibleForContract(OFFER, FARMER, TRADER);
        order.verify(contracts).create(OFFER, ROOM, FARMER, TRADER, "10000010.00", "2026-10-20T00:00:00Z", "Terms");
    }

    @Test
    void rejectsContractCreationWhenListingLockedOrOfferNotAcceptedOrTradingDown() throws Exception {
        String body = """
                {"offerId":"%s","conversationId":"%s","farmerId":"%s",
                 "totalAmount":"10000010.00","deliveryDate":"2026-10-20T00:00:00Z","terms":"Terms"}
                """.formatted(OFFER, ROOM, FARMER);

        doThrow(new TradingDepositClient.ListingNotAvailableException("Listing is already locked or sold."))
                .when(trading).requireOfferEligibleForContract(OFFER, FARMER, TRADER);
        mvc.perform(post("/api/v1/payments/contracts").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LISTING_NOT_AVAILABLE"));

        doThrow(new TradingDepositClient.OfferNotAcceptedException("Offer must be ACCEPTED."))
                .when(trading).requireOfferEligibleForContract(OFFER, FARMER, TRADER);
        mvc.perform(post("/api/v1/payments/contracts").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OFFER_NOT_ACCEPTED"));

        doThrow(new TradingDepositClient.OfferParticipantForbiddenException("Offer belongs to another trader."))
                .when(trading).requireOfferEligibleForContract(OFFER, FARMER, TRADER);
        mvc.perform(post("/api/v1/payments/contracts").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("OFFER_PARTICIPANT_MISMATCH"));

        doThrow(new TradingDepositClient.TradingUnavailableException("Trading unavailable"))
                .when(trading).requireOfferEligibleForContract(OFFER, FARMER, TRADER);
        mvc.perform(post("/api/v1/payments/contracts").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("DEPENDENCY_UNAVAILABLE"));

        verify(contracts, never()).create(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void traderUpdatesDraftWithJwtIdentity() {
        Jwt trader = jwt(TRADER, "TRADER");
        Instant now = Instant.parse("2026-10-19T00:00:00Z");
        Contract updated = new Contract(ID, OFFER, ROOM, FARMER, TRADER,
                new BigDecimal("12000000.00"), "New Terms", now.plusSeconds(86400),
                "CREATED", new BigDecimal("20.00"), null, 2, now, now);
        var request = new SecurePaymentContractController.UpdateRequest("12000000.00", null, "New Terms");
        when(contracts.updateDraft(ID, TRADER, "12000000.00", null, "New Terms")).thenReturn(updated);

        Contract result = controller.updateDraft(ID, request, trader);
        assertEquals(2, result.stateVersion());
        verify(contracts).updateDraft(ID, TRADER, "12000000.00", null, "New Terms");
    }

    @Test
    void farmerAcceptsDraftWithJwtIdentity() {
        Jwt farmer = jwt(FARMER, "FARMER");
        when(contracts.accept(ID, FARMER)).thenReturn(new ContractService.AcceptResult(
                ID, "PENDING_DEPOSIT", "419a5f73-efe3-4a2c-89ed-6e2342d1f865",
                new BigDecimal("5.00"), new BigDecimal("500000.50"), "PENDING"));

        var result = controller.accept(ID, null, farmer);
        assertEquals("PENDING_DEPOSIT", result.status());
        assertEquals("PENDING", result.depositStatus());
        verify(contracts).accept(ID, FARMER);
    }

    @Test
    void wrongRoleIsRejected() {
        assertThrows(PaymentActionForbiddenException.class,
                () -> controller.create(new SecurePaymentContractController.CreateRequest(
                        OFFER, ROOM, FARMER, "100.00", "2026-10-20T00:00:00Z", "Terms"), jwt(FARMER, "FARMER")));
        assertThrows(PaymentActionForbiddenException.class,
                () -> controller.accept(ID, null, jwt(TRADER, "TRADER")));
    }

    private Jwt jwt(String id, String role) {
        Jwt token = mock(Jwt.class);
        when(token.getSubject()).thenReturn(id);
        when(token.getClaimAsString("role")).thenReturn(role);
        return token;
    }
}
