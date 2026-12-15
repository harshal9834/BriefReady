import type { Request, Response, NextFunction } from 'express';
import { getUserByUid } from '../db/users.ts';
import { verifyAuthJwt, type AuthJwtPayload } from '../lib/jwt.ts';
import { logger } from '../lib/logger.ts';

export interface AuthRequest extends Request {
  user?: AuthJwtPayload;
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string | null;
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to continue.',
    });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({
      error: 'Authentication token is missing.',
    });
  }

  try {
    const decoded = verifyAuthJwt(token);
    const dbUser = await getUserByUid(decoded.sub);
    if (!dbUser) {
      return res.status(401).json({
        error: 'Account not found or session is invalid. Please sign in again.',
      });
    }

    req.user = decoded;
    req.dbUser = dbUser;
    next();
  } catch (error) {
    logger.warn('JWT verification failed', { error });
    return res.status(401).json({
      error: 'Your session has expired or is invalid. Please sign in again.',
    });
  }
};
