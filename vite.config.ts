import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

// react-remove-scroll's es2015 build imports tslib. Rolldown resolves that file
// from its real path inside pnpm's store and then cannot see the sibling tslib
// link. Pin the bare import to the ESM build so the client bundle does not
// depend on that walk.
// Locate the file on disk. require.resolve() runs after @tailwindcss/node
// registers a module resolve hook, and that hook cannot see the package when
// Vite evaluates this config from node_modules/.vite-temp on Vercel.
const tslib = tslibEsm();

function tslibEsm(): string {
  const root = import.meta.dirname;
  const direct = join(root, "node_modules", "tslib", "tslib.es6.mjs");
  if (existsSync(direct)) return direct;
  const store = join(root, "node_modules", ".pnpm");
  if (existsSync(store)) {
    for (const name of readdirSync(store)) {
      if (!name.startsWith("tslib@")) continue;
      const nested = join(store, name, "node_modules", "tslib", "tslib.es6.mjs");
      if (existsSync(nested)) return nested;
    }
  }
  throw new Error("tslib ESM build was not installed (tslib.es6.mjs).");
}

// Notes:
// - Never set ssr.external or resolve.external: edge workers have no runtime module
//   resolution, so the build fails.
// - Don't add response compression (compressPublicAssets, vite-plugin-compression);
//   hosting compresses at the edge.
export default defineConfig(({ command }) => ({
  plugins: [
    tailwindcss(),
    tanstackStart({
      // Use src/server.ts (our SSR error wrapper) as the server entry.
      server: { entry: "server" },
      importProtection: {
        behavior: "error",
        client: {
          files: ["**/server/**"],
          specifiers: ["server-only"],
        },
      },
    }),
    // Nitro produces the deployable server output; only needed for builds.
    // Set NITRO_PRESET (e.g. "vercel", "netlify", "node-server") to pick a target.
    ...(command === "build" ? [nitro({ defaultPreset: "vercel" })] : []),
    viteReact(),
  ],
  css: { transformer: "lightningcss" },
  resolve: {
    tsconfigPaths: true,
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      { find: /^tslib$/, replacement: tslib },
    ],
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      // query-core is intentionally not listed: it isn't a direct dependency, so dedupe would
      // resolve it from any parent node_modules instead of react-query's own copy.
      "@tanstack/react-query",
    ],
  },
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
    ],
  },
  server: {
    host: "::",
    port: 8080,
  },
}));
