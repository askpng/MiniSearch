import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import viteBasicSSLPlugin from "@vitejs/plugin-basic-ssl";
import viteReactPlugin from "@vitejs/plugin-react";
import dotenv from "dotenv";
import getGitCommitHash from "helper-git-hash";
import { visualizer } from "rollup-plugin-visualizer";
import {
  defineConfig,
  type Plugin,
  type PreviewServer,
  type UserConfig,
  type ViteDevServer,
} from "vite";
import { lazyPlugins } from "vite-plus";

import {
  basePathRedirectServerHook,
  mountServerHookAtBase,
} from "./server/basePathServerHook.ts";
import { biEncoderServiceHook } from "./server/biEncoderServiceHook.ts";
import { cacheServerHook } from "./server/cacheServerHook.ts";
import { compressionServerHook } from "./server/compressionServerHook.ts";
import { configEndpointServerHook } from "./server/configEndpointServerHook.ts";
import { crossOriginServerHook } from "./server/crossOriginServerHook.ts";
import { faviconEndpointServerHook } from "./server/faviconEndpointServerHook.ts";
import { internalApiEndpointServerHook } from "./server/internalApiEndpointServerHook.ts";
import { pageContentEndpointServerHook } from "./server/pageContentEndpointServerHook.ts";
import { parseCommaSeparatedList } from "./server/parseCommaSeparatedList.ts";
import { rerankerServiceHook } from "./server/rerankerServiceHook.ts";
import { searchEndpointServerHook } from "./server/searchEndpointServerHook.ts";
import { statusEndpointServerHook } from "./server/statusEndpointServerHook.ts";
import { thumbnailEndpointServerHook } from "./server/thumbnailEndpointServerHook.ts";
import { validateAccessKeyServerHook } from "./server/validateAccessKeyServerHook.ts";
import { normalizeBasePath } from "./shared/basePath.ts";
import {
  resolveSourceCommitHash,
  SOURCE_COMMIT_FILE,
} from "./shared/buildSourceCommit.ts";

dotenv.config({ path: [".env", ".env.example"], quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CLIENT_ROOT = path.resolve(__dirname, "client");
const BUILD_OUT_DIR = path.resolve(CLIENT_ROOT, "dist");
const BASE_PATH_METADATA_FILE = "minisearch-build.json";

function readBakedBasePath(): string | null {
  let raw: string;
  try {
    raw = readFileSync(
      path.join(BUILD_OUT_DIR, BASE_PATH_METADATA_FILE),
      "utf8",
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }

  let metadata: unknown;
  try {
    metadata = JSON.parse(raw);
  } catch {
    throw new Error(
      `${BASE_PATH_METADATA_FILE} is not valid JSON; rebuild first`,
    );
  }

  if (
    typeof metadata !== "object" ||
    metadata === null ||
    !("basePath" in metadata) ||
    typeof metadata.basePath !== "string"
  ) {
    throw new Error(
      `${BASE_PATH_METADATA_FILE} has no base path; rebuild first`,
    );
  }

  return normalizeBasePath(metadata.basePath);
}

function resolveBasePath(isPreview: boolean): string {
  if (!isPreview) return normalizeBasePath(process.env.BASE_PATH);

  const baked = readBakedBasePath();
  if (!baked) {
    throw new Error(
      "No built base path was found. Run the build before starting the preview server.",
    );
  }

  const requested = process.env.BASE_PATH?.trim();
  if (requested) {
    const normalized = normalizeBasePath(requested);
    if (normalized !== baked) {
      throw new Error(
        `This build is mounted at ${baked}, not ${normalized}. BASE_PATH is read at build time; rebuild to change the mount point.`,
      );
    }
  }

  return baked;
}

function endpointServerPlugin(
  basePath: string,
  hook: (server: ViteDevServer | PreviewServer) => void,
  options?: { allowUnprefixed?: boolean },
): Pick<Plugin, "configureServer" | "configurePreviewServer"> {
  return {
    configureServer: mountServerHookAtBase(basePath, hook, options),
    configurePreviewServer: mountServerHookAtBase(basePath, hook, options),
  };
}

function basePathMetadataPlugin(basePath: string): Plugin {
  return {
    name: "emit-base-path-metadata",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: BASE_PATH_METADATA_FILE,
        source: `${JSON.stringify({ basePath })}\n`,
      });
    },
  };
}

/**
 * The source commit the deploy workflow left beside this copy of the
 * repository, or null in a build made straight from the source repository,
 * where there is nothing to record because the git hash is already the answer.
 */
