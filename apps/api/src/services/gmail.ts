import { createHash, randomBytes } from "node:crypto";
import { config } from "../config.js";
import { getDb } from "../db/schema.js";
import { htmlToText, parseCreditAlert } from "../lib/credit-parser.js";
import { isTrustedBankEmail, trustedEmailDomains } from "../lib/credit-sources.js";
import { decryptSecret, encryptSecret } from "../lib/secrets.js";
import { pushAlert } from "./alerts.js";
import { getAutoConfirmSettings } from "./auto-confirm-settings.js";
import { recordCredit } from "./credits.js";
import { deleteSecret, getSecret, secretStatus, setSecret } from "./secret-store.js";

const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const STATE_TTL_MS = 10 * 60 * 1000;
const LOOKBACK_MS = 2 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;
const MAX_PAGES = 5;

export class GmailError extends Error {
  constructor(
    message: string,
    /** Google ended the access, so trying again will not help. */
    public readonly accessEnded = false
  ) {
    super(message);
    this.name = "GmailError";
  }
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

interface MailboxRow {
  email_address: string | null;
  email_connected_at: string | null;
  email_checked_at: string | null;
  email_error: string | null;
}

function mailbox(): MailboxRow {
  return getDb()
    .prepare(
      `SELECT email_address, email_connected_at, email_checked_at, email_error FROM merchant_config WHERE id = 1`
    )
    .get() as MailboxRow;
}

export function getGmailStatus() {
  const row = mailbox();
  const connected = !!getSecret("GMAIL_REFRESH_TOKEN");
  return {
    appReady: !!getSecret("GMAIL_CLIENT_ID") && !!getSecret("GMAIL_CLIENT_SECRET"),
    clientIdLast4: secretStatus("GMAIL_CLIENT_ID").last4,
    redirectUri: config.gmailRedirectUri,
    connected,
    email: connected ? row.email_address : null,
    lastCheckedAt: connected ? row.email_checked_at : null,
    error: connected ? row.email_error : null,
  };
}

/** Accepts the two values or the JSON file that Google Cloud lets you download. */
export function saveGoogleApp(input: { clientId?: string; clientSecret?: string; json?: string }): void {
  let { clientId, clientSecret } = input;
  if (input.json) {
    try {
      const web = (JSON.parse(input.json) as { web?: { client_id?: string; client_secret?: string } }).web;
      clientId = web?.client_id;
      clientSecret = web?.client_secret;
    } catch {
      /* reported below */
    }
    if (!clientId || !clientSecret) {
      throw new GmailError('That is not a Google "Web application" client file.');
    }
  }
  if (!clientId?.trim() || !clientSecret?.trim()) {
    throw new GmailError("Enter both the client ID and the client secret.");
  }
  // A Gmail connection only works with the client that created it.
  if (getSecret("GMAIL_CLIENT_ID") !== clientId.trim()) forgetMailbox();
  setSecret("GMAIL_CLIENT_ID", clientId);
  setSecret("GMAIL_CLIENT_SECRET", clientSecret);
}

export function removeGoogleApp(): void {
  forgetMailbox();
  deleteSecret("GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET");
}

/* ---------- Connect ---------- */

export function startGmailConnect(returnOrigin: string | null): { url: string } {
  const clientId = getSecret("GMAIL_CLIENT_ID");
  if (!clientId || !getSecret("GMAIL_CLIENT_SECRET")) throw new GmailError("Add your Google client first.");

  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const now = Date.now();
  getDb().prepare(`DELETE FROM oauth_states WHERE expires_at <= ?`).run(new Date(now).toISOString());
  getDb()
    .prepare(`INSERT INTO oauth_states (state_hash, verifier_enc, return_origin, expires_at) VALUES (?, ?, ?, ?)`)
    .run(hash(state), encryptSecret(verifier), returnOrigin, new Date(now + STATE_TTL_MS).toISOString());

  const url = new URL(config.googleAuthUrl);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: config.gmailRedirectUri,
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return { url: url.toString() };
}

/** Each state works once, whatever the outcome. Returns null for a state we did not issue. */
export function takeOAuthState(state: string): { verifier: string; returnOrigin: string | null } | null {
  const row = getDb()
    .prepare(
      `DELETE FROM oauth_states WHERE state_hash = ?
       RETURNING verifier_enc, return_origin, expires_at`
    )
    .get(hash(state)) as
    | { verifier_enc: string; return_origin: string | null; expires_at: string }
    | undefined;
  if (!row || row.expires_at <= new Date().toISOString()) return null;
  return { verifier: decryptSecret(row.verifier_enc), returnOrigin: row.return_origin };
}

export async function finishGmailConnect(code: string, verifier: string): Promise<void> {
  const token = await requestToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.gmailRedirectUri,
    code_verifier: verifier,
  });
  if (!token.refresh_token) throw new GmailError("Google did not give lasting access. Try connecting again.");
  if (!token.scope?.split(" ").includes(SCOPE)) {
    throw new GmailError("Allow NXPayment to read your email, then connect again.");
  }
  const profile = await gmailGet<{ emailAddress: string }>("users/me/profile", token.access_token);

  setSecret("GMAIL_REFRESH_TOKEN", token.refresh_token);
  accessToken = null;
  getDb()
    .prepare(
      `UPDATE merchant_config SET email_provider = 'gmail', email_address = ?, email_connected_at = ?,
         email_checked_at = NULL, email_error = NULL WHERE id = 1`
    )
    .run(profile.emailAddress, new Date().toISOString());
}

function forgetMailbox(): void {
  deleteSecret("GMAIL_REFRESH_TOKEN");
  accessToken = null;
  getDb()
    .prepare(
      `UPDATE merchant_config SET email_address = NULL, email_connected_at = NULL,
         email_checked_at = NULL, email_error = NULL WHERE id = 1`
    )
    .run();
}

