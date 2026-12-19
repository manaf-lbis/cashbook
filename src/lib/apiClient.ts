export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
}

export class ApiClientError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
    this.name = 'ApiClientError';
    Object.setPrototypeOf(this, ApiClientError.prototype);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    credentials: 'include',
  });

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    if (typeof window !== 'undefined') {
      if (res.status === 401 && window.location.pathname !== '/login') {
        window.location.href = '/login';
      } else if (res.status === 403 && window.location.pathname !== '/forbidden') {
        window.location.href = '/forbidden';
      }
    }
    throw new ApiClientError(
      json?.message || `Request failed (${res.status})`,
      res.status,
      json?.details
    );
  }

  return (json?.data ?? json) as T;
}

export const apiClient = {
  get: <T>(url: string) => request<T>(url, { method: 'GET' }),
  post: <T>(url: string, body?: unknown) =>
    request<T>(url, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T>(url: string, body?: unknown) =>
    request<T>(url, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(url: string) => request<T>(url, { method: 'DELETE' }),
};
