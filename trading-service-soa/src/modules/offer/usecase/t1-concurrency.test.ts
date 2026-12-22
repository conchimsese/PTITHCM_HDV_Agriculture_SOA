import { describe, it } from "node:test";
import assert from "node:assert";
import { v7 as uuidv7 } from "uuid";
import { AppError } from "@share/app-error";
import { EVENT_OFFER_ACCEPTED } from "@share/event";
import { PagingDTO } from "@share/model/paging";
import {
  IOutboxRepository,
  InsertOutboxDTO,
  OutboxEventRecord,
} from "@share/outbox/interface";
import { IListingRepository } from "@modules/listing/interface";
import {
  DepositCommitResult,
  Listing,
  ListingCondDTO,
  ListingStatus,
} from "@modules/listing/model";
import { DeleteListingCmdHandler } from "@modules/listing/usecase/delete-listing";
import { UpdateListingCmdHandler } from "@modules/listing/usecase/update-listing";
import { IOfferRepository } from "../interface";
import { Offer, OfferCondDTO, OfferStatus } from "../model";
import { AcceptOfferCmdHandler } from "./accept-offer";
import { CreateOfferCmdHandler } from "./create-offer";

interface DbState {
  listings: Map<string, Listing>;
  offers: Map<string, Offer>;
  outbox: OutboxEventRecord[];
}

/**
 * Simulates PostgreSQL row-level locking (SELECT ... FOR UPDATE) on `listings`
 * plus atomic transaction commit/rollback against an in-memory DbState.
 */
class TransactionalCoordinator {
  private readonly locks = new Map<string, Promise<void>>();
  public onAfterListingLock?: (txId: string, listingId: string) => Promise<void>;

  async runTransaction<T>(
    state: DbState,
    work: (tx: {
      txId: string;
      acquireListingLock: (listingId: string) => Promise<void>;
      snapshot: DbState;
    }) => Promise<T>,
  ): Promise<T> {
    const txId = uuidv7();
    const heldLocks: Array<() => void> = [];

    const working: DbState = {
      listings: new Map(
        Array.from(state.listings.entries()).map(([k, v]) => [k, { ...v }]),
      ),
      offers: new Map(
        Array.from(state.offers.entries()).map(([k, v]) => [k, { ...v }]),
      ),
      outbox: [...state.outbox],
    };

    const acquireListingLock = async (listingId: string): Promise<void> => {
      while (this.locks.has(listingId)) {
        await this.locks.get(listingId);
      }
      let release!: () => void;
      const lockPromise = new Promise<void>((resolve) => {
        release = resolve;
      });
      this.locks.set(listingId, lockPromise);
      heldLocks.push(() => {
        this.locks.delete(listingId);
        release();
      });

      // Refresh row view after acquiring lock to mirror READ COMMITTED after FOR UPDATE
      const committed = state.listings.get(listingId);
      if (committed) {
        working.listings.set(listingId, { ...committed });
      } else {
        working.listings.delete(listingId);
      }
      for (const [offerId, offer] of state.offers.entries()) {
        if (offer.listingId === listingId) {
          working.offers.set(offerId, { ...offer });
        }
      }

      if (this.onAfterListingLock) {
        await this.onAfterListingLock(txId, listingId);
      }
    };

    try {
      const result = await work({ txId, acquireListingLock, snapshot: working });

      // Atomic commit of touched state back into committed DbState
      for (const [id, listing] of working.listings.entries()) {
        state.listings.set(id, { ...listing });
      }
      for (const [id, offer] of working.offers.entries()) {
        state.offers.set(id, { ...offer });
      }
      if (working.outbox.length > state.outbox.length) {
        state.outbox.push(...working.outbox.slice(state.outbox.length));
      }
      return result;
    } finally {
      for (const release of heldLocks.reverse()) {
        release();
      }
    }
  }
}

class LockingListingRepository implements IListingRepository {
  constructor(
    private readonly state: DbState,
    private readonly coord: TransactionalCoordinator,
  ) {}

