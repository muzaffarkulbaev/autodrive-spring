import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError } from './errors/app-error.js';
import type { Transaction } from './types/prisma.js';

const hashRequest = (payload: unknown) =>
  createHash('sha256').update(JSON.stringify(payload)).digest('hex');

export class IdempotencyService {
  constructor(private readonly db: PrismaClient) {}

  async execute<T>(options: {
    actorId: string;
    operation: string;
    key: string;
    payload: unknown;
    statusCode: number;
    work: (tx: Transaction) => Promise<T>;
  }): Promise<{ value: T; replayed: boolean }> {
    const requestHash = hashRequest(options.payload);
    const existing = await this.db.idempotencyRecord.findUnique({
      where: { actorId_operation_key: { actorId: options.actorId, operation: options.operation, key: options.key } },
    });
    if (existing) return this.fromExisting<T>(existing.requestHash, requestHash, existing.response);

    try {
      const value = await this.db.$transaction(async (tx) => {
        const placeholder = await tx.idempotencyRecord.create({
          data: {
            actorId: options.actorId,
            operation: options.operation,
            key: options.key,
            requestHash,
            statusCode: options.statusCode,
            response: {},
            expiresAt: new Date(Date.now() + 24 * 3_600_000),
          },
        });
        const result = await options.work(tx);
        await tx.idempotencyRecord.update({
          where: { id: placeholder.id },
          data: { response: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue },
        });
        return result;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return { value, replayed: false };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const record = await this.db.idempotencyRecord.findUnique({
          where: { actorId_operation_key: { actorId: options.actorId, operation: options.operation, key: options.key } },
        });
        if (record) return this.fromExisting<T>(record.requestHash, requestHash, record.response);
      }
      throw error;
    }
  }

  private fromExisting<T>(storedHash: string, requestHash: string, response: Prisma.JsonValue) {
    if (storedHash !== requestHash) {
      throw new AppError(409, 'CONFLICT', 'Idempotency-Key уже использован с другим запросом');
    }
    return { value: response as T, replayed: true };
  }
}

