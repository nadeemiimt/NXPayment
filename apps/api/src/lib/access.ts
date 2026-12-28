import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { config, isLoopbackHost } from "../config.js";
import { resolveSession, type Role, type Session } from "../services/auth.js";
import { lanOrigins, lanPortInUse } from "../services/network.js";

/**
 * Who may call a route.
 * - owner: owner login. The default, so a new route is closed until someone opens it.
 * - staff: owner or cashier login.
 * - agent: the route checks its own agent API key.
 * - public: buyers, displays, login. The route must be safe for anyone on the network.
 */
export type Access = "owner" | "staff" | "agent" | "public";

declare module "fastify" {
  interface FastifyContextConfig {
    access?: Access;
  }
  interface FastifyRequest {
    session: Session | null;
  }
}

export const SESSION_COOKIE = "nx_session";

type RouteGroup = (app: FastifyInstance) => Promise<void> | void;

/**
 * Set the access level for a whole route file:
 *   await app.register(withAccess("owner", tokenRoutes));
 * A single route can still differ with `{ config: { access: "staff" } }`.
 */
export function withAccess(access: Access, routes: RouteGroup) {
  return async (app: FastifyInstance) => {
    app.addHook("onRoute", (route) => {
      route.config = { ...route.config, access: route.config?.access ?? access };
    });
    await routes(app);
  };
}

function cookieToken(req: FastifyRequest): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === SESSION_COOKIE) return value.join("=") || null;
  }
  return null;
}

function bearerToken(req: FastifyRequest): string | null {
  const h = req.headers.authorization;
  return h && /^bearer /i.test(h) ? h.slice(7).trim() : null;
}

export const requestToken = (req: FastifyRequest) => bearerToken(req) ?? cookieToken(req);

/** Reached through the shop-network port rather than from this computer. */
export function isViaLan(req: FastifyRequest): boolean {
  const port = lanPortInUse();
  return port !== null && req.raw.socket?.localPort === port;
}

function forwardedFor(req: FastifyRequest): string[] {
  const h = req.headers["x-forwarded-for"];
  return (Array.isArray(h) ? h.join(",") : (h ?? ""))
    .split(",")
    .map((s) => s.trim().replace(/^::ffff:/, ""))
    .filter(Boolean);
}

const isLoopbackIp = (ip: string) => ip === "::1" || ip.replace(/^::ffff:/, "").startsWith("127.");

export function clientIp(req: FastifyRequest): string {
  const hops = isViaLan(req) ? [] : forwardedFor(req);
  return hops[hops.length - 1] ?? req.ip;
}

/** True only when the request demonstrably started on this computer. */
export function isLocalRequest(req: FastifyRequest): boolean {
  if (!isLoopbackHost(config.host) || isViaLan(req) || !isLoopbackIp(req.ip)) return false;
  if (!forwardedFor(req).every(isLoopbackIp)) return false;
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "");
  return isLoopbackHost(host.replace(/:\d+$/, ""));
}

let setupCode: string | null = null;

/** Printed in the server log when the server cannot tell who is local (Docker). */
export function getSetupCode(): string {
  setupCode ??= randomBytes(6).toString("hex");
  return setupCode;
}

/**
 * Refuse writes that another website started. CORS alone does not stop these: a POST without
 * a body needs no preflight, so the browser sends it and only hides the answer.
 *
 * Browsers leave out Sec-Fetch-Site on plain-HTTP network addresses, so there the Origin is
 * looked up in the list of this app's own addresses. It is never compared with the Host header,
 * which an attacker controls through DNS rebinding.
 */
function isOwnWrite(req: FastifyRequest): boolean {
  const site = req.headers["sec-fetch-site"];
  if (site === "same-origin" || site === "none") return true;
  const origin = req.headers.origin;
  if (origin) {
    return config.ownOrigins.includes(origin) || (isViaLan(req) && lanOrigins().includes(origin));
  }
  // Browsers always send one of the two headers with a write. Apps send neither and use a bearer token.
  return site === undefined && cookieToken(req) === null;
}

const allows = (access: Access, role: Role | undefined) =>
  role === "owner" || (role === "cashier" && access === "staff");

/** Install the check on the root app, before any route is registered. */
export function installAccessControl(app: FastifyInstance) {
  app.decorateRequest("session", null);
  app.addHook("onRequest", async (req, reply) => {
    // Unknown path: let Fastify answer 404.
    if (!req.routeOptions.url || req.method === "OPTIONS") return;
    if (req.method !== "GET" && req.method !== "HEAD" && !isOwnWrite(req)) {
      return reply
        .code(403)
        .send({ error: "cross_site", message: "This request came from another website." });
    }
    const access = req.routeOptions.config.access ?? "owner";
    if (access === "agent") return;
    req.session = resolveSession(requestToken(req));
    if (access === "public" || allows(access, req.session?.role)) return;
    if (req.session) {
      return reply
        .code(403)
        .send({ error: "owner_only", message: "Only the shop owner can do this." });
    }
    return reply.code(401).send({ error: "login_required", message: "Please log in." });
  });
}
