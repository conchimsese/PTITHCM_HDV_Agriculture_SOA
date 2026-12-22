import {
  PrismaClient,
  Offer as PrismaOffer,
  OfferStatus as PrismaOfferStatus,
} from "@prisma/client";
import { PagingDTO } from "@share/model/paging";
import { formatMoney } from "@share/util";
import { IOfferRepository } from "@modules/offer/interface";
import {
  Offer,
  OfferCondDTO,
  OfferStatus,
} from "@modules/offer/model";

/**
 * Prisma-based Offer repository.
 * Implements IOfferRepository port.
 */
export class PrismaOfferRepository implements IOfferRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async insert(offer: Offer, tx?: any): Promise<void> {
    const db = tx ?? this.prisma;
    await db.offer.create({
      data: {
        offerId: offer.offerId,
        listingId: offer.listingId,
        farmerId: offer.farmerId,
        traderId: offer.traderId,
        offeredPrice: offer.offeredPrice ?? "0.00",
        depositAmount: offer.depositAmount,
        status: offer.status as PrismaOfferStatus,
      },
    });
  }

  async getById(offerId: string, tx?: any): Promise<Offer | null> {
    const db = tx ?? this.prisma;
    const row = await db.offer.findUnique({
      where: { offerId },
    });

    if (!row) return null;
    return this.toDomain(row);
  }

  async updateStatus(
    offerId: string,
    status: OfferStatus,
    tx?: any,
  ): Promise<boolean> {
    const db = tx ?? this.prisma;
    const result = await db.offer.updateMany({
      where: { offerId },
      data: {
        status: status as PrismaOfferStatus,
        updatedAt: new Date(),
      },
    });

    return result.count > 0;
  }

  async updateStatusIfPending(
    offerId: string,
    status: OfferStatus,
    tx?: any,
  ): Promise<boolean> {
    const db = tx ?? this.prisma;
    const result = await db.offer.updateMany({
      where: {
        offerId,
        status: 'PENDING',
      },
      data: {
        status: status as PrismaOfferStatus,
        updatedAt: new Date(),
      },
    });

    return result.count === 1;
  }

  async updateDepositAmount(
    offerId: string,
    depositAmount: string,
    tx?: any,
  ): Promise<boolean> {
    const db = tx ?? this.prisma;
    const result = await db.offer.updateMany({
      where: { offerId },
      data: {
        depositAmount,
        updatedAt: new Date(),
      },
    });

    return result.count > 0;
  }

  async runTransaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
    return await this.prisma.$transaction(work);
  }

  async list(
    cond: OfferCondDTO,
    paging: PagingDTO,
    tx?: any,
  ): Promise<{ items: Offer[]; total: number }> {
    const db = tx ?? this.prisma;
    const where: any = {};

    if (cond.listingId) where.listingId = cond.listingId;
    if (cond.farmerId) where.farmerId = cond.farmerId;
    if (cond.traderId) where.traderId = cond.traderId;
    if (cond.status) where.status = cond.status as PrismaOfferStatus;

    const [rows, total] = await Promise.all([
      db.offer.findMany({
        where,
        skip: paging.page * paging.size,
        take: paging.size,
        orderBy: [
          { createdAt: "desc" },
          { offerId: "desc" },
        ],
      }),
      db.offer.count({ where }),
    ]);

    return {
      items: rows.map((r: PrismaOffer) => this.toDomain(r)),
      total,
    };
  }

  // ─── Mapping ──────────────────────────────────────────

  private toDomain(row: PrismaOffer): Offer {
    return {
      offerId: row.offerId,
      listingId: row.listingId,
      farmerId: row.farmerId,
      traderId: row.traderId,
      offeredPrice: formatMoney(row.offeredPrice),
      depositAmount: formatMoney(row.depositAmount),
      status: row.status as OfferStatus,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}

