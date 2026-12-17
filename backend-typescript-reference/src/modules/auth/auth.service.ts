import { createHash, randomBytes } from 'node:crypto';
import { compare } from 'bcryptjs';
import type { RoleCode } from '@prisma/client';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { AuthRepository } from './auth.repository.js';

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export interface AuthUser {
  id: string;
  login: string;
  fullName: string;
  role: RoleCode;
}

export const presentUser = (user: { id: string; login: string; fullName: string; active: boolean; role: { code: RoleCode } }) => ({
  id: user.id,
  login: user.login,
  fullName: user.fullName,
  role: user.role.code,
  active: user.active,
});

export class AuthService {
  constructor(private readonly repository: AuthRepository) {}

  async login(login: string, password: string) {
    const user = await this.repository.findUserByLogin(login);
    if (!user || !user.active || !(await compare(password, user.passwordHash))) {
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Неверный логин или пароль');
    }

    const accessToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3_600_000);
    await this.repository.createSession(user.id, tokenHash(accessToken), expiresAt);

    return { accessToken, expiresAt: expiresAt.toISOString(), user: presentUser(user) };
  }

  async authenticate(token: string) {
    const session = await this.repository.findSession(tokenHash(token));
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.user.active) {
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Сессия недействительна или истекла');
    }
    return {
      sessionId: session.id,
      user: {
        id: session.user.id,
        login: session.user.login,
        fullName: session.user.fullName,
        role: session.user.role.code,
      },
    };
  }

  revoke(sessionId: string) {
    return this.repository.revokeSession(sessionId);
  }
}

