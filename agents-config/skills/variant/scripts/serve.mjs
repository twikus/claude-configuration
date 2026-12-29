#!/usr/bin/env node
// Serves a real page with the variant bar on top, and saves the user's choice.
//   node serve.mjs <config.json> --target <http://localhost:3000 | https://site.com | ./folder> [--port 3410]
// The config is read again on every page load. "Choose" writes <config>.choice.json next to it.
import { createReadStream } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import { dirname, extname, isAbsolute, join, normalize, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { target: { type: "string" }, port: { type: "string", default: process.env.PORT ?? "3410" }, host: { type: "string", default: "127.0.0.1" } },
});
const configPath = positionals[0] && resolve(positionals[0]);
if (!configPath || !values.target) {
  console.error("usage: serve.mjs <config.json> --target <url or folder> [--port 3410]");
  process.exit(1);
}
const choicePath = configPath.replace(/(\.json)?$/, ".choice.json");
const barPath = join(dirname(fileURLToPath(import.meta.url)), "../assets/variant-bar.js");
const origin = /^https?:/.test(values.target) ? new URL(values.target).origin : null;
const folder = origin ? null : resolve(values.target);
const isLocal = origin && /^(localhost|127\.|\[::1\])/.test(new URL(origin).hostname);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
const DROP = new Set(["content-encoding", "content-length", "transfer-encoding", "connection", "content-security-policy", "strict-transport-security", "alt-svc", "set-cookie"]);

async function inject(html) {
  const config = { ...JSON.parse(await readFile(configPath, "utf8")), saveUrl: "/__variant/choice" };
  const tags = `<script>window.__VARIANT_CONFIG__=${JSON.stringify(config).replaceAll("<", "\\u003c")}</script><script src="/__variant/bar.js" defer></script>`;
  return html.includes("</head>") ? html.replace("</head>", () => `${tags}</head>`) : tags + html;
}

const body = async (req, limit) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > limit) throw Object.assign(new Error("Too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};
const send = (res, status, type, content) => res.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(content);

async function own(req, res, path) {
  if (path === "/__variant/bar.js") return send(res, 200, "text/javascript", await readFile(barPath));
  // The JSON type forces a preflight on other sites, so only this page can save.
  if (path === "/__variant/choice" && req.method === "POST" && req.headers["content-type"]?.startsWith("application/json")) {
    const choice = JSON.parse((await body(req, 1e6)).toString());
    await writeFile(choicePath, `${JSON.stringify({ savedAt: new Date().toISOString(), ...choice }, null, 2)}\n`);
    console.log(`choice saved: ${choice.variant}, ${choice.changes?.length ?? 0} changes → ${choicePath}`);
    return send(res, 200, "application/json", '{"ok":true}');
  }
  return send(res, 404, "text/plain", "Not found");
}

async function fromFolder(res, path) {
  let file = join(folder, normalize(decodeURIComponent(path)));
  const inside = relative(folder, file);
  if (inside.startsWith("..") || isAbsolute(inside)) return send(res, 403, "text/plain", "Forbidden");
  if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, "index.html");
  if (!(await stat(file).catch(() => null))) return send(res, 404, "text/plain", "Not found");
  const type = TYPES[extname(file)] ?? "application/octet-stream";
  if (type.startsWith("text/html")) return send(res, 200, type, await inject(await readFile(file, "utf8")));
  res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
  createReadStream(file).pipe(res);
}

async function fromSite(req, res) {
  const read = req.method === "GET" || req.method === "HEAD";
  // A live site is only ever read: a preview must not submit forms or count visits.
  if (!read && !isLocal) return send(res, 403, "text/plain", "Read-only preview of a live site");
  const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !/^(host|connection|accept-encoding|content-length|origin|referer|cookie|cf-|x-forwarded|x-real)/.test(k)));
  if (isLocal) Object.assign(headers, { origin, ...(req.headers.cookie && { cookie: req.headers.cookie }) });
  const upstream = await fetch(origin + req.url, { method: req.method, headers, redirect: "manual", body: read ? undefined : await body(req, 2e7) });
  const out = Object.fromEntries([...upstream.headers].filter(([k]) => !DROP.has(k)));
  if (isLocal && upstream.headers.getSetCookie().length) out["set-cookie"] = upstream.headers.getSetCookie();
  if (out.location) out.location = out.location.replace(origin, "") || "/";
  if (!out["content-type"]?.includes("text/html")) {
    res.writeHead(upstream.status, out);
    if (upstream.body && req.method !== "HEAD") for await (const chunk of upstream.body) res.write(chunk);
    return res.end();
  }
  out["cache-control"] = "no-store";
  if (!isLocal) out["content-security-policy"] = "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; connect-src 'self'; form-action 'none'";
  res.writeHead(upstream.status, out);
  res.end(req.method === "HEAD" ? undefined : await inject(await upstream.text()));
}

const server = http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://x").pathname;
    if (path.startsWith("/__variant/")) await own(req, res, path);
    else if (folder) await fromFolder(res, path);
    else await fromSite(req, res);
  } catch (error) {
    console.error(`${req.method} ${req.url}: ${error.message}`);
    res.headersSent ? res.destroy() : send(res, error.status ?? 502, "text/plain", `Preview error: ${error.message}`);
  }
});
// Hot reload of a local dev server.
server.on("upgrade", (req, socket, head) => {
  if (!isLocal) return socket.destroy();
  const { hostname, port, host } = new URL(origin);
  const up = net.connect(Number(port || 80), hostname.replace(/[[\]]/g, ""), () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries({ ...req.headers, host, origin }).map(([k, v]) => `${k}: ${v}`).join("\r\n")}\r\n\r\n`);
    up.write(head);
    socket.pipe(up).pipe(socket);
  });
  up.on("error", () => socket.destroy());
  socket.on("error", () => up.destroy());
});
server.listen(Number(values.port), values.host, () => console.log(`variant preview of ${values.target} on http://${values.host}:${values.port}`));
