// Turnstile's check (turnstile.mjs), alone against a stand-in for Cloudflare,
// and inside the contact service against a fake siteverify and a fake SES,
// both on 127.0.0.1.
//
//   node --test deploy/contact/turnstile.test.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";
import { createContactServer, readConfig } from "./server.mjs";
import { readTurnstile, SITEVERIFY, tokenHosts, turnstileStatus, verifyTurnstile } from "./turnstile.mjs";

// Cloudflare's published testing keys: the first site key always passes, the second always blocks.
const PASS_SITE = "1x00000000000000000000AA";
const BLOCK_SITE = "2x00000000000000000000AB";
const PASS_SECRET = "1x0000000000000000000000000000000AA";
const FAIL_SECRET = "2x0000000000000000000000000000000AA";

const live = { siteKey: PASS_SITE, secret: PASS_SECRET, verifyUrl: SITEVERIFY };
const where = { ip: "203.0.113.9", action: "contact", ...tokenHosts("https://cronwatch.dev") };

/** A stand-in for fetch that answers siteverify with `answer` and records what was asked. */
function cloudflare(answer) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, body: Object.fromEntries(init.body) });
    if (answer instanceof Error) throw answer;
    return new Response(typeof answer === "string" ? answer : JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  };
  return { impl, calls };
}

test("without either key the check is off: every post passes, and Cloudflare is not asked", async () => {
  const cf = cloudflare(new Error("should not be called"));
  const off = readTurnstile({});
  assert.equal(await verifyTurnstile(off, { ...where, token: "" }, cf.impl), null);
  assert.equal(cf.calls.length, 0);
  assert.equal(turnstileStatus(off).level, "warn");
});

test("the site key without the secret refuses every post", async () => {
  const half = readTurnstile({ TURNSTILE_SITE_KEY: PASS_SITE });
  const cf = cloudflare(new Error("should not be called"));
  assert.equal(await verifyTurnstile(half, { ...where, token: "a-token" }, cf.impl), "turnstile-no-secret");
  assert.equal(cf.calls.length, 0);
  assert.equal(turnstileStatus(half).level, "error");
  assert.equal(turnstileStatus(readTurnstile({ TURNSTILE_SITE_KEY: PASS_SITE, TURNSTILE_SECRET_KEY: PASS_SECRET })), null);
});

test("a good token for this site and this form passes, and Cloudflare gets the secret, the token and the address", async () => {
  const cf = cloudflare({ success: true, hostname: "cronwatch.dev", action: "contact" });
  assert.equal(await verifyTurnstile(live, { ...where, token: "good-token" }, cf.impl), null);
  assert.equal(cf.calls.length, 1);
  assert.equal(cf.calls[0].url, SITEVERIFY);
  assert.deepEqual(cf.calls[0].body, { secret: PASS_SECRET, response: "good-token", remoteip: "203.0.113.9" });
  const www = cloudflare({ success: true, hostname: "www.cronwatch.dev", action: "contact" });
  assert.equal(await verifyTurnstile(live, { ...where, token: "good-token" }, www.impl), null);
});

test("no token, or an oversized one, is refused without asking Cloudflare", async () => {
  const cf = cloudflare(new Error("should not be called"));
  for (const token of [undefined, null, "", "x".repeat(2049)]) {
    assert.equal(await verifyTurnstile(live, { ...where, token }, cf.impl), "turnstile-missing");
  }
  assert.equal(cf.calls.length, 0);
});

test("Cloudflare saying no is refused, with its error code in the reason", async () => {
  const cf = cloudflare({ success: false, "error-codes": ["invalid-input-response"] });
  assert.equal(await verifyTurnstile({ ...live, secret: FAIL_SECRET }, { ...where, token: "t" }, cf.impl), "turnstile-failed-invalid-input-response");
  const bare = cloudflare({ success: false });
  assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, bare.impl), "turnstile-failed");
});

