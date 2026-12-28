import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { API_URL, MOCK_URL, OWNER_PASSWORD, WEB_URL, createPaymentViaApi, gotoPath, takePayment, uniqueRupees } from "./helpers";
import { GOOGLE_CLIENT, MAILBOX, WHATSAPP } from "./mock-providers.mjs";

test.describe.configure({ mode: "serial" });

const set = (request: APIRequestContext, data: object) =>
  request.put(`${API_URL}/api/merchant/matching`, { data, headers: write });

const bankEmail = (request: APIRequestContext, rupees: string) =>
  request.post(`${MOCK_URL}/_test/mail`, {
    data: {
      from: "HDFC Bank <alerts@hdfcbank.net>",
      html: `<p>Rs.${rupees} is credited to your account by VPA asha@ybl. Ref ${Date.now().toString().slice(-12)}</p>`,
    },
  });

const lastWhatsApp = async (request: APIRequestContext) =>
  (await (await request.get(`${MOCK_URL}/_test/sent`)).json()).at(-1);

const switchTo = async (page: Page, name: RegExp, on: boolean) => {
  await page.getByLabel(name).click();
  await expect(page.getByLabel(name)).toBeChecked({ checked: on });
};

/** The tests share one database, so a retry must start without the last attempt's connections. */
const write = { origin: WEB_URL };

test.beforeAll(async ({ request }) => {
  await request.delete(`${API_URL}/api/merchant/gmail/app`, { headers: write });
  await request.delete(`${API_URL}/api/merchant/whatsapp`, { headers: write });
});

test.afterAll(async ({ request }) => {
  await set(request, { autoConfirm: false, onePaymentAtATime: false, hideNxChrome: false, phoneCheck: false });
});

