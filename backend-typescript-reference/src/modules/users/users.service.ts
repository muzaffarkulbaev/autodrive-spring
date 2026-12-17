import type { PrismaClient, RoleCode } from '@prisma/client';
import { accessDenied } from '../../shared/errors/app-error.js';
import { presentUser, type AuthUser } from '../auth/auth.service.js';

export class UsersService {
  constructor(private readonly db: PrismaClient) {}

  async list(actor: AuthUser, role?: RoleCode) {
    if (!['head', 'admin'].includes(actor.role)) throw accessDenied();
    const users = await this.db.user.findMany({
      where: { ...(role ? { role: { code: role } } : {}) },
      include: { role: true },
      orderBy: { fullName: 'asc' },
    });
    return users.map(presentUser);
  }
}

