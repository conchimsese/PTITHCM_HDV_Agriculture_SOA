import { PrismaClient, Listing as PrismaListing, Prisma } from "@prisma/client";
import { AppError } from "@share/app-error";
import { PagingDTO } from "@share/model/paging";
import { formatMoney, haversineDistanceKm } from "@share/util";
import { IListingRepository } from "@modules/listing/interface";
import {
  DepositCommitResult,
  Listing,
  ListingCondDTO,
  ListingStatus,
} from "@modules/listing/model";
import { ErrDuplicateActiveListing, ErrListingNotEditable, ErrListingNotFound } from "@modules/listing/model/error";
import { ErrOfferNotAccepted, ErrOfferNotFound } from "@modules/offer/model/error";

interface RawListingRow {
  listing_id: string;
  status: ListingStatus;
  winning_contract_id: string | null;
  winning_payment_tracking_id: string | null;
}

interface RawFullListingRow {
  listing_id: string;
  farmer_id: string;
  plot_id: string;
  crop_season_id: string;
  seed_type: string;
  estimated_yield: string | number;
  area: string | number;
  latitude: string | number;
  longitude: string | number;
  expected_price: string | number;
  description: string | null;
  images: string[] | null;
  status: ListingStatus;
  winning_contract_id: string | null;
  winning_payment_tracking_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

/**
 * Prisma-based listing repository.
 * Replaces sample's Sequelize repository while preserving the port interface.
 */
export class PrismaListingRepository implements IListingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async insert(listing: Listing): Promise<void> {
    try {
      await this.prisma.listing.create({
        data: {
          listingId:                listing.listingId,
          farmerId:                 listing.farmerId,
          plotId:                   listing.plotId,
          cropSeasonId:             listing.cropSeasonId,
          seedType:                 listing.seedType,
          estimatedYield:           listing.estimatedYield,
          area:                     listing.area,
          latitude:                 listing.latitude,
          longitude:                listing.longitude,
          expectedPrice:            listing.expectedPrice,
          description:              listing.description ?? null,
          images:                   listing.images ?? [],
          status:                   listing.status,
          winningContractId:        listing.winningContractId,
          winningPaymentTrackingId: listing.winningPaymentTrackingId,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw AppError.from(ErrDuplicateActiveListing, 409).withCode(
          'LISTING_ALREADY_EXISTS',
        );
      }
      throw err;
    }
  }

  async findActiveByPlotAndSeason(
    plotId: string,
    cropSeasonId: string,
  ): Promise<Listing | null> {
    const row = await this.prisma.listing.findFirst({
      where: {
        plotId,
        cropSeasonId,
        status: { not: ListingStatus.CANCELLED },
      },
    });
    return row ? this.toDomain(row) : null;
  }

  async hasAcceptedOffer(listingId: string, tx?: any): Promise<boolean> {
    const db = tx ?? this.prisma;
    const count = await db.offer.count({
      where: {
        listingId,
        status: 'ACCEPTED',
      },
    });
    return count > 0;
  }

  async runTransaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
    return await this.prisma.$transaction(work);
  }

