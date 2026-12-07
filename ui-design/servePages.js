import fs from "node:fs";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
const root = path.dirname(fileURLToPath(import.meta.url));
const digest = (value) => createHash("sha256").update(value).digest();

// Kept separate from the API/auth layer: Studio access never grants an app role.
export function serveUiPage(req, res, pathname) {
  // "/app/*" are the app's real URLs (web_shell.js: /app/mam, /app/quan, /app/mon/<id>…):
  // same page, the client opens the screen. Only plain path segments, no file names.
  const isAppPath = /^\/app\/[A-Za-z0-9_\-\/%]{1,200}$/.test(pathname) && !/\.\w{1,5}$/.test(pathname);
  if (!["/", "/app", "/studio"].includes(pathname) && !isAppPath) return false;
  if (!["GET", "HEAD"].includes(req.method)) {
    res.writeHead(405, { Allow: "GET, HEAD", "Cache-Control": "no-store" });
    res.end();
    return true;
  }
  const isStudio = pathname === "/studio";
  res.setHeader("Cache-Control", "no-store");
  if (isStudio) {
    res.setHeader("Vary", "Authorization");
    const password = process.env.STUDIO_PASSWORD;
    if (!password) {
      res.writeHead(404);
      res.end("Not Found");
      return true;
    }
    let supplied = "";
    const auth = req.headers.authorization || "";
    if (/^Basic /i.test(auth)) {
      const credentials = Buffer.from(auth.slice(6), "base64").toString("utf8");
      const separator = credentials.indexOf(":");
      if (separator >= 0) supplied = credentials.slice(separator + 1);
    }
    if (!timingSafeEqual(digest(supplied), digest(password))) {
      res.writeHead(401, {
        "WWW-Authenticate":
          'Basic realm="Taste of Vietnam Studio", charset="UTF-8"',
      });
      res.end("Studio requires a password");
      return true;
    }
  }
  // sweep-core (W-S01 first load): the bundle is ~3.9 MB; gzip (cached per file version) sends ~2.2 MB.
  // (Studio keeps its plain answer and its "Vary: Authorization".)
  const gz = !isStudio && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...(isStudio ? {} : { Vary: "Accept-Encoding" }), ...(gz ? { "Content-Encoding": "gzip" } : {}) });
  if (req.method === "HEAD") return res.end(), true;
  // Product routes run in consumer mode (ui-design/src/consumer_mode.js hides screen codes).
  // "/?studio=1" shows the codes only outside production: the page gets a dev marker.
  const dev = !isStudio && process.env.NODE_ENV !== "production";
  const body = pageBody(dev);
  res.end(gz ? body.gz : body.raw);
  return true;
}
const cache = new Map();
function pageBody(dev) {
  const file = path.join(root, "index.html");
  const v = fs.statSync(file).mtimeMs + ":" + dev;
  const hit = cache.get(dev);
  if (hit && hit.v === v) return hit;
  let html = fs.readFileSync(file, "utf8");
  if (dev) html = html.replace(/<head([^>]*)>/i, '<head$1><meta name="tov-studio-dev" content="1">');
  const raw = Buffer.from(html, "utf8");
  const entry = { v, raw, gz: zlib.gzipSync(raw, { level: 6 }) };
  cache.set(dev, entry);
  return entry;
}
