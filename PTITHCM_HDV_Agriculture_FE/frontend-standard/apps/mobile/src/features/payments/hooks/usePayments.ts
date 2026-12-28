import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  AdminCompleteContractBody,
  AdminOpenDisputeBody,
  DecisionReversalBody,
  DisputeDecisionBody,
} from '@agri/api-client';
import { paymentsApi } from '../../../shared/api/runtime';
import { useSession } from '../../users/hooks/useUsers';

export function useDeposits(enabled = true) {
  const session = useSession();
  return useInfiniteQuery({
    queryKey: ['payments', session?.accountId, 'deposits'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => paymentsApi.deposits(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(session?.tokens && session.role !== 'ADMIN' && enabled),
  });
}

export function useContract(contractId: string) {
  const session = useSession();
  return useQuery({
    queryKey: ['payments', session?.accountId, 'contract', contractId],
    enabled: Boolean(session?.tokens && contractId),
    queryFn: ({ signal }) => paymentsApi.contract(contractId, signal),
  });
}

export function useContractsByIds(ids: string[]) {
  const session = useSession();
  const unique = [...new Set(ids)];
  return useQueries({
    queries: unique.map((id) => ({
      queryKey: ['payments', session?.accountId, 'contract', id],
      enabled: Boolean(session?.tokens && id),
      queryFn: ({ signal }: { signal: AbortSignal }) => paymentsApi.contract(id, signal),
    })),
  });
}

export function useDispute(disputeId: string) {
  const session = useSession();
  return useQuery({
    queryKey: ['payments', session?.accountId, 'dispute', disputeId],
    enabled: Boolean(session?.tokens && disputeId),
    queryFn: ({ signal }) => paymentsApi.dispute(disputeId, signal),
  });
}

export function useDisputeEvidence(disputeId: string, enabled = true) {
  const session = useSession();
  return useInfiniteQuery({
    queryKey: ['payments', session?.accountId, 'dispute', disputeId, 'evidence'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => paymentsApi.evidenceList(disputeId, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(session?.tokens && disputeId && enabled),
  });
}

export function useAdminDisputes(status?: string) {
  const session = useSession();
  return useInfiniteQuery({
    queryKey: ['payments', session?.accountId, 'admin-disputes', status ?? ''],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      paymentsApi.adminDisputes(status || undefined, pageParam, 20, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(session?.tokens && session.role === 'ADMIN'),
  });
}

function useInvalidatePayments() {
  const session = useSession();
  const cache = useQueryClient();
  return () => {
    void cache.invalidateQueries({ queryKey: ['payments', session?.accountId] });
    void cache.invalidateQueries({ queryKey: ['chat', session?.accountId] });
    void cache.invalidateQueries({ queryKey: ['notifications', session?.accountId] });
    void cache.invalidateQueries({ queryKey: ['listings'] });
    void cache.invalidateQueries({ queryKey: ['listing'] });
    void cache.invalidateQueries({ queryKey: ['offers'] });
  };
}

export function useCreateContract() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (body: {
      offerId: string;
      conversationId: string;
      farmerId: string;
      totalAmount: string;
      deliveryDate: string;
      terms: string;
    }) => paymentsApi.create(body),
    onSuccess: invalidate,
  });
}

export function useAcceptContract() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (contractId: string) => paymentsApi.accept(contractId),
    onSuccess: invalidate,
  });
}

export function usePayDeposit() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (depositId: string) => paymentsApi.pay(depositId),
    onSuccess: invalidate,
  });
}

export function useCompleteContract() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (contractId: string) => paymentsApi.complete(contractId),
    onSuccess: invalidate,
  });
}

export function useReleaseDeposit() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: (depositId: string) => paymentsApi.release(depositId),
    onSuccess: invalidate,
  });
}

export function useOpenDispute() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: ({
      contractId,
      reasonCode,
      description,
    }: {
      contractId: string;
      reasonCode: string;
      description: string;
    }) => paymentsApi.open(contractId, reasonCode, description, []),
    onSuccess: invalidate,
  });
}

export function useRespondDispute() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: ({ disputeId, statement }: { disputeId: string; statement: string }) =>
      paymentsApi.respond(disputeId, statement, []),
    onSuccess: invalidate,
  });
}

export function useReviewDispute() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: ({
      disputeId,
      note,
      expectedVersion,
    }: {
      disputeId: string;
      note: string;
      expectedVersion: number | null;
    }) => paymentsApi.reviewDispute(disputeId, note, expectedVersion),
    onSuccess: invalidate,
  });
}

export function useDecideDispute() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: ({ disputeId, body }: { disputeId: string; body: DisputeDecisionBody }) =>
      paymentsApi.decideDispute(disputeId, body),
    onSuccess: invalidate,
  });
}

export function useAdminOpenDispute() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: ({ contractId, body }: { contractId: string; body: AdminOpenDisputeBody }) =>
      paymentsApi.adminOpenDispute(contractId, body),
    onSuccess: invalidate,
  });
}

export function useReverseDecision() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: ({ decisionId, body }: { decisionId: string; body: DecisionReversalBody }) =>
      paymentsApi.reverseDecision(decisionId, body),
    onSuccess: invalidate,
  });
}

export function useAdminCompleteContract() {
  const invalidate = useInvalidatePayments();
  return useMutation({
    mutationFn: ({ contractId, body }: { contractId: string; body: AdminCompleteContractBody }) =>
      paymentsApi.adminCompleteContract(contractId, body),
    onSuccess: invalidate,
  });
}
