import { describe, expect, it } from "vite-plus/test";

import { joinBasePath, normalizeBasePath } from "./basePath";

describe("normalizeBasePath", () => {
  it.each([undefined, "", "/", "  "])("treats %j as the root", (value) => {
    expect(normalizeBasePath(value)).toBe("/");
  });

  it.each([
    ["/minisearch", "/minisearch/"],
    ["/minisearch/", "/minisearch/"],
    [" /tools/mini-search/ ", "/tools/mini-search/"],
  ])("normalizes %j to %j", (value, expected) => {
    expect(normalizeBasePath(value)).toBe(expected);
  });

  it.each([
    "minisearch/",
    "/minisearch?q=1",
    "/minisearch#section",
    "/minisearch//tools",
    "/minisearch/../tools",
    "/minisearch/./tools",
    "/mini search/",
    "/mini%20search/",
  ])("rejects %j", (value) => {
    expect(() => normalizeBasePath(value)).toThrow("BASE_PATH");
  });
});

describe("joinBasePath", () => {
  it("keeps application paths under a subpath", () => {
    expect(joinBasePath("/minisearch/", "/search/text?q=test")).toBe(
      "/minisearch/search/text?q=test",
    );
    expect(joinBasePath("/tools/minisearch/", "favicon.png")).toBe(
      "/tools/minisearch/favicon.png",
    );
  });

  it("keeps the root deployment unchanged", () => {
    expect(joinBasePath("/", "/api/config")).toBe("/api/config");
    expect(joinBasePath("/", "")).toBe("/");
  });
});
