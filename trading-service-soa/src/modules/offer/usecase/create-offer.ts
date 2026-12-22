import { AppError } from "@share/app-error";
import { ICommandHandler } from "@share/interface";
import { formatMoney } from "@share/util";
import {
  createOfferCreatedEnvelope,
  TOPIC_TRADING_OFFER,
} from "@share/event";
import { IOutboxRepository } from "@share/outbox/interface";
import { v7 } from "uuid";
import { IListingRepository } from "@modules/listing/interface";
import { ListingStatus } from "@modules/listing/model";
import { ErrListingNotFound } from "@modules/listing/model/error";
import {
  CreateOfferCommand,
  IOfferRepository,
} from "../interface";
import {
  CreateOfferDTOSchema,
  Offer,
  OfferResponseDTO,
  OfferStatus,
  toOfferResponseDTO,
} from "../model";
import {
  ErrCannotOfferOwnListing,
  ErrListingNotOpen,
  ErrPendingOfferExists,
} from "../model/error";

/**
 * Create offer command handler.
 * Follows sample/brand CQRS pattern: implements ICommandHandler<CreateOfferCommand, OfferResponseDTO>.
 *
 * Rules:
 * - Only TRADER can make an offer.
 * - Trader ID is derived from JWT sub.
 * - Associated listing must exist and be in OPEN status.
 * - Farmer cannot make an offer on their own listing.
 * - Starts with status: PENDING, depositAmount: "0.00".
 * - Atomically inserts OFFER_CREATED event into outbox_events table.
 */
export class CreateOfferCmdHandler
  implements ICommandHandler<CreateOfferCommand, OfferResponseDTO>
{
  constructor(
    private readonly offerRepository: IOfferRepository,
    private readonly listingRepository: IListingRepository,
    private readonly outboxRepository?: IOutboxRepository,
  ) {}

  async execute(command: CreateOfferCommand): Promise<OfferResponseDTO> {
    const { traderId, dto } = command;

    // 1. Validate input
    const validatedDto = CreateOfferDTOSchema.parse(dto);

    // 2. Lock listing row and atomically validate, persist offer, and emit outbox event
    return await this.offerRepository.runTransaction(async (tx) => {
      const listing = this.listingRepository.getByIdForUpdate
        ? await this.listingRepository.getByIdForUpdate(
            validatedDto.listingId,
            tx,
          )
        : await this.listingRepository.getById(validatedDto.listingId, tx);
      if (!listing) {
        throw AppError.from(ErrListingNotFound, 404).withCode("NOT_FOUND");
      }

      // Verify listing is OPEN
      if (listing.status !== ListingStatus.OPEN) {
        throw AppError.from(ErrListingNotOpen, 409).withCode(
          "LISTING_NOT_OPEN",
        );
      }

      // Verify trader is not the listing owner
      if (listing.farmerId === traderId) {
        throw AppError.from(ErrCannotOfferOwnListing, 400).withCode(
          "VALIDATION_ERROR",
        );
      }

      // Prevent duplicate PENDING offer by the same trader on the same listing
      const existingPending = await this.offerRepository.list(
        {
          listingId: listing.listingId,
          traderId,
          status: OfferStatus.PENDING,
        },
        { page: 0, size: 1 },
        tx,
      );
      if (existingPending.total > 0) {
        throw AppError.from(ErrPendingOfferExists, 409).withCode(
          "PENDING_OFFER_EXISTS",
        );
      }

      // Build Offer entity
      const now = new Date();
      const offeredPrice = formatMoney(
        validatedDto.offeredPrice ?? listing.expectedPrice,
      );
      const offer: Offer = {
        offerId: v7(),
        listingId: listing.listingId,
        farmerId: listing.farmerId,
        traderId,
        offeredPrice,
        depositAmount: "0.00",
        status: OfferStatus.PENDING,
        createdAt: now,
        updatedAt: now,
      };

      await this.offerRepository.insert(offer, tx);

      // Atomically persist OFFER_CREATED event envelope (BA-SOA §8 & §10)
      if (this.outboxRepository) {
        const envelope = createOfferCreatedEnvelope(offer);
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

      return toOfferResponseDTO(offer);
    });
  }
}

