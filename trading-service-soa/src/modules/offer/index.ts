import { PrismaClient } from "@prisma/client";
import { ServiceContext } from "@share/interface/service-context";
import { Handler, Router } from "express";
import { PrismaListingRepository } from "@modules/listing/infras/repository/prisma";
import { PrismaOutboxRepository } from "@share/outbox/repository";
import { IOutboxRepository } from "@share/outbox/interface";
import { PrismaOfferRepository } from "./infras/repository/prisma";
import {
  OfferHTTPService,
  setupInternalOfferRoutes,
  setupOfferRoutes,
} from "./infras/transport";
import {
  AcceptOfferCmdHandler,
  CancelOfferCmdHandler,
  CreateOfferCmdHandler,
  DepositCommitCmdHandler,
  GetDepositCommitQueryHandler,
  GetInternalOfferQueryHandler,
  GetOfferDetailQueryHandler,
  ListOfferQueryHandler,
  RejectOfferCmdHandler,
} from "./usecase";

/**
 * Offer hexagon composition root.
 * Follows sample/brand setupBrandHexagon pattern:
 *   1. Create infrastructure adapters (repo)
 *   2. Instantiate individual Command & Query handlers
 *   3. Inject handlers into HTTP service
 *   4. Wire routes
 *   5. Return router
 */
export const setupOfferHexagon = (
  prisma: PrismaClient,
  sctx: ServiceContext,
  outboxRepository?: IOutboxRepository,
): Router => {
  // Infrastructure adapters
  const offerRepository = new PrismaOfferRepository(prisma);
  const listingRepository = new PrismaListingRepository(prisma);
  const outboxRepo = outboxRepository ?? new PrismaOutboxRepository(prisma);

  // Command & Query handlers (following sample/brand)
  const createCmdHandler = new CreateOfferCmdHandler(
    offerRepository,
    listingRepository,
    outboxRepo,
  );
  const acceptCmdHandler = new AcceptOfferCmdHandler(
    offerRepository,
    listingRepository,
    outboxRepo,
  );
  const rejectCmdHandler = new RejectOfferCmdHandler(offerRepository);
  const cancelCmdHandler = new CancelOfferCmdHandler(offerRepository);
  const getDetailQueryHandler = new GetOfferDetailQueryHandler(
    offerRepository,
  );
  const listQueryHandler = new ListOfferQueryHandler(offerRepository);
  const depositCommitCmdHandler = new DepositCommitCmdHandler(
    offerRepository,
    listingRepository,
  );
  const getDepositCommitQueryHandler = new GetDepositCommitQueryHandler(
    offerRepository,
    listingRepository,
  );
  const getInternalOfferQueryHandler = new GetInternalOfferQueryHandler(
    offerRepository,
    listingRepository,
  );

  // Transport adapter
  const httpService = new OfferHTTPService(
    createCmdHandler,
    acceptCmdHandler,
    getDetailQueryHandler,
    listQueryHandler,
    depositCommitCmdHandler,
    getDepositCommitQueryHandler,
    rejectCmdHandler,
    cancelCmdHandler,
    getInternalOfferQueryHandler,
  );

  // Wire routes and return router
  return setupOfferRoutes(httpService, sctx.mdlFactory);
};

/**
 * Internal Offer hexagon composition root (/internal/v1/offers/**).
 * Handles deposit-commit and offer state verification from Payment service, protected by X-Service-Key.
 */
export const setupInternalOfferHexagon = (
  prisma: PrismaClient,
  serviceKeyMiddleware: Handler,
): Router => {
  const offerRepository = new PrismaOfferRepository(prisma);
  const listingRepository = new PrismaListingRepository(prisma);

  const depositCommitCmdHandler = new DepositCommitCmdHandler(
    offerRepository,
    listingRepository,
  );
  const getDepositCommitQueryHandler = new GetDepositCommitQueryHandler(
    offerRepository,
    listingRepository,
  );
  const getInternalOfferQueryHandler = new GetInternalOfferQueryHandler(
    offerRepository,
    listingRepository,
  );

  const httpService = new OfferHTTPService(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    depositCommitCmdHandler,
    getDepositCommitQueryHandler,
    undefined,
    undefined,
    getInternalOfferQueryHandler,
  );

  return setupInternalOfferRoutes(httpService, serviceKeyMiddleware);
};

