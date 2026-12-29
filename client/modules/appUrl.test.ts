import { afterEach, describe, expect, it, vi } from "vite-plus/test";

afterEach(() => {
  vi.unstubAllEnvs();
});

async function importAppUrl() {
  vi.resetModules();
  return import("./appUrl");
}

describe("appUrl", () => {
  it("resolves application paths at the root deployment", async () => {
    const { appUrl, routerBasePath } = await importAppUrl();

    expect(appUrl("api/config").toString()).toBe(
      `${self.location.origin}/api/config`,
    );
    expect(routerBasePath).toBe("");
  });

  it("keeps paths and the router under a configured subpath", async () => {
    vi.stubEnv("BASE_URL", "/minisearch/");
    const { appUrl, routerBasePath } = await importAppUrl();

    expect(appUrl("search/text").pathname).toBe("/minisearch/search/text");
    expect(appUrl("/api/config").pathname).toBe("/minisearch/api/config");
    expect(routerBasePath).toBe("/minisearch");
  });
});