  async runTransaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
    return await this.coord.runTransaction(this.state, work);
  }

  async insert(listing: Listing): Promise<void> {
    this.state.listings.set(listing.listingId, { ...listing });
  }

  async getById(listingId: string, tx?: any): Promise<Listing | null> {
    const db: DbState = tx?.snapshot ?? this.state;
    const found = db.listings.get(listingId);
    return found ? { ...found } : null;
  }

  async getByIdForUpdate(listingId: string, tx?: any): Promise<Listing | null> {
    if (tx?.acquireListingLock) {
      await tx.acquireListingLock(listingId);
    }
    return this.getById(listingId, tx);
  }

  async findActiveByPlotAndSeason(
    plotId: string,
    cropSeasonId: string,
  ): Promise<Listing | null> {
    for (const listing of this.state.listings.values()) {
      if (
        listing.plotId === plotId &&
        listing.cropSeasonId === cropSeasonId &&
        listing.status !== ListingStatus.CANCELLED
      ) {
        return { ...listing };
      }
    }
    return null;
  }

  async hasAcceptedOffer(listingId: string, tx?: any): Promise<boolean> {
    const db: DbState = tx?.snapshot ?? this.state;
    for (const offer of db.offers.values()) {
      if (
        offer.listingId === listingId &&
        offer.status === OfferStatus.ACCEPTED
      ) {
        return true;
      }
    }
    return false;
  }

  async update(
    listingId: string,
    data: {
      expectedPrice?: string;
      description?: string | null;
      images?: string[];
    },
    tx?: any,
  ): Promise<Listing> {
    const db: DbState = tx?.snapshot ?? this.state;
    const existing = db.listings.get(listingId);
    if (!existing || existing.status !== ListingStatus.OPEN) {
      throw AppError.from(new Error("Not editable"), 409).withCode(
        "LISTING_NOT_EDITABLE",
      );
    }
    const updated: Listing = {
      ...existing,
      ...(data.expectedPrice !== undefined
        ? { expectedPrice: data.expectedPrice }
        : {}),
      ...(data.description !== undefined
        ? { description: data.description }
        : {}),
      ...(data.images !== undefined ? { images: data.images } : {}),
      updatedAt: new Date(),
    };
    db.listings.set(listingId, updated);
    return { ...updated };
  }

  async softDelete(listingId: string, tx?: any): Promise<boolean> {
    const db: DbState = tx?.snapshot ?? this.state;
    const existing = db.listings.get(listingId);
    if (!existing || existing.status !== ListingStatus.OPEN) {
      return false;
    }
    db.listings.set(listingId, {
      ...existing,
      status: ListingStatus.CANCELLED,
      updatedAt: new Date(),
    });
    for (const [id, offer] of db.offers.entries()) {
      if (
        offer.listingId === listingId &&
        offer.status === OfferStatus.PENDING
      ) {
        db.offers.set(id, {
          ...offer,
          status: OfferStatus.CANCELLED,
          updatedAt: new Date(),
        });
      }
    }
    return true;
  }

  async list(
    _cond: ListingCondDTO,
    _paging: PagingDTO,
  ): Promise<{ items: Listing[]; total: number }> {
    const items = Array.from(this.state.listings.values());
    return { items, total: items.length };
  }

  async tryCommitDeposit(
    _offerId: string,
    _contractId: string,
    _paymentTrackingId: string,
    _depositAmount: string,
  ): Promise<DepositCommitResult | "already_committed"> {
    return "already_committed";
  }

  async getCommitResult(_listingId: string): Promise<DepositCommitResult | null> {
    return null;
  }

  async markSold(): Promise<boolean> {
    return false;
  }
}

class LockingOfferRepository implements IOfferRepository {
  constructor(
    private readonly state: DbState,
    private readonly coord: TransactionalCoordinator,
  ) {}