test("a token from another site, or for another form, is refused", async () => {
  for (const hostname of ["attacker.example", "cronwatch.dev.attacker.example", "localhost", undefined]) {
    const cf = cloudflare({ success: true, hostname, action: "contact" });
    assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, cf.impl), "turnstile-hostname", String(hostname));
  }
  for (const action of ["subscribe", "", undefined]) {
    const cf = cloudflare({ success: true, hostname: "cronwatch.dev", action });
    assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, cf.impl), "turnstile-action", String(action));
  }
});

test("it fails closed when Cloudflare can't be reached or answers nonsense", async () => {
  assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, cloudflare(new TypeError("fetch failed")).impl), "turnstile-unreachable");
  const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
  assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, cloudflare(timeout).impl), "turnstile-timeout");
  assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, cloudflare("<html>bad gateway</html>").impl), "turnstile-unreachable");
  assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, cloudflare("null").impl), "turnstile-unreachable");
  assert.equal(await verifyTurnstile(live, { ...where, token: "t" }, cloudflare({ success: "true", hostname: "cronwatch.dev", action: "contact" }).impl), "turnstile-failed");
});

test("Cloudflare's testing keys pass only on a local service", async () => {
  // What siteverify answers for the passing testing secret.
  const answer = { success: true, hostname: "example.com", "error-codes": [], metadata: { result_with_testing_key: true } };
  assert.equal(await verifyTurnstile(live, { ...where, token: "XXXX.DUMMY.TOKEN.XXXX" }, cloudflare(answer).impl), "turnstile-testing-key");
  const local = { ...where, ...tokenHosts("http://localhost:4321") };
  assert.equal(local.local, true);
  assert.equal(await verifyTurnstile(live, { ...local, token: "XXXX.DUMMY.TOKEN.XXXX" }, cloudflare(answer).impl), null);
  assert.equal(await verifyTurnstile(live, { ...local, token: "t" }, cloudflare({ success: true, hostname: "localhost", action: "contact" }).impl), null);
});

test("the hosts follow CONTACT_ORIGIN, and the test endpoint must be local", () => {
  assert.deepEqual(tokenHosts("https://cronwatch.dev"), { hosts: ["cronwatch.dev", "www.cronwatch.dev"], local: false });
  assert.deepEqual(tokenHosts("https://www.cronwatch.dev"), { hosts: ["cronwatch.dev", "www.cronwatch.dev"], local: false });
  assert.deepEqual(tokenHosts("http://127.0.0.1:4321"), { hosts: ["localhost", "127.0.0.1"], local: true });
  assert.throws(() => readTurnstile({ TURNSTILE_VERIFY_URL: "https://attacker.example/" }), /tests/);
  assert.equal(readTurnstile({ TURNSTILE_VERIFY_URL: "http://127.0.0.1:9/siteverify" }).verifyUrl, "http://127.0.0.1:9/siteverify");
  assert.equal(readTurnstile({ TURNSTILE_SITE_KEY: ` ${BLOCK_SITE} ` }).siteKey, BLOCK_SITE);
});

/* ---- Inside the service ---- */

let sesCalls = 0;
const ses = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    sesCalls++;
    res.writeHead(200, { "content-type": "application/json" });
    res.end("{}");
  });
});

// The fake siteverify passes "good-token" for cronwatch.dev's contact form and nothing else.
let verifyCalls = [];
let verifyDown = false;
const siteverify = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString("utf8")));
    verifyCalls.push(body);
    if (verifyDown) {
      res.writeHead(502, { "content-type": "text/html" });
      return res.end("<html>bad gateway</html>");
    }
    const good = body.secret === PASS_SECRET && body.response === "good-token";
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(good ? { success: true, hostname: "cronwatch.dev", action: "contact" } : { success: false, "error-codes": ["invalid-input-response"] }));
  });
});

const url = (server, path) => `http://127.0.0.1:${server.address().port}${path}`;

before(async () => {
  await new Promise((resolve) => ses.listen(0, "127.0.0.1", resolve));
  await new Promise((resolve) => siteverify.listen(0, "127.0.0.1", resolve));
});
after(async () => {
  await new Promise((resolve) => ses.close(resolve));
  await new Promise((resolve) => siteverify.close(resolve));
});
beforeEach(() => { sesCalls = 0; verifyCalls = []; verifyDown = false; });

