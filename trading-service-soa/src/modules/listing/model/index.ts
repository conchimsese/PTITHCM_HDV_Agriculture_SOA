import { z } from "zod";
import { formatMoney } from "@share/util";

// ─── Listing Status (BA-SOA §5: OPEN → LOCKED → SOLD) ──

export enum ListingStatus {
  OPEN      = 'OPEN',
  LOCKED    = 'LOCKED',
  SOLD      = 'SOLD',
  CANCELLED = 'CANCELLED',
}

// ─── Domain Entity ──────────────────────────────────────

export const ListingSchema = z.object({
  listingId:                z.string().uuid(),
  farmerId:                 z.string().uuid(),
  plotId:                   z.string().uuid(),
  cropSeasonId:             z.string().uuid(),
  seedType:                 z.string().min(1),
  estimatedYield:           z.number().positive(),
  area:                     z.number().positive(),
  latitude:                 z.number().min(-90).max(90),
  longitude:                z.number().min(-180).max(180),
  expectedPrice:            z.string().regex(/^\d+(\.\d{1,2})?$/, 'Must be a decimal string (e.g. "4600000.00")'),
  description:              z.string().nullable().optional(),
  images:                   z.array(z.string()).optional(),
  status:                   z.nativeEnum(ListingStatus),
  winningContractId:        z.string().uuid().nullable(),
  winningPaymentTrackingId: z.string().uuid().nullable(),
  createdAt:                z.date(),
  updatedAt:                z.date(),
});

export type Listing = z.infer<typeof ListingSchema>;

// ─── Create DTO (Farmer input — BA-SOA §7) ──────────────
//   farmerId is taken from JWT sub (BR-TS-001)
//   plotId + cropSeasonId → call Farming for snapshot

export const CreateListingDTOSchema = z.object({
  plotId:        z.string().uuid({ message: 'plotId must be a valid UUID' }),
  cropSeasonId:  z.string().uuid({ message: 'cropSeasonId must be a valid UUID' }),
  expectedPrice: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'expectedPrice must be a positive decimal string in VND (e.g. "4600000.00")')
    .refine((val) => parseFloat(val) > 0, 'expectedPrice must be greater than 0'),
  description:   z.string().trim().max(2000, 'description must be at most 2000 characters').optional(),
  images:        z.array(z.string().trim().min(1).max(1000)).max(5).optional(),
});

export type CreateListingDTO = z.infer<typeof CreateListingDTOSchema>;

// ─── Update DTO (Farmer input) ──────────────────────────
//   Only mutable fields are allowed (expectedPrice, images).
//   At least one field must be provided.

export const UpdateListingDTOSchema = z
  .object({
    expectedPrice: z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/, 'expectedPrice must be a positive decimal string in VND (e.g. "4600000.00")')
      .refine((val) => parseFloat(val) > 0, 'expectedPrice must be greater than 0')
      .optional(),
    description: z.string().trim().max(2000, 'description must be at most 2000 characters').nullable().optional(),
    images: z.array(z.string().trim().min(1).max(1000)).min(1).max(5).optional(),
  })
  .refine(
    (data) =>
      data.expectedPrice !== undefined ||
      data.description !== undefined ||
      data.images !== undefined,
    {
      message: 'At least one of expectedPrice, description, or images must be provided',
    },
  );

export type UpdateListingDTO = z.infer<typeof UpdateListingDTOSchema>;

// ─── Filter/Condition DTO ────────────────────────────────

export const ListingCondDTOSchema = z.object({
  farmerId:  z.string().uuid().optional(),
  status:    z.nativeEnum(ListingStatus).optional(),
  seedType:  z.string().optional(),
  // GPS proximity for feed sorting
  latitude:  z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
});

export type ListingCondDTO = z.infer<typeof ListingCondDTOSchema>;

// ─── Response DTO (BA-SOA §7 Response 201) ───────────────

export const ListingResponseDTOSchema = z.object({
  listingId:     z.string().uuid(),
  farmerId:      z.string().uuid(),
  plotId:        z.string().uuid(),
  cropSeasonId:  z.string().uuid(),
  seedType:      z.string(),
  estimatedYield: z.number(),
  area:          z.number(),
  latitude:      z.number(),
  longitude:     z.number(),
  expectedPrice: z.string(),
  description:   z.string().nullable(),
  images:        z.array(z.string()),
  status:        z.nativeEnum(ListingStatus),
});

export type ListingResponseDTO = z.infer<typeof ListingResponseDTOSchema>;

export function toListingResponseDTO(listing: Listing): ListingResponseDTO {
  return {
    listingId:      listing.listingId,
    farmerId:       listing.farmerId,
    plotId:         listing.plotId,
    cropSeasonId:   listing.cropSeasonId,
    seedType:       listing.seedType,
    estimatedYield: listing.estimatedYield,
    area:           listing.area,
    latitude:       listing.latitude,
    longitude:      listing.longitude,
    expectedPrice:  formatMoney(listing.expectedPrice),
    description:    listing.description ?? null,
    images:         listing.images ?? [],
    status:         listing.status,
  };
}

// ─── Farming snapshot response (BA-SOA §7) ───────────────

export interface FarmingSnapshotDTO {
  plotId: string;
  farmerId: string;
  area: number;
  latitude: number;
  longitude: number;
  currentSeason: {
    cropSeasonId: string;
    cropType: string;
    expectedYield: number;
  };
}

// ─── Deposit-Commit result (BA-SOA §6) ──────────────────

export interface DepositCommitResult {
  offerId: string;
  listingId: string;
  contractId: string;
  paymentTrackingId: string;
  listingStatus: 'LOCKED';
}
