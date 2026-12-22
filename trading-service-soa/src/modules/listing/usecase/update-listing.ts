import { ICommandHandler } from "@share/interface";
import { formatMoney } from "@share/util";
import { IListingRepository, UpdateListingCommand } from "../interface";
import {
  ListingResponseDTO,
  UpdateListingDTOSchema,
  toListingResponseDTO,
} from "../model";
import { assertListingMutable } from "./listing-guards";

/**
 * Update listing command handler.
 * Allows the owning farmer to update mutable fields (expectedPrice, images)
 * while the listing is OPEN and has no ACCEPTED offer.
 */
export class UpdateListingCmdHandler
  implements ICommandHandler<UpdateListingCommand, ListingResponseDTO>
{
  constructor(private readonly repository: IListingRepository) {}

  async execute(command: UpdateListingCommand): Promise<ListingResponseDTO> {
    const { listingId, farmerId, dto } = command;

    const validated = UpdateListingDTOSchema.parse(dto);
    const runTx = <T>(work: (tx: any) => Promise<T>): Promise<T> =>
      this.repository.runTransaction
        ? this.repository.runTransaction(work)
        : work(undefined);

    const updated = await runTx(async (tx) => {
      await assertListingMutable(this.repository, listingId, farmerId, tx);

      return await this.repository.update(
        listingId,
        {
          expectedPrice:
            validated.expectedPrice !== undefined
              ? formatMoney(validated.expectedPrice)
              : undefined,
          description:
            validated.description === undefined
              ? undefined
              : validated.description === null ||
                  validated.description.length === 0
                ? null
                : validated.description,
          images: validated.images,
        },
        tx,
      );
    });

    return toListingResponseDTO(updated);
  }
}
