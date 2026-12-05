import { defineConfig, mergeConfig } from "vitest/config";
import vite from "./vite.config";

// The bot tests simulate many seconds of play; a busy laptop can need more than the 5 s default.
export default mergeConfig(vite, defineConfig({ test: { testTimeout: 30_000 } }));
