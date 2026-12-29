import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { freshDb, item, testApp } from "./helpers.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
const PDF = Buffer.from("%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

describe("inventory photos and purchase bills", () => {
  let app: Awaited<ReturnType<typeof testApp>>;

  before(async () => {
    freshDb();
    app = await testApp();
  });
  after(async () => {
    await app.app.close();
  });

  async function putFile(id: string, kind: string, bytes: Buffer, mime: string) {
    const res = await app.app.inject({
      method: "PUT",
      url: `/api/merchant/inventory/${id}/files/${kind}`,
      headers: {
        origin: "http://127.0.0.1:4321",
        authorization: `Bearer ${app.token()}`,
        "content-type": mime,
      },
      payload: bytes,
    });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
  }

  it("stores an item photo, a batch photo and a purchase bill with the shop data", async () => {
    const soap = item({ name: "Neem soap", bulkCostPaise: 20_000, batchNo: "B12" });
    assert.equal((await putFile(soap.id, "item-image", PNG, "image/png")).status, 200);
    assert.equal((await putFile(soap.id, "batch-image", PNG, "image/png")).status, 200);
    assert.equal((await putFile(soap.id, "purchase-bill", PDF, "application/pdf")).status, 200);

    const updated = await app.call("PUT", `/api/merchant/inventory/${soap.id}`, {
      purchaseBillAmountPaise: 20_000,
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.item.hasItemImage, true);
    assert.equal(updated.body.item.hasBatchImage, true);
    assert.equal(updated.body.item.hasPurchaseBill, true);
    assert.equal(updated.body.item.billCheck, "match");

    const photo = await app.app.inject({
      method: "GET",
      url: `/api/merchant/inventory/${soap.id}/files/item-image`,
      headers: { authorization: `Bearer ${app.token()}` },
    });
    assert.equal(photo.statusCode, 200);
    assert.equal(photo.headers["content-type"], "image/png");
    assert.deepEqual(Buffer.from(photo.rawPayload), PNG);
  });

  it("flags a bill amount that does not match the initial purchase", async () => {
    const soap = item({ name: "Mismatch soap", bulkCostPaise: 20_000 });
    await putFile(soap.id, "purchase-bill", PNG, "image/png");
    const updated = await app.call("PUT", `/api/merchant/inventory/${soap.id}`, {
      purchaseBillAmountPaise: 18_000,
    });
    assert.equal(updated.body.item.billCheck, "mismatch");
  });

  it("refuses a file that is not a photo or a bill", async () => {
    const soap = item({ name: "Plain soap" });
    const bad = await putFile(soap.id, "item-image", Buffer.from("not an image"), "image/png");
    assert.equal(bad.status, 400);
  });
});
