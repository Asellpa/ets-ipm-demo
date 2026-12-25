export class ApiError extends Error {
  status: number;
  requestId?: string;
  constructor(message: string, status: number, requestId?: string | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    if (requestId && /^[a-f0-9-]{36}$/i.test(requestId)) this.requestId = requestId;
  }
}

let bootstrapCache: { etag: string; value: unknown } | null = null;

/**
 * Send same-origin JSON requests and preserve a role-scoped bootstrap response for ETag refreshes.
 * Login, logout and rejected sessions clear that cache so one identity cannot reuse another identity's state.
 */
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (['/login', '/logout'].includes(path)) bootstrapCache = null;
  const conditional =
    path === '/bootstrap' && (!options.method || options.method === 'GET') ? bootstrapCache : null;
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      credentials: 'same-origin',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(conditional ? { 'If-None-Match': conditional.etag } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      'The application service could not be reached. Check your connection or contact your administrator.',
    );
  }
  if (response.status === 304 && conditional) return conditional.value as T;
  if (response.status === 401) bootstrapCache = null;
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(
      `Unexpected response from /api${path} (HTTP ${response.status}). Refresh and check the record before retrying a save. Contact your administrator if this persists.`,
      response.status,
    );
  }
  if (!response.ok)
    throw new ApiError(
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `API request failed (${response.status}) at ${path}. Contact your administrator if this persists.`,
      response.status,
      response.headers.get('X-Request-ID'),
    );
  if (path === '/bootstrap' && response.headers.get('etag'))
    bootstrapCache = { etag: response.headers.get('etag')!, value: data };
  return data as T;
}
