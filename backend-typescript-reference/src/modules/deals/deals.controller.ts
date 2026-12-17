import type { RequestHandler, Response } from 'express';
import { parseBody, parseIfMatch, parseQuery, requireIdempotencyKey } from '../../shared/validation/validate.js';
import type { DealsService } from './deals.service.js';
import {
  bookTestDriveSchema,
  completeHandoverSchema,
  createDealSchema,
  dealQuerySchema,
  financeCheckSchema,
  paymentSchema,
  rejectDealSchema,
  scheduleSchema,
  signContractSchema,
  startProcessingSchema,
} from './deals.schemas.js';

function sendDeal(res: Response, deal: { version: number }, status = 200) {
  res.setHeader('ETag', `"${deal.version}"`);
  res.status(status).json(deal);
}

export class DealsController {
  constructor(private readonly service: DealsService) {}

  list: RequestHandler = async (req, res) => res.json(await this.service.list(req.auth!.user, parseQuery(dealQuerySchema, req)));

  create: RequestHandler = async (req, res) => {
    const deal = await this.service.create(req.auth!.user, parseBody(createDealSchema, req), requireIdempotencyKey(req), req.requestId);
    sendDeal(res, deal, 201);
  };

  get: RequestHandler = async (req, res) => sendDeal(res, await this.service.get(req.auth!.user, String(req.params.dealId)));
  history: RequestHandler = async (req, res) => res.json(await this.service.history(req.auth!.user, String(req.params.dealId)));

  scheduleMeeting: RequestHandler = async (req, res) => {
    const body = parseBody(scheduleSchema, req);
    sendDeal(res, await this.service.scheduleMeeting(req.auth!.user, String(req.params.dealId), parseIfMatch(req), new Date(body.at), req.requestId));
  };

  bookTestDrive: RequestHandler = async (req, res) => {
    const body = parseBody(bookTestDriveSchema, req);
    sendDeal(res, await this.service.bookTestDrive(req.auth!.user, String(req.params.dealId), parseIfMatch(req), { ...body, at: new Date(body.at) }, req.requestId));
  };

  completeTestDrive: RequestHandler = async (req, res) =>
    sendDeal(res, await this.service.completeTestDrive(req.auth!.user, String(req.params.dealId), parseIfMatch(req), req.requestId));

  startProcessing: RequestHandler = async (req, res) =>
    sendDeal(res, await this.service.startProcessing(req.auth!.user, String(req.params.dealId), parseIfMatch(req), parseBody(startProcessingSchema, req), req.requestId));

  checkFinance: RequestHandler = async (req, res) => {
    const result = await this.service.checkFinance(req.auth!.user, String(req.params.dealId), parseIfMatch(req), parseBody(financeCheckSchema, req), requireIdempotencyKey(req), req.requestId);
    if ('version' in result.body) res.setHeader('ETag', `"${result.body.version}"`);
    res.status(result.statusCode).json(result.body);
  };

  retryFinance: RequestHandler = async (req, res) => {
    const result = await this.service.checkFinance(req.auth!.user, String(req.params.dealId), parseIfMatch(req), parseBody(financeCheckSchema, req), requireIdempotencyKey(req), req.requestId, true);
    if ('version' in result.body) res.setHeader('ETag', `"${result.body.version}"`);
    res.status(result.statusCode).json(result.body);
  };

  signContract: RequestHandler = async (req, res) => {
    sendDeal(res, await this.service.signContract(req.auth!.user, String(req.params.dealId), parseIfMatch(req), parseBody(signContractSchema, req), requireIdempotencyKey(req), req.requestId));
  };

  confirmPayment: RequestHandler = async (req, res) => {
    const result = await this.service.confirmPayment(req.auth!.user, String(req.params.dealId), parseIfMatch(req), parseBody(paymentSchema, req).scenario, requireIdempotencyKey(req), req.requestId);
    if (result.body && 'version' in result.body) res.setHeader('ETag', `"${result.body.version}"`);
    res.status(result.statusCode).json(result.body);
  };

  advanceDelivery: RequestHandler = async (req, res) =>
    sendDeal(res, await this.service.advanceDelivery(req.auth!.user, String(req.params.dealId), parseIfMatch(req), req.requestId));

  scheduleHandover: RequestHandler = async (req, res) => {
    const body = parseBody(scheduleSchema, req);
    sendDeal(res, await this.service.scheduleHandover(req.auth!.user, String(req.params.dealId), parseIfMatch(req), new Date(body.at), req.requestId));
  };

  completeHandover: RequestHandler = async (req, res) => {
    sendDeal(res, await this.service.completeHandover(req.auth!.user, String(req.params.dealId), parseIfMatch(req), parseBody(completeHandoverSchema, req).rating, requireIdempotencyKey(req), req.requestId));
  };

  reject: RequestHandler = async (req, res) =>
    sendDeal(res, await this.service.reject(req.auth!.user, String(req.params.dealId), parseIfMatch(req), parseBody(rejectDealSchema, req), req.requestId));
}
