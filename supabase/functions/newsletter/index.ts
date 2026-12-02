// SparkNews newsletter function. Deploy as a Supabase Edge Function named "newsletter" with "Verify JWT" switched OFF
// (it checks who is asking itself). The email service keys are read from the database (Settings tab in the editor).
//
// Public:  subscribe (sends a confirmation email), confirm, unsubscribe
// Staff:   test (send one test email), send (send to all confirmed subscribers, in chunks), check (admin: test the email service)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const EMAIL = /^[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]{2,}$/;
const CHUNK = 120;       // recipients handled per call; the editor keeps calling until nobody is left
const BATCH = 40;        // recipients per request to the email service

/** Defense in depth: mail programs already ignore scripts, but nothing active should ever leave here. */
export function cleanEmailHtml(html: string): string {
  return String(html || "")
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<(iframe|object|embed|applet|form)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(script|iframe|object|embed|applet|form|base|meta|link|input|button|textarea|select)\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\b(href|src|action|background)\s*=\s*(["'])\s*(javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi, "$1=$2#$2")
    .replace(/@import[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "x(");
}

export function toText(html: string): string {
  return String(html || "")
    .replace(/<(style|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, u, t) => {
      const label = String(t).replace(/<[^>]+>/g, "").trim();
      return !label || label === u ? u : `${label} (${u})`;
    })
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, "\n")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function fill(html: string, v: Record<string, string>): string {
  return html.replace(/\{\{\s*(unsubscribe_url|name|email)\s*\}\}/g, (_m, k) => (k === "name" ? esc(v.name) : k === "email" ? esc(v.email) : esc(v.unsubscribe_url).replace(/&amp;/g, "&")));
}

function withUnsubscribe(html: string, siteName: string, address: string): string {
  if (/\{\{\s*unsubscribe_url\s*\}\}/.test(html)) return html;
  const note = `<div style="max-width:600px;margin:24px auto;padding:0 16px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#6b7280;text-align:center">` +
    `You are receiving this email because you subscribed to ${esc(siteName)}.${address ? "<br>" + esc(address) : ""}<br>` +
    `<a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline">Unsubscribe</a></div>`;
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, note + "</body>") : html + note;
}

function simpleMail(site: string, d: Record<string, string>, title: string, body: string, btnText = "", btnUrl = ""): string {
  const brand = /^#[0-9a-f]{6}$/i.test(d.brand || "") ? d.brand : "#d4163f";
  const head = /^#[0-9a-f]{6}$/i.test(d.header_bg || "") ? d.header_bg : "#110c4a";
  const btn = btnUrl ? `<p style="margin:24px 0"><a href="${esc(btnUrl)}" style="background:${brand};color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:6px;display:inline-block">${esc(btnText)}</a></p>` +
    `<p style="margin:0;color:#6b7280;font-size:13px">Or copy this link into your browser:<br>${esc(btnUrl)}</p>` : "";
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f4f5f7"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1f2933">` +
    `<tr><td bgcolor="${head}" style="background:${head};color:#ffffff;padding:20px 28px;font-size:22px;font-weight:bold">${esc(site)}</td></tr>` +
    `<tr><td style="padding:28px;font-size:16px;line-height:1.6"><h1 style="margin:0 0 12px;font-size:22px">${esc(title)}</h1>${body}${btn}</td></tr></table></td></tr></table></body></html>`;
}

// ---------------------------------------------------------------- email services (chosen in Settings)
export type Msg = { to: string; name?: string; html: string; text: string };
export type Opts = { subject: string; from: { name: string; email: string }; replyTo?: string };
export type Result = { ok: boolean; error?: string; status?: number };
export const PROVIDERS: Record<string, string> = { resend: "Resend", mailjet: "Mailjet", smtp: "your mail server (SMTP)" };
const SECRET_KEYS = ["resend_api_key", "mailjet_api_key", "mailjet_secret_key", "smtp_host", "smtp_port", "smtp_user", "smtp_pass"];

// deno-lint-ignore no-explicit-any
async function call(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const r = await fetch(url, init);
    const t = await r.text(); let data = null; try { data = t ? JSON.parse(t) : null; } catch { /* not json */ }
    return { ok: r.ok, status: r.status, data };
  } catch { return { ok: false, status: 0, data: null }; }
}
const detail = (d: any) => (d && (d.message || d.ErrorMessage || (d.Messages && d.Messages[0] && d.Messages[0].Errors && d.Messages[0].Errors[0] && d.Messages[0].Errors[0].ErrorMessage))) || "";
const addr = (m: { to: string; name?: string }) => (m.name ? `${m.name.replace(/["<>\r\n]/g, "")} <${m.to}>` : m.to);

/** Returns the mailer for the chosen service, or null when its details are not all filled in. */
export function makeMailer(provider: string, sec: Record<string, string>) {
  if (provider === "resend") {
    const key = sec.resend_api_key; if (!key) return null;
    const h = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
    const err = (r: { status: number; data: any }) =>
      r.status === 0 ? "Could not reach Resend." : r.status === 401 || r.status === 403 && /api key/i.test(detail(r.data)) ? "Resend rejected the API key. Check it in Settings." :
      r.status === 403 ? `Resend refused the request: ${detail(r.data) || "is your domain verified in Resend?"}` : `Resend error ${r.status}${detail(r.data) ? ": " + detail(r.data) : ""}`;
    return {
      label: "Resend", daily: 100,
      async check() {
        const r = await call("https://api.resend.com/domains", { headers: h });
        if (r.ok) return { ok: true, info: `${(r.data && r.data.data || []).length} domain(s)` };
        if (r.status === 401 && r.data && r.data.name === "restricted_api_key") return { ok: true, info: "sending-only key accepted" };   // a key that may only send is fine
        return { ok: false, error: err(r) };
      },
      async send(msgs: Msg[], o: Opts): Promise<Result> {
        const mk = (m: Msg) => ({ from: `${o.from.name.replace(/["<>\r\n]/g, "")} <${o.from.email}>`, to: [m.to], subject: o.subject, html: m.html, text: m.text, ...(o.replyTo ? { reply_to: o.replyTo } : {}) });
        const r = msgs.length === 1 ? await call("https://api.resend.com/emails", { method: "POST", headers: h, body: JSON.stringify(mk(msgs[0])) })
          : await call("https://api.resend.com/emails/batch", { method: "POST", headers: h, body: JSON.stringify(msgs.map(mk)) });
        return r.ok ? { ok: true } : { ok: false, error: err(r), status: r.status };
      },
      /** Resend only sends from a verified domain: say so clearly instead of a vague failure later. */
      async domainCheck(email: string): Promise<string | null> {
        const dom = String(email.split("@")[1] || "").toLowerCase();
        const r = await call("https://api.resend.com/domains", { headers: h });
        if (!r.ok || !r.data || !Array.isArray(r.data.data)) return null;          // a sending-only key cannot list domains: nothing to check
        const list = r.data.data as { name: string; status: string }[];
        const d = list.find((x) => String(x.name).toLowerCase() === dom) || list.find((x) => dom.endsWith("." + String(x.name).toLowerCase()));
        if (!d) return `The sender address ${email} uses the domain ${dom}, which is not added in your Resend account (Resend > Domains). Add and verify it there, or change the sender address in Newsletter > Design.`;
        if (d.status !== "verified") return `Resend has not verified ${d.name} yet (status: ${d.status}). Open Resend > Domains and add the DNS records it shows at your domain provider, then press "Verify". Until then Resend only delivers to your own address.`;
        return null;
      },
    };
  }
  if (provider === "mailjet") {
    const k = sec.mailjet_api_key, sk = sec.mailjet_secret_key; if (!k || !sk) return null;
    const h = { Authorization: "Basic " + btoa(`${k}:${sk}`), "Content-Type": "application/json" };
    const err = (r: { status: number; data: any }) =>
      r.status === 0 ? "Could not reach Mailjet." : r.status === 401 ? "Mailjet rejected the API key or secret. Check them in Settings." :
      r.status === 403 ? `Mailjet refused the request: ${detail(r.data) || "is the sender address verified in Mailjet?"}` : `Mailjet error ${r.status}${detail(r.data) ? ": " + detail(r.data) : ""}`;
    return {
      label: "Mailjet", daily: 200,
      async check() {
        const r = await call("https://api.mailjet.com/v3/REST/apikey", { headers: h });
        return r.ok ? { ok: true, info: r.data && r.data.Data && r.data.Data[0] && r.data.Data[0].Name || "" } : { ok: false, error: err(r) };
      },
      async send(msgs: Msg[], o: Opts): Promise<Result> {
        const Messages = msgs.map((m) => ({ From: { Email: o.from.email, Name: o.from.name }, To: [{ Email: m.to, ...(m.name ? { Name: m.name } : {}) }], Subject: o.subject, HTMLPart: m.html, TextPart: m.text, ...(o.replyTo ? { ReplyTo: { Email: o.replyTo } } : {}) }));
        const r = await call("https://api.mailjet.com/v3.1/send", { method: "POST", headers: h, body: JSON.stringify({ Messages }) });
        const bad = r.data && Array.isArray(r.data.Messages) && r.data.Messages.find((x: any) => x.Status === "error");
        return r.ok && !bad ? { ok: true } : { ok: false, status: bad ? 422 : r.status, error: bad ? `Mailjet error: ${detail({ Messages: [bad] }) || "a message was refused"}` : err(r) };
      },
    };
  }
  if (provider === "smtp") {
    const host = sec.smtp_host, user = sec.smtp_user, pass = sec.smtp_pass; if (!host || !user || !pass) return null;
    const port = Number(sec.smtp_port) || 587;
    const transport = async () => {
      // deno-lint-ignore no-explicit-any
      const hook = (globalThis as any).__SPARK_SMTP;
      const nm = hook ? hook : (await import("npm:nodemailer@6.9.16")).default;
      return nm.createTransport({ host, port, secure: port === 465, auth: { user, pass }, pool: true, maxConnections: 3, connectionTimeout: 15000, socketTimeout: 30000 });
    };
    const err = (e: any) => {
      const c = String(e && (e.code || e.responseCode) || "");
      return /EAUTH|535|534/.test(c) ? "The mail server rejected the user name or password. (Gmail needs an app password.)" :
        /ECONN|ETIMEDOUT|ENOTFOUND|ESOCKET/.test(c) ? "Could not connect to the mail server. Check the server name and port." :
        `Mail server error${e && e.message ? ": " + String(e.message).slice(0, 160) : ""}`;
    };
    return {
      label: "your mail server", daily: 400,
      async check() { try { const t = await transport(); await t.verify(); return { ok: true, info: host }; } catch (e) { return { ok: false, error: err(e) }; } },
      async send(msgs: Msg[], o: Opts): Promise<Result> {
        try {
          const t = await transport();
          await Promise.all(msgs.map((m) => t.sendMail({ from: `"${o.from.name.replace(/["<>\r\n]/g, "")}" <${o.from.email}>`, to: addr(m), subject: o.subject, html: m.html, text: m.text, ...(o.replyTo ? { replyTo: o.replyTo } : {}) })));
          return { ok: true };
        } catch (e) { return { ok: false, error: err(e) }; }
      },
    };
  }
  return null;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  const env = (n: string) => Deno.env.get(n) ?? "";
  const dbUrl = env("SUPABASE_URL").replace(/\/+$/, ""), svc = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!dbUrl || !svc) return reply({ error: "The function has no database access." }, 500);

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return reply({ error: "Bad request" }, 400); }
  const mode = String(input.mode || "");
  const apikey = req.headers.get("apikey") ?? "";

  const db = async (path: string, init: { method?: string; body?: unknown; prefer?: string } = {}) => {
    const r = await fetch(`${dbUrl}/rest/v1/${path}`, {
      method: init.method || "GET",
      headers: { apikey: svc, Authorization: `Bearer ${svc}`, "Content-Type": "application/json", ...(init.prefer ? { Prefer: init.prefer } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await r.text();
    let data: unknown = null; try { data = text ? JSON.parse(text) : null; } catch { /* not json */ }
    return { ok: r.ok, status: r.status, data: data as any };
  };

  // ---- settings and keys (saved by an admin in the editor)
  const sec: Record<string, string> = {};
  const sr = await db(`app_secrets?select=key,value&key=in.(${SECRET_KEYS.join(",")})`);
  if (sr.ok && Array.isArray(sr.data)) for (const x of sr.data) sec[x.key] = x.value;
  if (!sec.resend_api_key && env("RESEND_API_KEY")) sec.resend_api_key = env("RESEND_API_KEY");
  const st = await db("site_settings?select=data&id=eq.1");
  const settings = (st.ok && Array.isArray(st.data) && st.data[0] && st.data[0].data) || {};
  const nl = settings.newsletter || {};
  const siteName = String(settings.site_name || env("SITE_NAME") || "SparkNews");
  const base = String(settings.base_url || env("SITE_URL") || (/^https:\/\//.test(req.headers.get("origin") ?? "") ? req.headers.get("origin") : "")).replace(/\/+$/, "");

  const provider = PROVIDERS[String(nl.provider)] ? String(nl.provider) : "resend";
  const mailer = makeMailer(provider, sec);
  const notSetUp = `The email service is not set up: open the editor's Settings tab, choose ${PROVIDERS[provider]} and fill in its details.`;
  const sender = () => {
    const email = String(nl.from_email || "").trim(), name = String(nl.from_name || siteName).trim();
    return EMAIL.test(email) ? { name, email } : null;
  };

  // ======================= public modes
  if (mode === "subscribe") {
    if (input.hp) return reply({ ok: true });                                  // honeypot: bots fill the hidden field
    const email = String(input.email || "").trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 254) return reply({ error: "Please enter a valid email address." }, 400);
    const name = String(input.name || "").trim().slice(0, 80) || null;
    if (!mailer || !sender() || !base) return reply({ error: "The newsletter is not set up yet." }, 503);
    const ex = await db(`subscribers?select=id,status,token,last_confirm_sent&email=eq.${encodeURIComponent(email)}`);
    let sub = Array.isArray(ex.data) ? ex.data[0] : null;
    if (sub && sub.status === "confirmed") return reply({ ok: true });         // same answer for everyone: no way to probe who is subscribed
    if (sub && sub.last_confirm_sent && Date.now() - Date.parse(sub.last_confirm_sent) < 5 * 60 * 1000) return reply({ ok: true });
    if (!sub) {
      const ins = await db("subscribers", { method: "POST", prefer: "return=representation", body: { email, name, status: "pending", source: "website" } });
      if (!ins.ok || !Array.isArray(ins.data)) return reply({ error: "Could not sign you up. Please try again." }, 500);
      sub = ins.data[0];
    } else {
      await db(`subscribers?id=eq.${sub.id}`, { method: "PATCH", body: { status: "pending", ...(name ? { name } : {}) } });
    }
    const link = `${base}/newsletter/?confirm=${sub.token}`;
    const m = await mailer.send([{ to: email, name: name || undefined,
      html: simpleMail(siteName, { brand: nl.brand, header_bg: nl.header_bg }, "Confirm your subscription",
        `<p style="margin:0">Thanks for signing up to the ${esc(siteName)} newsletter. Please confirm your email address so we can send it to you.</p>`, "Confirm my subscription", link),
      text: `Confirm your subscription to ${siteName}: ${link}\n\nIf you did not sign up, ignore this email.` }],
      { subject: `Please confirm your subscription to ${siteName}`, from: sender()! });
    if (!m.ok) return reply({ error: "We could not send the confirmation email. Please try again later." }, 502);
    await db(`subscribers?id=eq.${sub.id}`, { method: "PATCH", body: { last_confirm_sent: new Date().toISOString() } });
    return reply({ ok: true });
  }

  if (mode === "confirm" || mode === "unsubscribe") {
    const token = String(input.token || "");
    if (!/^[0-9a-f]{32,64}$/.test(token)) return reply({ error: "This link is not valid." }, 400);
    const r = await db(`subscribers?token=eq.${token}`, { method: "PATCH", prefer: "return=representation",
      body: mode === "confirm" ? { status: "confirmed", confirmed_at: new Date().toISOString(), unsubscribed_at: null } : { status: "unsubscribed", unsubscribed_at: new Date().toISOString() } });
    if (!r.ok || !Array.isArray(r.data) || !r.data.length) return reply({ error: "This link is not valid or has expired." }, 404);
    return reply({ ok: true, site: siteName });
  }

  // ======================= school access: a one-time code by email proves the reader owns an allowed school address
  if (mode === "school_request" || mode === "school_verify") {
    const sa = settings.school_access || {};
    const lowerList = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
    const domains = lowerList(sa.domains).map((d) => d.replace(/^@/, "")), prefixes = lowerList(sa.prefixes), extra = lowerList(sa.emails);
    if (!sa.enabled || (!domains.length && !extra.length)) return reply({ error: "School access is not switched on." }, 404);
    const email = String(input.email || "").trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 254) return reply({ error: "Please enter a valid email address." }, 400);
    const [local, dom] = [email.split("@")[0], email.split("@")[1]];
    const allowed = extra.includes(email) || (domains.some((d) => dom === d || dom.endsWith("." + d)) && (!prefixes.length || prefixes.some((p) => local.startsWith(p))));
    const sha = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))).map((b) => b.toString(16).padStart(2, "0")).join("");
    const nowIso = () => new Date().toISOString();

    if (mode === "school_request") {
      if (!allowed) {
        const hint = domains.length ? ` Use your school email address (${domains.map((d) => "…@" + d).join(" or ")}${prefixes.length ? ", starting with " + prefixes.join(" or ") : ""}).` : "";
        return reply({ error: "This email address is not allowed to open the school area." + hint }, 403);
      }
      if (!mailer || !sender()) return reply({ error: "The email service is not set up yet, so no code can be sent." }, 503);
      const ex = await db(`school_codes?select=*&email=eq.${encodeURIComponent(email)}`);
      const prev = Array.isArray(ex.data) ? ex.data[0] : null;
      const fresh = prev && Date.now() - Date.parse(prev.window_start) < 10 * 60 * 1000;
      if (fresh && prev.sent_count >= 3) return reply({ error: "Too many codes were requested. Please wait about 10 minutes and try again." }, 429);
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      const row = { email, code_hash: await sha(code + ":" + email), expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(), attempts: 0,
        window_start: fresh ? prev.window_start : nowIso(), sent_count: fresh ? prev.sent_count + 1 : 1 };
      const sv = await db("school_codes", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal", body: row });
      if (!sv.ok) return reply({ error: "Could not create a code. Please try again." }, 500);
      const m = await mailer.send([{ to: email, html: simpleMail(siteName, { brand: nl.brand, header_bg: nl.header_bg }, "Your school access code",
          `<p style="margin:0 0 14px">Enter this code on the ${esc(siteName)} website to open the school area. It works for 10 minutes.</p><p style="margin:0;font-size:34px;font-weight:bold;letter-spacing:8px">${code}</p><p style="margin:18px 0 0;color:#6b7280;font-size:13px">If you did not ask for this, ignore this email: nobody can get in without the code.</p>`),
        text: `Your ${siteName} school access code: ${code}\n\nIt works for 10 minutes. If you did not ask for it, ignore this email.` }],
        { subject: `${code} is your ${siteName} school access code`, from: sender()! });
      if (!m.ok) return reply({ error: "We could not send the email. Please try again later." }, 502);
      return reply({ ok: true });
    }

    // school_verify
    const code = String(input.code || "").replace(/\D/g, "");
    if (code.length !== 6) return reply({ error: "Enter the 6-digit code from the email." }, 400);
    const ex = await db(`school_codes?select=*&email=eq.${encodeURIComponent(email)}`);
    const rowc = Array.isArray(ex.data) ? ex.data[0] : null;
    if (!rowc || Date.parse(rowc.expires_at) < Date.now()) return reply({ error: "This code has expired. Ask for a new one." }, 400);
    if (rowc.attempts >= 5) return reply({ error: "Too many wrong tries. Ask for a new code." }, 429);
    if ((await sha(code + ":" + email)) !== rowc.code_hash) {
      await db(`school_codes?email=eq.${encodeURIComponent(email)}`, { method: "PATCH", body: { attempts: rowc.attempts + 1 } });
      return reply({ error: "That code is not right. Check the email and try again." }, 400);
    }
    if (!allowed) return reply({ error: "This email address is not allowed." }, 403);
    await db(`school_codes?email=eq.${encodeURIComponent(email)}`, { method: "DELETE" });
    await db(`school_sessions?expires_at=lt.${encodeURIComponent(nowIso())}`, { method: "DELETE" });     // tidy up old sessions
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("");
    const days = 30, exp = new Date(Date.now() + days * 86400000).toISOString();
    const ins = await db("school_sessions", { method: "POST", prefer: "return=minimal", body: { token_hash: await sha(token), email, expires_at: exp } });
    if (!ins.ok) return reply({ error: "Could not sign you in. Please try again." }, 500);
    return reply({ ok: true, token, email, expires: exp });
  }

  // ======================= staff modes
  if (mode !== "test" && mode !== "send" && mode !== "check") return reply({ error: "Unknown mode" }, 400);
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer eyJ/.test(auth)) return reply({ error: "Please sign in again." }, 401);
  const rr = await fetch(`${dbUrl}/rest/v1/rpc/editor_role`, { method: "POST", headers: { apikey, Authorization: auth, "Content-Type": "application/json" }, body: "{}" });
  const role = rr.ok ? await rr.json() : null;
  if (role !== "admin" && role !== "editor") return reply({ error: "Only editors and admins can use the newsletter." }, 403);
  if (!mailer) return reply({ error: notSetUp }, 503);

  if (mode === "check") {
    if (role !== "admin") return reply({ error: "Only admins can test the connection." }, 403);
    const r = await mailer.check();
    if (!r.ok) return reply({ ok: false, error: r.error });
    const sd = sender();
    const dp = sd && "domainCheck" in mailer ? await (mailer as any).domainCheck(sd.email) : null;
    if (dp) return reply({ ok: false, error: dp });
    return reply({ ok: true, service: mailer.label, info: r.info || "", daily: mailer.daily, sender_ok: !!sd });
  }

  const from = sender();
  if (!from) return reply({ error: "Set the sender name and email in Newsletter > Design first. The email must be verified with your email service." }, 400);
  const subject = String(input.subject || "").trim().slice(0, 200);
  let html = String(input.html || "");
  if (!subject) return reply({ error: "The email needs a subject line." }, 400);
  if (html.length < 20) return reply({ error: "The email is empty." }, 400);
  if (html.length > 400_000) return reply({ error: "The email is too large (over 400 KB). Remove some content or images." }, 400);
  html = withUnsubscribe(cleanEmailHtml(html), siteName, String(nl.address || ""));
  const replyTo = EMAIL.test(String(nl.reply_to || "")) ? String(nl.reply_to) : undefined;
  const dprob = "domainCheck" in mailer ? await (mailer as any).domainCheck(from.email) : null;
  if (dprob) return reply({ error: dprob }, 400);

  if (mode === "test") {
    const to = String(input.to || "").trim().toLowerCase();
    if (!EMAIL.test(to)) return reply({ error: "Enter a valid address for the test email." }, 400);
    const v = { name: "Test reader", email: to, unsubscribe_url: `${base || "https://example.com"}/newsletter/?unsubscribe=test` };
    const body = fill(html, v);
    const r = await mailer.send([{ to, html: body, text: toText(body) }], { subject: `[TEST] ${subject}`, from, replyTo });
    return r.ok ? reply({ ok: true }) : reply({ error: r.error }, 502);
  }

  // ---- send to subscribers, one chunk per call
  const nid = String(input.newsletter_id || "");
  if (!/^[0-9a-f-]{36}$/.test(nid)) return reply({ error: "Save the newsletter first." }, 400);
  if (!base) return reply({ error: "The website address is missing: open Settings and press Save once." }, 400);
  const nr = await db(`newsletters?select=id,status&id=eq.${nid}`);
  const row = Array.isArray(nr.data) ? nr.data[0] : null;
  if (!row) return reply({ error: "Newsletter not found." }, 404);
  if (row.status === "sent") return reply({ error: "This newsletter has already been sent." }, 409);

  const subs: any[] = [];
  for (let from_ = 0; ; from_ += 1000) {
    const r = await db(`subscribers?select=id,email,name,token&status=eq.confirmed&order=created_at.asc&limit=1000&offset=${from_}`);
    if (!r.ok || !Array.isArray(r.data)) return reply({ error: "Could not read the subscribers." }, 500);
    subs.push(...r.data); if (r.data.length < 1000) break;
  }
  const done = new Set<string>();
  for (let from_ = 0; ; from_ += 1000) {
    const r = await db(`newsletter_sends?select=subscriber_id&newsletter_id=eq.${nid}&limit=1000&offset=${from_}`);
    if (!r.ok || !Array.isArray(r.data)) return reply({ error: "Could not read the send log." }, 500);
    r.data.forEach((x: any) => done.add(x.subscriber_id)); if (r.data.length < 1000) break;
  }
  const todo = subs.filter((s) => !done.has(s.id));
  let sentNow = 0, error = ""; const skipped: string[] = [];
  await db(`newsletters?id=eq.${nid}`, { method: "PATCH", body: { status: "sending", subject, preheader: input.preheader ? String(input.preheader).slice(0, 200) : null, html } });
  {
    const part = todo.slice(0, CHUNK);
    for (let i = 0; i < part.length; i += BATCH) {
      const group = part.slice(i, i + BATCH);
      const msgs = group.map((s) => {
        const body = fill(html, { name: s.name || "", email: s.email, unsubscribe_url: `${base}/newsletter/?unsubscribe=${s.token}` });
        return { to: s.email, name: s.name || undefined, html: body, text: toText(body) };
      });
      let r = await mailer.send(msgs, { subject, from, replyTo });
      let doneGroup = group;
      if (!r.ok && (r.status === 400 || r.status === 422) && msgs.length > 1) {
        // one refused address must not block everybody: send one by one, skip (and report) the addresses the service refuses
        doneGroup = [];
        for (let k = 0; k < msgs.length; k++) {
          const r1 = await mailer.send([msgs[k]], { subject, from, replyTo });
          if (r1.ok) doneGroup.push(group[k]);
          else if (r1.status === 400 || r1.status === 422) { skipped.push(group[k].email); doneGroup.push(group[k]); }
          else { r = r1; break; }
          await new Promise((res) => setTimeout(res, 550));            // stay under the service's requests-per-second limit
        }
        if (doneGroup.length === group.length) r = { ok: true };
      }
      if (doneGroup.length) await db("newsletter_sends", { method: "POST", prefer: "resolution=ignore-duplicates,return=minimal", body: doneGroup.map((s) => ({ newsletter_id: nid, subscriber_id: s.id })) });
      sentNow += doneGroup.length;
      if (!r.ok) { error = r.error || "Sending failed."; break; }
    }
  }
  const remaining = todo.length - sentNow;
  const total = done.size + sentNow;
  if (!error && remaining === 0) await db(`newsletters?id=eq.${nid}`, { method: "PATCH", body: { status: "sent", sent_at: new Date().toISOString(), sent_count: total } });
  else await db(`newsletters?id=eq.${nid}`, { method: "PATCH", body: { sent_count: total } });
  return reply({ ok: !error, sent_now: sentNow, total_sent: total, remaining, skipped: skipped.length ? skipped : undefined, error: error || undefined });
}

// deno-lint-ignore no-explicit-any
if ((globalThis as any).Deno?.serve && !(globalThis as any).__SPARK_TEST__) Deno.serve(handle);
