import { describe, it, expect, vi } from 'vitest';
import { createApiClient } from './http';
import { createChatApi } from './chat';
import { createPaymentsApi } from './payments';
const uuid = '11111111-1111-4111-8111-111111111111';
function setup(response: Response) {
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
  const http = createApiClient({
    baseUrl: 'https://gateway.test',
    getAccessToken: () => 'access',
    fetchImpl,
  });
  return { fetchImpl, chat: createChatApi(http), payments: createPaymentsApi(http) };
}
describe('Chat and Payment integration boundary', () => {
  it('keeps cursor opaque and accepts the real Chat data-page shape', async () => {
    const { chat, fetchImpl } = setup(Response.json({ data: [], nextCursor: 'next' }));
    expect(await chat.history(uuid, 'a+/=')).toEqual({ data: [], nextCursor: 'next' });
    expect(String(fetchImpl.mock.calls[0][0])).toContain('cursor=a%2B%2F%3D');
  });
  it('sends one text message without trusting a client sender identity', async () => {
    const { chat, fetchImpl } = setup(
      Response.json({
        messageId: uuid,
        conversationId: uuid,
        senderId: uuid,
        messageType: 'TEXT',
        content: 'Hello',
        attachmentUrl: null,
        createdAt: '2026-11-04T00:00:00Z',
      }),
    );
    await chat.send(uuid, { messageType: 'TEXT', content: 'Hello' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ messageType: 'TEXT', content: 'Hello' }),
      headers: { Authorization: 'Bearer access' },
    });
  });
  it('does not retry a deposit conflict or turn it into success', async () => {
    const { payments, fetchImpl } = setup(
      Response.json(
        { status: 409, code: 'CONFLICT', message: 'Listing already committed' },
        { status: 409 },
      ),
    );
    await expect(payments.pay(uuid)).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1]?.body).toBeUndefined();
  });
  it('rejects numeric money returned by a mismatched Payment server', async () => {
    const { payments } = setup(
      Response.json({
        data: [
          {
            paymentTrackingId: uuid,
            contractId: uuid,
            depositAmount: 500,
            status: 'LOCKED',
            releaseAt: null,
            releasedAt: null,
          },
        ],
        nextCursor: null,
      }),
    );
    await expect(payments.deposits()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });
  it('sends Idempotency-Key equal to decisionId for admin dispute resolution', async () => {
    const disputePayload = {
      disputeId: uuid,
      contractId: uuid,
      openedBy: uuid,
      status: 'RESOLVED',
      description: 'Sample',
      reasonCode: 'LATE_DELIVERY',
      depositHold: false,
      stateVersion: 2,
      assignedAdminId: uuid,
      responseDueAt: null,
      outcome: 'NO_VIOLATION',
    };
    const { payments, fetchImpl } = setup(Response.json(disputePayload));
    await payments.decideDispute(uuid, {
      decisionId: uuid,
      expectedVersion: 1,
      outcome: 'NO_VIOLATION',
      liableAccountId: null,
      violationCode: null,
      penaltyPoints: null,
      depositDisposition: 'NONE',
      reason: 'Không đủ căn cứ xử phạt.',
      evidenceRefs: [],
    });
    expect(fetchImpl.mock.calls[0][1]?.headers).toMatchObject({
      'Idempotency-Key': uuid,
      Authorization: 'Bearer access',
    });
  });
  it('fetches per-contract deposit view including rate and paidAt timestamp', async () => {
    const { payments, fetchImpl } = setup(
      Response.json({
        paymentTrackingId: uuid,
        contractId: uuid,
        depositRate: 5,
        depositAmount: '4600000.00',
        status: 'LOCKED',
        paidAt: '2026-12-14T10:00:00Z',
        deliveryDate: '2026-12-20T00:00:00Z',
        releaseAt: null,
        releasedAt: null,
      }),
    );
    await expect(payments.deposit(uuid)).resolves.toMatchObject({
      paymentTrackingId: uuid,
      depositAmount: '4600000.00',
      status: 'LOCKED',
      paidAt: '2026-12-14T10:00:00Z',
    });
    expect(String(fetchImpl.mock.calls[0][0])).toBe(
      `https://gateway.test/api/v1/payments/deposits/${uuid}`,
    );
  });
  it('calls admin open dispute, reverse decision, and force-complete endpoints', async () => {
    const open = setup(
      Response.json({
        disputeId: uuid,
        contractId: uuid,
        status: 'OPEN',
        depositHold: true,
      }),
    );
    await expect(
      open.payments.adminOpenDispute(uuid, {
        onBehalfOfAccountId: uuid,
        reasonCode: 'DELIVERY_ISSUE',
        description: 'Nông dân gọi điện nhờ mở hộ',
        verificationNote: 'Đã xác minh qua hotline',
      }),
    ).resolves.toMatchObject({ disputeId: uuid, status: 'OPEN', depositHold: true });
    expect(String(open.fetchImpl.mock.calls[0][0])).toBe(
      `https://gateway.test/api/v1/payments/admin/contracts/${uuid}/disputes`,
    );

    const reversal = setup(
      Response.json({
        reversalDecisionId: uuid,
        originalDecisionId: uuid,
        disputeId: uuid,
        adminId: uuid,
        reason: 'Bổ sung bằng chứng mới',
        evidenceRefs: [uuid],
        createdAt: '2026-12-28T00:00:00Z',
      }),
    );
    await expect(
      reversal.payments.reverseDecision(uuid, {
        reversalDecisionId: uuid,
        reason: 'Bổ sung bằng chứng mới',
        evidenceRefs: [uuid],
      }),
    ).resolves.toMatchObject({ reversalDecisionId: uuid, originalDecisionId: uuid });
    expect(String(reversal.fetchImpl.mock.calls[0][0])).toBe(
      `https://gateway.test/api/v1/payments/admin/decisions/${uuid}/reversal`,
    );

    const complete = setup(
      Response.json({
        contractId: uuid,
        status: 'COMPLETED',
        paymentTrackingId: uuid,
        depositStatus: 'RELEASABLE',
        completedConfirmedAt: '2026-12-28T01:00:00Z',
        disputeId: uuid,
      }),
    );
    await expect(
      complete.payments.adminCompleteContract(uuid, {
        reason: 'Hai bên đã giao nhận xong',
        evidenceRefs: [uuid],
        expectedVersion: 3,
      }),
    ).resolves.toMatchObject({ status: 'COMPLETED', depositStatus: 'RELEASABLE' });
    expect(String(complete.fetchImpl.mock.calls[0][0])).toBe(
      `https://gateway.test/api/v1/payments/admin/contracts/${uuid}/complete`,
    );
  });
  it('parses admin dispute details including reversal and adminFiling metadata', async () => {
    const { payments } = setup(
      Response.json({
        disputeId: uuid,
        contractId: uuid,
        farmerId: uuid,
        traderId: uuid,
        openedBy: uuid,
        status: 'RESOLVED',
        description: 'Sample dispute',
        reasonCode: 'DELIVERY_ISSUE',
        depositHold: false,
        stateVersion: 4,
        decisionVersion: 2,
        assignedAdminId: uuid,
        responseDueAt: null,
        resolvedAt: '2026-12-28T00:00:00Z',
        outcome: 'NO_VIOLATION',
        reversal: {
          reversalDecisionId: uuid,
          originalDecisionId: uuid,
          disputeId: uuid,
          adminId: uuid,
          reason: 'Đã đảo ngược',
          evidenceRefs: [uuid],
          createdAt: '2026-12-28T01:00:00Z',
        },
        adminFiling: {
          disputeId: uuid,
          adminId: uuid,
          onBehalfOfAccountId: uuid,
          verificationNote: 'Xác minh qua điện thoại',
          createdAt: '2026-12-27T01:00:00Z',
        },
      }),
    );
    await expect(payments.dispute(uuid)).resolves.toMatchObject({
      decisionVersion: 2,
      reversal: { reason: 'Đã đảo ngược' },
      adminFiling: { verificationNote: 'Xác minh qua điện thoại' },
    });
  });
});
