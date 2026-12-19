import { existsSync } from "node:fs";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

// Vite only exposes .env to client code. The server reads its settings from
// process.env, so load them there too. `npm start` does this with a Node flag,
// and tests never load .env.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  plugins: [tailwindcss(), reactRouter(), tsconfigPaths()],
});
