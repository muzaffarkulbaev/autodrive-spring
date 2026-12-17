import type { Prisma, PrismaClient } from '@prisma/client';
import { accessDenied, notFound } from '../../shared/errors/app-error.js';
import { IdempotencyService } from '../../shared/idempotency.js';
import type { AuthUser } from '../auth/auth.service.js';
import type { CreateClient } from './clients.schemas.js';

export const normalizePhone = (phone: string) => phone.replace(/\D/g, '');
export const presentClient = (client: { id: string; fullName: string; phone: string; email: string | null; passport: string | null; taxId: string | null; createdAt: Date; updatedAt: Date }) => ({
  id: client.id,
  fullName: client.fullName,
  phone: client.phone,
  email: client.email,
  passport: client.passport,
  taxId: client.taxId,
  createdAt: client.createdAt.toISOString(),
  updatedAt: client.updatedAt.toISOString(),
});

function clientVisibility(actor: AuthUser): Prisma.ClientWhereInput {
  if (actor.role === 'manager') return { deals: { some: { managerId: actor.id } } };
  if (actor.role === 'operator') return { deals: { some: { createdById: actor.id } } };
  return {};
}

export class ClientsService {
  private readonly idempotency: IdempotencyService;
  constructor(private readonly db: PrismaClient) {
    this.idempotency = new IdempotencyService(db);
  }

  async list(actor: AuthUser, page: number, pageSize: number, search?: string) {
    const where: Prisma.ClientWhereInput = {
      AND: [
        clientVisibility(actor),
        ...(search ? [{ OR: [
          { fullName: { contains: search, mode: 'insensitive' as const } },
          { normalizedPhone: { contains: normalizePhone(search) } },
        ] }] : []),
      ],
    };
    const [total, rows] = await this.db.$transaction([
      this.db.client.count({ where }),
      this.db.client.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: 'desc' } }),
    ]);
    return { page, pageSize, total, items: rows.map(presentClient) };
  }

  async create(actor: AuthUser, input: CreateClient, key: string, requestId: string) {
    if (!['operator', 'manager', 'admin'].includes(actor.role)) throw accessDenied();
    const result = await this.idempotency.execute({
      actorId: actor.id,
      operation: 'createClient',
      key,
      payload: input,
      statusCode: 201,
      work: async (tx) => {
        const client = await tx.client.create({ data: { ...input, normalizedPhone: normalizePhone(input.phone) } });
        await tx.auditLog.create({ data: { actorId: actor.id, action: 'CLIENT_CREATED', entityType: 'client', entityId: client.id, requestId, metadata: {} } });
        return presentClient(client);
      },
    });
    return result.value;
  }

  async get(actor: AuthUser, id: string) {
    const client = await this.db.client.findFirst({ where: { id, ...clientVisibility(actor) } });
    if (!client) throw notFound('Клиент');
    return presentClient(client);
  }
}
