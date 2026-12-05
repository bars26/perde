import { mkdirSync, writeFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/** Development only: capture.html posts demo-video frames and sound here; they are saved under capture/. */
const saveCaptures: Plugin = {
  name: "save-captures",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/__capture", (req, res) => {
      const name = new URL(req.url ?? "", "http://x").searchParams.get("name") ?? "";
      if (req.method !== "POST" || !/^[\w.-]+\.(jpg|wav)$/.test(name)) {
        res.statusCode = 400;
        return res.end();
      }
      const parts: Buffer[] = [];
      req.on("data", (c: Buffer) => parts.push(c));
      req.on("end", () => {
        const dir = name.startsWith("frame-") ? "capture/frames" : "capture";
        mkdirSync(dir, { recursive: true });
        writeFileSync(`${dir}/${name}`, Buffer.concat(parts));
        res.end("ok");
      });
    });
  },
};

export default defineConfig({
  base: "./",
  plugins: [saveCaptures],
  build: {
    outDir: "dist",
    target: "es2022",
    assetsInlineLimit: 0,
    rollupOptions: { input: { main: "index.html", booth: "booth.html", board: "board.html" } },
  },
});
