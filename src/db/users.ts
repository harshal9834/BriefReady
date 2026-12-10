import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export async function getUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);
  return rows[0] ?? null;
}

export async function getUserByUid(uid: string) {
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      displayName: users.displayName,
    })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);
  return rows[0] ?? null;
}

export async function createUserWithPassword(input: {
  email: string;
  passwordHash: string;
  displayName?: string | null;
}) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const uid = crypto.randomUUID();
  const rows = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      displayName: input.displayName?.trim() || null,
      passwordHash: input.passwordHash,
    })
    .returning({
      id: users.id,
      uid: users.uid,
      email: users.email,
      displayName: users.displayName,
    });
  return rows[0];
}
