package vn.ptit.soa.payment.contract;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.Test;

class DueDepositJobTest {
    @Test
    void promotesDepositsTwentyFourHoursPastDeliveryDate() {
        Instant now = Instant.parse("2026-10-20T00:00:00Z");
        PaymentTrackingRepository tracking = mock(PaymentTrackingRepository.class);
        DepositLifecycleService lifecycle = mock(DepositLifecycleService.class);
        DueDepositJob job = new DueDepositJob(tracking, lifecycle, Clock.fixed(now, ZoneOffset.UTC));

        String c1 = "d25c8106-a76f-4480-a747-6f0c7e2a042d";
        String c2 = "abb74c4e-35be-4c63-a671-663a54b3b4df";
        when(tracking.findDueContractIds(now.minus(24, ChronoUnit.HOURS), 100))
                .thenReturn(List.of(c1, c2));

        job.promoteDueDeposits();

        verify(lifecycle).promoteDue(c1);
        verify(lifecycle).promoteDue(c2);
    }
}
