/**
 * Stand-in for Google (sign-in + Gmail) and Meta (WhatsApp), used by the API and Playwright
 * tests. It checks what the real services check, so a wrong client secret, PKCE verifier,
 * redirect address or token fails here too.
 */
import { createHash, randomBytes } from "node:crypto";
import http from "node:http";

export const GOOGLE_CLIENT = { id: "1234567890-mock.apps.googleusercontent.com", secret: "mock-google-secret" };
export const WHATSAPP = { token: "mock-whatsapp-token", phoneId: "109876543210" };
export const MAILBOX = "shop@example.com";

/** Points the API at a mock running at `base`. */
export const mockEnv = (base) => ({
  GOOGLE_AUTH_URL: `${base}/google/auth`,
  GOOGLE_TOKEN_URL: `${base}/google/token`,
  GMAIL_API_URL: `${base}/gmail`,
  META_GRAPH_URL: `${base}/meta`,
  SERPAPI_URL: `${base}/serpapi/search.json`,
  SERPER_URL: `${base}/serper/shopping`,
  BRAVE_SEARCH_URL: `${base}/brave/search`,
});

const b64 = (s) => Buffer.from(s, "utf8").toString("base64url");

export function startMockProviders(port = 0) {
  const codes = new Map();
  const refreshTokens = new Set();
  const accessTokens = new Set();
  const mail = [];
  const sent = [];

  function addMail({ from, body, html, auth, at = Date.now() }) {
    const domain = /@([^>\s]+)/.exec(from)?.[1];
    mail.unshift({
      id: randomBytes(8).toString("hex"),
      internalDate: String(at),
      payload: {
        mimeType: "multipart/alternative",
        headers: [
          { name: "Authentication-Results", value: auth ?? `mx.google.com; dkim=pass header.i=@${domain}; dmarc=pass (p=REJECT) header.from=${domain}` },
          { name: "From", value: from },
          { name: "Subject", value: "Account update" },
        ],
        parts: [html ? { mimeType: "text/html", body: { data: b64(html) } } : { mimeType: "text/plain", body: { data: b64(body) } }],
      },
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://mock");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const bearer = req.headers.authorization?.replace("Bearer ", "");
    const path = url.pathname;

    if (path === "/_test/mail") return addMail(JSON.parse(raw)), json(200, {});
    if (path === "/_test/end-access") return refreshTokens.clear(), accessTokens.clear(), json(200, {});
    if (path === "/_test/sent") return json(200, sent);
    if (path === "/_test/health") return json(200, {});

    if (path === "/google/auth") {
      const q = Object.fromEntries(url.searchParams);
      if (q.client_id !== GOOGLE_CLIENT.id || q.response_type !== "code") return json(400, { error: "invalid_request" });
      const code = randomBytes(12).toString("hex");
      codes.set(code, q);
      const back = new URL(q.redirect_uri);
      back.searchParams.set("code", code);
      back.searchParams.set("state", q.state);
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }

    if (path === "/google/token") {
      const p = Object.fromEntries(new URLSearchParams(raw.toString()));
      if (p.client_id !== GOOGLE_CLIENT.id || p.client_secret !== GOOGLE_CLIENT.secret) return json(401, { error: "invalid_client" });
      const access_token = randomBytes(12).toString("hex");
      if (p.grant_type === "refresh_token") {
        if (!refreshTokens.has(p.refresh_token)) return json(400, { error: "invalid_grant" });
        accessTokens.add(access_token);
        return json(200, { access_token, expires_in: 3600 });
      }
      const issued = codes.get(p.code);
      codes.delete(p.code);
      const challenge = createHash("sha256").update(p.code_verifier ?? "").digest("base64url");
      if (!issued || issued.redirect_uri !== p.redirect_uri || issued.code_challenge !== challenge) return json(400, { error: "invalid_grant" });
      const refresh_token = `mock-refresh-${randomBytes(8).toString("hex")}`;
      refreshTokens.add(refresh_token);
      accessTokens.add(access_token);
      return json(200, { access_token, refresh_token, expires_in: 3600, scope: issued.scope });
    }

    if (path === "/google/revoke") return refreshTokens.delete(new URLSearchParams(raw.toString()).get("token")), json(200, {});

    if (path.startsWith("/gmail/")) {
      if (!accessTokens.has(bearer)) return json(401, {});
      if (path === "/gmail/users/me/profile") return json(200, { emailAddress: MAILBOX });
      if (path === "/gmail/users/me/messages") return json(200, { messages: mail.map(({ id }) => ({ id })) });
      const found = mail.find((m) => path.endsWith(`/${m.id}`));
      return found ? json(200, found) : json(404, {});
    }

    if (path.startsWith("/meta/")) {
      if (bearer !== WHATSAPP.token) return json(401, { error: { message: "Invalid OAuth access token" } });
      const [, , phoneId, action] = path.split("/");
      if (phoneId !== WHATSAPP.phoneId) return json(404, { error: { message: "Unknown phone number ID" } });
      if (!action) return json(200, { id: phoneId });
      if (action === "media") {
        return raw.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? json(200, { id: "media-1" }) : json(400, { error: { message: "Not a PNG" } });
      }
      sent.push(JSON.parse(raw));
      return json(200, { messages: [{ id: `wamid.${sent.length}` }] });
    }

    if (path === "/serpapi/search.json") {
      if (!url.searchParams.get("api_key")) return json(401, { error: "missing_key" });
      return json(200, {
        shopping_results: [
          { title: "Neem soap 100g", source: "BigBasket", extracted_price: 4, link: "https://example.com/bigbasket" },
          { title: "Neem soap", source: "Amazon", price: "₹4.50", link: "https://example.com/amazon" },
          { title: "Neem soap pack", source: "Flipkart", extracted_price: 6, link: "https://example.com/flipkart" },
        ],
      });
    }
    if (path === "/serper/shopping") {
      if (req.headers["x-api-key"] == null) return json(401, { error: "missing_key" });
      return json(200, {
        shopping: [
          { title: "Neem soap", source: "JioMart", price: "₹7.00" },
          { title: "Neem soap bar", source: "DMart", price: "₹8.00" },
        ],
      });
    }
    if (path === "/brave/search") {
      if (req.headers["x-subscription-token"] == null) return json(401, { error: "missing_key" });
      return json(200, {
        web: {
          results: [
            { title: "Neem soap ₹5.00", description: "Buy online", url: "https://shop.example/soap", profile: { name: "Example Shop" } },
          ],
        },
      });
    }

    json(404, { error: "unknown_path" });
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      resolve({
        base,
        addMail,
        sent,
        endAccess: () => (refreshTokens.clear(), accessTokens.clear()),
        close: () => new Promise((done) => server.close(done)),
        env: mockEnv(base),
      });
    });
  });
}

// Playwright loads this file as CommonJS, so `import.meta` and top-level await are not available.
if (process.argv[1]?.endsWith("mock-providers.mjs")) {
  startMockProviders(Number(process.argv[2] ?? 3999)).then((mock) => console.log(`Mock Google and Meta on ${mock.base}`));
}
