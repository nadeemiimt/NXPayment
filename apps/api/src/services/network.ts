import http from "node:http";
import net from "node:net";
import os from "node:os";
import { config } from "../config.js";
import { getDb } from "../db/schema.js";

type ApiHandler = (req: http.IncomingMessage, res: http.ServerResponse) => void;

/**
 * The API and the web app listen on this computer only. When the owner turns on
 * network access, this server opens one extra port for phones and displays and
 * passes requests to them. Turning it off closes the port at once.
 */
let server: http.Server | null = null;
let boundPort: number | null = null;

export const lanPortInUse = () => boundPort;

export function networkEnabled(): boolean {
  const row = getDb().prepare("SELECT value FROM app_meta WHERE key = 'network_access'").get() as
    | { value: string }
    | undefined;
  return row?.value === "1";
}

function saveEnabled(on: boolean) {
  getDb()
    .prepare(
      `INSERT INTO app_meta (key, value) VALUES ('network_access', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(on ? "1" : "0");
}

const VIRTUAL = /^(lo|docker|br-|veth|utun|tun|tap|tailscale|zt|vmnet|vEthernet|bridge|virbr)/i;

export function lanAddresses(): string[] {
  if (config.lanHost) return [config.lanHost];
  const out: string[] = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const a of addrs ?? []) {
      if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")) out.push(a.address);
    }
  }
  return out.sort((a, b) => Number(b.startsWith("192.168.")) - Number(a.startsWith("192.168.")));
}

/** Every address this app is reachable at on the shop network, for the cross-site check. */
export function lanOrigins(): string[] {
  const name = os.hostname().toLowerCase();
  const hosts = [...lanAddresses(), name, name.replace(/\.local$/, "") + ".local"];
  return hosts.map((h) => `http://${h}:${boundPort ?? config.lanPort}`);
}

export function networkStatus() {
  return {
    enabled: networkEnabled(),
    running: server !== null,
    port: boundPort ?? config.lanPort,
    urls: lanAddresses().map((ip) => `http://${ip}:${boundPort ?? config.lanPort}`),
  };
}

function webHeaders(req: http.IncomingMessage): http.OutgoingHttpHeaders {
  const headers: http.OutgoingHttpHeaders = { ...req.headers };
  headers.host = new URL(config.webInternalUrl).host;
  // The web server refuses dev assets for foreign origins; the API re-checks origins itself.
  delete headers.origin;
  headers["x-forwarded-for"] = req.socket.remoteAddress ?? "unknown";
  headers["x-forwarded-host"] = req.headers.host ?? "unknown";
  return headers;
}

function proxyToWeb(req: http.IncomingMessage, res: http.ServerResponse) {
  const target = new URL(config.webInternalUrl);
  const upstream = http.request(
    { host: target.hostname, port: target.port, method: req.method, path: req.url, headers: webHeaders(req) },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    }
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
    res.end("The NXPayment web app is not running on the shop computer.");
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}

function proxyUpgrade(req: http.IncomingMessage, socket: net.Socket, head: Buffer) {
  socket.on("error", () => socket.destroy());
  if (!req.url?.startsWith("/_next/")) return void socket.destroy();
  const target = new URL(config.webInternalUrl);
  const up = net.connect(Number(target.port), target.hostname, () => {
    const lines = Object.entries(webHeaders(req)).map(([k, v]) => `${k}: ${v}`);
    up.write(`GET ${req.url} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
    up.write(head);
    up.pipe(socket).pipe(up);
  });
  up.on("error", () => socket.destroy());
  socket.on("close", () => up.destroy());
}

export async function startLan(api: ApiHandler, port = config.lanPort): Promise<void> {
  if (server) return;
  const s = http.createServer((req, res) => {
    if (!req.url?.startsWith("/")) return void res.writeHead(400).end();
    if (/^\/api(\/|\?|$)/.test(req.url)) api(req, res);
    else proxyToWeb(req, res);
  });
  s.on("upgrade", (req, socket, head) => proxyUpgrade(req, socket as net.Socket, head));
  await new Promise<void>((resolve, reject) => {
    s.once("error", reject);
    s.listen(port, "0.0.0.0", () => resolve());
  });
  server = s;
  boundPort = (s.address() as net.AddressInfo).port;
}

export async function stopLan(): Promise<void> {
  const s = server;
  server = null;
  boundPort = null;
  if (!s) return;
  await new Promise<void>((resolve) => {
    s.close(() => resolve());
    s.closeAllConnections();
  });
}

export async function setNetworkAccess(on: boolean, api: ApiHandler) {
  if (on) {
    try {
      await startLan(api);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      throw new Error(
        code === "EADDRINUSE"
          ? `Port ${config.lanPort} is used by another program. Close it and try again.`
          : `Could not open the network port (${code ?? "unknown error"}).`
      );
    }
    saveEnabled(true);
  } else {
    saveEnabled(false);
    // Closing drops live sockets, including the one asking; let the reply go out first.
    setTimeout(() => void stopLan(), 250);
  }
  return { ...networkStatus(), enabled: on };
}
