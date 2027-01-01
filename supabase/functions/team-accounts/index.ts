// SparkNews team accounts. Deploy as a Supabase Edge Function named "team-accounts" (needs supabase/training.sql).
// Only admins can call it, for the team and for partner websites ("partner": slug). It makes accounts with a temporary password that must be changed at the first sign-in.
//
//   add    { email, name, role, password }  new account with that password; an existing account only gets the role
//   reset  { user_id, password }            new temporary password, only for accounts made here or never signed in

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const ROLES = ["admin", "editor", "writer", "admin_trainee", "editor_trainee", "writer_trainee"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  const env = (n: string) => Deno.env.get(n) ?? "";
  const db = env("SUPABASE_URL").replace(/\/+$/, ""), svc = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!db || !svc) return reply({ error: "The function has no database access." }, 500);

  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) return reply({ error: "Please sign in first." }, 401);
  // asked with the CALLER's token, so the database decides who they are
  const who = await fetch(`${db}/rest/v1/rpc/editor_role`, {
    method: "POST",
    headers: { apikey: req.headers.get("apikey") || env("SUPABASE_ANON_KEY"), Authorization: auth, "Content-Type": "application/json" },
    body: "{}",
  });
  const isAdmin = who.ok && (await who.json()) === "admin";

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return reply({ error: "Bad request" }, 400); }

  // the database is asked AS THE CALLER, so its own rules decide
  const asCaller = (fn: string, body: unknown) => fetch(`${db}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: req.headers.get("apikey") || env("SUPABASE_ANON_KEY"), Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const partner = String(input.partner || "");
  if (partner && !/^[a-z0-9-]{1,40}$/.test(partner)) return reply({ error: "Unknown partner website" }, 400);
  // only admins: an account made here has its email already confirmed, so nobody else may create or reset one
  if (!isAdmin) return reply({ error: "Only SparkNews admins can create accounts or reset passwords." }, 403);

  const admin = { apikey: svc, Authorization: `Bearer ${svc}`, "Content-Type": "application/json" };
  const call = async (path: string, method: string, body: unknown) => {
    const r = await fetch(db + path, { method, headers: admin, body: JSON.stringify(body) });
    const text = await r.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!r.ok) throw new Error((data && (data.msg || data.message || data.error_description)) || `Error ${r.status}`);
    return data;
  };
  const password = String(input.password || "");
  const badPassword = password.length < 10 || password.length > 72;

  try {
    if (partner) {
      const list = await asCaller("partner_staff_list", { p_slug: partner });
      if (!list.ok) return reply({ error: (await list.json()).message || "Not allowed" }, 403);
      const staff = await list.json();
      if (input.action === "add") {
        const email = String(input.email || "").trim().toLowerCase();
        const role = String(input.role || "");
        const name = String(input.name || "").trim().slice(0, 80) || null;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: "That is not an email address." }, 400);
        if (!["manager", "editor", "writer"].includes(role)) return reply({ error: "Unknown role" }, 400);
        const found = await call("/rest/v1/rpc/account_lookup", "POST", { p_email: email });
        if (found && found.length) {
          const r = await asCaller("partner_staff_set", { p_slug: partner, p_email: email, p_role: role, p_name: name });
          if (!r.ok) return reply({ error: (await r.json()).message || "Could not add them." }, 400);
          return reply({ existing: true });
        }
        if (badPassword) return reply({ error: "The temporary password needs 10 to 72 characters." }, 400);
        const user = await call("/auth/v1/admin/users", "POST", { email, password, email_confirm: true });
        await call("/rest/v1/rpc/account_provision_partner", "POST", { p_user: user.id, p_slug: partner, p_role: role, p_name: name });
        return reply({ created: true });
      }
      if (input.action === "reset") {
        const m = staff.find((x: any) => x.user_id === input.user_id);
        if (!m || !UUID.test(m.user_id)) return reply({ error: "They are not on this website's staff." }, 404);
        if (badPassword) return reply({ error: "The temporary password needs 10 to 72 characters." }, 400);
        if (!m.can_reset) return reply({ error: "You cannot reset this password. They can use “Forgot password?” on the sign-in page." }, 403);
        await call(`/auth/v1/admin/users/${m.user_id}`, "PUT", { password });
        await call("/rest/v1/rpc/account_provision_partner", "POST", { p_user: m.user_id, p_slug: partner, p_role: m.role, p_name: null });
        return reply({ reset: true });
      }
      return reply({ error: "Unknown action" }, 400);
    }

    if (input.action === "add") {
      const email = String(input.email || "").trim().toLowerCase();
      const role = String(input.role || "");
      const name = String(input.name || "").trim().slice(0, 80) || null;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: "That is not an email address." }, 400);
      if (!ROLES.includes(role)) return reply({ error: "Unknown role" }, 400);
      const found = await call("/rest/v1/rpc/account_lookup", "POST", { p_email: email });
      if (found && found.length) {
        // an account that is already in use keeps its own password: nobody can take it over from here
        const r = await fetch(`${db}/rest/v1/rpc/team_set`, {
          method: "POST",
          headers: { apikey: req.headers.get("apikey") || env("SUPABASE_ANON_KEY"), Authorization: auth, "Content-Type": "application/json" },
          body: JSON.stringify({ p_email: email, p_role: role, p_name: name }),
        });
        if (!r.ok) return reply({ error: (await r.json()).message || "Could not add them." }, 400);
        return reply({ existing: true });
      }
      if (badPassword) return reply({ error: "The temporary password needs 10 to 72 characters." }, 400);
      const user = await call("/auth/v1/admin/users", "POST", { email, password, email_confirm: true });
      await call("/rest/v1/rpc/account_provision", "POST", { p_user: user.id, p_role: role, p_name: name });
      return reply({ created: true });
    }

    if (input.action === "reset") {
      const id = String(input.user_id || "");
      if (!UUID.test(id)) return reply({ error: "Unknown person" }, 400);
      if (badPassword) return reply({ error: "The temporary password needs 10 to 72 characters." }, 400);
      const members = await (await fetch(`${db}/rest/v1/rpc/team_members`, {
        method: "POST",
        headers: { apikey: req.headers.get("apikey") || env("SUPABASE_ANON_KEY"), Authorization: auth, "Content-Type": "application/json" },
        body: "{}",
      })).json();
      const m = Array.isArray(members) ? members.find((x: any) => x.user_id === id) : null;
      if (!m) return reply({ error: "They are not on the team." }, 404);
      if (!m.can_reset) return reply({ error: "This account already had its own password. They can use “Forgot password?” on the sign-in page." }, 400);
      await call(`/auth/v1/admin/users/${id}`, "PUT", { password });
      await call("/rest/v1/rpc/account_provision", "POST", { p_user: id, p_role: m.role, p_name: null });
      return reply({ reset: true });
    }
    return reply({ error: "Unknown action" }, 400);
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "Something went wrong" }, 400);
  }
}

// deno-lint-ignore no-explicit-any
if ((globalThis as any).Deno?.serve && !(globalThis as any).__SPARK_TEST__) Deno.serve(handle);
