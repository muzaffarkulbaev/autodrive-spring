import type { PrismaClient } from '@prisma/client';

export class AuthRepository {
  constructor(private readonly db: PrismaClient) {}

  findUserByLogin(login: string) {
    return this.db.user.findUnique({ where: { login }, include: { role: true } });
  }

  createSession(userId: string, tokenHash: string, expiresAt: Date) {
    return this.db.session.create({ data: { userId, tokenHash, expiresAt } });
  }

  findSession(tokenHash: string) {
    return this.db.session.findUnique({
      where: { tokenHash },
      include: { user: { include: { role: true } } },
    });
  }

  revokeSession(id: string) {
    return this.db.session.update({ where: { id }, data: { revokedAt: new Date() } });
  }
}