/** A contact service with these Turnstile keys, run in this process; `post` sends it one form. */
async function service(keys) {
  const config = readConfig({
    AWS_ACCESS_KEY_ID: "AKIATESTONLY0CONTACT", AWS_SECRET_ACCESS_KEY: "tEsT0nly/SecretKey+DoNotUse0000000000000",
    CONTACT_FROM: "CronWatch <contact@example.com>", CONTACT_TO: "owner@example.com",
    CONTACT_SES_URL: url(ses, "/v2/email/outbound-emails"), TURNSTILE_VERIFY_URL: url(siteverify, "/turnstile/v0/siteverify"),
    ...keys,
  });
  const lines = [];
  const server = createContactServer(config, { log: (line) => lines.push(JSON.parse(line)) });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const post = async (fields) => {
    const body = new URLSearchParams({ name: "Ada Lovelace", email: "ada@example.com", message: "Hello.", website: "", t: "8000", ...fields });
    const res = await fetch(url(server, "/contact"), { method: "POST", redirect: "manual", body, headers: { "content-type": "application/x-www-form-urlencoded", "x-real-ip": "203.0.113.9" } });
    await res.text();
    return res.headers.get("location");
  };
  return { post, lines, close: () => new Promise((resolve) => server.close(resolve)) };
}

test("with both keys, a post with a good token is sent, and the rest get the error page", async (t) => {
  const s = await service({ TURNSTILE_SITE_KEY: PASS_SITE, TURNSTILE_SECRET_KEY: PASS_SECRET });
  t.after(s.close);
  assert.equal(await s.post({ "cf-turnstile-response": "good-token" }), "/contact/sent/");
  assert.equal(sesCalls, 1);
  assert.deepEqual(verifyCalls[0], { secret: PASS_SECRET, response: "good-token", remoteip: "203.0.113.9" });
  assert.equal(await s.post({ "cf-turnstile-response": "spent-token" }), "/contact/error/");
  assert.equal(s.lines.at(-1).reason, "turnstile-failed-invalid-input-response");
  assert.equal(await s.post({}), "/contact/error/");
  assert.equal(s.lines.at(-1).reason, "turnstile-missing");
  verifyDown = true;
  assert.equal(await s.post({ "cf-turnstile-response": "good-token" }), "/contact/error/");
  assert.equal(s.lines.at(-1).reason, "turnstile-unreachable");
  assert.equal(sesCalls, 1, "only the verified post reached SES");
  assert.ok(!JSON.stringify(s.lines).includes("good-token"), "tokens are not logged");
  assert.ok(!JSON.stringify(s.lines).includes(PASS_SECRET), "the secret is not logged");
});

test("the honeypot still answers as sent without asking Cloudflare", async (t) => {
  const s = await service({ TURNSTILE_SITE_KEY: PASS_SITE, TURNSTILE_SECRET_KEY: PASS_SECRET });
  t.after(s.close);
  assert.equal(await s.post({ website: "https://spam.example" }), "/contact/sent/");
  assert.equal(s.lines.at(-1).reason, "honeypot");
  assert.equal(verifyCalls.length, 0);
  assert.equal(sesCalls, 0);
});

test("with the site key but no secret, every post gets the error page", async (t) => {
  const s = await service({ TURNSTILE_SITE_KEY: PASS_SITE });
  t.after(s.close);
  assert.equal(await s.post({ "cf-turnstile-response": "good-token" }), "/contact/error/");
  assert.equal(s.lines.at(-1).reason, "turnstile-no-secret");
  assert.equal(verifyCalls.length, 0);
  assert.equal(sesCalls, 0);
});

test("without the keys, posts go as before, token or not", async (t) => {
  const s = await service({});
  t.after(s.close);
  assert.equal(await s.post({}), "/contact/sent/");
  assert.equal(verifyCalls.length, 0);
  assert.equal(sesCalls, 1);
});
