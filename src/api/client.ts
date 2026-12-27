import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';

export interface ApiClientOptions {
  baseURL: string;
  token?: string;
}

/**
 * Thin JSON client over Playwright's APIRequestContext.
 * Adds bearer auth, JSON parsing, exact-origin restrictions and status checks.
 */
export class ApiClient {
  constructor(
    private readonly request: APIRequestContext,
    private readonly options: ApiClientOptions,
  ) {}

  private url(path: string): string {
    const base = new URL(this.options.baseURL);
    const target = new URL(path, base);
    if (target.origin !== base.origin || target.username || target.password) {
      throw new Error('API client does not permit cross-origin requests or URL credentials');
    }
    return target.href;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json', ...extra };
    if (this.options.token) headers.Authorization = `Bearer ${this.options.token}`;
    return headers;
  }

  async get<T = unknown>(path: string, params?: Record<string, string | number>): Promise<{ status: number; body: T; response: APIResponse }> {
    const response = await this.request.get(this.url(path), { headers: this.headers(), params, maxRedirects: 0 });
    return this.parse<T>(response);
  }

  async post<T = unknown>(path: string, data: unknown): Promise<{ status: number; body: T; response: APIResponse }> {
    const response = await this.request.post(this.url(path), { headers: this.headers({ 'Content-Type': 'application/json' }), data, maxRedirects: 0 });
    return this.parse<T>(response);
  }

  async put<T = unknown>(path: string, data: unknown): Promise<{ status: number; body: T; response: APIResponse }> {
    const response = await this.request.put(this.url(path), { headers: this.headers({ 'Content-Type': 'application/json' }), data, maxRedirects: 0 });
    return this.parse<T>(response);
  }

  async delete(path: string): Promise<{ status: number; response: APIResponse }> {
    const response = await this.request.delete(this.url(path), { headers: this.headers(), maxRedirects: 0 });
    return { status: response.status(), response };
  }

  /** Asserts the status and returns the parsed body, so specs read as one line per call. */
  async expectOk<T = unknown>(
    result: Promise<{ status: number; body: T; response: APIResponse }>,
    expectedStatus = 200,
  ): Promise<T> {
    const { status, body } = await result;
    expect(status, 'unexpected HTTP status (response body omitted to avoid sensitive logging)').toBe(expectedStatus);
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
