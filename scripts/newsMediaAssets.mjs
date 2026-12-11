// Legt die kurzen Filme für „Neu in Schlagfertig“ als /news/*.webp in den Build (und in `npm run dev`).
// Die Dateien liegen als Base64-Text in src/lib/news-media/*.webp.b64 (reiner Text lässt sich überall
// einchecken und reviewen); hier werden sie nur entpackt. Nichts davon landet im JavaScript-Paket.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = new URL("../src/lib/news-media/", import.meta.url);

export function newsMediaFiles() {
  return readdirSync(fileURLToPath(DIR))
    .filter((f) => f.endsWith(".webp.b64"))
    .map((f) => ({ name: f.replace(/\.b64$/, ""), data: Buffer.from(readFileSync(new URL(f, DIR), "utf8").trim(), "base64") }));
}

export function newsMediaAssets() {
  return {
    name: "sf-news-media",
    generateBundle() {
      for (const f of newsMediaFiles()) this.emitFile({ type: "asset", fileName: `news/${f.name}`, source: f.data });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/news\/([\w.-]+\.webp)(\?.*)?$/.exec(req.url || "");
        const f = m && newsMediaFiles().find((x) => x.name === m[1]);
        if (!f) return next();
        res.setHeader("Content-Type", "image/webp");
        res.end(f.data);
      });
    },
  };
}
