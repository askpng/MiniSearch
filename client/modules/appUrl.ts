import { joinBasePath, normalizeBasePath } from "@shared/basePath";

const APP_BASE_PATH = normalizeBasePath(import.meta.env.BASE_URL);

/** An absolute URL for a path served by this MiniSearch instance. */
export function appUrl(appPath: string): URL {
  return new URL(joinBasePath(APP_BASE_PATH, appPath), self.location.origin);
}

/** Wouter expects its base without a trailing slash, and omits the root. */
export const routerBasePath =
  APP_BASE_PATH === "/" ? "" : APP_BASE_PATH.slice(0, -1);
