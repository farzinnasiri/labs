import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "labs",
    compatibilityDate: "2026-12-01",
    domains: ["labs.farzin.space"],
    assets: { notFoundHandling: "404-page" },
  },
});
