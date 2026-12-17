import type { RequestHandler } from 'express';
import { parseBody } from '../../shared/validation/validate.js';
import type { AuthService } from './auth.service.js';
import { loginSchema } from './auth.schemas.js';

export class AuthController {
  constructor(private readonly service: AuthService) {}

  login: RequestHandler = async (req, res) => {
    const input = parseBody(loginSchema, req);
    res.json(await this.service.login(input.login, input.password));
  };

  logout: RequestHandler = async (req, res) => {
    await this.service.revoke(req.auth!.sessionId);
    res.status(204).end();
  };

  me: RequestHandler = (req, res) => {
    res.json({ ...req.auth!.user, active: true });
  };
}

