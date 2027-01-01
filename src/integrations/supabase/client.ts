import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';

// The project URL is public and fixed; keys are not hardcoded in the client.
const SUPABASE_PROJECT_URL = 'https://ljasfllzyeoxvfozzple.supabase.co';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || SUPABASE_PROJECT_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

export const supabase: SupabaseClient<Database> = createClient<Database>(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY || 'placeholder-anon-key',
  {
    auth: {
      storage: localStorage,
      persistSession: true,
      autoRefreshToken: !!SUPABASE_PUBLISHABLE_KEY,
    },
  }
);

// Web email/password auth goes through the game API (server holds the keys)
const WEB_AUTH_STORAGE_KEY = 'ace-flow-web-session';

export interface WebSession {
  accessToken: string;
  refreshToken: string;
  email?: string;
}

export const loadWebSession = (): WebSession | null => {
  try {
    const raw = localStorage.getItem(WEB_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed.accessToken === 'string' && typeof parsed.refreshToken === 'string') {
      return parsed as WebSession;
    }
  } catch { /* corrupted — ignore */ }
  return null;
};

const saveWebSession = (session: WebSession) => {
  localStorage.setItem(WEB_AUTH_STORAGE_KEY, JSON.stringify(session));
};

export const clearWebSession = () => {
  localStorage.removeItem(WEB_AUTH_STORAGE_KEY);
};

export const webSignUp = async (email: string, password: string): Promise<WebSession> => {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/game-api/web-signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data.accessToken) throw new Error(data.error || 'Could not create account');
  const session: WebSession = { accessToken: data.accessToken, refreshToken: data.refreshToken, email: data.email };
  saveWebSession(session);
  return session;
};

export const webSignIn = async (email: string, password: string): Promise<WebSession> => {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/game-api/web-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data.accessToken) throw new Error(data.error || 'Invalid email or password');
  const session: WebSession = { accessToken: data.accessToken, refreshToken: data.refreshToken, email: data.email };
  saveWebSession(session);
  return session;
};

export const webRefreshSession = async (refreshToken: string): Promise<WebSession> => {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/game-api/web-refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  const data = await res.json();
  if (!res.ok || !data.accessToken) throw new Error(data.error || 'Session expired');
  const session: WebSession = { accessToken: data.accessToken, refreshToken: data.refreshToken, email: data.email };
  saveWebSession(session);
  return session;
};

export const isSupabaseConfigured = true;
