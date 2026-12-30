// web/lib/auth.ts
// v1.1 — 🆕 connexion par e-mail ou téléphone ; mot de passe provisoire à remplacer (firstPassword).
'use client';

import { http } from './http';
import { clearAuthState, setTokens } from './auth-store';
import type { LoginResponse } from '../types/auth';
import type { CurrentUser } from '../types/user';

export type LoginOutcome = LoginResponse | { passwordChangeRequired: true; firstName: string };

export function needsNewPassword(r: LoginOutcome): r is { passwordChangeRequired: true; firstName: string } {
  return 'passwordChangeRequired' in r;
}

function openSession(data: LoginResponse): void {
  setTokens({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    refreshTokenExpiresAt: data.refreshTokenExpiresAt,
  });
}

/** `identifier` : adresse e-mail ou numéro de téléphone. */
export async function login(identifier: string, password: string): Promise<LoginOutcome> {
  const data = await http<LoginOutcome, { identifier: string; password: string }>('/auth/login', {
    method: 'POST',
    auth: false,
    body: { identifier: identifier.trim(), password },
  });
  if (!needsNewPassword(data)) openSession(data);
  return data;
}

/** Remplace le mot de passe provisoire donné par un administrateur, puis connecte. */
export async function firstPassword(identifier: string, temporaryPassword: string, newPassword: string): Promise<LoginResponse> {
  const data = await http<LoginResponse, { identifier: string; temporaryPassword: string; newPassword: string }>(
    '/auth/first-password',
    { method: 'POST', auth: false, body: { identifier: identifier.trim(), temporaryPassword, newPassword } },
  );
  openSession(data);
  return data;
}

export async function logout(logoutAll = false): Promise<void> {
  try {
    await http<void, { logoutAll: boolean }>('/auth/logout', {
      method: 'POST',
      body: { logoutAll },
    });
  } finally {
    clearAuthState();
  }
}

export async function getCurrentUser(): Promise<CurrentUser> {
  return http<CurrentUser>('/auth/me', {
    method: 'GET',
  });
}