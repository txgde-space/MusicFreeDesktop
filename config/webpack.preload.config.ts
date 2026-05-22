import type { Configuration, ExternalItemFunctionData } from "webpack";
import { builtinModules } from "module";
import path from "path";

import { rules } from "./webpack.rules";

const nodeBuiltins = new Set([
  ...builtinModules,
  ...builtinModules.map((mod) => `node:${mod}`),
  "original-fs",
]);

const preloadExternals = (
  { request }: ExternalItemFunctionData,
  callback: (err?: Error, result?: string) => void,
) => {
  if (request && nodeBuiltins.has(request)) {
    callback(undefined, `commonjs2 ${request}`);
    return;
  }

  callback();
};

export const preloadConfig: Configuration = {
  module: {
    rules,
  },
  resolve: {
    extensions: [".js", ".ts", ".jsx", ".tsx", ".css", ".scss", ".json", ".node"],
    alias: {
      "@": path.join(__dirname, "../src"),
      "@renderer": path.join(__dirname, "../src/renderer"),
      "@renderer-lrc": path.join(__dirname, "../src/renderer-lrc"),
      "@shared": path.join(__dirname, "../src/shared"),
    },
  },
  externals: [preloadExternals],
};
