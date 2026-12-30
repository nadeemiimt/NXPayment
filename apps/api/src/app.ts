import Fastify, { type FastifyInstance, type RouteOptions } from "fastify";
import cors from "@fastify/cors";
import sensible from "@fastify/sensible";
import { config } from "./config.js";
import { getDb } from "./db/schema.js";
import { installAccessControl, withAccess, type Access } from "./lib/access.js";
import { agentRoutes } from "./routes/agent.js";
import { autoConfirmRoutes } from "./routes/auto-confirm.js";
import { authRoutes } from "./routes/auth.js";
import { displayRoutes } from "./routes/display.js";
import { loyaltyRoutes } from "./routes/loyalty.js";
import { merchantRoutes } from "./routes/merchant.js";
import { paymentRoutes } from "./routes/payments.js";
import { priceCompareRoutes } from "./routes/price-compare.js";
import { receiptRoutes } from "./routes/receipts.js";
import { reportRoutes } from "./routes/reports.js";
import { shopRoutes } from "./routes/shops.js";
import { storageRoutes } from "./routes/storage.js";
import { verifiedCallerRoutes } from "./routes/verified-callers.js";
import { AuthError } from "./services/auth.js";

/** Customer phone numbers and search text must not end up in log files. */
function loggedUrl(url: string): string {
  return url.split("?")[0]!.replace(/(\/by-phone\/)[^/]+/, "$1[hidden]");
}

/** Build the app without listening, so tests can use it too. */
export async function buildApp(opts?: {
  logger?: boolean | object;
  /** Called for each route with the access level it ended up with. */
  onRoute?: (route: { method: string; url: string; access: Access }) => void;
  /** Add routes before the app is sealed. */
  extend?: (app: FastifyInstance) => Promise<void>;
}): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: 3 * 1024 * 1024,
    logger:
      opts?.logger === false
        ? false
        : opts?.logger && typeof opts.logger === "object"
          ? opts.logger
          : { serializers: { req: (req) => ({ method: req.method, url: loggedUrl(req.url), ip: req.ip }) } },
  });

  await app.register(cors, {
    origin: config.ownOrigins,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(sensible);
  installAccessControl(app);
  const seen: RouteOptions[] = [];
  if (opts?.onRoute) app.addHook("onRoute", (route) => void seen.push(route));

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof AuthError) {
      return reply.code(err.status).send({ error: err.code, message: err.message });
    }
    const status = err.statusCode ?? 500;
    if (status >= 500) {
      req.log.error(err);
      return reply.code(status).send({ error: "server_error", message: "Something went wrong. Try again." });
    }
    return reply.code(status).send({ error: "bad_request", message: err.message });
  });

  // Browsers may send an empty body with a JSON content type.
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    const raw = String(body).trim();
    try {
      done(null, raw ? JSON.parse(raw) : {});
    } catch {
      done(Object.assign(new Error("Body is not valid JSON"), { statusCode: 400 }), undefined);
    }
  });

  const rawFile = { parseAs: "buffer" as const };
  for (const type of [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "application/pdf",
    "application/octet-stream",
  ]) {
    app.addContentTypeParser(type, rawFile, (_req, body, done) => {
      done(null, body);
    });
  }

  getDb();

  app.get("/health", { config: { access: "public" } }, async () => ({
    ok: true,
    service: "nxpayment-api",
  }));

  await app.register(withAccess("owner", authRoutes));
  await app.register(withAccess("staff", paymentRoutes));
  await app.register(withAccess("owner", merchantRoutes));
  await app.register(withAccess("agent", agentRoutes));
  await app.register(withAccess("owner", storageRoutes));
  await app.register(withAccess("owner", shopRoutes));
  await app.register(withAccess("owner", priceCompareRoutes));
  await app.register(withAccess("staff", displayRoutes));
  await app.register(withAccess("owner", reportRoutes));
  await app.register(withAccess("staff", receiptRoutes));
  await app.register(withAccess("staff", loyaltyRoutes));
  await app.register(withAccess("owner", autoConfirmRoutes));
  await app.register(withAccess("public", verifiedCallerRoutes));

  await opts?.extend?.(app);

  for (const r of seen) {
    for (const method of [r.method].flat()) {
      opts?.onRoute?.({ method, url: r.url, access: r.config?.access ?? "owner" });
    }
  }
  return app;
}
