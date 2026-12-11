import { HttpErrorResponse } from '@angular/common/http';

export const API_BASE_URL = 'https://athar-api-38g5.onrender.com';

export interface FieldErrorItem {
  field: string;
  message: string;
}

export interface ParsedApiError {
  status: number;
  message: string;
  fieldErrors: Record<string, string>;
  isNetwork: boolean;
  isUnauthorized: boolean;
  isForbidden: boolean;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export function parseApiError(err: unknown, fallback = 'Something went wrong. Please try again.'): ParsedApiError {
  if (!(err instanceof HttpErrorResponse)) {
    return {
      status: 0,
      message: err instanceof Error && err.message ? err.message : fallback,
      fieldErrors: {},
      isNetwork: false,
      isUnauthorized: false,
      isForbidden: false,
    };
  }

  if (err.status === 0) {
    return {
      status: 0,
      message: 'Unable to reach the server. Check your internet connection and try again.',
      fieldErrors: {},
      isNetwork: true,
      isUnauthorized: false,
      isForbidden: false,
    };
  }

  const fieldErrors: Record<string, string> = {};
  let message = fallback;

  const body = err.error;
  if (typeof body === 'string' && body.trim()) {
    try {
      const parsed = JSON.parse(body);
      if (typeof parsed?.detail === 'string' && parsed.detail) message = parsed.detail;
      if (Array.isArray(parsed?.errors)) {
        for (const item of parsed.errors) {
          if (item?.field && item?.message && !fieldErrors[item.field]) {
            fieldErrors[item.field] = String(item.message);
          }
        }
      }
    } catch {
      message = body;
    }
  } else if (body && typeof body === 'object') {
    if (typeof body.detail === 'string' && body.detail) {
      message = body.detail;
    } else if (Array.isArray(body.detail) && body.detail.length) {
      message = String(body.detail[0]?.msg ?? fallback);
    }
    if (Array.isArray(body.errors)) {
      for (const item of body.errors) {
        if (item?.field && item?.message && !fieldErrors[item.field]) {
          fieldErrors[item.field] = String(item.message);
        }
      }
    }
  } else if (err.status >= 500) {
    message = 'The server encountered an unexpected error. Please try again shortly.';
  }

  return {
    status: err.status,
    message,
    fieldErrors,
    isNetwork: false,
    isUnauthorized: err.status === 401,
    isForbidden: err.status === 403,
  };
}
