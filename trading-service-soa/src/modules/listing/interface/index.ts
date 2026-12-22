import { PagingDTO, PagingResponse } from "@share/model/paging";
import {
  CreateListingDTO,
  DepositCommitResult,
  FarmingSnapshotDTO,
  Listing,
  ListingCondDTO,
  ListingResponseDTO,
  UpdateListingDTO,
} from "../model";

// ─── Repository Port ────────────────────────────────────

export interface IListingRepository {
  insert(listing: Listing): Promise<void>;
  getById(listingId: string, tx?: any): Promise<Listing | null>;
  getByIdForUpdate?(listingId: string, tx?: any): Promise<Listing | null>;
  findActiveByPlotAndSeason(plotId: string, cropSeasonId: string): Promise<Listing | null>;
  hasAcceptedOffer(listingId: string, tx?: any): Promise<boolean>;
  update(
    listingId: string,
    data: { expectedPrice?: string; description?: string | null; images?: string[] },
    tx?: any,
  ): Promise<Listing>;
  softDelete(listingId: string, tx?: any): Promise<boolean | void>;
  runTransaction?<T>(work: (tx: any) => Promise<T>): Promise<T>;
  list(cond: ListingCondDTO, paging: PagingDTO): Promise<{ items: Listing[]; total: number }>;

  /**
   * Atomically lock a Listing for exclusive deposit-commit.
   * Uses SELECT FOR UPDATE on the listings row.
   * Returns DepositCommitResult if this key wins.
   * Returns 'already_committed' if a DIFFERENT key already won.
   * Returns the existing result if the SAME key already committed (idempotent).
   */
  tryCommitDeposit(
    offerId: string,
    contractId: string,
    paymentTrackingId: string,
    depositAmount: string,
  ): Promise<DepositCommitResult | 'already_committed'>;

  /** Recovery: read existing commit result. */
  getCommitResult(listingId: string, offerId?: string): Promise<DepositCommitResult | null>;

  /** Kafka consumer: set listing SOLD if winningContractId matches. */
  markSold(listingId: string, winningContractId: string): Promise<boolean>;
  markSoldByContractId?(winningContractId: string): Promise<boolean>;
  getByContractId?(winningContractId: string): Promise<Listing | null>;
}

// ─── Farming RPC Port ───────────────────────────────────

export interface IFarmingRpc {
  getPlotSummary(plotId: string, cropSeasonId: string): Promise<FarmingSnapshotDTO>;
}

// ─── CQRS Command & Query Shapes (from sample/brand) ────

export interface CreateListingCommand {
  farmerId: string;
  dto: CreateListingDTO;
}

export interface UpdateListingCommand {
  listingId: string;
  farmerId: string;
  dto: UpdateListingDTO;
}

export interface DeleteListingCommand {
  listingId: string;
  farmerId: string;
}

export interface GetListingDetailQuery {
  listingId: string;
}

export interface ListListingQuery {
  cond: ListingCondDTO;
  paging: PagingDTO;
}

// ─── Use-Case Port ──────────────────────────────────────

export interface IListingUseCase {
  /** Farmer creates a new listing from Farming snapshot. */
  createListing(farmerId: string, dto: CreateListingDTO): Promise<ListingResponseDTO>;

  /** Farmer updates an OPEN listing they own. */
  updateListing(listingId: string, farmerId: string, dto: UpdateListingDTO): Promise<ListingResponseDTO>;

  /** Farmer soft-deletes (cancels) an OPEN listing they own. */
  deleteListing(listingId: string, farmerId: string): Promise<void>;

  /** Get a single listing by ID. */
  getListing(listingId: string): Promise<ListingResponseDTO>;

  /** List listings with filter/paging (GPS feed for Traders). */
  listListings(cond: ListingCondDTO, paging: PagingDTO): Promise<PagingResponse<ListingResponseDTO>>;

  /** Deposit commit (idempotency logic). */
  depositCommit(
    offerId: string,
    contractId: string,
    paymentTrackingId: string,
    depositAmount: string,
  ): Promise<DepositCommitResult>;

  /** Recovery: read existing commit result. */
  getCommitResult(listingId: string, offerId?: string): Promise<DepositCommitResult | null>;
}
