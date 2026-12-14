import { z } from "zod";
import { AppError, ErrInvalidRequest } from "@share/app-error";
import { IQueryHandler } from "@share/interface";
import { IListingRepository } from "@modules/listing/interface";
import { ListingStatus } from "@modules/listing/model";
import { ErrListingNotFound } from "@modules/listing/model/error";
import { GetInternalOfferQuery, IOfferRepository } from "../interface";
import { InternalOfferStateDTO } from "../model";
import { ErrOfferNotFound } from "../model/error";

const OfferIdSchema = z.string().uuid({ message: "offerId must be a valid UUID" });

/**
 * Internal query handler returning offer + listing availability state
 * for Payment Service contract creation verification.
 */
export class GetInternalOfferQueryHandler
  implements IQueryHandler<GetInternalOfferQuery, InternalOfferStateDTO>
{
  constructor(
    private readonly offerRepository: IOfferRepository,
    private readonly listingRepository: IListingRepository,
  ) {}

  async query(query: GetInternalOfferQuery): Promise<InternalOfferStateDTO> {
    const parsed = OfferIdSchema.safeParse(query.offerId);
    if (!parsed.success) {
      throw AppError.from(ErrInvalidRequest, 400)
        .withCode("VALIDATION_ERROR")
        .withLog("offerId must be a valid UUID");
    }

    const offer = await this.offerRepository.getById(parsed.data);
    if (!offer) {
      throw AppError.from(ErrOfferNotFound, 404).withCode("OFFER_NOT_FOUND");
    }

    const listing = await this.listingRepository.getById(offer.listingId);
    if (!listing) {
      throw AppError.from(ErrListingNotFound, 404).withCode("LISTING_NOT_FOUND");
    }

    const depositCommitted =
      listing.status !== ListingStatus.OPEN ||
      listing.winningContractId !== null ||
      listing.winningPaymentTrackingId !== null;

    return {
      offerId: offer.offerId,
      listingId: offer.listingId,
      farmerId: offer.farmerId,
      traderId: offer.traderId,
      status: offer.status,
      listingStatus: listing.status,
      depositCommitted,
    };
  }
}