  async getByIdForUpdate(listingId: string, tx?: any): Promise<Listing | null> {
    const db = tx ?? this.prisma;
    const rows = await db.$queryRaw<RawFullListingRow[]>`
      SELECT listing_id, farmer_id, plot_id, crop_season_id, seed_type,
             estimated_yield, area, latitude, longitude, expected_price,
             description, images, status, winning_contract_id,
             winning_payment_tracking_id, created_at, updated_at
      FROM listings
      WHERE listing_id = ${listingId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      listingId:                row.listing_id,
      farmerId:                 row.farmer_id,
      plotId:                   row.plot_id,
      cropSeasonId:             row.crop_season_id,
      seedType:                 row.seed_type,
      estimatedYield:           Number(row.estimated_yield),
      area:                     Number(row.area),
      latitude:                 Number(row.latitude),
      longitude:                Number(row.longitude),
      expectedPrice:            formatMoney(row.expected_price),
      description:              row.description ?? null,
      images:                   Array.isArray(row.images) ? row.images : [],
      status:                   row.status as ListingStatus,
      winningContractId:        row.winning_contract_id,
      winningPaymentTrackingId: row.winning_payment_tracking_id,
      createdAt:                row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
      updatedAt:                row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
    };
  }

  async update(
    listingId: string,
    data: { expectedPrice?: string; description?: string | null; images?: string[] },
    tx?: any,
  ): Promise<Listing> {
    const db = tx ?? this.prisma;
    const result = await db.listing.updateMany({
      where: { listingId, status: ListingStatus.OPEN },
      data: {
        ...(data.expectedPrice !== undefined ? { expectedPrice: data.expectedPrice } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.images !== undefined ? { images: data.images } : {}),
        updatedAt: new Date(),
      },
    });
    if (result.count !== 1) {
      throw AppError.from(ErrListingNotEditable, 409).withCode('LISTING_NOT_EDITABLE');
    }
    const row = await db.listing.findUnique({ where: { listingId } });
    if (!row) {
      throw AppError.from(ErrListingNotFound, 404).withCode('LISTING_NOT_FOUND');
    }
    return this.toDomain(row);
  }

  async softDelete(listingId: string, tx?: any): Promise<boolean> {
    const execute = async (db: any): Promise<boolean> => {
      const now = new Date();
      const updated = await db.listing.updateMany({
        where: {
          listingId,
          status: ListingStatus.OPEN,
        },
        data: {
          status: ListingStatus.CANCELLED,
          updatedAt: now,
        },
      });
      if (updated.count !== 1) {
        return false;
      }
      await db.offer.updateMany({
        where: {
          listingId,
          status: 'PENDING',
        },
        data: {
          status: 'CANCELLED',
          updatedAt: now,
        },
      });
      return true;
    };

    if (tx) {
      return await execute(tx);
    }
    return await this.prisma.$transaction(async (innerTx) => execute(innerTx));
  }

  async getById(listingId: string, tx?: any): Promise<Listing | null> {
    const db = tx ?? this.prisma;
    const row = await db.listing.findUnique({
      where: { listingId },
    });

    if (!row) return null;
    return this.toDomain(row);
  }

  async list(
    cond: ListingCondDTO,
    paging: PagingDTO,
  ): Promise<{ items: Listing[]; total: number }> {
    const where: any = {};

    if (cond.farmerId) where.farmerId = cond.farmerId;
    if (cond.status) {
      where.status = cond.status;
    } else {
      where.status = { not: ListingStatus.CANCELLED };
    }
    if (cond.seedType) where.seedType = { contains: cond.seedType, mode: 'insensitive' };

    if (cond.latitude !== undefined && cond.longitude !== undefined) {
      const targetLat = cond.latitude;
      const targetLon = cond.longitude;
      const rows = await this.prisma.listing.findMany({
        where,
        orderBy: [
          { createdAt: 'desc' },
          { listingId: 'desc' },
        ],
      });
      const sorted = rows
        .map((row) => ({
          row,
          dist: haversineDistanceKm(
            targetLat,
            targetLon,
            this.decimalToNumber(row.latitude),
            this.decimalToNumber(row.longitude),
          ),
        }))
        .sort((a, b) => {
          if (a.dist !== b.dist) return a.dist - b.dist;
          return b.row.listingId.localeCompare(a.row.listingId);
        });
      const start = paging.page * paging.size;
      const sliced = sorted.slice(start, start + paging.size).map((entry) => entry.row);
      return {
        items: sliced.map((r) => this.toDomain(r)),
        total: sorted.length,
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.listing.findMany({
        where,
        skip: paging.page * paging.size,
        take: paging.size,
        orderBy: [
          { createdAt: 'desc' },
          { listingId: 'desc' },
        ],
      }),
      this.prisma.listing.count({ where }),
    ]);

    return {
      items: rows.map((r) => this.toDomain(r)),
      total,
    };
  }

  /**
   * Atomic exclusive lock for deposit-commit (BA-SOA §6).
   * Uses raw SQL with SELECT FOR UPDATE for row-level locking.
   */
  async tryCommitDeposit(
    offerId: string,
    contractId: string,
    paymentTrackingId: string,
    _depositAmount: string,
  ): Promise<DepositCommitResult | 'already_committed'> {
    return await this.prisma.$transaction(async (tx) => {
      // 1. Get offer to find listingId (Trading derives listingId from offerId — BR-TS-011)
      const offer = await tx.offer.findUnique({
        where: { offerId },
        select: { listingId: true, status: true },
      });

      if (!offer) {
        throw AppError.from(ErrOfferNotFound, 404).withCode('OFFER_NOT_FOUND');
      }

      if (offer.status !== 'ACCEPTED') {
        throw AppError.from(ErrOfferNotAccepted, 409).withCode('OFFER_NOT_ACCEPTED');
      }

      // 2. Lock listing row with SELECT FOR UPDATE
      const lockedRows = await tx.$queryRaw<RawListingRow[]>`
        SELECT listing_id, status, winning_contract_id, winning_payment_tracking_id
        FROM listings
        WHERE listing_id = ${offer.listingId}::uuid
        FOR UPDATE
      `;

      const listing = lockedRows[0];
      if (!listing) {
        throw AppError.from(ErrListingNotFound, 404).withCode('LISTING_NOT_FOUND');
      }

      // 3. Idempotency: same tracking key already committed?
      if (listing.winning_payment_tracking_id === paymentTrackingId) {
        if (listing.winning_contract_id === contractId) {
          return {
            offerId,
            listingId: listing.listing_id,
            contractId: listing.winning_contract_id,
            paymentTrackingId: listing.winning_payment_tracking_id,
            listingStatus: 'LOCKED' as const,
          };
        }
        return 'already_committed';
      }

      // 4. Already committed by a DIFFERENT key or listing not OPEN?
      if (listing.winning_contract_id !== null || listing.status !== 'OPEN') {
        return 'already_committed';
      }

      // 5. Atomically set winner + LOCKED
      await tx.$executeRaw`
        UPDATE listings SET
          status = 'LOCKED',
          winning_contract_id = ${contractId}::uuid,
          winning_payment_tracking_id = ${paymentTrackingId}::uuid,
          updated_at = NOW()
        WHERE listing_id = ${listing.listing_id}::uuid
      `;

      return {
        offerId,
        listingId: listing.listing_id,
        contractId,
        paymentTrackingId,
        listingStatus: 'LOCKED' as const,
      };
    });
  }

  async getCommitResult(listingId: string, offerId: string = ''): Promise<DepositCommitResult | null> {
    const listing = await this.prisma.listing.findUnique({
      where: { listingId },
      select: {
        listingId: true,
        winningContractId: true,
        winningPaymentTrackingId: true,
        status: true,
      },
    });

    if (!listing || !listing.winningContractId || !listing.winningPaymentTrackingId) {
      return null;
    }

    return {
      offerId,
      listingId: listing.listingId,
      contractId: listing.winningContractId,
      paymentTrackingId: listing.winningPaymentTrackingId,
      listingStatus: 'LOCKED' as const,
    };
  }

  /**
   * Kafka consumer: set listing SOLD only if winningContractId matches (BR-TS-008, BR-TS-009).
   */
  async markSold(listingId: string, winningContractId: string): Promise<boolean> {
    const result = await this.prisma.listing.updateMany({
      where: {
        listingId,
        winningContractId,
        status: ListingStatus.LOCKED,
      },
      data: {
        status: ListingStatus.SOLD,
        updatedAt: new Date(),
      },
    });

    return result.count > 0;
  }

  async markSoldByContractId(winningContractId: string): Promise<boolean> {
    const result = await this.prisma.listing.updateMany({
      where: {
        winningContractId,
        status: ListingStatus.LOCKED,
      },
      data: {
        status: ListingStatus.SOLD,
        updatedAt: new Date(),
      },
    });

    return result.count > 0;
  }

  async getByContractId(winningContractId: string): Promise<Listing | null> {
    const row = await this.prisma.listing.findFirst({
      where: { winningContractId },
    });
    return row ? this.toDomain(row) : null;
  }

  // ─── Mapping ──────────────────────────────────────────

  private toDomain(row: PrismaListing): Listing {
    return {
      listingId:                row.listingId,
      farmerId:                 row.farmerId,
      plotId:                   row.plotId,
      cropSeasonId:             row.cropSeasonId,
      seedType:                 row.seedType,
      estimatedYield:           this.decimalToNumber(row.estimatedYield),
      area:                     this.decimalToNumber(row.area),
      latitude:                 this.decimalToNumber(row.latitude),
      longitude:                this.decimalToNumber(row.longitude),
      expectedPrice:            formatMoney(row.expectedPrice),
      description:              row.description ?? null,
      images:                   Array.isArray(row.images) ? row.images : [],
      status:                   row.status as ListingStatus,
      winningContractId:        row.winningContractId,
      winningPaymentTrackingId: row.winningPaymentTrackingId,
      createdAt:                row.createdAt,
      updatedAt:                row.updatedAt,
    };
  }

  private decimalToNumber(val: Prisma.Decimal): number {
    return val.toNumber();
  }
}
