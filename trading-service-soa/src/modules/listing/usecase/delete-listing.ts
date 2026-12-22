import { AppError } from "@share/app-error";
import { ICommandHandler } from "@share/interface";
import { DeleteListingCommand, IListingRepository } from "../interface";
import { ErrListingNotEditable } from "../model/error";
import { assertListingMutable } from "./listing-guards";

/**
 * Soft-delete (cancel) listing command handler.
 * Sets listing status to CANCELLED atomically after locking the listing row,
 * ensuring historical offers remain intact and no offer is accepted concurrently.
 */
export class DeleteListingCmdHandler
  implements ICommandHandler<DeleteListingCommand, void>
{
  constructor(private readonly repository: IListingRepository) {}

  async execute(command: DeleteListingCommand): Promise<void> {
    const { listingId, farmerId } = command;
    const runTx = <T>(work: (tx: any) => Promise<T>): Promise<T> =>
      this.repository.runTransaction
        ? this.repository.runTransaction(work)
        : work(undefined);

    await runTx(async (tx) => {
      await assertListingMutable(this.repository, listingId, farmerId, tx);
      const deleted = await this.repository.softDelete(listingId, tx);
      if (deleted === false) {
        throw AppError.from(ErrListingNotEditable, 409).withCode(
          "LISTING_NOT_EDITABLE",
        );
      }
    });
  }
}
