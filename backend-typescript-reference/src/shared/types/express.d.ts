import type { RoleCode } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: {
        sessionId: string;
        user: {
          id: string;
          login: string;
          fullName: string;
          role: RoleCode;
        };
      };
    }
  }
}

export {};

