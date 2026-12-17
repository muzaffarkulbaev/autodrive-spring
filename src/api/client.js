export const apiEnabled = Boolean(import.meta.env.VITE_API_URL)
  && (typeof location === 'undefined' || location.protocol !== 'file:');

const baseUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
let accessToken = null;

export class ApiError extends Error {
  constructor(message, status, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function setAccessToken(token) {
  accessToken = token || null;
}

export function idempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  if (!apiEnabled) throw new ApiError('API-режим не включён', 0);

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw new ApiError('Backend недоступен. Проверьте, что он запущен на порту 3000.', 0, error);
  }

  const payload = response.status === 204
    ? null
    : await response.json().catch(() => null);

  if (!response.ok) {
    const message = payload?.error?.message
      ?? payload?.message
      ?? `Ошибка API (${response.status})`;
    throw new ApiError(message, response.status, payload);
  }

  return payload;
}
