/**
 * TDD: fetchPindicaJson — retry em 503 / timeout.
 * Mock de globalThis.fetch — sem rede, sem DB.
 */

import { describe, expect, it, beforeEach, afterEach } from "bun:test";
import { fetchPindicaJson } from "../src/sources/ine/connector";

// Helper para criar uma resposta mock
function mockResponse(status: number, body?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("fetchPindicaJson", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("A: 503 na 1ª chamada, sucesso na 2ª — devolve array e fetch chamado 2×", async () => {
    const payload = [{ Dados: {} }];
    let callCount = 0;

    globalThis.fetch = async (_url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
      callCount++;
      if (callCount === 1) {
        return mockResponse(503) as unknown as Response;
      }
      return mockResponse(200, payload) as unknown as Response;
    };

    const result = await fetchPindicaJson("X", { retries: 1, timeoutMs: 1000, backoffMs: 10 });

    expect(callCount).toBe(2);
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual(payload);
  });

  it("B: ambas as chamadas → 503; devolve null após 2 tentativas", async () => {
    let callCount = 0;

    globalThis.fetch = async (_url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
      callCount++;
      return mockResponse(503) as unknown as Response;
    };

    const result = await fetchPindicaJson("Y", { retries: 1, timeoutMs: 1000, backoffMs: 10 });

    expect(callCount).toBe(2);
    expect(result).toBeNull();
  });

  it("C: sucesso na 1ª chamada — devolve array com 1 tentativa", async () => {
    const payload = [{ Dados: { "2023": [] } }];
    let callCount = 0;

    let fetchedUrl = "";
    globalThis.fetch = async (url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
      callCount++;
      fetchedUrl = String(url);
      return mockResponse(200, payload) as unknown as Response;
    };

    const result = await fetchPindicaJson("Z", { retries: 1, timeoutMs: 1000, backoffMs: 10 });

    expect(callCount).toBe(1);
    expect(fetchedUrl).toContain("Dim1=T");
    expect(result).toEqual(payload);
  });

  it("D: resposta ok mas JSON não é array — devolve null", async () => {
    globalThis.fetch = async (_url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
      return mockResponse(200, { error: "not an array" }) as unknown as Response;
    };

    const result = await fetchPindicaJson("W", { retries: 0, timeoutMs: 1000, backoffMs: 10 });

    expect(result).toBeNull();
  });

  it("E: fetch lança erro de rede — retenta e devolve null se falhar sempre", async () => {
    let callCount = 0;

    globalThis.fetch = async (_url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
      callCount++;
      throw new TypeError("Failed to fetch");
    };

    const result = await fetchPindicaJson("V", { retries: 1, timeoutMs: 1000, backoffMs: 10 });

    expect(callCount).toBe(2);
    expect(result).toBeNull();
  });
});
