import { AppError } from "@share/app-error";
import { IListingRepository } from "../interface";
import { Listing, ListingStatus } from "../model";
import {
  ErrListingHasAcceptedOffer,
  ErrListingNotEditable,
  ErrListingNotFound,
  ErrNotListingOwner,
} from "../model/error";

/**
 * Shared guard for update and soft-delete listing commands.
 * Ensures the listing exists, belongs to the caller, is OPEN, and has no ACCEPTED offer.
 */
export async function assertListingMutable(
  repository: IListingRepository,
  listingId: string,
  farmerId: string,
  tx?: any,
): Promise<Listing> {
  const listing = repository.getByIdForUpdate
    ? await repository.getByIdForUpdate(listingId, tx)
    : await repository.getById(listingId, tx);
  if (!listing) {
    throw AppError.from(ErrListingNotFound, 404).withCode("LISTING_NOT_FOUND");
  }

  if (listing.farmerId !== farmerId) {
    throw AppError.from(ErrNotListingOwner, 403).withCode("FORBIDDEN");
  }

  if (listing.status !== ListingStatus.OPEN) {
    throw AppError.from(ErrListingNotEditable, 409).withCode(
      "LISTING_NOT_EDITABLE",
    );
  }

  const hasAccepted = await repository.hasAcceptedOffer(listingId, tx);
  if (hasAccepted) {
    throw AppError.from(ErrListingHasAcceptedOffer, 409).withCode(
      "LISTING_HAS_ACCEPTED_OFFER",
    );
  }

  return listing;
}
