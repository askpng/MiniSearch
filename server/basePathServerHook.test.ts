import type { IncomingMessage } from "node:http";

import type { Connect } from "vite";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  basePathRedirectServerHook,
  publicBasePathOf,
  withBasePathServer,
} from "./basePathServerHook";
import { createResponse } from "./hookTestUtils";

function createServer() {
  const use = vi.fn();
  const server = { middlewares: { use } } as unknown as {
    middlewares: Connect.Server;
  };
  return { server, use };
}

function request(url: string): IncomingMessage {
  return { url, headers: {} } as IncomingMessage;
}

const response = createResponse();

describe("basePathRedirectServerHook", () => {
  it("redirects the bare subpath to the trailing-slash form with its query", () => {
    const { server, use } = createServer();
    basePathRedirectServerHook(server, "/minisearch/");
    const redirectResponse = createResponse();

    const next = vi.fn();
    use.mock.calls[0][0](
      { url: "/minisearch?q=hello", method: "GET" },
      redirectResponse,
      next,
    );

    expect(redirectResponse.statusCode).toBe(308);
    expect(redirectResponse.setHeader).toHaveBeenCalledWith(
      "Location",
      "/minisearch/?q=hello",
    );
    expect(redirectResponse.end).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });

  it("leaves other methods and paths to the next middleware", () => {
    const { server, use } = createServer();
    basePathRedirectServerHook(server, "/minisearch/");
    const next = vi.fn();

    use.mock.calls[0][0](
      { url: "/minisearch", method: "POST" },
      response,
      next,
    );
    use.mock.calls[0][0](
      { url: "/minisearch/?q=hello", method: "GET" },
      response,
      next,
    );

    expect(next).toHaveBeenCalledTimes(2);
  });
});

describe("withBasePathServer", () => {
  it("hands the endpoint its root-relative URL and restores it before next", () => {
    const { server, use } = createServer();
    const seen: Array<{ url?: string; basePath: string }> = [];
    withBasePathServer(server, "/minisearch/").middlewares.use(
      (incoming, _response, next) => {
        seen.push({
          url: incoming.url,
          basePath: publicBasePathOf(incoming),
        });
        next();
      },
    );

    const incoming = request("/minisearch/search/text?q=hello");
    let downstreamUrl: string | undefined;
    use.mock.calls[0][0](incoming, response, () => {
      downstreamUrl = incoming.url;
    });

    expect(seen).toEqual([
      { url: "/search/text?q=hello", basePath: "/minisearch/" },
    ]);
    expect(incoming.url).toBe("/minisearch/search/text?q=hello");
    expect(downstreamUrl).toBe("/minisearch/search/text?q=hello");
  });

  it("does not claim an unprefixed request or a path with a similar prefix", () => {
    const { server, use } = createServer();
    const handler = vi.fn();
    withBasePathServer(server, "/minisearch/").middlewares.use(handler);

    const unprefixed = request("/search/text?q=hello");
    const next = vi.fn();
    use.mock.calls[0][0](unprefixed, response, next);
    use.mock.calls[0][0](request("/minisearch-other/"), response, next);

    expect(handler).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(2);
    expect(unprefixed.url).toBe("/search/text?q=hello");
  });

  it("serves an opted-in endpoint both with and without the prefix", () => {
    const { server, use } = createServer();
    const handler = vi.fn();
    withBasePathServer(server, "/minisearch/", {
      allowUnprefixed: true,
    }).middlewares.use(handler);

    const next = vi.fn();
    use.mock.calls[0][0](request("/minisearch/status"), response, next);
    use.mock.calls[0][0](request("/status"), response, next);

    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler.mock.calls[0][0].url).toBe("/status");
    expect(handler.mock.calls[1][0].url).toBe("/status");
  });

  it("restores the URL and forwards an async failure to next", async () => {
    const { server, use } = createServer();
    const failure = new Error("failed");
    withBasePathServer(server, "/minisearch/").middlewares.use(async () => {
      throw failure;
    });

    const incoming = request("/minisearch/api/config");
    const next = vi.fn();
    await (use.mock.calls[0][0](incoming, response, next) as Promise<void>);

    expect(incoming.url).toBe("/minisearch/api/config");
    expect(next).toHaveBeenCalledWith(failure);
  });

  it("leaves the server untouched at the root", () => {
    const { server } = createServer();
    expect(withBasePathServer(server, "/")).toBe(server);
  });
});