  async runTransaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
    return await this.coord.runTransaction(this.state, work);
  }

  async insert(offer: Offer, tx?: any): Promise<void> {
    const db: DbState = tx?.snapshot ?? this.state;
    db.offers.set(offer.offerId, { ...offer });
  }

  async getById(offerId: string, tx?: any): Promise<Offer | null> {
    const db: DbState = tx?.snapshot ?? this.state;
    const found = db.offers.get(offerId);
    return found ? { ...found } : null;
  }

  async updateStatus(
    offerId: string,
    status: OfferStatus,
    tx?: any,
  ): Promise<boolean> {
    const db: DbState = tx?.snapshot ?? this.state;
    const existing = db.offers.get(offerId);
    if (!existing) return false;
    db.offers.set(offerId, { ...existing, status, updatedAt: new Date() });
    return true;
  }

  async updateStatusIfPending(
    offerId: string,
    status: OfferStatus,
    tx?: any,
  ): Promise<boolean> {
    const db: DbState = tx?.snapshot ?? this.state;
    const existing = db.offers.get(offerId);
    if (!existing || existing.status !== OfferStatus.PENDING) return false;
    db.offers.set(offerId, { ...existing, status, updatedAt: new Date() });
    return true;
  }

  async updateDepositAmount(
    offerId: string,
    depositAmount: string,
    tx?: any,
  ): Promise<boolean> {
    const db: DbState = tx?.snapshot ?? this.state;
    const existing = db.offers.get(offerId);
    if (!existing) return false;
    db.offers.set(offerId, { ...existing, depositAmount, updatedAt: new Date() });
    return true;
  }

  async list(
    cond: OfferCondDTO,
    paging: PagingDTO,
    tx?: any,
  ): Promise<{ items: Offer[]; total: number }> {
    const db: DbState = tx?.snapshot ?? this.state;
    let items = Array.from(db.offers.values());
    if (cond.listingId) items = items.filter((o) => o.listingId === cond.listingId);
    if (cond.traderId) items = items.filter((o) => o.traderId === cond.traderId);
    if (cond.farmerId) items = items.filter((o) => o.farmerId === cond.farmerId);
    if (cond.status) items = items.filter((o) => o.status === cond.status);
    return {
      items: items.slice(paging.page * paging.size, (paging.page + 1) * paging.size),
      total: items.length,
    };
  }
}

class LockingOutboxRepository implements IOutboxRepository {
  constructor(private readonly state: DbState) {}

  async insert(record: InsertOutboxDTO, tx?: any): Promise<void> {
    const db: DbState = tx?.snapshot ?? this.state;
    db.outbox.push({
      eventId: record.eventId,
      eventType: record.eventType,
      topic: record.topic,
      partitionKey: record.partitionKey,
      payload: record.payload,
      publishedAt: null,
      createdAt: new Date(),
    });
  }

  async getUnpublished(): Promise<OutboxEventRecord[]> {
    return this.state.outbox.filter((e) => e.publishedAt === null);
  }

  async markPublished(eventIds: string[]): Promise<void> {
    for (const e of this.state.outbox) {
      if (eventIds.includes(e.eventId)) e.publishedAt = new Date();
    }
  }
}

