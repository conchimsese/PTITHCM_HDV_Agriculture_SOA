import { PagingDTO, PagingResponse } from "@share/model/paging";
import { IListingRepository } from "@modules/listing/interface";
import { DepositCommitResult } from "@modules/listing/model";
import { IOutboxRepository } from "@share/outbox/interface";
import {
  CreateOfferDTO,
  DepositCommitDTO,
  InternalOfferStateDTO,
  OfferCondDTO,
  OfferResponseDTO,
} from "../model";
import {
  IOfferRepository,
  IOfferUseCase,
} from "../interface";
import { CreateOfferCmdHandler } from "./create-offer";
import { AcceptOfferCmdHandler } from "./accept-offer";
import { RejectOfferCmdHandler } from "./reject-offer";
import { CancelOfferCmdHandler } from "./cancel-offer";
import { GetOfferDetailQueryHandler } from "./get-offer-detail";
import { ListOfferQueryHandler } from "./list-offer";
import { DepositCommitCmdHandler } from "./deposit-commit";
import { GetDepositCommitQueryHandler } from "./get-deposit-commit";
import { GetInternalOfferQueryHandler } from "./get-internal-offer";

export * from "./create-offer";
export * from "./accept-offer";
export * from "./reject-offer";
export * from "./cancel-offer";
export * from "./get-offer-detail";
export * from "./list-offer";
export * from "./deposit-commit";
export * from "./get-deposit-commit";
export * from "./get-internal-offer";

/**
 * Composite Offer Use Case facade.
 * Composes individual Command and Query handlers.
 */
export class OfferUseCase implements IOfferUseCase {
  private readonly createCmdHandler: CreateOfferCmdHandler;
  private readonly acceptCmdHandler: AcceptOfferCmdHandler;
  private readonly rejectCmdHandler: RejectOfferCmdHandler;
  private readonly cancelCmdHandler: CancelOfferCmdHandler;
  private readonly getDetailQueryHandler: GetOfferDetailQueryHandler;
  private readonly listQueryHandler: ListOfferQueryHandler;
  private readonly depositCommitCmdHandler: DepositCommitCmdHandler;
  private readonly getDepositCommitQueryHandler: GetDepositCommitQueryHandler;
  private readonly getInternalOfferQueryHandler: GetInternalOfferQueryHandler;

  constructor(
    offerRepository: IOfferRepository,
    listingRepository: IListingRepository,
    outboxRepository?: IOutboxRepository,
  ) {
    this.createCmdHandler = new CreateOfferCmdHandler(
      offerRepository,
      listingRepository,
      outboxRepository,
    );
    this.acceptCmdHandler = new AcceptOfferCmdHandler(
      offerRepository,
      listingRepository,
      outboxRepository,
    );
    this.rejectCmdHandler = new RejectOfferCmdHandler(offerRepository);
    this.cancelCmdHandler = new CancelOfferCmdHandler(offerRepository);
    this.getDetailQueryHandler = new GetOfferDetailQueryHandler(
      offerRepository,
    );
    this.listQueryHandler = new ListOfferQueryHandler(offerRepository);
    this.depositCommitCmdHandler = new DepositCommitCmdHandler(
      offerRepository,
      listingRepository,
    );
    this.getDepositCommitQueryHandler = new GetDepositCommitQueryHandler(
      offerRepository,
      listingRepository,
    );
    this.getInternalOfferQueryHandler = new GetInternalOfferQueryHandler(
      offerRepository,
      listingRepository,
    );
  }

  async createOffer(
    traderId: string,
    dto: CreateOfferDTO,
  ): Promise<OfferResponseDTO> {
    return this.createCmdHandler.execute({ traderId, dto });
  }

  async acceptOffer(
    farmerId: string,
    offerId: string,
  ): Promise<OfferResponseDTO> {
    return this.acceptCmdHandler.execute({ farmerId, offerId });
  }

  async rejectOffer(
    farmerId: string,
    offerId: string,
  ): Promise<OfferResponseDTO> {
    return this.rejectCmdHandler.execute({ farmerId, offerId });
  }

  async cancelOffer(
    traderId: string,
    offerId: string,
  ): Promise<OfferResponseDTO> {
    return this.cancelCmdHandler.execute({ traderId, offerId });
  }

  async getOffer(
    offerId: string,
    requesterId: string,
    requesterRole?: string,
  ): Promise<OfferResponseDTO> {
    return this.getDetailQueryHandler.query({
      offerId,
      requesterId,
      requesterRole,
    });
  }

  async listOffers(
    cond: OfferCondDTO,
    paging: PagingDTO,
    requesterId: string,
    requesterRole?: string,
  ): Promise<PagingResponse<OfferResponseDTO>> {
    return this.listQueryHandler.query({
      cond,
      paging,
      requesterId,
      requesterRole,
    });
  }

  async depositCommit(
    offerId: string,
    dto: DepositCommitDTO,
    idempotencyKey?: string,
  ): Promise<DepositCommitResult> {
    return this.depositCommitCmdHandler.execute({
      offerId,
      dto,
      idempotencyKey,
    });
  }

  async getDepositCommit(
    offerId: string,
    contractId: string,
    paymentTrackingId: string,
  ): Promise<DepositCommitResult> {
    return this.getDepositCommitQueryHandler.query({
      offerId,
      contractId,
      paymentTrackingId,
    });
  }

  async getInternalOffer(offerId: string): Promise<InternalOfferStateDTO> {
    return this.getInternalOfferQueryHandler.query({ offerId });
  }
}

