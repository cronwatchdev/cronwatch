/**
 * Cloudflare Turnstile for the contact form: the service checks each post's
 * token with Cloudflare before it sends anything.
 *
 * Without either key (development, tests, or before the keys exist) every
 * post passes, and the build leaves the widget off the page too. With the
 * site key but not the secret, nothing passes: the widget is on the page, so
 * the secret is missing by mistake.
 *
 * The token has to be for this site (the host of CONTACT_ORIGIN, or its www
 * name) and for this form (the widget's action, "contact"). If Cloudflare
 * can't be reached or answers nonsense, the check fails, so the post gets the
 * error page. Cloudflare's testing keys pass only when the service's origin
 * is local, since their answers name example.com and no action.
 *
 * Environment (in the same env file as the SES settings):
 *
 *   TURNSTILE_SITE_KEY     the widget's site key; release-deploy builds it into the form
 *   TURNSTILE_SECRET_KEY   the widget's secret, for siteverify
 *   TURNSTILE_VERIFY_URL   tests only: a local endpoint in place of siteverify
 */

export const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/** Reads Turnstile's settings. Throws only on a test endpoint that isn't on this machine. */
export function readTurnstile(env) {
  const siteKey = env.TURNSTILE_SITE_KEY?.trim() || "";
  const secret = env.TURNSTILE_SECRET_KEY?.trim() || "";
  let verifyUrl = SITEVERIFY;
  if (env.TURNSTILE_VERIFY_URL) {
    if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(env.TURNSTILE_VERIFY_URL)) throw new Error("TURNSTILE_VERIFY_URL may only point at 127.0.0.1 or localhost (it is for tests)");
    verifyUrl = env.TURNSTILE_VERIFY_URL;
  }
  return { siteKey, secret, verifyUrl };
}

/** What the service should say at start about Turnstile's keys: a problem, a warning, or nothing. */
export function turnstileStatus({ siteKey, secret }) {
  if (siteKey && !secret) return { level: "error", text: "TURNSTILE_SITE_KEY is set but TURNSTILE_SECRET_KEY isn't: every post is refused until it is." };
  if (!secret) return { level: "warn", text: "Turnstile's keys aren't set, so posts aren't checked by it." };
  return null;
}

/** The hosts a token may come from: the origin's host and its www name, and this machine's when the origin is local. */
export function tokenHosts(origin) {
  const host = new URL(origin).hostname;
  if (LOCAL_HOSTS.includes(host)) return { hosts: LOCAL_HOSTS, local: true };
  const bare = host.replace(/^www\./, "");
  return { hosts: [bare, `www.${bare}`], local: false };
}

/**
 * Checks one token with Cloudflare. Resolves to null when the post may go,
 * or a short reason safe to log (never the token or the secret).
 */
export async function verifyTurnstile(turnstile, { token, ip, action, hosts, local = false }, fetchImpl = fetch) {
  if (!turnstile.secret) return turnstile.siteKey ? "turnstile-no-secret" : null;
  if (typeof token !== "string" || token === "" || token.length > 2048) return "turnstile-missing";
  let data;
  try {
    const body = new URLSearchParams({ secret: turnstile.secret, response: token });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const res = await fetchImpl(turnstile.verifyUrl, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    data = await res.json();
  } catch (e) {
    return e?.name === "TimeoutError" ? "turnstile-timeout" : "turnstile-unreachable";
  }
  if (!data || typeof data !== "object") return "turnstile-unreachable";
  if (data.success !== true) {
    const code = Array.isArray(data["error-codes"]) && typeof data["error-codes"][0] === "string" ? data["error-codes"][0].replace(/[^a-z0-9-]/g, "").slice(0, 40) : "";
    return `turnstile-failed${code ? `-${code}` : ""}`;
  }
  // Cloudflare's testing keys answer for example.com with no action: fine on a local service, never on the live one.
  if (data.metadata?.result_with_testing_key === true) return local ? null : "turnstile-testing-key";
  // A token solved on another site that uses the same widget, or for another form, doesn't count.
  if (typeof data.hostname !== "string" || !hosts.includes(data.hostname)) return "turnstile-hostname";
  if (action && data.action !== action) return "turnstile-action";
  return null;
}