function createFixture() {
  const farmerId = uuidv7();
  const traderId = uuidv7();
  const listingId = uuidv7();
  const offerId = uuidv7();
  const now = new Date();

  const state: DbState = {
    listings: new Map([
      [
        listingId,
        {
          listingId,
          farmerId,
          plotId: uuidv7(),
          cropSeasonId: uuidv7(),
          seedType: "ST25 Rice",
          estimatedYield: 10,
          area: 2,
          latitude: 10.04,
          longitude: 105.75,
          expectedPrice: "5000000.00",
          description: "Initial description",
          images: [],
          status: ListingStatus.OPEN,
          winningContractId: null,
          winningPaymentTrackingId: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
    ]),
    offers: new Map([
      [
        offerId,
        {
          offerId,
          listingId,
          farmerId,
          traderId,
          offeredPrice: "4800000.00",
          depositAmount: "0.00",
          status: OfferStatus.PENDING,
          createdAt: now,
          updatedAt: now,
        },
      ],
    ]),
    outbox: [],
  };

  const coord = new TransactionalCoordinator();
  const listingRepo = new LockingListingRepository(state, coord);
  const offerRepo = new LockingOfferRepository(state, coord);
  const outboxRepo = new LockingOutboxRepository(state);

  return {
    farmerId,
    traderId,
    listingId,
    offerId,
    state,
    coord,
    deleteHandler: new DeleteListingCmdHandler(listingRepo),
    updateHandler: new UpdateListingCmdHandler(listingRepo),
    acceptHandler: new AcceptOfferCmdHandler(offerRepo, listingRepo, outboxRepo),
    createOfferHandler: new CreateOfferCmdHandler(offerRepo, listingRepo, outboxRepo),
  };
}

describe("T1 Concurrency: listing lock ordering & conflict invariants", () => {
  it("cancel wins -> accept is rejected with 409 and emits 0 OFFER_ACCEPTED events", async () => {
    const f = createFixture();
    let releaseFirst!: () => void;
    let firstLocked!: () => void;
    const firstLockedPromise = new Promise<void>((r) => (firstLocked = r));
    let calls = 0;

    f.coord.onAfterListingLock = async () => {
      calls += 1;
      if (calls === 1) {
        firstLocked();
        await new Promise<void>((r) => (releaseFirst = r));
      }
    };

    const deletePromise = f.deleteHandler.execute({
      listingId: f.listingId,
      farmerId: f.farmerId,
    });
    await firstLockedPromise;

    const acceptPromise = f.acceptHandler.execute({
      farmerId: f.farmerId,
      offerId: f.offerId,
    });

    releaseFirst();

    await deletePromise;
    await assert.rejects(
      () => acceptPromise,
      (err: any) =>
        err instanceof AppError &&
        err.getStatusCode() === 409 &&
        err.getCode() === "LISTING_NOT_OPEN",
    );

    assert.strictEqual(
      f.state.listings.get(f.listingId)?.status,
      ListingStatus.CANCELLED,
    );
    assert.strictEqual(
      f.state.offers.get(f.offerId)?.status,
      OfferStatus.CANCELLED,
    );
    assert.strictEqual(
      f.state.outbox.filter((e) => e.eventType === EVENT_OFFER_ACCEPTED).length,
      0,
    );
  });

  it("accept wins -> cancel is rejected with 409 LISTING_HAS_ACCEPTED_OFFER and keeps 1 event", async () => {
    const f = createFixture();
    let releaseFirst!: () => void;
    let firstLocked!: () => void;
    const firstLockedPromise = new Promise<void>((r) => (firstLocked = r));
    let calls = 0;

    f.coord.onAfterListingLock = async () => {
      calls += 1;
      if (calls === 1) {
        firstLocked();
        await new Promise<void>((r) => (releaseFirst = r));
      }
    };

    const acceptPromise = f.acceptHandler.execute({
      farmerId: f.farmerId,
      offerId: f.offerId,
    });
    await firstLockedPromise;

    const deletePromise = f.deleteHandler.execute({
      listingId: f.listingId,
      farmerId: f.farmerId,
    });

    releaseFirst();

    const accepted = await acceptPromise;
    assert.strictEqual(accepted.status, OfferStatus.ACCEPTED);

    await assert.rejects(
      () => deletePromise,
      (err: any) =>
        err instanceof AppError &&
        err.getStatusCode() === 409 &&
        err.getCode() === "LISTING_HAS_ACCEPTED_OFFER",
    );

    assert.strictEqual(
      f.state.listings.get(f.listingId)?.status,
      ListingStatus.OPEN,
    );
    assert.strictEqual(
      f.state.offers.get(f.offerId)?.status,
      OfferStatus.ACCEPTED,
    );
    assert.strictEqual(
      f.state.outbox.filter((e) => e.eventType === EVENT_OFFER_ACCEPTED).length,
      1,
    );
  });

  it("accept wins -> concurrent update is rejected with 409 LISTING_HAS_ACCEPTED_OFFER", async () => {
    const f = createFixture();
    let releaseFirst!: () => void;
    let firstLocked!: () => void;
    const firstLockedPromise = new Promise<void>((r) => (firstLocked = r));
    let calls = 0;

    f.coord.onAfterListingLock = async () => {
      calls += 1;
      if (calls === 1) {
        firstLocked();
        await new Promise<void>((r) => (releaseFirst = r));
      }
    };

    const acceptPromise = f.acceptHandler.execute({
      farmerId: f.farmerId,
      offerId: f.offerId,
    });
    await firstLockedPromise;

    const updatePromise = f.updateHandler.execute({
      listingId: f.listingId,
      farmerId: f.farmerId,
      dto: { expectedPrice: "9999999" },
    });

    releaseFirst();
    await acceptPromise;

    await assert.rejects(
      () => updatePromise,
      (err: any) =>
        err instanceof AppError &&
        err.getStatusCode() === 409 &&
        err.getCode() === "LISTING_HAS_ACCEPTED_OFFER",
    );

    assert.strictEqual(
      f.state.listings.get(f.listingId)?.expectedPrice,
      "5000000.00",
    );
  });

  it("cancel wins -> concurrent createOffer is rejected with 409 LISTING_NOT_OPEN", async () => {
    const f = createFixture();
    let releaseFirst!: () => void;
    let firstLocked!: () => void;
    const firstLockedPromise = new Promise<void>((r) => (firstLocked = r));
    let calls = 0;

    f.coord.onAfterListingLock = async () => {
      calls += 1;
      if (calls === 1) {
        firstLocked();
        await new Promise<void>((r) => (releaseFirst = r));
      }
    };

    const deletePromise = f.deleteHandler.execute({
      listingId: f.listingId,
      farmerId: f.farmerId,
    });
    await firstLockedPromise;

    const createPromise = f.createOfferHandler.execute({
      traderId: uuidv7(),
      dto: { listingId: f.listingId, offeredPrice: "4900000" },
    });

    releaseFirst();
    await deletePromise;

    await assert.rejects(
      () => createPromise,
      (err: any) =>
        err instanceof AppError &&
        err.getStatusCode() === 409 &&
        err.getCode() === "LISTING_NOT_OPEN",
    );

    assert.strictEqual(f.state.offers.size, 1);
    assert.strictEqual(
      f.state.offers.get(f.offerId)?.status,
      OfferStatus.CANCELLED,
    );
  });

  it("never leaves (CANCELLED, ACCEPTED) across parallel races", async () => {
    for (let i = 0; i < 20; i++) {
      const f = createFixture();
      const [delRes, accRes] = await Promise.allSettled([
        f.deleteHandler.execute({
          listingId: f.listingId,
          farmerId: f.farmerId,
        }),
        f.acceptHandler.execute({
          farmerId: f.farmerId,
          offerId: f.offerId,
        }),
      ]);

      const listingStatus = f.state.listings.get(f.listingId)?.status;
      const offerStatus = f.state.offers.get(f.offerId)?.status;
      const acceptedEvents = f.state.outbox.filter(
        (e) => e.eventType === EVENT_OFFER_ACCEPTED,
      ).length;

      assert.notStrictEqual(
        `${listingStatus}:${offerStatus}`,
        `${ListingStatus.CANCELLED}:${OfferStatus.ACCEPTED}`,
      );
      if (delRes.status === "fulfilled") {
        assert.strictEqual(accRes.status, "rejected");
        assert.strictEqual(acceptedEvents, 0);
      } else {
        assert.strictEqual(accRes.status, "fulfilled");
        assert.strictEqual(acceptedEvents, 1);
      }
    }
  });
});
