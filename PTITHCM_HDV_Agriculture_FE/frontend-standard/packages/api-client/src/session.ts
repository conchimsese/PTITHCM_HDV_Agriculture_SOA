import { z } from 'zod';
import {
  roleSchema,
  tokenPairSchema,
  type Session,
  type TokenPair,
  type Role,
} from '@agri/contracts';

export const SESSION_STORAGE_KEY = 'agri.soa.session';

const sessionSchema = z.object({
  accountId: z.string().min(1),
  role: roleSchema,
  tokens: tokenPairSchema.nullable(),
  isDemo: z.boolean(),
});

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'sessionStorage' in globalThis) {
      return globalThis.sessionStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

function loadStoredSession(): Session | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = sessionSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
    storage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    try {
      storage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors in restricted environments
    }
  }
  return null;
}

function persistSession(next: Session | null): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (next === null) {
      storage.removeItem(SESSION_STORAGE_KEY);
    } else {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage write errors (e.g. quota exceeded or private browsing restrictions)
  }
}

let session: Session | null = loadStoredSession();
const listeners = new Set<() => void>();
export const getSession = () => session;
export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function setSession(next: Session | null) {
  session = next;
  persistSession(next);
  for (const listener of listeners) listener();
}
export function setTokenPair(tokens: TokenPair) {
  setSession({ accountId: tokens.accountId, role: tokens.role, tokens, isDemo: false });
}
export function createDemoSession(role: Role): Session {
  const ids: Record<Role, string> = {
    FARMER: '11111111-1111-4111-8111-111111111111',
    TRADER: '22222222-2222-4222-8222-222222222222',
    ADMIN: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  };
  return { accountId: ids[role], role, tokens: null, isDemo: true };
}