test("old settings addresses open Setup", async ({ page }) => {
  for (const path of ["/merchant/tokens", "/merchant/auto-confirm"]) {
    await gotoPath(page, path);
    await expect(page).toHaveURL(/\/merchant\/onboarding#auto-confirm$/);
  }
});

test("connect Gmail with the client file, then a bank email confirms the payment", async ({ page, request }) => {
  await gotoPath(page, "/merchant/onboarding");
  await page.getByText("Set up Gmail").click();
  await page.getByLabel("Client JSON file").setInputFiles({
    name: "client.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ web: { client_id: GOOGLE_CLIENT.id, client_secret: GOOGLE_CLIENT.secret } })),
  });
  await page.getByRole("button", { name: "Connect Gmail" }).click();
  await expect(page.getByText("Gmail is connected.")).toBeVisible();
  await expect(page.getByTestId("gmail")).toContainText(MAILBOX);
  await expect(page).toHaveURL(/\/merchant\/onboarding#auto-confirm$/);
  await expect(page.getByText(/same amount sent outside NXPayment/)).toBeVisible();
  await switchTo(page, /Confirm payments automatically/, true);

  const amount = uniqueRupees(61);
  const payment = await createPaymentViaApi(request, amount);
  await gotoPath(page, `/checkout/${payment.id}`);
  await expect(page.getByRole("heading", { name: /Waiting for merchant/ })).toBeVisible();
  await bankEmail(request, amount);
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();

  await gotoPath(page, "/merchant/alerts");
  await expect(page.getByText(`₹${amount} confirmed automatically`).first()).toBeVisible();
});

test("two payments with one amount wait for the merchant", async ({ page, request }) => {
  const amount = uniqueRupees(62);
  await createPaymentViaApi(request, amount, "first of two");
  await createPaymentViaApi(request, amount, "second of two");
  await bankEmail(request, amount);

  await gotoPath(page, "/merchant/alerts");
  await expect(page.getByText(new RegExp(`₹${amount}`)).first()).toBeVisible();

  await gotoPath(page, "/merchant/pending");
  const cards = page.locator("article").filter({ hasText: amount });
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("another payment has the same amount");

  await cards.filter({ hasText: "second of two" }).getByRole("button", { name: "Confirm & print" }).click();
  await expect(page).toHaveURL(/\/merchant\/receipts\//);
  await gotoPath(page, "/merchant/pending");
  await expect(cards).toHaveCount(1);
  await cards.getByRole("button", { name: "Reject" }).click();
  await expect(cards).toHaveCount(0);
});

test("a logged-in phone confirms from a bank SMS until that device is logged out", async ({ page, request }) => {
  const login = await request.post(`${API_URL}/api/auth/login`, {
    headers: { origin: WEB_URL },
    data: { secret: OWNER_PASSWORD, client: "app" },
  });
  expect(login.ok()).toBeTruthy();
  const { token } = await login.json();

  const amount = uniqueRupees(63);
  const payment = await createPaymentViaApi(request, amount);
  const sms = () =>
    request.post(`${API_URL}/api/merchant/sms`, {
      headers: { authorization: `Bearer ${token}`, origin: WEB_URL },
      data: {
        app: "com.google.android.apps.messaging",
        sender: "VM-HDFCBK",
        text: `Rs.${amount} credited to HDFC Bank A/c XX12 from VPA rahul@okaxis (UPI ${Date.now().toString().slice(-12)})`,
        postedAt: Date.now(),
        sentAt: Date.now(),
      },
    });
  expect((await (await sms()).json()).status).toBe("confirmed");
  await gotoPath(page, `/checkout/${payment.id}`);
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();

  await gotoPath(page, "/merchant/devices");
  const row = page.getByRole("listitem").filter({ hasText: "reads bank SMS" });
  await expect(row).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: "Log out" }).click();
  await expect(row).toHaveCount(0);
  expect((await sms()).status()).toBe(401);
});

test("WhatsApp: share without an account, then connect, send the QR and check a number", async ({ page, request }) => {
  const amount = uniqueRupees(64);
  await createPaymentViaApi(request, amount);
  const invite = async () => {
    await gotoPath(page, "/merchant/pending");
    await page.locator("article").filter({ hasText: amount }).getByRole("button", { name: "Send on WhatsApp" }).click();
    await page.getByLabel(/Customer's mobile number/).fill("98765 43210");
    await page.getByRole("button", { name: "Continue" }).click();
  };
  await invite();
  await expect(page.getByRole("link", { name: "Open WhatsApp" })).toHaveAttribute("href", /wa\.me\/919876543210/);

  await gotoPath(page, "/merchant/onboarding");
  const whatsapp = page.getByTestId("whatsapp");
  await whatsapp.getByText("Connect WhatsApp Business", { exact: true }).click();
  await whatsapp.getByLabel("Access token").fill("wrong-token");
  await whatsapp.getByLabel("Phone number ID").fill(WHATSAPP.phoneId);
  await whatsapp.getByRole("button", { name: "Check and save" }).click();
  await expect(page.getByText(/WhatsApp refused the request/)).toBeVisible();
  await whatsapp.getByLabel("Access token").fill(WHATSAPP.token);
  await whatsapp.getByRole("button", { name: "Check and save" }).click();
  await expect(page.getByText("WhatsApp is connected.")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(WHATSAPP.token);

  await invite();
  await expect(page.getByText(/Sent with the QR code/)).toBeVisible();
  expect((await lastWhatsApp(request)).image.caption).toContain(amount);

  await gotoPath(page, "/merchant/onboarding");
  await switchTo(page, /Check the customer's number/, true);
  await gotoPath(page, "/checkout");
  await page.getByLabel(/Amount \(₹\)/).fill(uniqueRupees(65));
  await expect(page.getByRole("button", { name: "Continue to UPI" })).toBeDisabled();
  await page.getByLabel("WhatsApp number").fill("98765 43210");
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel("Code", { exact: true })).toBeVisible();
  const code = (await lastWhatsApp(request)).template.components[0].parameters[0].text;
  await page.getByLabel("Code", { exact: true }).fill(code);
  await page.getByRole("button", { name: "Check code" }).click();
  await expect(page.getByText("Your number is verified.")).toBeVisible();
  await page.getByRole("button", { name: "Continue to UPI" }).click();
  await expect(page).toHaveURL(/\/checkout\/.+/);
  await set(request, { phoneCheck: false });
});

test("own branding and one payment at a time", async ({ page, request }) => {
  await gotoPath(page, "/merchant/onboarding");
  await page.getByLabel("Brand name", { exact: true }).fill("Asha Stores");
  await page.getByRole("button", { name: /Save & continue/ }).click();
  await expect(page.getByText(/Saved\. Try a/)).toBeVisible();
  await switchTo(page, /Hide NXPayment branding/, true);
  await switchTo(page, /One payment at a time/, true);
  await createPaymentViaApi(request, uniqueRupees(66));

  await gotoPath(page, "/checkout");
  await expect(page.locator("header")).toContainText("Asha Stores");
  await expect(page.locator("main")).not.toContainText("NXPayment");
  await page.getByLabel(/Amount \(₹\)/).fill(uniqueRupees(67));
  await page.getByRole("button", { name: "Continue to UPI" }).click();
  await expect(page.getByRole("heading", { name: "Another payment is in progress" })).toBeVisible();
  await page.getByRole("button", { name: "Start anyway" }).click();
  await expect(page).toHaveURL(/\/checkout\/.+/);
  await expect(page.locator("main")).not.toContainText("NXPayment");
  await set(request, { hideNxChrome: false, onePaymentAtATime: false });
  await request.put(`${API_URL}/api/merchant/config`, { data: { brandName: "NXPayment" }, headers: write });
});

test("cash on the sale page, and alerts can be cleared", async ({ page }) => {
  const amount = uniqueRupees(68);
  await takePayment(page, amount, "Two teas");
  await page.getByRole("button", { name: "Cash" }).click();
  await page.getByRole("button", { name: "Exact" }).click();
  await page.getByRole("button", { name: "Confirm cash" }).click();
  await expect(page).toHaveURL(/\/merchant\/receipts\//);
  await expect(page.getByText("Paid by cash")).toBeVisible();

  await gotoPath(page, "/merchant/alerts");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("Nothing to look at.")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36",
  });

  test("checkout offers UPI apps and nothing overflows", async ({ page, request }) => {
    const payment = await createPaymentViaApi(request, uniqueRupees(69));
    await gotoPath(page, `/checkout/${payment.id}`);
    for (const [app, id] of [
      ["PhonePe", "com.phonepe.app"],
      ["Google Pay", "com.google.android.apps.nbu.paisa.user"],
      ["Paytm", "net.one97.paytm"],
    ]) {
      await expect(page.getByRole("link", { name: app! })).toHaveAttribute("href", new RegExp(`^intent://pay\\?.*package=${id};end$`));
    }
    await expect(page.getByRole("link", { name: "Open UPI app" })).toHaveAttribute("href", /^upi:/);

    for (const path of [`/checkout/${payment.id}`, "/merchant/onboarding", "/merchant/pending", "/merchant/alerts"]) {
      await gotoPath(page, path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle").catch(() => undefined);
      const extra = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        return [...document.querySelectorAll("main :is(button, a, input, p, h1, h2, code, article)")]
          .filter((el) => !el.closest(".nx-atmosphere") && el.getBoundingClientRect().right > width + 1)
          .map((el) => el.textContent?.slice(0, 40));
      });
      expect(extra, path).toEqual([]);
    }
  });
});
