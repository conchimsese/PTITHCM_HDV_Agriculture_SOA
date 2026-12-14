import { ICommandHandler } from "@share/interface";
import { DeleteListingCommand, IListingRepository } from "../interface";
import { assertListingMutable } from "./listing-guards";

/**
 * Soft-delete (cancel) listing command handler.
 * Sets listing status to CANCELLED so historical offers remain intact
 * and the (plotId, cropSeasonId) pair becomes available for re-listing.
 */
export class DeleteListingCmdHandler
  implements ICommandHandler<DeleteListingCommand, void>
{
  constructor(private readonly repository: IListingRepository) {}

  async execute(command: DeleteListingCommand): Promise<void> {
    const { listingId, farmerId } = command;

    await assertListingMutable(this.repository, listingId, farmerId);
    await this.repository.softDelete(listingId);
  }
}
