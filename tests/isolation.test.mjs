// End to end against the built app: signs in the sample users and checks that
// no company can reach another's data. Needs `npm run build`; uses its own
// throwaway database (prisma/test.db).
import assert from "node:assert/strict";
import { execSync, spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";

const PORT = 3456;
const BASE = `http://localhost:${PORT}`;
process.env.DATABASE_URL = "file:./test.db";
rmSync("prisma/test.db", { force: true });
execSync("npx prisma db push --skip-generate && npx tsx prisma/seed.ts", { stdio: "ignore" });
const db = new PrismaClient();

const get = (path, cookie) => fetch(BASE + path, { redirect: "manual", headers: cookie ? { cookie } : {} });

/** Posts one of the forms on a signed-in page: the one holding all of `marks`. */
async function press(path, cookie, marks, extra = {}) {
  const html = await (await get(path, cookie)).text();
  const forms = [...html.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]);
  const found = forms.find((f) => marks.every((m) => f.includes(m)));
  if (!found) return false;
  await post(path, cookie, found, extra);
  return true;
}

async function post(path, cookie, html, fields) {
  const form = new FormData();
  for (const [, name, value = ""] of html.matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?/g)) {
    form.append(name, value.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
  }
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return fetch(BASE + path, { method: "POST", body: form, redirect: "manual", headers: { origin: BASE, cookie } });
}

/** Submits the real form on a page, the way a browser without JavaScript does. */
async function submit(path, fields) {
  const html = await (await get(path)).text();
  const form = new FormData();
  for (const [, name, value = ""] of html.matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?/g)) {
    form.append(name, value.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
  }
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const res = await fetch(BASE + path, { method: "POST", body: form, redirect: "manual", headers: { origin: BASE } });
  return {
    status: res.status,
    location: res.headers.get("location"),
    cookie: res.headers.get("set-cookie")?.split(";")[0],
    body: await res.text(),
  };
}

const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: "ignore" });
let checks = 0;
const check = (actual, expected, label) => {
  assert.deepEqual(actual, expected, label);
  checks++;
  console.log("ok -", label);
};

