import { z } from 'zod';
import { decimalMoneySchema } from './common';
export const contractSchema = z.object({
  contractId: z.uuid(),
  offerId: z.uuid(),
  conversationId: z.uuid(),
  farmerId: z.uuid(),
  traderId: z.uuid(),
  totalAmount: decimalMoneySchema,
  terms: z.string(),
  deliveryDate: z.string(),
  status: z.enum(['CREATED', 'PENDING_DEPOSIT', 'ACTIVE', 'COMPLETED', 'CANCELLED']),
  stateVersion: z.number(),
  disputeSummary: z
    .object({
      disputeId: z.uuid(),
      status: z.string(),
      depositHold: z.boolean(),
      responseDueAt: z.string().nullable(),
    })
    .nullable()
    .optional(),
});
export const depositSchema = z.object({
  paymentTrackingId: z.uuid(),
  contractId: z.uuid(),
  depositRate: z.union([z.number(), z.string()]).optional(),
  depositAmount: decimalMoneySchema,
  status: z.enum(['PENDING', 'LOCKED', 'RELEASABLE', 'RELEASED', 'FORFEITED', 'REFUNDED']),
  paidAt: z.string().nullable().optional(),
  deliveryDate: z.string().nullable().optional(),
  releaseAt: z.string().nullable(),
  releasedAt: z.string().nullable(),
});
export const depositsSchema = z.object({
  data: z.array(depositSchema),
  nextCursor: z.string().nullable(),
});
export const disputeDecisionSchema = z.object({
  decisionId: z.uuid(),
  disputeId: z.uuid().optional(),
  adminId: z.string().optional(),
  expectedVersion: z.number().optional(),
  outcome: z.string(),
  depositDisposition: z.string(),
  reason: z.string(),
  evidenceRefs: z.array(z.string()).optional(),
});
export const decisionReversalSchema = z.object({
  reversalDecisionId: z.uuid(),
  originalDecisionId: z.uuid(),
  disputeId: z.uuid(),
  adminId: z.uuid(),
  reason: z.string(),
  evidenceRefs: z.array(z.string()),
  createdAt: z.string(),
});
export const adminFilingSchema = z.object({
  disputeId: z.uuid(),
  adminId: z.uuid(),
  onBehalfOfAccountId: z.uuid(),
  verificationNote: z.string(),
  createdAt: z.string(),
});
export const adminOpenDisputeResponseSchema = z.object({
  disputeId: z.uuid(),
  contractId: z.uuid(),
  status: z.string(),
  depositHold: z.boolean(),
});
export const adminCompletionResultSchema = z.object({
  contractId: z.uuid(),
  status: z.string(),
  paymentTrackingId: z.uuid(),
  depositStatus: z.string(),
  completedConfirmedAt: z.string().nullable().optional(),
  disputeId: z.uuid(),
});
export const disputeSchema = z.object({
  disputeId: z.uuid(),
  contractId: z.uuid(),
  openedBy: z.string().optional(),
  farmerId: z.uuid().optional(),
  traderId: z.uuid().optional(),
  status: z.string(),
  description: z.string(),
  reasonCode: z.string(),
  depositHold: z.boolean(),
  stateVersion: z.number(),
  decisionVersion: z.number().optional(),
  assignedAdminId: z.string().nullable(),
  responseDueAt: z.string().nullable(),
  resolvedAt: z.string().nullable().optional(),
  outcome: z.string().nullable(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  decision: disputeDecisionSchema.nullable().optional(),
  reversal: decisionReversalSchema.nullable().optional(),
  adminFiling: adminFilingSchema.nullable().optional(),
});
export const adminDisputesPageSchema = z.object({
  items: z.array(disputeSchema),
  nextCursor: z.string().nullable(),
});
export const evidenceItemSchema = z.object({
  evidenceId: z.uuid(),
  uploaderId: z.uuid(),
  sourceAccountId: z.string().nullable(),
  description: z.string().nullable(),
  contentType: z.string(),
  sizeBytes: z.number(),
  createdAt: z.string(),
  downloadUrl: z.string(),
});
export const evidencePageSchema = z.object({
  items: z.array(evidenceItemSchema),
  nextCursor: z.string().nullable(),
});
export const evidenceUploadSchema = z.object({
  evidenceId: z.uuid(),
  downloadUrl: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
});
export type ContractStatus = z.infer<typeof contractSchema>['status'];
export type DepositItem = z.infer<typeof depositSchema>;
export type DepositStatus = z.infer<typeof depositSchema>['status'];
export type DisputeItem = z.infer<typeof disputeSchema>;
export type DisputeEvidenceItem = z.infer<typeof evidenceItemSchema>;
export type DecisionReversal = z.infer<typeof decisionReversalSchema>;
export type AdminDisputeFiling = z.infer<typeof adminFilingSchema>;
export type AdminOpenDisputeResponse = z.infer<typeof adminOpenDisputeResponseSchema>;
export type AdminCompletionResult = z.infer<typeof adminCompletionResultSchema>;
