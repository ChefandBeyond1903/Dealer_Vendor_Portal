// End to end against the built app: signs in the sample users and checks that
// no company can reach another's data. Needs `npm run build`; uses its own
// throwaway database (prisma/test.db).
import assert from "node:assert/strict";
import { execSync, spawn } from "node:child_process";
import { rmSync } from "node:fs";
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

  const stamp = Date.now();
  const taken = await submit("/signup", { name: "Intruder", companyName: "north dealer", companyType: "DEALER", email: `x${stamp}@example.com`, password });
  check([taken.cookie, taken.body.includes("already registered")], [undefined, true], "can't join a company by typing its name");

  const fresh = await submit("/signup", { name: "New Person", companyName: `Test Co ${stamp}`, companyType: "VENDOR", email: `new${stamp}@example.com`, password });
  check(fresh.location, "/vendor", "sign-up creates a vendor and lands on /vendor");
  check((await (await get("/api/company", fresh.cookie)).json()).people.length, 1, "the new company starts with only its creator");
  await db.user.delete({ where: { email: `new${stamp}@example.com` } });
  await db.company.delete({ where: { nameKey: `test co ${stamp}` } });

  console.log(`\n${checks} checks passed`);
} finally {
  server.kill();
  await db.$disconnect();
}
