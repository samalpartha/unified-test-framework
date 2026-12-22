import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';

export interface ApiClientOptions {
  baseURL: string;
  token?: string;
}

/**
 * Thin JSON client over Playwright's APIRequestContext.
 * Adds bearer auth, JSON parsing and a status check that reports the body on failure.
 */
export class ApiClient {
  constructor(
    private readonly request: APIRequestContext,
    private readonly options: ApiClientOptions,
  ) {}

  private headers(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json', ...extra };
    if (this.options.token) headers.Authorization = `Bearer ${this.options.token}`;
    return headers;
  }

  async get<T = unknown>(path: string, params?: Record<string, string | number>): Promise<{ status: number; body: T; response: APIResponse }> {
    const response = await this.request.get(path, { headers: this.headers(), params });
    return this.parse<T>(response);
  }

  async post<T = unknown>(path: string, data: unknown): Promise<{ status: number; body: T; response: APIResponse }> {
    const response = await this.request.post(path, { headers: this.headers({ 'Content-Type': 'application/json' }), data });
    return this.parse<T>(response);
  }

  async put<T = unknown>(path: string, data: unknown): Promise<{ status: number; body: T; response: APIResponse }> {
    const response = await this.request.put(path, { headers: this.headers({ 'Content-Type': 'application/json' }), data });
    return this.parse<T>(response);
  }

  async delete(path: string): Promise<{ status: number; response: APIResponse }> {
    const response = await this.request.delete(path, { headers: this.headers() });
    return { status: response.status(), response };
  }

  /** Asserts the status and returns the parsed body, so specs read as one line per call. */
  async expectOk<T = unknown>(
    result: Promise<{ status: number; body: T; response: APIResponse }>,
    expectedStatus = 200,
  ): Promise<T> {
    const { status, body } = await result;
    expect(status, `unexpected status, body: ${JSON.stringify(body)}`).toBe(expectedStatus);
    return body;
  }

  private async parse<T>(response: APIResponse): Promise<{ status: number; body: T; response: APIResponse }> {
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON body: keep the raw text */
    }
    return { status: response.status(), body: body as T, response };
  }
}
