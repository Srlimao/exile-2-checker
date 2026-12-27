import { describe, expect, it } from "vitest";
import { parseTradeResponse } from "./common";

describe("parseTradeResponse", () => {
  it("returns parsed JSON payload on HTTP 200", async () => {
    const response = new Response(
      JSON.stringify({ id: "abc", result: ["1"], total: 1 }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

    await expect(
      parseTradeResponse<{ id: string; result: string[]; total: number }>(
        response,
      ),
    ).resolves.toEqual({ id: "abc", result: ["1"], total: 1 });
  });

  it("throws exact GGG message on JSON error without 401/403 status", async () => {
    const response = new Response(
      JSON.stringify({ error: { code: 2, message: "Query is too complex." } }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );

    await expect(parseTradeResponse(response)).rejects.toThrow(
      "Query is too complex.",
    );
  });

  it("appends Browser/Retry guidance on HTTP 401/403 JSON error", async () => {
    const response403 = new Response(
      JSON.stringify({ error: { code: 1, message: "Unauthorized" } }),
      { status: 403, headers: { "Content-Type": "application/json" } },
    );
    const response401 = new Response(
      JSON.stringify({ error: { code: 1, message: "Forbidden" } }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );

    await expect(parseTradeResponse(response403)).rejects.toThrow(
      'Unauthorized. Click "Browser" to verify/sign in, then click "Retry".',
    );
    await expect(parseTradeResponse(response401)).rejects.toThrow(
      'Forbidden. Click "Browser" to verify/sign in, then click "Retry".',
    );
  });

  it("throws clear Cloudflare/sign-in error on HTTP 403 HTML", async () => {
    const response = new Response(
      "<!DOCTYPE html><title>Just a moment...</title>",
      { status: 403, headers: { "Content-Type": "text/html" } },
    );

    await expect(parseTradeResponse(response)).rejects.toThrow(
      'Blocked by Cloudflare or sign-in required (HTTP 403). Click "Browser" to verify/sign in, then click "Retry".',
    );
  });

  it("throws clear unexpected-response error on HTTP 502 non-JSON text", async () => {
    const response = new Response("Bad Gateway", {
      status: 502,
      headers: { "Content-Type": "text/plain" },
    });

    await expect(parseTradeResponse(response)).rejects.toThrow(
      'Unexpected response from trade site (HTTP 502). Click "Browser" to check, then click "Retry".',
    );
  });
});
