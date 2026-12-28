"use client";

import { useState } from "react";
import { api, type AutoConfirmStatus } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleRow } from "@/components/setup/fields";
import { SecretForm } from "@/components/setup/secret-form";
import type { RunChange } from "@/components/setup/auto-confirm-setup";

const card = "rounded-md border border-[var(--nx-mist)] px-3 py-3 text-sm";
const time = (iso: string) => new Date(iso).toLocaleString();

export function BankAlerts({ status, run }: { status: AutoConfirmStatus; run: RunChange }) {
  const { settings, gmail, phones } = status;
  const noSource = !gmail.connected && phones.length === 0;

  return (
    <div className="mt-4 space-y-3">
      <ToggleRow
        label="Confirm payments automatically"
        hint={noSource ? "Connect Gmail or a phone below first" : "Uses the bank alerts below"}
        checked={settings.autoConfirm}
        onChange={(on) => run(() => api.updateAutoConfirm({ autoConfirm: on }))}
      />
      <Gmail gmail={gmail} run={run} />
      <Phones phones={phones} run={run} />
      <TrustedSenders senders={settings.trustedSenders} run={run} />
    </div>
  );
}

function Gmail({ gmail, run }: { gmail: AutoConfirmStatus["gmail"]; run: RunChange }) {
  const connect = () =>
    run(async () => {
      window.location.href = (await api.connectGmail()).url;
      return api.getAutoConfirm();
    });

  return (
    <div className={card} data-testid="gmail">
      <p className="font-medium">Bank emails in Gmail</p>
      {gmail.connected ? (
        <>
          <p className="mt-1 text-[var(--nx-muted)]">
            Connected{gmail.email && ` to ${gmail.email}`}
            {gmail.lastCheckedAt && ` · checked ${time(gmail.lastCheckedAt)}`}
          </p>
          {gmail.error && <p className="mt-1 text-[#9B2C2C]">{gmail.error}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {gmail.error ? (
              <Button size="sm" onClick={connect}>
                Connect again
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => run(api.checkGmail, "Gmail checked.")}>
                Check now
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => run(api.disconnectGmail, "Gmail is disconnected.")}
            >
              Disconnect
            </Button>
          </div>
        </>
      ) : gmail.appReady ? (
        <>
          <p className="mt-1 text-[var(--nx-muted)]">
            Google client saved{gmail.clientIdLast4 && `, ends in ${gmail.clientIdLast4}`}. NXPayment
            gets read-only access.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={connect}>
              Connect Gmail
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => run(api.removeGoogleApp, "Google client removed.")}
            >
              Use another client
            </Button>
          </div>
        </>
      ) : (
        <details className="mt-1">
          <summary className="cursor-pointer text-[var(--nx-accent)]">Set up Gmail</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[var(--nx-muted)]">
            <li>In Google Cloud, turn on the Gmail API and create a &quot;Web application&quot; client.</li>
            <li>
              Add this redirect address:{" "}
              <code className="break-all text-xs text-[var(--nx-ink)]">{gmail.redirectUri}</code>
            </li>
            <li>Download the client&apos;s JSON file and choose it here.</li>
          </ol>
          <label className="mt-3 block font-medium">
            Client JSON file
            <input
              type="file"
              accept="application/json,.json"
              className="mt-1.5 block w-full text-sm"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const json = await file.text();
                await run(() => api.saveGoogleApp({ json }), "Google client saved. Now connect Gmail.");
              }}
            />
          </label>
          <details className="mt-3">
            <summary className="cursor-pointer text-[var(--nx-muted)]">Type the values instead</summary>
            <SecretForm
              fields={[
                { name: "clientId", label: "Client ID" },
                { name: "clientSecret", label: "Client secret", secret: true },
              ]}
              submitLabel="Save client"
              onSubmit={(v) => run(() => api.saveGoogleApp(v), "Google client saved. Now connect Gmail.")}
            />
          </details>
        </details>
      )}
    </div>
  );
}

function Phones({ phones, run }: { phones: AutoConfirmStatus["phones"]; run: RunChange }) {
  const [name, setName] = useState("");
  const [deviceKey, setDeviceKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  return (
    <div className={card} data-testid="phones">
      <p className="font-medium">Bank SMS on an Android phone</p>
      <p className="mt-1 text-[var(--nx-muted)]">
        The NXPayment phone app sends your bank&apos;s credit messages here, and nothing else.
      </p>
      {phones.length > 0 && (
        <ul className="mt-3 space-y-2">
          {phones.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3">
              <span>
                {p.name}
                <span className="block text-xs text-[var(--nx-muted)]">
                  {p.lastSeenAt ? `Last seen ${time(p.lastSeenAt)}` : "Not seen yet"}
                </span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => run(() => api.removePhone(p.id), `${p.name} is removed.`)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {deviceKey ? (
        <div className="mt-3 rounded-md bg-[var(--nx-mist)]/60 p-3">
          <p className="font-medium">Copy this key into the phone app now. It is shown only once.</p>
          <code className="mt-2 block break-all rounded bg-[var(--nx-paper)] p-2 text-xs">{deviceKey}</code>
          <div className="mt-2 flex gap-2">
            {/* Browsers offer the clipboard only on https and localhost. */}
            {typeof navigator !== "undefined" && navigator.clipboard && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigator.clipboard.writeText(deviceKey).then(() => setCopied(true))}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setDeviceKey(null)}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await run(async () => {
              const paired = await api.pairPhone(name.trim());
              setDeviceKey(paired.deviceKey);
              setCopied(false);
              setName("");
              return api.getAutoConfirm();
            });
          }}
        >
          <Input
            aria-label="Phone name"
            placeholder="Counter phone"
            maxLength={40}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" variant="outline">
            Add phone
          </Button>
        </form>
      )}
    </div>
  );
}

function TrustedSenders({ senders, run }: { senders: string[]; run: RunChange }) {
  const [text, setText] = useState(senders.join(", "));
  return (
    <details className={card}>
      <summary className="cursor-pointer font-medium">My bank is not recognised</summary>
      <p className="mt-2 text-[var(--nx-muted)]">
        Common Indian banks already work. For another bank, add the end of its email address, or the
        sender name on its SMS.
      </p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const trustedSenders = text.split(/[\s,]+/).filter(Boolean);
          run(() => api.updateAutoConfirm({ trustedSenders }), "Bank senders saved.");
        }}
      >
        <Input
          aria-label="Extra bank senders"
          placeholder="mybank.co.in, MYBANK"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" variant="outline">
          Save
        </Button>
      </form>
    </details>
  );
}
