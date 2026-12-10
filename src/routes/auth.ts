import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  createUserWithPassword,
  getUserByEmail,
} from '../db/users.ts';
import { hashPassword, signAuthJwt, verifyPassword } from '../lib/jwt.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

export const authRouter = Router();

const RegisterSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .max(128, 'Password must be 128 characters or fewer.'),
  displayName: z
    .string()
    .trim()
    .max(100, 'Display name must be 100 characters or fewer.')
    .optional(),
});

const LoginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z.string().min(1, 'Please enter your password.').max(128),
});

authRouter.post('/register', async (req, res: Response) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid registration details.',
    });
  }

  const email = parsed.data.email.toLowerCase();
  const displayName = parsed.data.displayName?.trim() || null;

  try {
    const existing = await getUserByEmail(email);
    if (existing) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const passwordHash = hashPassword(parsed.data.password);
    const created = await createUserWithPassword({
      email,
      passwordHash,
      displayName,
    });

    const token = signAuthJwt({
      sub: created.uid,
      userId: created.id,
      email: created.email,
      name: created.displayName,
    });

    return res.status(201).json({
      token,
      user: {
        uid: created.uid,
        email: created.email,
        displayName: created.displayName,
      },
    });
  } catch (error) {
    console.error('User registration failed:', error);
    return res.status(500).json({
      error: 'Unable to create your account right now. Please try again.',
    });
  }
});

authRouter.post('/login', async (req, res: Response) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid login credentials.',
    });
  }

  const email = parsed.data.email.toLowerCase();

  try {
    const user = await getUserByEmail(email);
    if (!user || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    const token = signAuthJwt({
      sub: user.uid,
      userId: user.id,
      email: user.email,
      name: user.displayName,
    });

    return res.json({
      token,
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      },
    });
  } catch (error) {
    console.error('User login failed:', error);
    return res.status(500).json({
      error: 'Unable to sign in right now. Please try again.',
    });
  }
});

authRouter.get('/me', requireAuth, (req: AuthRequest, res: Response) => {
  const u = req.dbUser!;
  return res.json({
    user: {
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
    },
  });
});

authRouter.post('/token', requireAuth, (req: AuthRequest, res: Response) => {
  const u = req.dbUser!;
  const token = signAuthJwt(
    {
      sub: u.uid,
      userId: u.id,
      email: u.email,
      name: u.displayName,
    },
    3600 // 1-hour token for Chrome Extension Side Panel
  );
  return res.json({ token, expiresIn: 3600 });
});

