import { api, ApiError, errorMessage, onSessionExpired } from "./api";

interface FakeResponse {
  ok: boolean;
  status: number;
  statusText: string;
  text: () => Promise<string>;
}

const jsonResponse = (body: unknown, status = 200): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: status >= 400 ? "Error" : "OK",
  text: async () => JSON.stringify(body),
});

const fetchMock = jest.fn();

beforeEach(() => {
  fetchMock.mockReset();
  (globalThis as unknown as { fetch: typeof fetch }).fetch =
    fetchMock as unknown as typeof fetch;
});

describe("api()", () => {
  it("returns the parsed body of a successful request", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    await expect(api<{ ok: boolean }>("/documents")).resolves.toEqual({
      ok: true,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/documents",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("sends a JSON body and maps a failure to ApiError", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: "Name is required", errors: [] }, 400),
    );

    await expect(api("/documents", { body: {} })).rejects.toMatchObject({
      name: "ApiError",
      status: 400,
      message: "Name is required",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/documents",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("refreshes the session once and retries the request after a 401", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ message: "Unauthorized" }, 401))
      .mockResolvedValueOnce(jsonResponse({ user: { id: "u1" } }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    await expect(api("/dashboard")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/refresh");
  });

  it("shares a single refresh between requests that fail together", async () => {
    const attempts: Record<string, number> = {};
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/auth/refresh") {
        return Promise.resolve(jsonResponse({ user: { id: "u1" } }));
      }
      attempts[url] = (attempts[url] ?? 0) + 1;
      return Promise.resolve(
        attempts[url] === 1
          ? jsonResponse({ message: "Unauthorized" }, 401)
          : jsonResponse({ ok: true }),
      );
    });

    await Promise.all([api("/a"), api("/b")]);

    const refreshes = fetchMock.mock.calls.filter(
      ([url]) => url === "/api/auth/refresh",
    );
    expect(refreshes).toHaveLength(1);
  });

  it("notifies listeners when the refresh token is no longer valid", async () => {
    const listener = jest.fn();
    const unsubscribe = onSessionExpired(listener);
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ message: "Unauthorized" }, 401))
      .mockResolvedValueOnce(jsonResponse({ message: "Unauthorized" }, 401));

    await expect(api("/dashboard")).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it("reports a network failure as status 0", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(api("/documents")).rejects.toMatchObject({
      status: 0,
      message: "Could not reach the server. Check your connection and try again.",
    });
  });
});

describe("errorMessage()", () => {
  it("explains rate limiting", () => {
    expect(errorMessage(new ApiError(429, "Too many requests"))).toBe(
      "Too many requests. Please wait a minute and try again.",
    );
  });

  it("falls back for unknown errors", () => {
    expect(errorMessage(new Error("boom"))).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