export async function disconnectGmail(): Promise<void> {
  const token = getSecret("GMAIL_REFRESH_TOKEN");
  forgetMailbox();
  if (!token) return;
  await fetch(config.googleTokenUrl.replace(/\/token$/, "/revoke"), {
    method: "POST",
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => undefined);
}

/* ---------- Google calls ---------- */

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
}

async function requestToken(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(config.googleTokenUrl, {
    method: "POST",
    body: new URLSearchParams({
      client_id: getSecret("GMAIL_CLIENT_ID") ?? "",
      client_secret: getSecret("GMAIL_CLIENT_SECRET") ?? "",
      ...params,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {
    throw new GmailError("Google did not respond. Try again.");
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse & { error?: string };
  if (res.ok && data.access_token) return data;
  if (data.error === "invalid_grant") throw new GmailError("Google ended the access. Connect Gmail again.", true);
  if (data.error === "invalid_client") throw new GmailError("Google does not accept the client ID or secret.");
  throw new GmailError(`Google refused the request (${data.error ?? `HTTP ${res.status}`}).`);
}

let accessToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (accessToken && accessToken.expiresAt > Date.now()) return accessToken.value;
  const token = await requestToken({
    grant_type: "refresh_token",
    refresh_token: getSecret("GMAIL_REFRESH_TOKEN") ?? "",
  });
  accessToken = { value: token.access_token, expiresAt: Date.now() + (token.expires_in - 60) * 1000 };
  return token.access_token;
}

async function gmailGet<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${config.gmailApiUrl}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {
    throw new GmailError("Gmail did not respond. Try again.");
  });
  if (res.status === 401) accessToken = null;
  if (res.status === 403) throw new GmailError("Gmail refused access. Turn on the Gmail API in your Google Cloud project.");
  if (!res.ok) throw new GmailError(`Gmail refused the request (HTTP ${res.status}).`);
  return (await res.json()) as T;
}

/* ---------- Reading bank alerts ---------- */

interface MessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: MessagePart[];
  headers?: Array<{ name: string; value: string }>;
}

function findBody(part: MessagePart, mimeType: string): string {
  if (part.mimeType === mimeType && part.body?.data) {
    return Buffer.from(part.body.data, "base64url").toString("utf8");
  }
  for (const child of part.parts ?? []) {
    const found = findBody(child, mimeType);
    if (found) return found;
  }
  return "";
}

async function readNewAlerts(): Promise<void> {
  const connectedAt = new Date(mailbox().email_connected_at ?? 0).getTime();
  const since = Math.max(connectedAt, Date.now() - LOOKBACK_MS);
  const { trustedSenders } = getAutoConfirmSettings();
  const query = new URLSearchParams({
    q: `after:${Math.floor(since / 1000)} {${trustedEmailDomains(trustedSenders)
      .map((d) => `from:${d}`)
      .join(" ")}}`,
    maxResults: "100",
  });

  const ids: string[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const list = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(
      `users/me/messages?${query}`,
      await getAccessToken()
    );
    ids.push(...(list.messages ?? []).map((m) => m.id));
    if (!list.nextPageToken) break;
    query.set("pageToken", list.nextPageToken);
  }

  const seen = getDb().prepare(`SELECT 1 FROM gmail_seen WHERE message_id = ?`);
  for (const id of ids.reverse()) {
    if (seen.get(id)) continue;
    const message = await gmailGet<{ internalDate: string; payload: MessagePart }>(
      `users/me/messages/${encodeURIComponent(id)}?format=full`,
      await getAccessToken()
    );
    const headers = message.payload.headers ?? [];
    if (Number(message.internalDate) >= since && isTrustedBankEmail(headers, trustedSenders)) {
      const body = findBody(message.payload, "text/plain") || htmlToText(findBody(message.payload, "text/html"));
      const credit = parseCreditAlert(body);
      if (credit) {
        await recordCredit({
          ...credit,
          observedAt: new Date(Number(message.internalDate)).toISOString(),
          source: "gmail",
          externalId: `gmail:${id}`,
          trusted: true,
        });
      }
    }
    getDb()
      .prepare(`INSERT OR IGNORE INTO gmail_seen (message_id, seen_at) VALUES (?, ?)`)
      .run(id, new Date().toISOString());
  }
  getDb()
    .prepare(`DELETE FROM gmail_seen WHERE seen_at < ?`)
    .run(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());
}

let running: Promise<void> | null = null;

/** Safe to call often: overlapping calls share one run, and it never throws. */
export function checkGmail(): Promise<void> {
  running ??= runCheck().finally(() => {
    running = null;
  });
  return running;
}

let accessEnded: string | null = null;

async function runCheck(): Promise<void> {
  const token = getSecret("GMAIL_REFRESH_TOKEN");
  if (!token || accessEnded === hash(token)) return;

  const before = mailbox().email_error;
  let error: string | null = null;
  try {
    await readNewAlerts();
  } catch (err) {
    error = err instanceof GmailError ? err.message : "Could not read Gmail.";
    if (err instanceof GmailError && err.accessEnded) accessEnded = hash(token);
    if (accessEnded && !before) {
      pushAlert({
        kind: "gmail_disconnected",
        severity: "warning",
        title: "Gmail needs to be connected again",
        body: "Payments are no longer confirmed from email. Open Setup and connect Gmail.",
      });
    }
  }
  if (getSecret("GMAIL_REFRESH_TOKEN") !== token) return;
  getDb()
    .prepare(
      `UPDATE merchant_config SET email_error = ?, email_checked_at = COALESCE(?, email_checked_at) WHERE id = 1`
    )
    .run(error, error ? null : new Date().toISOString());
}
