// Public directory contains browser assets only; no database or credentials.
import {defineConfig} from "vite";
import {cloudflare} from "@cloudflare/vite-plugin";
export default defineConfig({publicDir:"terminal",plugins:[cloudflare()]});