function syncedSourceCommit(): string | null {
  try {
    return readFileSync(path.resolve(__dirname, SOURCE_COMMIT_FILE), "utf8");
  } catch (error) {
    // Only "it is not there" means a build made from the source repository.
    // Anything else is a file the build was told to read and could not, and
    // falling back would report the wrong commit as if it were the right one.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export default defineConfig(({ isPreview }): UserConfig => {
  const basePath = resolveBasePath(Boolean(isPreview));

  return {
    base: basePath,
    fmt: { sortImports: true },
    lint: {
      jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
      rules: {
        "vite-plus/prefer-vite-plus-imports": "error",
        /**
         * Catch clauses type their error as `unknown`, and the codebase logs
         * it through template literals. `allow` replaces the defaults, so the
         * built-in Error, URL and URLSearchParams are listed back alongside
         * `unknown`; the rule still catches objects, arrays and functions
         * interpolated into a string.
         */
        "typescript/restrict-template-expressions": [
          "warn",
          {
            allow: [
              {
                from: "lib",
                name: ["unknown", "Error", "URL", "URLSearchParams"],
              },
            ],
          },
        ],
      },
      /**
       * typeAware stays on (the type-aware rules are the value here), but
       * typeCheck is off: tsrs checks a file subset, and a subset that holds
       * vite.config.ts without server/helper-git-hash.d.ts reports TS7016
       * for the ambient declaration, which breaks the pre-commit hook on a
       * file set that is type-clean under `tsc -p tsconfig.node.json`. The
       * three `tsc` runs in `npm run lint` are the typecheck gate.
       */
      options: { typeAware: true, typeCheck: false },
    },
    /**
     * What the pre-commit hook checks on staged JS/TS files
     * (`.vite-hooks/pre-commit` runs `vp staged`). The old Husky hook ran
     * `biome check --write --staged`; `vp check --fix` is the Vite+
     * equivalent, and lint-staged re-stages the formatted files itself.
     */
    staged: {
      "*.{ts,tsx,js,jsx,mjs,cjs}": "vp check --fix",
    },
    /**
     * The workers are created with `type: "module"`. Module workers need
     * Chrome 80, Safari 15 or Firefox 114.
     */
    worker: { format: "es" as const },
    root: CLIENT_ROOT,
    define: {
      VITE_BUILD_DATE_TIME: Date.now(),
      VITE_COMMIT_SHORT_HASH: JSON.stringify(
        resolveSourceCommitHash({
          syncedCommit: syncedSourceCommit(),
          gitHash: getGitCommitHash({ short: true }),
        }),
      ),
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "client"),
        "@/modules": path.resolve(__dirname, "client/modules"),
        "@/components": path.resolve(__dirname, "client/components"),
        "@/hooks": path.resolve(__dirname, "client/hooks"),
        "@shared": path.resolve(__dirname, "shared"),
        "@root": path.resolve(__dirname),
      },
    },
    server: {
      host: process.env.HOST,
      port: process.env.PORT ? Number(process.env.PORT) : undefined,
      hmr: {
        port: process.env.HMR_PORT ? Number(process.env.HMR_PORT) : undefined,
      },
      fs: {
        allow: [
          path.resolve(__dirname, "shared"),
          path.resolve(__dirname, "client"),
          path.resolve(__dirname),
        ],
      },
    },
    preview: {
      host: process.env.HOST,
      port: process.env.PORT ? Number(process.env.PORT) : undefined,
      allowedHosts: process.env.ALLOWED_HOSTS
        ? parseCommaSeparatedList(process.env.ALLOWED_HOSTS)
        : true,
    },
    build: {
      target: "esnext",
      chunkSizeWarningLimit: 5000,
    },
    plugins: lazyPlugins(() => [
      process.env.BASIC_SSL === "true" ? viteBasicSSLPlugin() : undefined,
      viteReactPlugin(),
      {
        name: "configure-server-compression",
        configureServer: compressionServerHook,
        configurePreviewServer: compressionServerHook,
      },
      {
        name: "configure-server-cross-origin-isolation",
        configureServer: crossOriginServerHook,
        configurePreviewServer: crossOriginServerHook,
      },
      {
        name: "configure-server-base-path-redirect",
        configureServer: (server) =>
          basePathRedirectServerHook(server, basePath),
        configurePreviewServer: (server) =>
          basePathRedirectServerHook(server, basePath),
      },
      {
        name: "configure-server-config-endpoint",
        ...endpointServerPlugin(basePath, configEndpointServerHook),
      },
      {
        name: "configure-server-search-endpoint",
        ...endpointServerPlugin(basePath, searchEndpointServerHook),
      },
      {
        name: "configure-server-page-content-endpoint",
        ...endpointServerPlugin(basePath, pageContentEndpointServerHook),
      },
      {
        name: "configure-server-thumbnail-endpoint",
        ...endpointServerPlugin(basePath, thumbnailEndpointServerHook),
      },
      {
        name: "configure-server-favicon-endpoint",
        ...endpointServerPlugin(basePath, faviconEndpointServerHook),
      },
      {
        name: "configure-server-status-endpoint",
        ...endpointServerPlugin(basePath, statusEndpointServerHook, {
          allowUnprefixed: true,
        }),
      },
      {
        name: "configure-server-cache",
        configurePreviewServer: cacheServerHook,
      },
      {
        name: "configure-server-validate-access-key",
        ...endpointServerPlugin(basePath, validateAccessKeyServerHook),
      },
      {
        name: "configure-server-internal-api-endpoint",
        ...endpointServerPlugin(basePath, internalApiEndpointServerHook),
      },
      {
        name: "configure-server-bi-encoder-service",
        configureServer: biEncoderServiceHook,
        configurePreviewServer: biEncoderServiceHook,
      },
      {
        name: "configure-server-reranker-service",
        configureServer: rerankerServiceHook,
        configurePreviewServer: rerankerServiceHook,
      },
      basePathMetadataPlugin(basePath),
      visualizer({
        filename: "vite-build-stats.html",
      }),
    ]),
  };
});
