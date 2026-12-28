import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  SESSION_COOKIE,
  clientIp,
  getSetupCode,
  isLocalRequest,
  isViaLan,
  requestToken,
} from "../lib/access.js";
import { config, isLoopbackHost } from "../config.js";
import { RateLimiter } from "../lib/rate-limit.js";
import {
  AuthError,
  changeOwnerPassword,
  claimOwner,
  createPairCode,
  createSession,
  hasCashierPin,
  isClaimed,
  listSessions,
  resolveSession,
  revokeSession,
  roleForSecret,
  setCashierPin,
  takePairCode,
  type Role,
} from "../services/auth.js";
import { networkStatus, setNetworkAccess } from "../services/network.js";

const FIFTEEN_MIN = 15 * 60 * 1000;
const COOKIE_AGE = 30 * 24 * 60 * 60;

function deviceLabel(req: FastifyRequest): string {
  const ua = req.headers["user-agent"] ?? "";
  if (!isViaLan(req)) return "Shop computer";
  if (/iPad|Tablet/i.test(ua)) return "Tablet";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/Android/i.test(ua)) return "Android phone";
  if (/Dart/i.test(ua)) return "NXPayment app";
  return "Device on shop network";
}

function setCookie(reply: FastifyReply, token: string, maxAge = COOKIE_AGE) {
  // Lax, not Strict: a link back from Google sign-in must still carry the login.
  reply.header(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
  );
}

export async function authRoutes(app: FastifyInstance) {
  const failures = new RateLimiter(10, FIFTEEN_MIN);
  // Several devices guessing together still hit this. The shop computer is never locked out by it.
  const networkFailures = new RateLimiter(60, FIFTEEN_MIN);
  const open = { config: { access: "public" as const } };

  const locked = (req: FastifyRequest) =>
    failures.blocked(clientIp(req)) || (!isLocalRequest(req) && networkFailures.blocked("all"));
  const fail = (req: FastifyRequest) => {
    failures.hit(clientIp(req));
    if (!isLocalRequest(req)) networkFailures.hit("all");
  };
  const tooMany = (reply: FastifyReply) =>
    reply
      .code(429)
      .send({ error: "too_many_tries", message: "Too many wrong tries. Wait 15 minutes." });

  function signIn(req: FastifyRequest, reply: FastifyReply, role: Role, client?: string) {
    const { token, session } = createSession(role, deviceLabel(req));
    if (client === "app") return reply.send({ role: session.role, token });
    setCookie(reply, token);
    return reply.send({ role: session.role });
  }

  app.get("/api/auth/status", open, async (req) => ({
    claimed: isClaimed(),
    role: req.session?.role ?? null,
    /** Without a password yet: may this browser set it, and does it need the code from the log? */
    canClaim: isLocalRequest(req) || !isLoopbackHost(config.host),
    needsSetupCode: !isLoopbackHost(config.host),
  }));

  app.post("/api/auth/claim", open, async (req, reply) => {
    const body = z
      .object({ password: z.string(), setupCode: z.string().optional() })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", message: "Enter a password." });
    if (locked(req)) return tooMany(reply);
    const codeOk =
      !isLoopbackHost(config.host) && body.data.setupCode?.trim().toLowerCase() === getSetupCode();
    if (!isLocalRequest(req) && !codeOk) {
      fail(req);
      return reply.code(403).send({
        error: "claim_on_shop_computer",
        message: isLoopbackHost(config.host)
          ? "Set the first password on the computer that runs NXPayment."
          : "That setup code is not right. Look for it in the server log.",
      });
    }
    claimOwner(body.data.password);
    return signIn(req, reply, "owner");
  });

  app.post("/api/auth/login", open, async (req, reply) => {
    const body = z.object({ secret: z.string().max(200), client: z.string().optional() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", message: "Enter your password or PIN." });
    if (locked(req)) return tooMany(reply);
    const role = roleForSecret(body.data.secret);
    if (!role) {
      fail(req);
      return reply.code(401).send({ error: "wrong_password", message: "That password or PIN is not right." });
    }
    failures.clear(clientIp(req));
    return signIn(req, reply, role, body.data.client);
  });

  app.post("/api/auth/logout", open, async (req, reply) => {
    const session = resolveSession(requestToken(req));
    if (session) revokeSession(session.id);
    setCookie(reply, "", 0);
    return { ok: true };
  });

  app.post("/api/auth/pair/claim", open, async (req, reply) => {
    const body = z.object({ code: z.string().max(100), client: z.string().optional() }).safeParse(req.body);
    if (locked(req)) return tooMany(reply);
    const role = body.success ? takePairCode(body.data.code) : null;
    if (!role) {
      fail(req);
      return reply
        .code(401)
        .send({ error: "pair_code_used", message: "This link was used already or is too old. Make a new one." });
    }
    return signIn(req, reply, role, body.data?.client);
  });

  app.post("/api/auth/pair", async (req, reply) => {
    const body = z.object({ role: z.enum(["owner", "cashier"]) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", message: "Choose a role." });
    return createPairCode(body.data.role);
  });

  app.get("/api/auth/devices", async (req) => ({
    devices: listSessions().map((s) => ({ ...s, current: s.id === req.session?.id })),
    hasCashierPin: hasCashierPin(),
  }));

  app.delete("/api/auth/devices/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!revokeSession(id)) return reply.code(404).send({ error: "not_found" });
    return { ok: true };
  });

  app.put("/api/auth/owner-password", async (req, reply) => {
    const body = z.object({ current: z.string().max(200), next: z.string() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", message: "Fill in both passwords." });
    if (locked(req)) return tooMany(reply);
    try {
      changeOwnerPassword(body.data.current, body.data.next, req.session!.id);
    } catch (err) {
      if (err instanceof AuthError && err.code === "wrong_password") fail(req);
      throw err;
    }
    return { ok: true };
  });

  app.put("/api/auth/cashier-pin", async (req, reply) => {
    const body = z.object({ pin: z.string().nullable() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", message: "Enter a PIN." });
    setCashierPin(body.data.pin);
    return { hasCashierPin: hasCashierPin() };
  });

  app.get("/api/network", async () => ({ network: networkStatus() }));

  app.put("/api/network", async (req, reply) => {
    const body = z.object({ enabled: z.boolean() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body" });
    try {
      return { network: await setNetworkAccess(body.data.enabled, app.routing) };
    } catch (err) {
      return reply.code(409).send({ error: "network_failed", message: (err as Error).message });
    }
  });
}
