import { AppError } from "@share/app-error";
import { ICommandHandler } from "@share/interface";
import {
  createOfferAcceptedEnvelope,
  TOPIC_TRADING_OFFER,
} from "@share/event";
import { IOutboxRepository } from "@share/outbox/interface";
import { IListingRepository } from "@modules/listing/interface";
import { ListingStatus } from "@modules/listing/model";
import {
  AcceptOfferCommand,
  IOfferRepository,
} from "../interface";
import {
  Offer,
  OfferResponseDTO,
  OfferStatus,
  toOfferResponseDTO,
} from "../model";
import { ErrListingNotFound } from "@modules/listing/model/error";
import {
  ErrListingNotOpen,
  ErrNotListingOwner,
  ErrOfferNotFound,
  ErrOfferNotPending,
} from "../model/error";

/**
 * Accept offer command handler.
 * Follows sample/brand CQRS pattern: implements ICommandHandler<AcceptOfferCommand, OfferResponseDTO>.
 *
 * Rules:
 * - Only the FARMER who owns the listing can accept an offer.
 * - Locks the associated listing row FIRST inside the transaction (same lock order as
 *   UpdateListing, DeleteListing, and DepositCommit) to prevent races and deadlocks.
 * - Re-reads and validates offer + listing state inside the transaction.
 * - If already ACCEPTED, returns idempotent result without emitting a new event.
 * - Conditionally transitions PENDING -> ACCEPTED and emits OFFER_ACCEPTED atomically.
 */
export class AcceptOfferCmdHandler
  implements ICommandHandler<AcceptOfferCommand, OfferResponseDTO>
{
  constructor(
    private readonly offerRepository: IOfferRepository,
    private readonly listingRepository: IListingRepository,
    private readonly outboxRepository?: IOutboxRepository,
  ) {}

  async execute(command: AcceptOfferCommand): Promise<OfferResponseDTO> {
    const { farmerId, offerId } = command;

    // 1. Initial lookup to locate listingId and fail fast on missing/unauthorized offer
    const initialOffer = await this.offerRepository.getById(offerId);
    if (!initialOffer) {
      throw AppError.from(ErrOfferNotFound, 404).withCode("NOT_FOUND");
    }
    if (initialOffer.farmerId !== farmerId) {
      throw AppError.from(ErrNotListingOwner, 403).withCode("FORBIDDEN");
    }

    // 2. Run critical section in a single transaction locking listing row FIRST
    return await this.offerRepository.runTransaction(async (tx) => {
      const listing = this.listingRepository.getByIdForUpdate
        ? await this.listingRepository.getByIdForUpdate(
            initialOffer.listingId,
            tx,
          )
        : await this.listingRepository.getById(initialOffer.listingId, tx);

      const offer = await this.offerRepository.getById(offerId, tx);
      if (!offer) {
        throw AppError.from(ErrOfferNotFound, 404).withCode("NOT_FOUND");
      }
      if (offer.farmerId !== farmerId) {
        throw AppError.from(ErrNotListingOwner, 403).withCode("FORBIDDEN");
      }

      // Idempotency: already accepted (does not re-emit event)
      if (offer.status === OfferStatus.ACCEPTED) {
        return toOfferResponseDTO(offer);
      }

      // Verify locked listing still exists and is OPEN (rejects CANCELLED, LOCKED, SOLD)
      // Check before offer.status !== PENDING so a concurrent cancel returns 409 LISTING_NOT_OPEN
      if (!listing) {
        throw AppError.from(ErrListingNotFound, 404).withCode(
          "LISTING_NOT_FOUND",
        );
      }
      if (listing.status === ListingStatus.SOLD) {
        throw AppError.from(ErrListingNotOpen, 409).withCode(
          "LISTING_ALREADY_SOLD",
        );
      }
      if (listing.status !== ListingStatus.OPEN) {
        throw AppError.from(ErrListingNotOpen, 409).withCode(
          "LISTING_NOT_OPEN",
        );
      }

      // Must be PENDING
      if (offer.status !== OfferStatus.PENDING) {
        throw AppError.from(ErrOfferNotPending, 400).withCode(
          "INVALID_STATE_TRANSITION",
        );
      }

      // Conditionally transition PENDING -> ACCEPTED and verify row count
      const updated = this.offerRepository.updateStatusIfPending
        ? await this.offerRepository.updateStatusIfPending(
            offerId,
            OfferStatus.ACCEPTED,
            tx,
          )
        : await this.offerRepository.updateStatus(
            offerId,
            OfferStatus.ACCEPTED,
            tx,
          );

      if (!updated) {
        throw AppError.from(ErrOfferNotPending, 409).withCode(
          "OFFER_STATE_CONFLICT",
        );
      }

      const updatedAt = new Date();
      const updatedOffer: Offer = {
        ...offer,
        status: OfferStatus.ACCEPTED,
        updatedAt,
      };

      // Atomically insert OFFER_ACCEPTED event into outbox_events only after valid update
      if (this.outboxRepository) {
        const envelope = createOfferAcceptedEnvelope(updatedOffer);
        await this.outboxRepository.insert(
          {
            eventId: envelope.eventId,
            eventType: envelope.eventType,
            topic: TOPIC_TRADING_OFFER,
            partitionKey: offer.offerId,
            payload: envelope,
          },
          tx,
        );
      }

      return toOfferResponseDTO(updatedOffer);
    });
  }
}

