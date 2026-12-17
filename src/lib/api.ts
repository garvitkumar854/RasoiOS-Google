// In-memory session token fallback alongside HttpOnly session cookie
let memoryToken: string | null = null;

export function setInMemoryToken(token: string | null): void {
  memoryToken = token;
}

export function getInMemoryToken(): string | null {
  return memoryToken;
}

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const MAX_CONFLICT_RETRIES = 3;

/**
 * When two people save at the exact same moment the server answers 409 CONCURRENT_UPDATE
 * (nothing was stored). Retrying is safe, so we do it automatically a few times.
 */
export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
  } = {}
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await apiRequestOnce<T>(path, options);
    } catch (err) {
      const isConflict = err instanceof ApiClientError && err.code === 'CONCURRENT_UPDATE';
      if (!isConflict || attempt >= MAX_CONFLICT_RETRIES) throw err;
      await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1) + Math.random() * 180));
    }
  }
}

async function apiRequestOnce<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
  }
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'RasoiOS-Client',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }

  const res = await fetch(`/api${path}`, {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg = typeof parsed.error === 'string' ? parsed.error : `Request failed (${res.status})`;
    const code = typeof parsed.code === 'string' ? parsed.code : 'ERROR';
    throw new ApiClientError(errMsg, res.status, code);
  }

  return parsed as T;
}
