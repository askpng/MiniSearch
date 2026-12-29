import type { IncomingMessage, ServerResponse } from "node:http";

import type { Connect, PreviewServer, ViteDevServer } from "vite";

import { normalizeBasePath } from "../shared/basePath.ts";

const PUBLIC_BASE_PATH = Symbol("publicBasePath");

type RequestWithPublicBasePath = IncomingMessage & {
  [PUBLIC_BASE_PATH]?: string;
};

/**
 * The public mount point recorded while the endpoint wrapper handled this
 * request. Code that renders an application link reads this instead of the
 * stripped URL the endpoint handler sees.
 */
export function publicBasePathOf(request?: IncomingMessage): string {
  return (
    (request as RequestWithPublicBasePath | undefined)?.[PUBLIC_BASE_PATH] ??
    "/"
  );
}

function withPublicBasePath(request: IncomingMessage, basePath: string): void {
  (request as RequestWithPublicBasePath)[PUBLIC_BASE_PATH] = basePath;
}

interface BasePathServer {
  middlewares: Connect.Server;
}

interface MountOptions {
  allowUnprefixed?: boolean;
}

/**
 * Makes endpoint hooks see the same root-relative URL they would serve at `/`.
 * Only requests under the configured base are handed to the hook, unless the
 * hook opts into unprefixed requests as the health endpoint does. The request
 * URL is restored before `next` runs so Vite's static and HTML middlewares
 * still see the public path.
 */
export function withBasePathServer<T extends BasePathServer>(
  server: T,
  basePath: string,
  { allowUnprefixed = false }: MountOptions = {},
): T {
  const normalizedBasePath = normalizeBasePath(basePath);
  if (normalizedBasePath === "/") return server;

  const wrapHandler = (
    handler: Connect.NextHandleFunction,
  ): Connect.NextHandleFunction => {
    const wrapped = (
      request: IncomingMessage,
      response: ServerResponse,
      next: Connect.NextFunction,
    ) => {
      const requestUrl = request.url;
      let handlerUrl: string | undefined;

      if (requestUrl?.startsWith(normalizedBasePath)) {
        handlerUrl = `/${requestUrl.slice(normalizedBasePath.length)}`;
      } else if (allowUnprefixed) {
        handlerUrl = requestUrl;
      }

      if (handlerUrl === undefined) {
        next();
        return;
      }

      const originalUrl = request.url;
      withPublicBasePath(request, normalizedBasePath);
      request.url = handlerUrl;

      let settled = false;
      const settle = (error?: unknown) => {
        if (settled) return;
        settled = true;
        request.url = originalUrl;
        next(error);
      };

      try {
        // Async endpoint handlers are typed as returning void by Connect.
        const result = (
          handler as (
            request: IncomingMessage,
            response: ServerResponse,
            next: Connect.NextFunction,
          ) => unknown
        )(request, response, settle);
        if (
          result !== undefined &&
          typeof (result as PromiseLike<unknown>).then === "function"
        ) {
          return Promise.resolve(result).catch(settle);
        }
        return result;
      } catch (error) {
        settle(error);
      }
    };

    return wrapped as Connect.NextHandleFunction;
  };

  const middlewares = new Proxy(server.middlewares, {
    get(target, property) {
      if (property !== "use") {
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      }

      return (...args: unknown[]) => {
        const wrappedArgs = args.map((arg) =>
          typeof arg === "function"
            ? wrapHandler(arg as Connect.NextHandleFunction)
            : arg,
        );
        return (target.use as (...items: unknown[]) => unknown)(...wrappedArgs);
      };
    },
  });

  return new Proxy(server, {
    get(target, property, receiver) {
      if (property === "middlewares") return middlewares;
      return Reflect.get(target, property, receiver);
    },
  });
}

/** Sends `/minisearch` to `/minisearch/`, keeping the query string intact. */
export function basePathRedirectServerHook<T extends BasePathServer>(
  server: T,
  basePath: string,
): void {
  const normalizedBasePath = normalizeBasePath(basePath);
  if (normalizedBasePath === "/") return;

  const pathWithoutTrailingSlash = normalizedBasePath.slice(0, -1);
  server.middlewares.use((request, response, next) => {
    if (request.method !== "GET" && request.method !== "HEAD") return next();

    const requestUrl = request.url;
    const queryStart = requestUrl?.indexOf("?") ?? -1;
    const pathname =
      queryStart === -1 ? requestUrl : requestUrl?.slice(0, queryStart);
    if (pathname !== pathWithoutTrailingSlash) return next();

    const query =
      queryStart === -1 ? "" : (requestUrl?.slice(queryStart) ?? "");
    response.statusCode = 308;
    response.setHeader("Location", `${normalizedBasePath}${query}`);
    response.end();
  });
}

/** Registers a Vite server hook with its endpoint handlers mounted at the base path. */
export function mountServerHookAtBase<T extends ViteDevServer | PreviewServer>(
  basePath: string,
  hook: (server: T) => void,
  options?: MountOptions,
): (server: T) => void {
  return (server) => {
    hook(withBasePathServer(server, basePath, options));
  };
}
