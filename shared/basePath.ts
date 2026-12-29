const BASE_PATH_SEGMENT = /^[A-Za-z0-9._~-]+$/;

/**
 * Normalizes the public mount point to a path with one leading and one trailing
 * slash. The root stays `/`; empty input means the root so an unset build
 * variable uses the existing deployment.
 */
export function normalizeBasePath(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "/";
  if (!trimmed.startsWith("/")) {
    throw new Error("BASE_PATH must start with a slash");
  }

  const segments = trimmed.slice(1).split("/");
  if (segments.at(-1) === "") segments.pop();
  if (segments.length === 0) return "/";

  for (const segment of segments) {
    if (
      segment === "." ||
      segment === ".." ||
      !BASE_PATH_SEGMENT.test(segment)
    ) {
      throw new Error(
        "BASE_PATH may contain only letters, digits, dots, hyphens, underscores and tildes in its path segments",
      );
    }
  }

  return `/${segments.join("/")}/`;
}

/**
 * Joins an application-relative path to a normalized base path. A leading
 * slash on the application path is accepted and discarded so callers cannot
 * accidentally reset the URL to the origin root.
 */
export function joinBasePath(basePath: string, appPath: string): string {
  return `${normalizeBasePath(basePath)}${appPath.replace(/^\/+/, "")}`;
}
