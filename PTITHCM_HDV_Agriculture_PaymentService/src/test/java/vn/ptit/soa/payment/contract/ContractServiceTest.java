package vn.ptit.soa.payment.contract;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

class ContractServiceTest {
    private static final String CONTRACT_ID = "d25c8106-a76f-4480-a747-6f0c7e2a042d";
    private static final String OFFER_ID = "202fe3fd-626a-41c8-80fd-70af82c1f256";
    private static final String ROOM_ID = "f72a08bd-33d7-4221-9e55-55d5d7f2e2f0";
    private static final String FARMER = "233196d7-d149-451d-8006-91e6563be4f0";
    private static final String TRADER = "e14961fb-7e5a-4613-8837-8cadf6a887de";
    private static final String TRACKING_ID = "419a5f73-efe3-4a2c-89ed-6e2342d1f865";

    private ContractRepository contracts;
    private PaymentTrackingRepository tracking;
    private ContractOutboxRepository outbox;
    private ContractService service;

    @BeforeEach
    void setUp() {
        contracts = mock(ContractRepository.class);
        tracking = mock(PaymentTrackingRepository.class);
        outbox = mock(ContractOutboxRepository.class);
        service = new ContractService(contracts, tracking, outbox);
    }

    @Test
    void createValidatesInputsLocksConversationAndEmitsOutbox() {
        String futureDate = Instant.now().plusSeconds(86400).toString();
        when(contracts.insert(any())).thenAnswer(invocation -> invocation.getArgument(0));

        Contract created = service.create(OFFER_ID, ROOM_ID, FARMER, TRADER,
                "92000000.00", futureDate, "Giao lua ST25 dung chat luong");

        assertEquals("CREATED", created.status());
        assertEquals(new BigDecimal("20.00"), created.penaltyRate());
        assertEquals(1L, created.stateVersion());
        InOrder order = inOrder(contracts, outbox);
        order.verify(contracts).requireUnusedConversation(ROOM_ID);
        order.verify(contracts).insert(created);
        order.verify(outbox).created(eq(created), any());

        assertThrows(IllegalArgumentException.class, () -> service.create(
                OFFER_ID, ROOM_ID, FARMER, FARMER, "92000000.00", futureDate, "Terms"));
        assertThrows(IllegalArgumentException.class, () -> service.create(
                OFFER_ID, ROOM_ID, FARMER, TRADER, "92000000", futureDate, "Terms"));
        assertThrows(IllegalArgumentException.class, () -> service.create(
                OFFER_ID, ROOM_ID, FARMER, TRADER, "92000000.00",
                Instant.now().minusSeconds(60).toString(), "Terms"));
        assertThrows(IllegalArgumentException.class, () -> service.create(
                OFFER_ID, ROOM_ID, FARMER, TRADER, "92000000.00", futureDate, "   "));
    }

    @Test
    void updateDraftAllowsOnlyOwnerWhileCreated() {
        Instant now = Instant.now();
        Contract draft = contract("CREATED", new BigDecimal("92000000.00"), now);
        when(contracts.findByIdForUpdate(CONTRACT_ID)).thenReturn(Optional.of(draft));

        Contract updated = service.updateDraft(CONTRACT_ID, TRADER, "95000000.00", null, "Updated");
        assertEquals(2L, updated.stateVersion());
        assertEquals(new BigDecimal("95000000.00"), updated.totalAmount());
        verify(contracts).updateDraft(updated);

        assertThrows(IllegalArgumentException.class,
                () -> service.updateDraft(CONTRACT_ID, FARMER, "95000000.00", null, null));

        when(contracts.findByIdForUpdate(CONTRACT_ID))
                .thenReturn(Optional.of(contract("PENDING_DEPOSIT", new BigDecimal("92000000.00"), now)));
        assertThrows(IllegalStateException.class,
                () -> service.updateDraft(CONTRACT_ID, TRADER, "95000000.00", null, null));
    }

    @Test
    void acceptRoundsFivePercentHalfUpAndIsIdempotent() {
        Instant now = Instant.now();
        Contract created = contract("CREATED", new BigDecimal("10000010.00"), now);
        Contract pendingDeposit = contract("PENDING_DEPOSIT", new BigDecimal("10000010.00"), now);
        when(contracts.findByIdForUpdate(CONTRACT_ID)).thenReturn(Optional.of(created));
        when(contracts.findById(CONTRACT_ID)).thenReturn(Optional.of(pendingDeposit));

        ContractService.AcceptResult first = service.accept(CONTRACT_ID, FARMER);
        assertEquals("PENDING_DEPOSIT", first.status());
        assertEquals(new BigDecimal("5.00"), first.depositRate());
        assertEquals(new BigDecimal("500001.00"), first.depositAmount());
        assertEquals("PENDING", first.depositStatus());

        ArgumentCaptor<PaymentTracking> inserted = ArgumentCaptor.forClass(PaymentTracking.class);
        verify(tracking).insert(inserted.capture());
        assertEquals(new BigDecimal("500001.00"), inserted.getValue().depositAmount());
        verify(outbox).statusChanged(eq(pendingDeposit), eq("CREATED"), eq(FARMER), any());

        // Repeat accept returns existing tracking without creating duplicate tracking or outbox event
        PaymentTracking savedTracking = inserted.getValue();
        when(contracts.findByIdForUpdate(CONTRACT_ID)).thenReturn(Optional.of(pendingDeposit));
        when(tracking.findByContractId(CONTRACT_ID)).thenReturn(Optional.of(savedTracking));
        ContractService.AcceptResult replay = service.accept(CONTRACT_ID, FARMER);
        assertEquals(savedTracking.paymentTrackingId(), replay.paymentTrackingId());
        assertEquals(new BigDecimal("500001.00"), replay.depositAmount());
        verify(tracking, never()).markLocked(any(), any(Long.class), any());
        verify(contracts, org.mockito.Mockito.times(1)).markPendingDeposit(eq(CONTRACT_ID), eq(2L), any());
        verify(outbox, org.mockito.Mockito.times(1)).statusChanged(any(), any(), any(), any());
    }

    @Test
    void acceptRejectsTooSmallDepositAndCancelledContract() {
        Instant now = Instant.now();
        when(contracts.findByIdForUpdate(CONTRACT_ID))
                .thenReturn(Optional.of(contract("CREATED", new BigDecimal("9.00"), now)));
        assertThrows(IllegalArgumentException.class, () -> service.accept(CONTRACT_ID, FARMER));

        when(contracts.findByIdForUpdate(CONTRACT_ID))
                .thenReturn(Optional.of(contract("CANCELLED", new BigDecimal("92000000.00"), now)));
        assertThrows(IllegalStateException.class, () -> service.accept(CONTRACT_ID, FARMER));
        verifyNoInteractions(tracking, outbox);
    }

    private Contract contract(String status, BigDecimal amount, Instant now) {
        return new Contract(CONTRACT_ID, OFFER_ID, ROOM_ID, FARMER, TRADER, amount, "Terms",
                now.plusSeconds(86400), status, new BigDecimal("20.00"), null, 1L, now, now);
    }
}