try {
  for (let i = 0; ; i++) {
    try { await get("/login"); break; } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }

  const password = "Portal-demo-2026";
  const users = {};
  for (const [key, email, home] of [["vendor", "vendor@example.com", "/vendor"], ["north", "dealer1@example.com", "/dealer"], ["south", "dealer2@example.com", "/dealer"]]) {
    const r = await submit("/login", { email, password });
    check(r.location, home, `${email} lands on ${home}`);
    const me = await (await get("/api/company", r.cookie)).json();
    users[key] = { cookie: r.cookie, email, id: me.company.id, name: me.company.name, me };
  }

  const bad = await submit("/login", { email: "dealer1@example.com", password: "nope-nope-nope" });
  check([bad.cookie, bad.body.includes("Wrong email or password.")], [undefined, true], "wrong password is refused");

  for (const path of ["/vendor", "/dealer"]) {
    check((await get(path)).headers.get("location"), "/login", `signed out: ${path} goes to /login`);
  }
  check((await get("/api/company")).status, 401, "signed out: API says 401");
  check((await get("/api/company", "portal_session=forged")).status, 401, "forged cookie: API says 401");
  check((await get("/vendor", users.north.cookie)).headers.get("location"), "/dealer", "a dealer can't open /vendor");
  check((await get("/dealer", users.vendor.cookie)).headers.get("location"), "/vendor", "a vendor can't open /dealer");

  for (const [a, viewer] of Object.entries(users)) {
    for (const [b, other] of Object.entries(users)) {
      if (a === b) continue;
      check((await get(`/api/companies/${other.id}`, viewer.cookie)).status, 404, `${a} can't read ${b} by id`);
    }
    const page = await (await get(a === "vendor" ? "/vendor" : "/dealer", viewer.cookie)).text();
    const others = Object.values(users).filter((u) => u !== viewer);
    // Names may cross (vendor list, access requests); people never do.
    check(others.some((u) => page.includes(u.email)), false, `${a}'s page shows no one from another company`);
    if (a !== "vendor") {
      const otherDealer = a === "north" ? users.south : users.north;
      check(page.includes(otherDealer.name), false, `${a} can't see the other dealer`);
    }
    check(viewer.me.people.map((p) => p.email), [viewer.email], `${a}'s API lists only its own people`);
  }

  // Dealer approval. North starts approved, South waiting.
  const { vendor, north, south } = users;
  const catalog = (who) => get(`/api/vendors/${vendor.id}/products`, who.cookie);
  const page = (who) => get(`/dealer/vendors/${vendor.id}`, who.cookie);
  const link = (who) => db.connection.findUnique({ where: { vendorId_dealerId: { vendorId: vendor.id, dealerId: who.id } } });
  const decide = (who, connectionId, status) => press("/vendor", who.cookie, [`value="${connectionId}"`, `value="${status}"`]);

  check((await (await catalog(north)).json()).products.length, 3, "approved dealer sees the vendor's products");
  check((await catalog(south)).status, 404, "waiting dealer gets no products from the API");
  check((await (await page(south)).text()).includes("Sample Gas Fryer"), false, "waiting dealer gets no products on the page");
  check((await get(`/api/vendors/${vendor.id}/products`)).status, 401, "signed out: no products");

  const southLink = await link(south);
  // A dealer replaying the vendor's Approve form must change nothing.
  const vendorHtml = await (await get("/vendor", vendor.cookie)).text();
  const approveForm = [...vendorHtml.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0])
    .find((f) => f.includes(southLink.id) && f.includes('value="APPROVED"'));
  await post("/dealer", south.cookie, approveForm, {});
  check((await link(south)).status, "PENDING", "a dealer can't approve itself");

  // Nor can a different vendor, even with the right request id.
  const stamp2 = Date.now();
  const rival = await submit("/signup", { name: "Rival", companyName: `Rival ${stamp2}`, companyType: "VENDOR", email: `rival${stamp2}@example.com`, password });
  await db.company.update({ where: { nameKey: `rival ${stamp2}` }, data: { status: "APPROVED" } });
  await post("/vendor", rival.cookie, approveForm, {});
  check((await link(south)).status, "PENDING", "another vendor can't approve someone else's request");

  check(await decide(vendor, southLink.id, "APPROVED"), true, "vendor has an Approve button");
  check((await catalog(south)).status, 200, "after approval the dealer sees the products");
  await decide(vendor, southLink.id, "DECLINED");
  check([(await catalog(south)).status, (await catalog(north)).status], [404, 200], "removing one dealer's access leaves the other's");

  const rivalId = (await (await get("/api/company", rival.cookie)).json()).company.id;
  check((await get(`/api/vendors/${rivalId}/products`, north.cookie)).status, 404, "approval by one vendor doesn't open another");
  check(await press("/dealer", north.cookie, [`value="${rivalId}"`]), true, "dealer can request access");
  check((await db.connection.findFirst({ where: { vendorId: rivalId, dealerId: north.id } })).status, "PENDING", "the request waits for the vendor");

  // Products. North is approved, South is not.
  const find = (modelKey) => db.product.findFirst({ where: { vendorId: vendor.id, modelKey }, include: { specSheet: true } });
  const dealerModels = async () => (await (await catalog(north)).json()).products.map((p) => p.modelNumber);
  const pdf = (text = "%PDF-1.4 test") => new File([text], "sheet.pdf", { type: "application/pdf" });
  const fields = { modelNumber: "NEW-1", description: "Test ice maker", listPriceCents: "$1,299.50", mapPriceCents: "1199", umrpCents: "", weightLb: "85.5", widthIn: "30", depthIn: "24", heightIn: "40", active: "on" };
  const saveNew = (extra) => press("/vendor/products/new", vendor.cookie, ['name="modelNumber"'], { ...fields, ...extra });

  await saveNew({ specSheet: pdf("<html>not a pdf</html>") });
  check(await find("new-1"), null, "a file that isn't a PDF is refused");
  await saveNew({ listPriceCents: "abc" });
  check(await find("new-1"), null, "a bad price is refused");
  await saveNew({ specSheet: pdf() });
  let made = await find("new-1");
  check(
    [made.listPriceCents, made.mapPriceCents, made.umrpCents, made.weightLb, made.heightIn, made.specSheet.fileName],
    [129950, 119900, null, 85.5, 40, "sheet.pdf"],
    "vendor adds a product with all its fields and a spec sheet",
  );
  check((await dealerModels()).includes("NEW-1"), true, "a new active product appears for the approved dealer");

  const sheet = (who) => get(`/api/products/${made.id}/specsheet`, who?.cookie);
  const got = await sheet(north);
  check([got.status, got.headers.get("content-type"), await got.text()], [200, "application/pdf", "%PDF-1.4 test"], "approved dealer can open the spec sheet");
  check((await sheet(vendor)).status, 200, "the vendor can open it too");
  check([(await sheet(south)).status, (await sheet(rival)).status, (await sheet()).status], [404, 404, 401], "nobody else can open the spec sheet");

  const editPath = `/vendor/products/${made.id}`;
  const edit = (extra) => press(editPath, vendor.cookie, ['name="modelNumber"'], { ...fields, ...extra });
  const editForm = (await (await get(editPath, vendor.cookie)).text()).match(/<form[^>]*>(?:(?!<\/form>)[\s\S])*name="modelNumber"[\s\S]*?<\/form>/)[0];
  await post(editPath, rival.cookie, editForm, { ...fields, description: "Hijacked" });
  check((await find("new-1")).description, "Test ice maker", "another vendor can't edit the product");
  check((await get(editPath, rival.cookie)).status !== 200 || !(await (await get(editPath, rival.cookie)).text()).includes("Test ice maker"), true, "or even see its edit page");

  await edit({ description: "Edited ice maker", active: "" });
  made = await find("new-1");
  check([made.description, made.active, made.specSheet.fileName], ["Edited ice maker", false, "sheet.pdf"], "vendor edits and deactivates; the spec sheet stays");
  check([(await dealerModels()).includes("NEW-1"), (await sheet(north)).status], [false, 404], "an inactive product is hidden from dealers");

  // Only what's on screen: the page also carries every row for filtering in the browser.
  const shown = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "");
  const search = async (q) => shown(await (await get(`/vendor/products?q=${q}`, vendor.cookie)).text());
  const hit = await search("ice%20maker");
  check([hit.includes("NEW-1"), hit.includes("SV-200")], [true, false], "search by description");
  check((await search("sv-2")).includes("Sample Gas Fryer"), true, "search by model number ignores capitals");

  const upload = (csv) => press("/vendor/products/import", vendor.cookie, ['name="file"'], { file: new File([csv], "p.csv", { type: "text/csv" }) });
  await upload("model_number,description,list_price\r\nCSV-1,Good row,10\r\nCSV-2,Bad row,ten\r\n");
  check(await find("csv-1"), null, "one bad row means nothing is imported");
  await upload('Model Number,Description,List Price,MAP,Weight\r\nCSV-1,"Sink, 24"" wide","1,050.00",999,40\r\nnew-1,,1400,,\r\n');
  const csv1 = await find("csv-1");
  check([csv1.description, csv1.listPriceCents, csv1.mapPriceCents, csv1.weightLb], ['Sink, 24" wide', 105000, 99900, 40], "CSV import adds products");
  made = await find("new-1");
  check([made.listPriceCents, made.description, made.mapPriceCents], [140000, "Edited ice maker", 119900], "CSV updates by model number and blank cells change nothing");
  check((await dealerModels()).includes("CSV-1"), true, "imported products appear for the dealer");

  await edit({ specSheet: pdf("%PDF-1.4" + "x".repeat(8 * 1024 * 1024)) });
  check((await (await sheet(vendor)).arrayBuffer()).byteLength, 8 + 8 * 1024 * 1024, "an 8 MB spec sheet uploads and replaces the old one");

  // Warehouses and stock, using the product made above.
  const addWarehouse = (who, name) => press("/vendor/warehouses", who.cookie, ['name="address"'], { name, address: "" });
  await addWarehouse(vendor, "Nashville");
  await addWarehouse(vendor, "Clarksville");
  await addWarehouse(vendor, "nashville");
  const houses = await db.warehouse.findMany({ where: { vendorId: vendor.id }, orderBy: { nameKey: "asc" } });
  check(houses.map((w) => w.name), ["Clarksville", "Nashville"], "vendor creates several warehouses, with no duplicates");
  const [clarks, nash] = houses;

  const stockPath = `/vendor/products/${made.id}/stock`;
  const stockOf = async (w) => {
    const s = await db.stock.findUnique({ where: { productId_warehouseId: { productId: made.id, warehouseId: w.id } } });
    return s && [s.available, s.onOrder, s.eta];
  };
  const changes = () => db.stockChange.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: "asc" } });
  const marks = (w, field) => [`value="${w.id}"`, `name="${field}"`];
  const set = (w, values) => press(stockPath, vendor.cookie, marks(w, "onOrder"), values);
  const receive = (w, quantity) => press(stockPath, vendor.cookie, marks(w, "quantity"), { quantity });

  await set(nash, { available: "5", onOrder: "10", eta: "2027-01-15" });
  await set(clarks, { available: "2", onOrder: "0", eta: "2027-01-15" });
  check([await stockOf(nash), await stockOf(clarks)], [[5, 10, "2027-01-15"], [2, 0, null]], "stock is tracked per warehouse; no arrival date without an order");
  await set(nash, { available: "-1", onOrder: "10" });
  check(await stockOf(nash), [5, 10, "2027-01-15"], "negative quantities are refused");

  const oldPage = await (await get(stockPath, vendor.cookie)).text();
  const formOf = (html, w, field) => [...html.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => marks(w, field).every((m) => f.includes(m)));
  await receive(nash, "4");
  check(await stockOf(nash), [9, 6, "2027-01-15"], "receiving moves on-order to available");
  await receive(nash, "7");
  check(await stockOf(nash), [9, 6, "2027-01-15"], "can't receive more than is on order");
  await post(stockPath, vendor.cookie, formOf(oldPage, nash, "onOrder"), { available: "99", onOrder: "10", eta: "" });
  check(await stockOf(nash), [9, 6, "2027-01-15"], "a page opened before the receipt can't overwrite it");
  const dealerStock = async () => (await (await catalog(north)).json()).products.find((p) => p.modelNumber === "NEW-1").stock;
  await db.product.update({ where: { id: made.id }, data: { active: true } });
  check(
    await dealerStock(),
    [
      { available: 2, onOrder: 0, eta: null, warehouse: { name: "Clarksville" } },
      { available: 9, onOrder: 6, eta: "2027-01-15", warehouse: { name: "Nashville" } },
    ],
    "approved dealer sees exact stock per warehouse, and nothing else about it",
  );
  const dealerPage = await (await page(north)).text();
  check(["Clarksville", "2027", "Nashville"].map((s) => dealerPage.includes(s)), [true, true, true], "stock shows on the dealer's page");
  check((await catalog(south)).status, 404, "an unapproved dealer sees no stock");
  const receiveForm = formOf(oldPage, nash, "quantity");
  await Promise.all([1, 2].map(() => post(stockPath, vendor.cookie, receiveForm, { quantity: "6" })));
  check(await stockOf(nash), [15, 0, null], "a double submit receives only once, and clears the arrival date");

  const log = await changes();
  check(log.map((c) => [c.type, c.warehouseName, c.availableBefore, c.availableAfter, c.onOrderBefore, c.onOrderAfter]), [
    ["UPDATE", "Nashville", 0, 5, 0, 10],
    ["UPDATE", "Clarksville", 0, 2, 0, 0],
    ["RECEIVE", "Nashville", 5, 9, 10, 6],
    ["RECEIVE", "Nashville", 9, 15, 6, 0],
  ], "every change is in the history, and refused ones are not");
  check(log.every((c) => c.userName === "Vera Vendor"), true, "the history records who made each change");

  const rivalForm = formOf(await (await get(stockPath, vendor.cookie)).text(), nash, "onOrder");
  await post("/vendor", rival.cookie, rivalForm, { available: "1", onOrder: "1", eta: "" });
  check([await stockOf(nash), (await changes()).length], [[15, 0, null], 4], "another vendor can't change the stock");
  const rivalHistory = await (await get("/vendor/stock-history", rival.cookie)).text();
  check([rivalHistory.includes("NEW-1"), rivalHistory.includes("Nashville")], [false, false], "another vendor can't see the history");
  check((await get(stockPath, north.cookie)).headers.get("location"), "/dealer", "a dealer can't open the stock page");
  check((await (await get("/vendor/stock-history", vendor.cookie)).text()).includes("Received"), true, "vendor can view the history");

  // Buying groups and discounts. SV-100 lists at 2199.00, SV-300 at 215.00.
  const prices = async (who) =>
    Object.fromEntries((await (await catalog(who)).json()).products.map((p) => [p.modelNumber, p.netCostCents]));
  await db.connection.updateMany({ where: { vendorId: vendor.id, dealerId: south.id }, data: { status: "APPROVED" } });
  check((await prices(north))["SV-100"], 219900, "with no discount the cost is list price");

  const addGroup = (who, name, discount) => press("/vendor/pricing", who.cookie, ['name="name"', 'name="discount"'], { name, discount });
  await addGroup(vendor, "Gold Group", "12.5");
  await addGroup(vendor, "Too Much", "101");
  const groups = await db.buyingGroup.findMany({ where: { vendorId: vendor.id } });
  check(groups.map((g) => [g.name, g.discountBps]), [["Gold Group", 1250]], "vendor creates a group; over 100% is refused");
  const gold = groups[0];

  const northLink = await link(north);
  const southLinkNow = await link(south);
  const assign = (connection, groupId, discount) =>
    press("/vendor", vendor.cookie, [`value="${connection.id}"`, 'name="groupId"'], { groupId, discount });
  await assign(northLink, gold.id, "");
  check([(await prices(north))["SV-100"], (await prices(north))["SV-300"]], [192413, 18813], "the group discount sets the net cost, rounded to the cent");
  check((await prices(south))["SV-100"], 219900, "a dealer outside the group is unaffected");

  await assign(northLink, gold.id, "25");
  check((await prices(north))["SV-100"], 164925, "a dealer discount overrides the group discount");
  await assign(northLink, gold.id, "0");
  check((await prices(north))["SV-100"], 219900, "even a 0% dealer discount overrides the group");
  await assign(northLink, gold.id, "25");
  await assign(southLinkNow, "", "5");
  check([(await prices(north))["SV-100"], (await prices(south))["SV-100"]], [164925, 208905], "each dealer gets only their own net cost");

  const northJson = JSON.stringify(await (await catalog(north)).json());
  const northHtml = await (await page(north)).text();
  check(
    ["discountBps", "groupId", "Gold Group", gold.id, "208905", "2,089.05"].filter((s) => northJson.includes(s) || northHtml.includes(s)),
    [],
    "a dealer is never sent discounts, groups or another dealer's price",
  );
  check(northHtml.includes("$1,649.25"), true, "the dealer's page shows their cost");

  // Another vendor can neither change this pricing nor lend it a group.
  const pricingHtml = await (await get("/vendor", vendor.cookie)).text();
  const northForm = [...pricingHtml.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => f.includes(northLink.id) && f.includes('name="groupId"'));
  await post("/vendor", rival.cookie, northForm, { groupId: "", discount: "99" });
  check((await link(north)).discountBps, 2500, "another vendor can't change a dealer's discount");
  await addGroup(rival, "Rival Group", "50");
  const rivalGroup = await db.buyingGroup.findFirst({ where: { nameKey: "rival group" } });
  await assign(northLink, rivalGroup.id, "");
  check((await link(north)).groupId, gold.id, "a vendor can't use another vendor's group");
  check((await get("/vendor/pricing", north.cookie)).headers.get("location"), "/dealer", "a dealer can't open pricing");

  await assign(northLink, gold.id, "");
  await press("/vendor/pricing", vendor.cookie, [`value="${gold.id}"`, "Delete group"]);
  check([(await link(north)).groupId, (await prices(north))["SV-100"]], [null, 219900], "deleting a group removes its discount");

  // Shipping. North pays list here: SV-100 is 2199.00, SV-300 is 215.00.
  const setShipping = (who, values) => press("/vendor/shipping", who.cookie, ['name="freeFrom"'], values);
  const estimate = async (who, quantities) => {
    const html = await (await page(who)).text();
    const form = [...html.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => f.includes('name="qty_'));
    const ids = Object.fromEntries((await db.product.findMany({ where: { vendorId: vendor.id } })).map((p) => [p.modelNumber, p.id]));
    const fields = Object.fromEntries(Object.entries(quantities).map(([m, n]) => ["qty_" + ids[m], n]));
    const res = await post(`/dealer/vendors/${vendor.id}`, who.cookie, form, fields);
    return (await res.text()).match(/data-estimate="([^"]*)"/)?.[1].replaceAll("&quot;", '"');
  };
  const result = async (...args) => JSON.parse((await estimate(...args)) ?? "null");

  await setShipping(vendor, { basis: "AMOUNT", freeFrom: "3000", from0: "0", cost0: "150", from1: "1000", cost1: "95.50" });
  const rule = () => db.shippingRule.findUnique({ where: { vendorId: vendor.id }, include: { rates: { orderBy: { minimum: "asc" } } } });
  check([(await rule()).freeFrom, (await rule()).rates.map((r) => [r.minimum, r.costCents])], [300000, [[0, 15000], [100000, 9550]]], "vendor saves rates by order amount");
  await setShipping(vendor, { basis: "AMOUNT", freeFrom: "", from0: "500", cost0: "20" });
  check((await rule()).rates.length, 2, "rates that don't start at zero are refused");

  let e = await result(north, { "SV-300": "2" });
  check([e.quantity, e.subtotalCents, e.shippingCents, e.remaining], [2, 43000, 15000, 257000], "estimate: first rate, and the amount left for free freight");
  e = await result(north, { "SV-100": "1" });
  check([e.shippingCents, e.remaining], [9550, 80100], "estimate: a higher order gets the lower rate");
  e = await result(north, { "SV-100": "1", "SV-300": "4" });
  check([e.subtotalCents, e.shippingCents, e.remaining], [305900, 0, 0], "estimate: free freight once the amount is reached");

  await setShipping(vendor, { basis: "QUANTITY", freeFrom: "10", from0: "1", cost0: "40", from1: "5", cost1: "25" });
  e = await result(north, { "SV-300": "3", "SV-200": "3" });
  check([e.quantity, e.shippingCents, e.remaining], [6, 2500, 4], "estimate by quantity: units left for free freight");

  await assign(northLink, "", "50");
  e = await result(north, { "SV-300": "2" });
  check(e.subtotalCents, 21500, "the estimate is priced at the dealer's net cost, on the server");
  check(await estimate(north, { "SV-300": "-4" }), undefined, "a bad quantity gets no estimate");

  await setShipping(rival, { basis: "AMOUNT", freeFrom: "1" });
  check((await rule()).basis, "QUANTITY", "another vendor's settings don't touch this one");
  check((await get("/vendor/shipping", north.cookie)).headers.get("location"), "/dealer", "a dealer can't open shipping settings");
  await setShipping(vendor, { basis: "QUANTITY", freeFrom: "", from0: "", cost0: "", from1: "", cost1: "" });
  check(await rule(), null, "clearing every field removes the shipping rule");

  // Combined catalog. North has a 50% discount here; the rival hasn't approved North.
  const text = async (path, who) => shown(await (await get(path, who.cookie)).text()).replaceAll("<!-- -->", "");
  await db.product.create({ data: { vendorId: rivalId, modelNumber: "RIVAL-9", modelKey: "rival-9", description: "Rival item", listPriceCents: 100 } });
  let cat = await text("/dealer/catalog", north);
  check(
    ["NEW-1", "Your cost", "$649.75", "$1,299.50", "$1,199.00", "Spec sheet", "Sample Vendor Co", "Nashville", "15 available", "Clarksville"].filter((s) => !cat.includes(s)),
    [],
    "catalog shows prices, my cost, spec sheet and stock by warehouse",
  );
  check(cat.includes("RIVAL-9"), false, "catalog leaves out vendors that haven't approved the dealer");
  check((await text(`/dealer/catalog?vendor=${rivalId}`, north)).includes("RIVAL-9"), false, "asking for that vendor by id doesn't help");
  cat = await text("/dealer/catalog?q=fryer", north);
  check([cat.includes("SV-200"), cat.includes("SV-100")], [true, false], "catalog search");
  await db.product.update({ where: { id: made.id }, data: { active: false } });
  check((await text("/dealer/catalog", north)).includes("NEW-1"), false, "catalog hides inactive products");
  check((await get("/dealer/catalog", vendor.cookie)).headers.get("location"), "/vendor", "a vendor can't open the dealer catalog");

  // The dealer's own inventory.
  const item = { modelNumber: "MY-1", description: "Floor model mixer", quantity: "3", costCents: "450", priceCents: "", location: "Showroom" };
  const addItem = (who, extra) => press("/dealer/inventory/new", who.cookie, ['name="modelNumber"'], { ...item, ...extra });
  await addItem(north, { quantity: "-2" });
  await addItem(north);
  await addItem(north, { modelNumber: "my-1", description: "Duplicate" });
  let mine = await db.dealerItem.findMany({ where: { dealerId: north.id } });
  check(mine.map((i) => [i.modelNumber, i.quantity, i.costCents, i.priceCents, i.location]), [["MY-1", 3, 45000, null, "Showroom"]], "dealer adds a product by hand; bad and duplicate entries are refused");

  const itemPath = `/dealer/inventory/${mine[0].id}`;
  const itemForm = (await text(itemPath, north)).match(/<form[^>]*>(?:(?!<\/form>)[\s\S])*name="modelNumber"[\s\S]*?<\/form>/)[0];
  await post(itemPath, north.cookie, itemForm, { ...item, quantity: "8" });
  check((await db.dealerItem.findUnique({ where: { id: mine[0].id } })).quantity, 8, "dealer edits their inventory");
  await post("/dealer/inventory/new", south.cookie, itemForm, { ...item, description: "Hijacked" });
  check((await db.dealerItem.findUnique({ where: { id: mine[0].id } })).description, "Floor model mixer", "another dealer can't edit it");
  check((await text("/dealer/inventory", south)).includes("MY-1"), false, "another dealer can't see it");
  check((await get("/dealer/inventory", vendor.cookie)).headers.get("location"), "/vendor", "a vendor can't see dealer inventory");
  check((await text("/dealer/inventory?q=mixer", north)).includes("MY-1"), true, "dealer searches their inventory");
  await press("/dealer/inventory", north.cookie, ['name="itemId"', `value="${mine[0].id}"`]);
  check(await db.dealerItem.count({ where: { dealerId: north.id } }), 0, "dealer deletes from their inventory");

  // ---- A dealer can change only the selling price of a vendor's product ----
  const listed = await db.product.findFirst({ where: { modelKey: "sv-200", vendorId: vendor.id } });
  const listedPath = `/dealer/catalog/${listed.id}`;
  const priceForm = (await text(listedPath, north)).match(/<form[^>]*>(?:(?!<\/form>)[\s\S])*name="priceCents"[\s\S]*?<\/form>/)[0];
  check([priceForm.includes('name="description"'), priceForm.includes('name="listPriceCents"')], [false, false], "a vendor's product only offers the selling price");
  await post(listedPath, north.cookie, priceForm, { priceCents: "2222", description: "Hijacked", listPriceCents: "1" });
  const after = await db.product.findUnique({ where: { id: listed.id } });
  check([after.description, after.listPriceCents], [listed.description, listed.listPriceCents], "and the vendor's product is untouched");
  check((await text("/dealer/catalog?q=sv-200", north)).includes("$2,222.00"), true, "the dealer's selling price shows in Products");
  check((await text("/dealer/quotes/new", north)).length > 0 && (await (await get("/dealer/quotes/new", north.cookie)).text()).includes("222200"), true, "and is the price offered on a quote");
  const sellingPrices = async () => (await db.dealerPrice.findMany({ orderBy: { priceCents: "desc" } })).map((p) => [p.dealerId, p.priceCents]);
  const southAccess = (status) => db.connection.updateMany({ where: { vendorId: vendor.id, dealerId: south.id }, data: { status } });
  await post(listedPath, south.cookie, priceForm, { priceCents: "1500" });
  check(await sellingPrices(), [[north.id, 222200], [south.id, 150000]], "each dealer has a selling price of their own");
  check((await text("/dealer/catalog?q=sv-200", south)).includes("$2,222.00"), false, "and doesn't see another dealer's");
  await southAccess("DECLINED");
  await post(listedPath, south.cookie, priceForm, { priceCents: "1" });
  await post(listedPath, rival.cookie, priceForm, { priceCents: "1" });
  check(await sellingPrices(), [[north.id, 222200], [south.id, 150000]], "nobody unapproved can set a price on it");
  check((await get(listedPath, south.cookie)).status, 404, "an unapproved dealer can't open it");
  await southAccess("APPROVED");

  // ---- Purchase orders ----
  // North pays 50% of list here: SV-200 costs 449.50, SV-300 107.50. South pays list.
  await db.connection.updateMany({ where: { vendorId: vendor.id }, data: { status: "APPROVED", discountBps: null } });
  await db.connection.updateMany({ where: { vendorId: vendor.id, dealerId: north.id }, data: { discountBps: 5000 } });
  await db.shippingRule.create({
    data: { vendorId: vendor.id, basis: "AMOUNT", freeFrom: 500000, rates: { create: [{ minimum: 0, costCents: 1500 }] } },
  });
  const productId = async (modelKey) => (await find(modelKey)).id;
  const fryer = await productId("sv-200");
  const table = await productId("sv-300");
  for (const [pid, available] of [[fryer, 10], [table, 3]]) {
    await db.stock.create({ data: { productId: pid, warehouseId: nash.id, available } });
  }
  const left = async () =>
    Promise.all([fryer, table].map(async (pid) =>
      (await db.stock.findUnique({ where: { productId_warehouseId: { productId: pid, warehouseId: nash.id } } })).available));
  const sales = () => db.salesOrder.count({ where: { vendorId: vendor.id } });
  const newPath = `/dealer/orders/new?vendor=${vendor.id}&warehouse=${nash.id}`;
  const orderForm = async (who, path = newPath) => {
    const html = await (await get(path, who.cookie)).text();
    const form = [...html.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => f.includes('name="expectedTotal"'));
    return { form, path, id: form.match(/name="id" value="([^"]+)"/)[1] };
  };
  /** quantities: [fryers, tables]. total is what the dealer's screen showed. */
  const submitOrder = (who, f, intent, [fryers, tables], total = 0) =>
    post(f.path, who.cookie, f.form, {
      warehouseId: nash.id, note: "", intent, expectedTotal: String(total),
      ["qty_" + fryer]: String(fryers), ["qty_" + table]: String(tables),
    });
  const status = async (id) => (await db.purchaseOrder.findUnique({ where: { id } }))?.status;

  const opened = await (await get(newPath, north.cookie)).text();
  check(["44950", "10750", "available"].filter((s) => !opened.includes(s)), [], "order form has stock and the dealer's own cost");

  const draft = await orderForm(north);
  await submitOrder(north, draft, "save", [20, 1]);
  check([await status(draft.id), await left(), await sales()], ["DRAFT", [10, 3], 0], "Save keeps a draft: no stock taken, no sales order");
  const draftLine = await db.purchaseOrderLine.findFirst({ where: { orderId: draft.id, productId: fryer } });
  check([draftLine.quantity, draftLine.unitCostCents], [20, 44950], "a draft stores quantities at the server's price");
  check((await (await get("/vendor/orders", vendor.cookie)).text()).includes("North Dealer"), false, "the vendor can't see drafts");

  const draftPath = `/dealer/orders/${draft.id}`;
  let f = await orderForm(north, draftPath);
  // 2 fryers + 4 tables: the fryers are in stock, the tables are not.
  let res = await submitOrder(north, f, "send", [2, 4], 89900 + 43000 + 1500);
  check(
    [(await res.text()).includes("Only 3 of SV-300 available"), await status(draft.id), await left(), await sales()],
    [true, "DRAFT", [10, 3], 0],
    "one short line refuses the whole order: nothing is taken",
  );
  res = await submitOrder(north, f, "send", [2, 1], 1);
  check([(await res.text()).includes("changed since you opened"), await left()], [true, [10, 3]], "a stale total is refused");

  const total = 89900 + 10750 + 1500;
  res = await submitOrder(north, f, "send", [2, 1], total);
  check(res.headers.get("location"), `${draftPath}?done=sent`, "Save and Send sends the draft");
  check([await status(draft.id), await left(), await sales()], ["SENT", [8, 2], 1], "sending takes the stock and creates one sales order");
  const po = await db.purchaseOrder.findUnique({ where: { id: draft.id }, include: { salesOrder: true } });
  check([po.subtotalCents, po.freightCents], [100650, 1500], "cost and freight are worked out on the server");
  const soPath = `/vendor/orders/${po.salesOrder.id}`;
  check((await (await get("/vendor/orders", vendor.cookie)).text()).includes("North Dealer"), true, "it appears in the vendor's order list");
  check(await db.stockChange.count({ where: { vendorId: vendor.id, type: "ORDER" } }), 2, "the stock history records the order");

  await submitOrder(north, f, "send", [2, 1], total);
  check([await left(), await sales()], [[8, 2], 1], "sending the same order again does nothing");

  const twice = await orderForm(north);
  await Promise.all([1, 2, 3].map(() => submitOrder(north, twice, "send", [1, 0], 44950 + 1500)));
  check(
    [await left(), await sales(), await db.purchaseOrder.count({ where: { id: twice.id } })],
    [[7, 2], 2, 1],
    "a triple click on a new order makes exactly one order",
  );

  // Two dealers go for the same last units at the same moment.
  const a = await orderForm(north);
  const b = await orderForm(south);
  await Promise.all([submitOrder(north, a, "send", [5, 0], 224750 + 1500), submitOrder(south, b, "send", [5, 0], 449500 + 1500)]);
  const winners = [await status(a.id), await status(b.id)].filter((s) => s === "SENT");
  check([winners.length, await left(), await sales()], [1, [2, 2], 3], "two buyers, stock for one: only one order goes through");

  const pdfText = (buffer) => {
    let out = "";
    const raw = buffer.toString("latin1");
    for (const [, body] of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
      let data = Buffer.from(body, "latin1");
      try { data = inflateSync(data); } catch {}
      for (const [, hex] of data.toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) out += Buffer.from(hex, "hex").toString("latin1") + "\n";
    }
    return out;
  };

  // ---- The POS-style order: ship-to, memo, customer and the printed copy ----
  const styled = await orderForm(north);
  await post(styled.path, north.cookie, styled.form, {
    warehouseId: nash.id, note: "Call ahead", intent: "save", expectedTotal: "0", shipTo: "Joe's Diner\n1 Main St", shipVia: "R+L Carriers",
    memo: "SECRET-MEMO", ["qty_" + table]: "1", ["proj_" + table]: "SECRET-CUSTOMER",
  });
  const saved = await db.purchaseOrder.findUnique({ where: { id: styled.id }, include: { lines: true } });
  check([saved.shipTo, saved.shipVia, saved.memo, saved.lines[0].customerProject], ["Joe's Diner\n1 Main St", "R+L Carriers", "SECRET-MEMO", "SECRET-CUSTOMER"], "ship-to, memo and customer are saved with the order");
  const poPdf = (id, who) => get(`/api/orders/${id}/pdf`, who.cookie);
  check([(await poPdf(styled.id, vendor)).status, (await poPdf(styled.id, south)).status], [404, 404], "a draft's PDF is for its dealer only");
  const sentId = draft.id;
  await db.purchaseOrder.update({ where: { id: sentId }, data: { memo: "SECRET-MEMO", shipTo: "Joe's Diner", note: "Call ahead" } });
  await db.purchaseOrderLine.updateMany({ where: { orderId: sentId }, data: { customerProject: "SECRET-CUSTOMER" } });
  const vendorSees = (await (await get(soPath, vendor.cookie)).text()) + (await (await get("/vendor/orders", vendor.cookie)).text());
  check([vendorSees.includes("Diner"), /SECRET-(MEMO|CUSTOMER)/.test(vendorSees)], [true, false], "the vendor gets the ship-to but never the memo or customer");
  check((await (await get(`/dealer/orders/${sentId}`, north.cookie)).text()).includes("SECRET-CUSTOMER"), true, "the dealer still sees them");
  const poFile = await poPdf(sentId, vendor);
  const poWords = pdfText(Buffer.from(await poFile.arrayBuffer()));
  check(["PURCHASE ORDER", "VENDOR", "SHIP TO", "MODEL #", "SV-200", "Call ahead"].filter((s) => !poWords.includes(s)), [], "the vendor can print the purchase order");
  check([/SECRET/.test(poWords), (await poPdf(sentId, rival)).status, (await poPdf(sentId, south)).status], [false, 404, 404], "without private notes, and nobody else can print it");

  // Who may touch an order.
  check((await get(draftPath, south.cookie)).status === 404 || !(await (await get(draftPath, south.cookie)).text()).includes("SV-200"), true, "another dealer can't see the order");
  check((await get(soPath, rival.cookie)).status === 404 || !(await (await get(soPath, rival.cookie)).text()).includes("North Dealer"), true, "another vendor can't see the sales order");
  const soHtml = await (await get(soPath, vendor.cookie)).text();
  const formsIn = (html) => [...html.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]);
  const shipForm = (html) => formsIn(html).find((x) => x.includes('name="trackingNumber"'));
  const actionForm = (intent) => [...soHtml.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]).find((x) => x.includes(`value="${intent}"`));
  await post("/vendor", rival.cookie, actionForm("cancel"), {});
  await post("/dealer", south.cookie, actionForm("cancel"), {});
  await post("/dealer", north.cookie, shipForm(soHtml), { carrier: "X", trackingNumber: "1" });
  check([await status(draft.id), await left()], ["SENT", [2, 2]], "others can't cancel it, and a dealer can't mark it shipped");

  const unused = await orderForm(south);
  await db.product.update({ where: { id: table }, data: { active: false } });
  await submitOrder(south, unused, "send", [0, 1], 21500 + 1500);
  check([await status(unused.id), await left()], [undefined, [2, 2]], "an inactive product can't be ordered");
  await db.product.update({ where: { id: table }, data: { active: true } });
  await db.connection.updateMany({ where: { vendorId: vendor.id, dealerId: south.id }, data: { status: "DECLINED" } });
  await submitOrder(south, unused, "send", [0, 1], 21500 + 1500);
  check([await status(unused.id), await left()], [undefined, [2, 2]], "a dealer who lost approval can't send");

  check(await press("/vendor/products", vendor.cookie, ['name="productId"', `value="${fryer}"`]), true, "vendor tries to delete an ordered product");
  check(!!(await db.product.findUnique({ where: { id: fryer } })), true, "a product on an open order can't be deleted");

  // Cancelling before shipping puts the stock back, once.
  const cancelPath = draftPath;
  const cancelForm = [...(await (await get(cancelPath, north.cookie)).text()).matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]).find((x) => x.includes('value="cancel"'));
  await Promise.all([1, 2].map(() => post(cancelPath, north.cookie, cancelForm, {})));
  check([await status(draft.id), await left()], ["CANCELLED", [4, 3]], "cancelling returns the stock exactly once");
  await post(soPath, vendor.cookie, shipForm(soHtml), { carrier: "UPS", trackingNumber: "1Z1" });
  check(await status(draft.id), "CANCELLED", "a cancelled order can't be shipped");

  const second = await db.salesOrder.findFirst({ where: { purchaseOrderId: twice.id } });
  const secondPath = `/vendor/orders/${second.id}`;
  const secondForms = [...(await (await get(secondPath, vendor.cookie)).text()).matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]);
  await post(secondPath, vendor.cookie, secondForms.find((x) => x.includes('name="trackingNumber"')), { carrier: "UPS", trackingNumber: "1Z2" });
  await post(secondPath, vendor.cookie, secondForms.find((x) => x.includes('value="cancel"')), {});
  check([await status(twice.id), await left()], ["SHIPPED", [4, 3]], "a shipped order can't be cancelled and keeps its stock");

  const open = [a, b];
  const winner = (await status(a.id)) === "SENT" ? open[0] : open[1];
  const third = await db.salesOrder.findFirst({ where: { purchaseOrderId: winner.id } });
  await press(`/vendor/orders/${third.id}`, vendor.cookie, ['value="cancel"']);
  check([await status(winner.id), await left()], ["CANCELLED", [9, 3]], "the vendor can cancel too, and the stock comes back");

  // ---- Shipping, bills and receiving ----
  await db.connection.updateMany({ where: { vendorId: vendor.id, dealerId: south.id }, data: { status: "APPROVED" } });
  const today = (plus) => {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
    return new Date(Date.parse(day) + plus * 86_400_000).toISOString().slice(0, 10);
  };
  const billsFor = (poId) => db.bill.findMany({ where: { purchaseOrderId: poId } });
  await assign(await link(north), "", "50");
  await press("/vendor", vendor.cookie, [`value="${(await link(north)).id}"`, 'name="groupId"'], { groupId: "", discount: "50", terms: "15" });
  await press("/vendor", vendor.cookie, [`value="${(await link(south)).id}"`, 'name="groupId"'], { groupId: "", discount: "", terms: "999" });
  check([(await link(north)).termsDays, (await link(south)).termsDays], [15, null], "vendor sets a dealer's payment terms; unknown terms are refused");

  const sendNew = async (who, quantities, total) => {
    const f = await orderForm(who);
    await submitOrder(who, f, "send", quantities, total);
    const so = await db.salesOrder.findUnique({ where: { purchaseOrderId: f.id } });
    const path = `/vendor/orders/${so.id}`;
    return { id: f.id, path, so, form: shipForm(await (await get(path, vendor.cookie)).text()) };
  };
  const ship = (o, extra, who = vendor) => post(o.path, who.cookie, o.form, { carrier: "FedEx", trackingNumber: "TRACK-77", ...extra });

  const order = await sendNew(north, [2, 1], 89900 + 10750 + 1500);
  await ship(order, { trackingNumber: " " });
  check([await status(order.id), (await billsFor(order.id)).length], ["SENT", 0], "shipping needs a tracking number");
  await ship(order, {}, rival);
  check(await status(order.id), "SENT", "another vendor can't ship it");
  await Promise.all([1, 2, 3].map(() => ship(order)));
  const [bill, ...extra] = await billsFor(order.id);
  const shipped = await db.purchaseOrder.findUnique({ where: { id: order.id } });
  check([shipped.status, shipped.carrier, shipped.trackingNumber], ["SHIPPED", "FedEx", "TRACK-77"], "Save and Ship records carrier and tracking");
  check(
    [extra.length, bill.status, bill.amountCents, bill.termsDays, bill.dueDate, bill.dealerId === north.id],
    [0, "OPEN", 102150, 15, today(15), true],
    "exactly one open bill, due by the dealer's terms",
  );

  const cancelled = await sendNew(south, [1, 0], 89900 + 1500);
  await press(cancelled.path, vendor.cookie, ['value="cancel"']);
  await ship(cancelled);
  check([await status(cancelled.id), (await billsFor(cancelled.id)).length], ["CANCELLED", 0], "a cancelled order is never billed");

  await db.shippingRule.delete({ where: { vendorId: vendor.id } });
  const unpriced = await sendNew(south, [1, 0], 89900);
  await ship(unpriced);
  check([await status(unpriced.id), (await billsFor(unpriced.id)).length], ["SENT", 0], "an order without a freight price needs one before shipping");
  await ship(unpriced, { freight: "62.50" });
  const [southBill] = await billsFor(unpriced.id);
  check([southBill.amountCents, southBill.termsDays, southBill.dueDate], [96150, 30, today(30)], "freight is billed, and terms default to Net 30");

  // The vendor's invoice.
  const saleOf = (o) => db.salesOrder.findUnique({ where: { purchaseOrderId: o.id } });
  const firstNumber = (await saleOf(order)).invoiceNumber;
  const nextNumber = `INV-${Number(firstNumber.slice(4)) + 1}`;
  check([/^INV-\d{4}$/.test(firstNumber), (await billsFor(order.id))[0].billNumber], [true, firstNumber], "shipping numbers an invoice, and the dealer's bill carries it");
  check([(await saleOf(unpriced)).invoiceNumber, (await saleOf(cancelled)).invoiceNumber], [nextNumber, null], "numbers run in order; a cancelled order has none");
  check((await text("/vendor/invoices", vendor)).includes(firstNumber), true, "the vendor sees it under Invoices");
  check((await text("/vendor/invoices", rival)).includes(firstNumber), false, "another vendor doesn't");
  const invoiceOf = (who) => get(`/api/orders/${order.id}/invoice`, who.cookie);
  check([(await invoiceOf(vendor)).status, (await invoiceOf(north)).status, (await invoiceOf(south)).status, (await invoiceOf(rival)).status], [200, 200, 404, 404], "only the two parties can download it");
  check(pdfText(Buffer.from(await (await invoiceOf(north)).arrayBuffer())).includes(firstNumber), true, "the number is printed on it");
  const viewPath = `/vendor/invoices/${order.id}`;
  const viewed = await text(viewPath, vendor);
  check(["Bill to", "Shipping &amp; tax", firstNumber].filter((s) => !viewed.includes(s)), [], "the vendor opens the invoice itself");
  check((await get(viewPath, rival.cookie)).status, 404, "another vendor can't open it");
  const salePath = `/vendor/orders/${(await saleOf(order)).id}`;
  const numberForm = formsIn(await (await get(salePath, vendor.cookie)).text()).find((x) => x.includes('name="invoiceNumber"'));
  await post(salePath, rival.cookie, numberForm, { invoiceNumber: "HACK-1" });
  await post(salePath, vendor.cookie, numberForm, { invoiceNumber: nextNumber });
  check((await saleOf(order)).invoiceNumber, firstNumber, "no one else can change it, and numbers can't repeat");
  await post(salePath, vendor.cookie, numberForm, { invoiceNumber: "A-500" });
  check([(await saleOf(order)).invoiceNumber, (await billsFor(order.id))[0].billNumber], ["A-500", "A-500"], "the vendor edits the number");
  await post(salePath, vendor.cookie, numberForm, { invoiceNumber: firstNumber });

  const northBills = await text("/dealer/bills", north);
  check([northBills.includes("$1,021.50"), northBills.includes("Open"), northBills.includes("$961.50")], [true, true, false], "a dealer sees only their own bills");
  check((await get("/dealer/bills", vendor.cookie)).headers.get("location"), "/vendor", "a vendor can't open the Bills page");

  // Receiving.
  await db.dealerItem.create({ data: { dealerId: north.id, modelNumber: "sv-200", modelKey: "sv-200", description: "My fryer", quantity: 4 } });
  const stockOfMine = async (who) =>
    (await db.dealerItem.findMany({ where: { dealerId: who.id }, orderBy: { modelKey: "asc" } })).map((i) => [i.modelKey, i.quantity, i.costCents, i.description]);
  const poPath = `/dealer/orders/${order.id}`;
  const intakeForm = formsIn(await (await get(poPath, north.cookie)).text()).find((x) => x.includes(`value="${order.id}"`));
  await post("/dealer", south.cookie, intakeForm, {});
  check([await stockOfMine(south), (await stockOfMine(north)).length], [[], 1], "another dealer can't receive the order");
  await Promise.all([1, 2].map(() => post(poPath, north.cookie, intakeForm, {})));
  check(
    await stockOfMine(north),
    [["sv-200", 6, 44950, "My fryer"], ["sv-300", 1, 10750, "Sample Work Table"]],
    "receiving adds the items to the dealer's inventory exactly once",
  );

  // Paying.
  const billPath = `/dealer/bills?open=${bill.id}`;
  const billFormOf = async () => formsIn(await (await get(billPath, north.cookie)).text()).find((x) => x.includes(`value="${bill.id}"`) && x.includes('name="billNumber"'));
  const billForm = await billFormOf();
  check(formsIn(await (await get(billPath, south.cookie)).text()).some((x) => x.includes(`value="${bill.id}"`)), false, "another dealer can't open the bill");
  await post(billPath, south.cookie, billForm, { intent: "paid" });
  await post("/vendor", vendor.cookie, billForm, { intent: "paid" });
  check((await billsFor(order.id))[0].status, "OPEN", "nobody else can mark the bill paid");
  await post(billPath, north.cookie, billForm, { intent: "paid" });
  const paid = (await billsFor(order.id))[0];
  await post(billPath, north.cookie, billForm, { intent: "paid" });
  check([paid.status, !!paid.paidAt, (await billsFor(order.id))[0].paidAt.getTime() === paid.paidAt.getTime()], ["PAID", true, true], "the dealer marks a bill paid, once");

  // ---- Bills as in the POS: fees, credits, expenses, recurring and rebates ----
  const theBill = async () => (await billsFor(order.id))[0];
  const feeRows = async () => (await db.expense.findMany({ where: { billId: bill.id }, orderBy: { amountCents: "asc" } })).map((e) => [e.category, e.amountCents, e.status]);
  await post(billPath, north.cookie, billForm, { intent: "reopen" });
  check([(await theBill()).status, (await feeRows()).map((r) => r[2])], ["OPEN", ["UNPAID"]], "a bill can be reopened, and its fee with it");
  const before = await theBill();
  await post(billPath, north.cookie, await billFormOf(), {
    intent: "save", billNumber: "INV-9", shipping: "20", minOrder: "5", dropShip: "0", processingMode: "$", processing: "0", earlyPct: "2", credit: "100",
  });
  const changed = await theBill();
  const items = before.amountCents - before.shippingCents;
  const off = Math.round((items - 10000) * 0.02);
  check(
    [changed.billNumber, changed.amountCents, changed.vendorAmountCents],
    ["INV-9", items + 2500 - off - 10000, before.amountCents],
    "fees, discount and credit change the total; the vendor's figure is kept",
  );
  check(await feeRows(), [["Minimum Order Fee", 500, "UNPAID"], ["Shipping & postage", 2000, "UNPAID"]], "fees are booked as expenses");
  await post(billPath, north.cookie, await billFormOf(), { intent: "save", credit: "999999" });
  check((await theBill()).amountCents, changed.amountCents, "a credit bigger than the bill is refused");

  const booksForm = async (who, mark) => formsIn(await (await get("/dealer/bills", who.cookie)).text()).find((x) => x.includes(mark));
  const rent = { category: "Rent", payee: "LANDLORD-X", amount: "1200", expenseDate: today(0), status: "UNPAID", paymentMethod: "Check" };
  await post("/dealer/bills", north.cookie, await booksForm(north, 'name="expenseDate"'), rent);
  const [expense] = await db.expense.findMany({ where: { dealerId: north.id, billId: null } });
  check([expense.amountCents, expense.status], [120000, "UNPAID"], "a dealer adds an expense");
  check((await text("/dealer/bills", north)).includes("LANDLORD-X"), true, "it shows with the bills");
  const expensePath = `/dealer/bills?expense=${expense.id}`;
  const editExpense = formsIn(await (await get(expensePath, north.cookie)).text()).find((x) => x.includes(`value="${expense.id}"`) && x.includes('name="category"'));
  await post(expensePath, south.cookie, editExpense, { ...rent, amount: "1" });
  check((await db.expense.findUnique({ where: { id: expense.id } })).amountCents, 120000, "another dealer can't change it");
  check((await text("/dealer/bills", south)).includes("LANDLORD-X"), false, "or see it");

  await post("/dealer/bills", north.cookie, await booksForm(north, 'name="nextDate"'), { ...rent, category: "Insurance", payee: "INSURER-X", amount: "90", nextDate: today(0), frequency: "MONTHLY" });
  await get("/dealer/bills", north.cookie);
  await get("/dealer/bills", north.cookie);
  const posted = await db.expense.findMany({ where: { dealerId: north.id, payee: "INSURER-X" } });
  check([posted.length, posted[0].expenseDate], [1, today(0)], "a due recurring bill posts once");

  await post("/dealer/bills", north.cookie, await booksForm(north, 'name="receivedDate"'), { source: "VENDOR", vendor: "REBATE-X", amount: "50", receivedDate: today(0) });
  check([(await db.vendorRebate.findMany()).map((r) => [r.dealerId, r.amountCents]), (await text("/dealer/bills", south)).includes("REBATE-X")], [[[north.id, 5000]], false], "rebates are recorded and private");

  // ---- Customers, quotes and invoices ----
  /** The words drawn on a PDF. */
  const addCustomer = (who, name) => press("/dealer/customers", who.cookie, ['name="address"'], { name, email: "", phone: "615-555-0100", address: "1 Main St" });
  await addCustomer(north, "Joe's Diner");
  await addCustomer(south, "South Cafe");
  const joe = await db.customer.findFirst({ where: { dealerId: north.id } });
  const southCafe = await db.customer.findFirst({ where: { dealerId: south.id } });
  check([joe.name, (await text("/dealer/customers", south)).includes("Joe")], ["Joe's Diner", false], "a dealer creates customers that other dealers can't see");

  // North's inventory: 6 fryers (sv-200), 1 table (sv-300).
  const myFryer = await db.dealerItem.findFirst({ where: { dealerId: north.id, modelKey: "sv-200" } });
  const mineNow = async () => (await db.dealerItem.findMany({ where: { dealerId: north.id }, orderBy: { modelKey: "asc" } })).map((i) => i.quantity);
  const vendorProduct = async (modelKey) => (await find(modelKey)).id;
  const builder = async (who, path) => {
    const html = await (await get(path, who.cookie)).text();
    const form = formsIn(html).find((x) => x.includes('name="kind"'));
    return { path, form, id: form.match(/name="id" value="([^"]+)"/)[1] };
  };
  const save = (who, f, customer, lines, tax = "") => {
    const fields = { customerId: customer.id, tax, note: "Thank you" };
    lines.forEach(([ref, qty, price], i) => Object.assign(fields, { [`line_${i}_ref`]: ref, [`line_${i}_qty`]: qty, [`line_${i}_price`]: price }));
    return post(f.path, who.cookie, f.form, fields);
  };
  const doc = (id) => db.document.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } } } });

  const quoteForm = await builder(north, "/dealer/quotes/new");
  const picker = await (await get("/dealer/quotes/new", north.cookie)).text();
  check(["vendorStock", "Nashville"].map((s) => picker.includes(s)), [true, true], "the quote form is given the vendor's stock by warehouse");
  const lines = [[`own:${myFryer.id}`, "2", "800"], [`vendor:${await vendorProduct("sv-100")}`, "1", "2,500.00"]];
  await save(north, quoteForm, southCafe, lines);
  await save(north, quoteForm, joe, [[`vendor:${(await db.product.findFirst({ where: { modelKey: "rival-9" } })).id}`, "1", "1"]]);
  check(await doc(quoteForm.id), null, "another dealer's customer and unapproved products are refused");
  await save(north, quoteForm, joe, lines, "10");
  let quote = await doc(quoteForm.id);
  check(
    [quote.kind, quote.subtotalCents, quote.taxCents, quote.totalCents, await mineNow()],
    ["QUOTE", 410000, 41000, 451000, [6, 1]],
    "a quote mixes own and vendor products, adds tax and leaves inventory alone",
  );

  const quotePath = `/dealer/quotes/${quote.id}`;
  const convertForm = formsIn(await (await get(quotePath, north.cookie)).text()).find((x) => x.includes('name="quoteId"'));
  await post("/dealer", south.cookie, convertForm, {});
  check(await db.document.count({ where: { kind: "INVOICE" } }), 0, "another dealer can't convert the quote");
  await Promise.all([1, 2, 3].map(() => post(quotePath, north.cookie, convertForm, {})));
  const invoices = await db.document.findMany({ where: { dealerId: north.id, kind: "INVOICE" }, include: { lines: { orderBy: { position: "asc" } } } });
  check(
    [invoices.length, invoices[0].convertedFromId, invoices[0].totalCents, invoices[0].lines.map((l) => l.fromInventory), await mineNow()],
    [1, quote.id, 451000, [true, false], [4, 1]],
    "one click makes one invoice and takes the stock from inventory once",
  );

  const invoiceForm = await builder(north, "/dealer/invoices/new");
  const myTable = await db.dealerItem.findFirst({ where: { dealerId: north.id, modelKey: "sv-300" } });
  let refused = await save(north, invoiceForm, joe, [[`own:${myFryer.id}`, "1", "800"], [`own:${myTable.id}`, "2", "200"]]);
  check([(await refused.text()).includes("Only 1 of"), await doc(invoiceForm.id), await mineNow()], [true, null, [4, 1]], "an invoice for more than is on hand changes nothing");
  // A vendor product with the same model number as an inventory item uses that item.
  const fryerRef = `vendor:${await vendorProduct("sv-200")}`;
  await Promise.all([1, 2].map(() => save(north, invoiceForm, joe, [[fryerRef, "3", "900"]])));
  check([(await doc(invoiceForm.id)).totalCents, await mineNow()], [270000, [1, 1]], "an invoice reduces inventory once, even if submitted twice");

  const quoteFile = await get(`/api/documents/${quote.id}/pdf`, north.cookie);
  const words = pdfText(Buffer.from(await quoteFile.arrayBuffer()));
  check(
    [quoteFile.status, quoteFile.headers.get("content-type"), quoteFile.headers.get("content-disposition").startsWith("attachment")],
    [200, "application/pdf", true],
    "a quote downloads as a PDF",
  );
  check(["QUOTE 1001", "Joe's Diner", "sv-200", "SV-100", "$800.00", "TAX (10%)", "$4,510.00"].filter((s) => !words.includes(s)), [], "the quote PDF has the customer, lines and totals");
  check(words.includes("$449.50"), false, "the PDF never shows the dealer's cost");
  const invoicePdf = await get(`/api/documents/${invoiceForm.id}/pdf`, north.cookie);
  check(pdfText(Buffer.from(await invoicePdf.arrayBuffer())).includes("INVOICE 1002"), true, "an invoice downloads as a PDF");
  check(
    [(await get(`/api/documents/${quote.id}/pdf`, south.cookie)).status, (await get(`/api/documents/${quote.id}/pdf`, vendor.cookie)).status, (await get(`/api/documents/${quote.id}/pdf`)).status],
    [404, 404, 401],
    "nobody else can download it",
  );

  // ---- POS-style invoices: discounts, shipping, payments, logo and text ----
  const full = await builder(north, "/dealer/invoices/new");
  const fridge = `vendor:${await vendorProduct("sv-100")}`;
  const sale = {
    customerId: "", custName: "Maria", custCompany: "Maria's Cantina", custPhone: "615-555-0222", custAddress: "9 Elm St",
    shipAddress: "12 Loading Dock", invoiceDate: "2026-03-01", terms: "30", tax: "10", shipping: "50", ccFee: "3",
    method: "Check", received: "500", line_0_ref: fridge, line_0_qty: "2", line_0_price: "1000", line_0_disc: "10", line_0_mode: "%",
  };
  await post(full.path, north.cookie, full.form, sale);
  let inv = await db.document.findUnique({ where: { id: full.id }, include: { payments: true, lines: true } });
  // 2000 - 200 = 1800; tax 180 + 5 on shipping; + 50 shipping = 2035; 3% card fee = 61.05.
  check(
    [inv.subtotalCents, inv.discountCents, inv.taxCents, inv.shippingCents, inv.ccFeeCents, inv.totalCents],
    [200000, 20000, 18500, 5000, 6105, 209605],
    "line discount, taxed shipping and card fee add up like the POS",
  );
  check([inv.dueDate, inv.termsDays, inv.customerCompany, inv.shipAddress], ["2026-03-31", 30, "Maria's Cantina", "12 Loading Dock"], "a new customer, ship-to, terms and due date are saved");
  check([inv.amountPaidCents, inv.payments[0].method], [50000, "Check"], "money received with the invoice is recorded");

  const tooMuch = await builder(north, "/dealer/invoices/new");
  await post(tooMuch.path, north.cookie, tooMuch.form, { ...sale, line_0_disc: "101" });
  await post(tooMuch.path, north.cookie, tooMuch.form, { ...sale, received: "999999" });
  check(await db.document.findUnique({ where: { id: tooMuch.id } }), null, "an impossible discount or overpayment is refused");

  const invPath = `/dealer/invoices/${inv.id}`;
  const payForm = async () => formsIn(await (await get(invPath, north.cookie)).text()).find((x) => x.includes('name="wasPaid"'));
  const paidNow = async () => (await db.document.findUnique({ where: { id: inv.id } })).amountPaidCents;
  const first = await payForm();
  await post(invPath, north.cookie, first, { amount: "9999", method: "Cash" });
  await post("/dealer", south.cookie, first, { amount: "1", method: "Cash" });
  check(await paidNow(), 50000, "no overpaying, and nobody else can record a payment");
  await Promise.all([1, 2].map(() => post(invPath, north.cookie, first, { amount: "100", method: "Zelle" })));
  check(await paidNow(), 60000, "a double click records one payment");
  await post(invPath, north.cookie, await payForm(), { amount: "1496.05", method: "Cash" });
  check([await paidNow(), (await text(invPath, north)).includes("PAID IN FULL")], [209605, true], "the balance can be paid off");

  const pngBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const logoUp = (file) => press("/settings", north.cookie, ['name="logo"'], { logo: file });
  await logoUp(new File(["<svg/>"], "x.png", { type: "image/png" }));
  check(await db.companyLogo.count({ where: { companyId: north.id } }), 0, "a file that isn't an image is refused as a logo");
  await logoUp(new File([pngBytes], "logo.png", { type: "image/png" }));
  const mineLogo = await get("/api/logo", north.cookie);
  check([mineLogo.status, mineLogo.headers.get("content-type"), (await get("/api/logo", south.cookie)).status], [200, "image/png", 404], "a dealer uploads a logo only they can fetch");
  await press("/settings", north.cookie, ['name="invoiceFinePrint"'], {
    defaultTax: "9.75", invoiceFinePrint: "NO REFUNDS AFTER 48 HOURS", quoteFinePrint: "Prices may change", quoteTerms: "Delivery:\n- Curbside only",
  });
  const printedPdf = async (id) => Buffer.from(await (await get(`/api/documents/${id}/pdf`, north.cookie)).arrayBuffer());
  const invoiceBytes = await printedPdf(inv.id);
  const invoiceWords = pdfText(invoiceBytes);
  check(
    ["BILL TO", "SHIP TO", "MODEL #", "Maria's Cantina", "Net 30", "3/31/2026", "DISCOUNT", "SHIPPING", "PAID IN FULL", "NO REFUNDS AFTER 48 HOURS"].filter((s) => !invoiceWords.includes(s)),
    [],
    "the invoice PDF has the POS layout and the dealer's fine print",
  );
  check(invoiceBytes.includes("/Image"), true, "the logo is on the PDF");
  const quoteWords = pdfText(await printedPdf(quote.id));
  check(["VALID UNTIL", "ESTIMATED TOTAL", "Prices may change", "Curbside only"].filter((s) => !quoteWords.includes(s)), [], "the quote PDF has its fine print and terms");
  check(invoiceWords.includes("Curbside only"), false, "quote terms stay off invoices");

  const southNow = await link(south);
  await decide(vendor, southNow.id, "DECLINED");
  check((await link(south)).discountBps, null, "removing a dealer forgets their discount");

  check(await press("/vendor/products", vendor.cookie, ['name="productId"', `value="${made.id}"`]), true, "vendor has a Delete button");
  check([await find("new-1"), await db.specSheet.count({ where: { productId: made.id } })], [null, 0], "delete removes the product and its spec sheet");
  const kept = await db.stockChange.findMany({ where: { vendorId: vendor.id, modelNumber: "NEW-1" } });
  check(
    [kept.length, kept.filter((c) => c.type === "PRODUCT_DELETED").length],
    [6, 2],
    "deleting a product keeps its history and records the stock removed",
  );

  const stamp = Date.now();
  const taken = await submit("/signup", { name: "Intruder", companyName: "north dealer", companyType: "DEALER", email: `x${stamp}@example.com`, password });
  check([taken.cookie, taken.body.includes("already registered")], [undefined, true], "can't join a company by typing its name");

  const fresh = await submit("/signup", { name: "New Person", companyName: `Test Co ${stamp}`, companyType: "VENDOR", email: `new${stamp}@example.com`, password });
  check(fresh.location, "/pending", "a new sign-up waits for approval");
  check((await get("/api/company", fresh.cookie)).status, 401, "a waiting account can't use the API");
  for (const path of ["/vendor", "/vendor/products/new", "/vendor/orders"]) {
    check((await get(path, fresh.cookie)).headers.get("location"), "/pending", `a waiting account can't open ${path}`);
  }

  // ---- Admin approval and settings ----
  const boss = await submit("/login", { email: "admin@example.com", password });
  check(boss.location, "/admin", "the admin lands on /admin");
  check([(await get("/admin", vendor.cookie)).headers.get("location"), (await get("/admin", north.cookie)).headers.get("location"), (await get("/admin")).headers.get("location")], ["/vendor", "/dealer", "/login"], "only an admin can open the admin page");
  check((await get("/vendor", boss.cookie)).headers.get("location"), "/admin", "the admin isn't a vendor");
  const sneaky = await submit("/signup", { name: "Sneaky", companyName: `Sneaky ${stamp}`, companyType: "ADMIN", email: `sneaky${stamp}@example.com`, password });
  check([sneaky.cookie, await db.company.count({ where: { type: "ADMIN" } })], [undefined, 1], "nobody can sign up as an admin");

  // A waiting company can enter its information for the admin to review.
  const info = { name: `Test Co ${stamp}`, contactName: "Pat", phone: "615-555-0111", email: "office@test.example", address: "5 Dock Rd", city: "Nashville", state: "TN", zip: "37201", website: "", taxId: "12-3456789" };
  await press("/settings", fresh.cookie, ['name="taxId"'], info);
  const company = () => db.company.findUnique({ where: { nameKey: `test co ${stamp}` } });
  check([(await company()).phone, (await company()).taxId, (await company()).status], ["615-555-0111", "12-3456789", "PENDING"], "settings are saved and don't approve anything");
  await press("/settings", fresh.cookie, ['name="taxId"'], { ...info, name: "north dealer" });
  check(!!(await company()), true, "a company can't rename itself to another's name");

  const adminForm = async (id, decision) =>
    formsIn(await (await get("/admin", boss.cookie)).text()).find((x) => x.includes(`value="${id}"`) && x.includes(`value="${decision}"`));
  const decideAccount = async (id, decision, who = boss) => post("/admin", who.cookie, await adminForm(id, decision), {});
  const freshId = (await company()).id;
  check((await text("/admin", boss)).includes("12-3456789"), true, "the admin sees the information entered");
  await decideAccount(freshId, "APPROVED", vendor);
  check((await company()).status, "PENDING", "a non-admin can't approve an account");
  await decideAccount(freshId, "APPROVED");
  check([(await company()).status, (await get("/vendor", fresh.cookie)).status], ["APPROVED", 200], "the admin approves, and the account can get in");
  check((await (await get("/api/company", fresh.cookie)).json()).people.length, 1, "the new company starts with only its creator");

  // Removing access takes effect at once, on both sides.
  await db.connection.updateMany({ where: { vendorId: vendor.id, dealerId: north.id }, data: { status: "APPROVED" } });
  check((await catalog(north)).status, 200, "north can see the vendor before");
  await decideAccount(vendor.id, "BLOCKED");
  check([(await get("/vendor", vendor.cookie)).headers.get("location"), (await get("/api/company", vendor.cookie)).status], ["/pending", 401], "a blocked company is locked out of its open session");
  check([(await catalog(north)).status, (await text("/dealer/catalog", north)).includes("SV-200"), (await text("/dealer", north)).includes("Sample Vendor Co")], [404, false, false], "dealers no longer see a blocked vendor");
  await decideAccount(vendor.id, "APPROVED");
  check((await catalog(north)).status, 200, "restoring access brings it back");

  await press("/settings", north.cookie, ['name="taxId"'], { ...info, name: "North Dealer", address: "77 Dealer Way", phone: "931-555-0199" });
  const aQuote = await db.document.findFirst({ where: { dealerId: north.id, kind: "QUOTE" } });
  const printed = pdfText(Buffer.from(await (await get(`/api/documents/${aQuote.id}/pdf`, north.cookie)).arrayBuffer()));
  check([printed.includes("77 Dealer Way"), printed.includes("931-555-0199")], [true, true], "the dealer's information prints on their PDFs");
  await db.company.delete({ where: { nameKey: `sneaky ${stamp}` } }).catch(() => {});
  await db.user.delete({ where: { email: `new${stamp}@example.com` } });
  await db.company.delete({ where: { nameKey: `test co ${stamp}` } });

  // ---- Edit, add items, delete, receipt, email and purchase orders on invoices ----
  {
    const mine = await db.dealerItem.upsert({
      where: { dealerId_modelKey: { dealerId: north.id, modelKey: "edit-1" } },
      update: { quantity: 10 },
      create: { dealerId: north.id, modelNumber: "EDIT-1", modelKey: "edit-1", description: "Edit item", quantity: 10, priceCents: 1000 },
    });
    const left = async () => (await db.dealerItem.findUnique({ where: { id: mine.id } })).quantity;
    const customer = await db.customer.findFirst({ where: { dealerId: north.id } });
    const made = await db.document.create({
      data: {
        dealerId: north.id, kind: "INVOICE", number: 9001, customerId: customer.id, customerName: customer.name,
        invoiceDate: today(0), dueDate: today(0), subtotalCents: 2000, totalCents: 2000,
        lines: { create: { position: 0, modelNumber: "EDIT-1", description: "Edit item", quantity: 2, unitPriceCents: 1000, fromInventory: true } },
      },
      include: { lines: true },
    });
    const viewPath = `/dealer/invoices/${made.id}`;
    const page = await text(viewPath, north);
    check(["Add items", "Edit", "Print receipt", "Email", "Delete", "Purchase orders"].filter((s) => !page.includes(s)), [], "an invoice offers every action");
    const statuses = async (who) => Promise.all(["", "/edit", "/receipt"].map(async (s) => (await get(viewPath + s, who.cookie)).status));
    check([await statuses(north), await statuses(south)], [[200, 200, 200], [404, 404, 404]], "only its dealer can open, edit or print it");
    const editPath = `${viewPath}/edit`;
    const editForm = formsIn(await (await get(editPath, north.cookie)).text()).find((x) => x.includes('name="mode"'));
    const fields = { customerId: customer.id, invoiceDate: today(0), terms: "0", line_0_ref: `line:${made.lines[0].id}`, line_0_qty: "5", line_0_price: "10.00", line_0_mode: "$" };
    await post(editPath, south.cookie, editForm, fields);
    check(await left(), 10, "another dealer can't edit it");
    await post(editPath, north.cookie, editForm, { ...fields, line_0_qty: "99" });
    check(await left(), 10, "an edit can't take more than the inventory holds");
    await post(editPath, north.cookie, editForm, fields);
    const after = await db.document.findUnique({ where: { id: made.id }, include: { lines: true } });
    check([await left(), after.number, after.totalCents, after.lines[0].quantity], [7, 9001, 5000, 5], "editing changes the items, total and inventory");

    const removeForm = formsIn(await (await get(viewPath, north.cookie)).text()).find((x) => x.includes(`value="${made.id}"`) && x.includes("Delete"));
    await post(viewPath, south.cookie, removeForm, {});
    check([await left(), !!(await db.document.findUnique({ where: { id: made.id } }))], [7, true], "another dealer can't delete it");
    await post(viewPath, north.cookie, removeForm, {});
    check([await left(), await db.document.count({ where: { id: made.id } })], [12, 0], "deleting returns the items to inventory");

    const sale = await db.salesOrder.findFirst({ where: { invoiceNumber: { not: null }, vendorId: vendor.id }, include: { purchaseOrder: { include: { lines: true, bill: true } } } });
    const po = sale.purchaseOrder;
    const vPath = `/vendor/invoices/${po.id}`;
    const vStatuses = async (who) => Promise.all(["", "/edit", "/receipt"].map(async (s) => (await get(vPath + s, who.cookie)).status));
    check([await vStatuses(vendor), await vStatuses(rival)], [[200, 200, 200], [404, 404, 404]], "only its vendor can open, edit or print a vendor invoice");
    const line = po.lines[0];
    const stockOf = async () => (await db.stock.findUnique({ where: { productId_warehouseId: { productId: line.productId, warehouseId: po.warehouseId } } })).available;
    await db.stock.update({ where: { productId_warehouseId: { productId: line.productId, warehouseId: po.warehouseId } }, data: { available: 5 } });
    const vEdit = `${vPath}/edit`;
    const vForm = formsIn(await (await get(vEdit, vendor.cookie)).text()).find((x) => x.includes('name="shipping"'));
    const changes = { [`line_${line.id}_qty`]: String(line.quantity + 1), [`line_${line.id}_price`]: "10.00", shipping: "5" };
    await post(vEdit, rival.cookie, vForm, changes);
    check(await stockOf(), 5, "another vendor can't edit it");
    await post(vEdit, vendor.cookie, vForm, changes);
    const changed = await db.purchaseOrder.findUnique({ where: { id: po.id }, include: { lines: true, bill: true } });
    const expected = changed.lines.reduce((sum, l) => sum + l.quantity * l.unitCostCents, 0) + 500;
    check(
      [await stockOf(), changed.subtotalCents + changed.freightCents, changed.bill?.vendorAmountCents ?? expected],
      [4, expected, expected],
      "a vendor's edit moves stock and updates what the dealer was billed",
    );
    line.quantity += 1;
    const vRemove = formsIn(await (await get(vPath, vendor.cookie)).text()).find((x) => x.includes(`value="${po.id}"`) && x.includes(">Delete<"));
    await post(vPath, rival.cookie, vRemove, {});
    check((await db.purchaseOrder.findUnique({ where: { id: po.id } })).status, "SHIPPED", "another vendor can't delete it");
    const before = await stockOf();
    await post(vPath, vendor.cookie, vRemove, {});
    check(
      [(await db.purchaseOrder.findUnique({ where: { id: po.id } })).status, await stockOf(), (await db.salesOrder.findUnique({ where: { id: sale.id } })).invoiceNumber],
      ["CANCELLED", before + line.quantity, null],
      "a vendor deleting an invoice cancels the order and returns the stock",
    );
  }

  // ---- The invoice lists, printing selected ones, and a vendor's payments ----
  {
    const sale = await db.salesOrder.findFirst({ where: { vendorId: vendor.id, invoiceNumber: { not: null } }, include: { purchaseOrder: true } });
    const id = sale.purchaseOrderId;
    const list = await text("/vendor/invoices", vendor);
    check(["Create invoice", "Select all invoices", "Open", "Paid", "Overdue", "Customer", "Status", "Total"].filter((w) => !list.includes(w)), [], "the vendor's list has the POS's columns and filters");
    const print = async (who, ids) => (await get(`/api/invoices/print?ids=${ids}`, who.cookie)).status;
    const mine = await db.document.findFirst({ where: { dealerId: north.id, kind: "INVOICE" } });
    check([await print(vendor, id), await print(rival, id), await print(north, mine.id), await print(south, mine.id)], [200, 404, 200, 404], "only your own invoices print");

    const path = `/vendor/invoices/${id}`;
    const payForm = formsIn(await (await get(path, vendor.cookie)).text()).find((x) => x.includes('name="wasPaid"'));
    const total = sale.purchaseOrder.subtotalCents + sale.purchaseOrder.freightCents;
    const paid = async () => (await db.salesOrder.findUnique({ where: { id: sale.id } })).amountPaidCents;
    const billBefore = (await db.bill.findUnique({ where: { purchaseOrderId: id } }))?.status;
    await post(path, rival.cookie, payForm, { amount: "1", method: "Check" });
    check(await paid(), 0, "another vendor can't record a payment");
    await post(path, vendor.cookie, payForm, { amount: (total / 100).toFixed(2), method: "Check" });
    check([await paid(), (await db.bill.findUnique({ where: { purchaseOrderId: id } }))?.status], [total, billBefore], "the vendor's payment record leaves the dealer's bill alone");
  }

  // ---- Users, roles and what each may do ----
  {
    const staffEmail = `staff${stamp}@example.com`;
    const addForm = formsIn(await (await get("/users", north.cookie)).text()).find((x) => x.includes('name="email"'));
    await post("/users", north.cookie, addForm, { name: "Sal Seller", email: staffEmail, password: "Sales-pass-12345", role: "SALES" });
    const staff = await db.user.findUnique({ where: { email: staffEmail } });
    check([staff.companyId, staff.role, staff.permissions], [north.id, "SALES", "quotes,invoices,customers"], "an admin adds a sales person with the usual permissions");

    const signIn = async () => {
      const res = await submit("/login", { email: staffEmail, password: "Sales-pass-12345" });
      return { cookie: res.cookie ?? "", to: res.location };
    };
    const sales = await signIn();
    check(sales.to, "/dealer/quotes", "they start on the first page they can use");
    const where = async (path, cookie = sales.cookie) => {
      const res = await get(path, cookie);
      return res.status === 200 ? 200 : res.headers.get("location");
    };
    check(await Promise.all(["/dealer/invoices", "/dealer/bills", "/dealer/inventory", "/dealer/orders", "/users", "/dealer"].map((p) => where(p))), [200, "/no-access", "/no-access", "/no-access", "/no-access", "/no-access"], "pages not ticked are closed");
    const menu = await text("/dealer/invoices", sales);
    check([menu.includes('href="/dealer/quotes"'), menu.includes('href="/dealer/bills"'), menu.includes('href="/users"')], [true, false, false], "the menu shows only what they can use");

    // Actions are refused on the server, not just hidden.
    const expenses = await db.expense.count({ where: { dealerId: north.id } });
    const expenseForm = formsIn(await (await get("/dealer/bills", north.cookie)).text()).find((x) => x.includes('name="expenseDate"'));
    await post("/dealer/invoices", sales.cookie, expenseForm, { category: "Rent", amount: "5", expenseDate: today(0), status: "PAID", paymentMethod: "Check" });
    check(await db.expense.count({ where: { dealerId: north.id } }), expenses, "they can't post a bill action");
    await post("/users", sales.cookie, addForm, { name: "Sneaky", email: `x${staffEmail}`, password: "Sales-pass-12345", role: "ADMIN" });
    check(await db.user.count({ where: { email: `x${staffEmail}` } }), 0, "only an admin can add users");

    const usersPage = async (who) => formsIn(await (await get("/users", who.cookie)).text()).find((x) => x.includes(`value="${staff.id}"`) && x.includes('name="role"'));
    const card = await usersPage(north);
    await post("/users", south.cookie, card, { role: "ADMIN", active: "on" });
    check((await db.user.findUnique({ where: { id: staff.id } })).role, "SALES", "another company's admin can't change them");
    await post("/users", north.cookie, card, { role: "SALES", active: "on", can_bills: "on" });
    check((await db.user.findUnique({ where: { id: staff.id } })).permissions, "bills", "the admin chooses the permissions");
    check([await where("/dealer/bills"), await where("/dealer/invoices")], [200, "/no-access"], "and they apply at once");
    check((await get("/api/invoices/print?ids=x", sales.cookie)).status, 404, "downloads follow them too");

    const off = card.replace(/<input type="checkbox"[^>]*name="active"[^>]*>/, "");
    await post("/users", north.cookie, off, { role: "SALES" });
    check([await where("/dealer/bills"), (await signIn()).to], ["/login", null], "a turned-off user is signed out and can't sign in");
    // Settings for a whole role.
    await db.user.update({ where: { id: staff.id }, data: { active: true } });
    const roles = formsIn(await (await get("/users", north.cookie)).text()).find((x) => x.includes('name="SALES_bills"'));
    await post("/users", north.cookie, roles.replace(/<input type="checkbox"[^>]*>/g, ""), { MANAGER_bills: "on", SALES_inventory: "on" });
    const saved = await db.company.findUnique({ where: { id: north.id } });
    check([saved.managerPermissions, saved.salesPermissions, (await db.user.findUnique({ where: { id: staff.id } })).permissions], ["bills", "inventory", "inventory"], "role settings apply to everyone in the role");
    const other = await db.company.findUnique({ where: { id: south.id } });
    check([other.managerPermissions, other.salesPermissions], [null, null], "and only to that company");
    const late = `late${stamp}@example.com`;
    await post("/users", north.cookie, addForm, { name: "Lee Late", email: late, password: "Sales-pass-12345", role: "MANAGER" });
    check((await db.user.findUnique({ where: { email: late } })).permissions, "bills", "new users start with their role's settings");
    await db.user.deleteMany({ where: { email: late } });
    await db.company.update({ where: { id: north.id }, data: { managerPermissions: null, salesPermissions: null } });
    await db.user.delete({ where: { id: staff.id } });
  }

  // ---- Vendor staff tied to one warehouse ----
  {
    const vendorId = users.vendor.id;
    const sold = await db.salesOrder.findFirst({ where: { vendorId }, include: { purchaseOrder: true } });
    const here = sold.purchaseOrder.warehouseId;
    const elsewhere = await db.warehouse.create({ data: { vendorId, name: `Far ${stamp}`, nameKey: `far ${stamp}` } });
    const addForm = formsIn(await (await get("/users", users.vendor.cookie)).text()).find((x) => x.includes('name="email"'));
    const foreign = await db.warehouse.create({ data: { vendorId: south.id, name: `Not yours ${stamp}`, nameKey: `no ${stamp}` } });
    const email = `picker${stamp}@example.com`;
    const fields = { name: "Pat Picker", email, password: "Picker-pass-12345", role: "MANAGER" };
    await post("/users", users.vendor.cookie, addForm, { ...fields, warehouseId: foreign.id });
    check(await db.user.count({ where: { email } }), 0, "staff can't be put in another company's warehouse");
    await post("/users", users.vendor.cookie, addForm, { ...fields, warehouseId: elsewhere.id });
    const pat = { cookie: (await submit("/login", { email, password: "Picker-pass-12345" })).cookie };
    const url = `/vendor/orders/${sold.id}`;
    check([(await get(url, users.vendor.cookie)).status, (await get(url, pat.cookie)).status], [200, 404], "staff don't see another warehouse's orders");
    const mine = await text("/vendor/warehouses", pat);
    check([mine.includes(elsewhere.name), mine.includes("Add a warehouse")], [true, false], "they see only their warehouse and can't add one");
    await db.user.update({ where: { email }, data: { warehouseId: here } });
    check((await get(url, pat.cookie)).status, 200, "and do see their own warehouse's orders");
    await db.user.delete({ where: { email } });
    await db.warehouse.deleteMany({ where: { id: { in: [elsewhere.id, foreign.id] } } });
  }

  // ---- A warehouse's own details and purchasing ----
  {
    const vendor = users.vendor;
    const vendorId = vendor.id;
    const sold = await db.salesOrder.findFirst({ where: { vendorId, invoiceNumber: { not: null } }, include: { purchaseOrder: true } });
    if (sold) {
      await db.warehouse.update({ where: { id: sold.purchaseOrder.warehouseId }, data: { address: "9 Depot Rd", phone: "931-555-0100" } });
      const printed = pdfText(Buffer.from(await (await get(`/api/orders/${sold.purchaseOrderId}/invoice`, vendor.cookie)).arrayBuffer()));
      check([printed.includes("9 Depot Rd"), printed.includes("931-555-0100")], [true, true], "an invoice carries its warehouse's address and phone");
    }
    const warehouse = await db.warehouse.create({ data: { vendorId, name: `Buy ${stamp}`, nameKey: `buy ${stamp}` } });
    const product = await db.product.findFirst({ where: { vendorId, active: true } });
    const stockNow = async () => {
      const s = await db.stock.findUnique({ where: { productId_warehouseId: { productId: product.id, warehouseId: warehouse.id } } });
      return [s?.available ?? 0, s?.onOrder ?? 0];
    };
    const newForm = formsIn(await (await get("/vendor/purchasing/new", vendor.cookie)).text()).find((x) => x.includes('name="supplier"'));
    const bare = newForm.replace(/<select[^>]*name="(productId|warehouseId)"[\s\S]*?<\/select>/g, "").replace(/<input[^>]*name="(quantity|unitCost)"[^>]*>/g, "");
    const order = { supplier: "Factory Co", warehouseId: warehouse.id, productId: product.id, quantity: "6", unitCost: "10.50", shipping: "5" };
    await post("/vendor/purchasing/new", vendor.cookie, bare, order);
    const bought = await db.supplierPurchase.findFirst({ where: { vendorId, warehouseId: warehouse.id }, include: { lines: true } });
    check([bought.lines.length, bought.lines[0].unitCostCents, await stockNow()], [1, 1050, [0, 6]], "a purchase order shows as on order in its warehouse");
    const url = `/vendor/purchasing/${bought.id}`;
    check((await get(url, users.north.cookie)).status === 200, false, "a dealer can't open it");
    const receive = formsIn(await (await get(url, vendor.cookie)).text()).find((x) => x.includes('name="billNumber"'));
    await post(url, vendor.cookie, receive, { billNumber: "F-77", billDate: today(0), dueDate: today(30) });
    await post(url, vendor.cookie, receive, { billNumber: "F-77" });
    check(await stockNow(), [6, 0], "receiving moves it into stock once");
    const pay = formsIn(await (await get(url, vendor.cookie)).text()).find((x) => x.includes('name="paidOn"'));
    await post(url, vendor.cookie, pay, { paidOn: today(0), method: "Check" });
    check((await db.supplierPurchase.findUnique({ where: { id: bought.id } })).paidOn, today(0), "and its bill can be marked paid");
    await db.warehouse.delete({ where: { id: warehouse.id } });
  }

  // ---- The vendor's own record of a dealer ----
  {
    const vendor = users.vendor;
    const link = await db.connection.findFirst({ where: { vendorId: vendor.id, status: "APPROVED" }, include: { dealer: true } });
    const dealerForm = async () => formsIn(await (await get("/vendor", vendor.cookie)).text()).find((x) => x.includes(link.id) && x.includes('name="notes"'));
    const form = await dealerForm();
    const fields = { connectionId: link.id, contactName: "Pat Buyer", phone: "615-555-0142", email: "", address: "", city: "", state: "", zip: "", notes: "Pays by check" };
    await post("/vendor", vendor.cookie, form.replace(/<(input|textarea)[^>]*name="(?!\$)[^"]*"[^>]*>(\s*[^<]*<\/textarea>)?/g, ""), fields);
    const saved = await db.connection.findUnique({ where: { id: link.id } });
    check([saved.contactName, saved.phone, saved.notes], ["Pat Buyer", "615-555-0142", "Pays by check"], "a vendor can edit its record of a dealer");
    check((await db.company.findUnique({ where: { id: link.dealerId } })).phone, link.dealer.phone, "which leaves the dealer's own account alone");
    const page = await text("/vendor", vendor);
    check([page.includes("Pat Buyer"), page.includes('name="modelNumber"')], [true, false], "dealers are listed without the products");
    await db.connection.update({ where: { id: link.id }, data: { contactName: "", phone: "", notes: "" } });
  }

  console.log(`\n${checks} checks passed`);
} finally {
  server.kill();
  await db.$disconnect();
}
