// Holds the latest Codex access token pushed from the laptop and hands it to Pi clients.
// The refresh token never reaches this server.

interface Env {
  LOGIN: KVNamespace;
  PUSH_KEY: string; // laptop only: may replace the stored login
  READ_KEY: string; // Pi clients: may read the stored login
}

interface Login {
  access: string;
  accountId: string;
  expires: number; // epoch milliseconds, as Pi stores it
}

const LOGIN_KEY = "current";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/login") return text("Not found", 404);

    if (request.method === "GET") {
      if (!authorized(request, env.READ_KEY)) return text("Unauthorized", 401);
      const login = await env.LOGIN.get<Login>(LOGIN_KEY, "json");
      return login ? Response.json(login) : text("No login pushed yet", 404);
    }

    if (request.method === "PUT") {
      if (!authorized(request, env.PUSH_KEY)) return text("Unauthorized", 401);
      const body = await request.json<{ access_token?: unknown }>().catch(() => null);
      const login = typeof body?.access_token === "string" ? loginFromToken(body.access_token) : null;
      if (!login) return text("Body must be {\"access_token\": \"<Codex JWT>\"}", 400);
      if (login.expires <= Date.now()) return text("Token is already expired", 400);

      const current = await env.LOGIN.get<Login>(LOGIN_KEY, "json");
      if (current && current.expires > login.expires) return text("Kept newer stored login", 200);
      await env.LOGIN.put(LOGIN_KEY, JSON.stringify(login));
      return text("Stored", 200);
    }

    return text("Method not allowed", 405);
  },
} satisfies ExportedHandler<Env>;

function loginFromToken(access: string): Login | null {
  const payload = access.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    const accountId = claims?.["https://api.openai.com/auth"]?.chatgpt_account_id;
    if (typeof accountId !== "string" || !accountId || typeof claims.exp !== "number") return null;
    return { access, accountId, expires: claims.exp * 1000 };
  } catch {
    return null;
  }
}

function authorized(request: Request, key: string): boolean {
  const given = new TextEncoder().encode(request.headers.get("Authorization") ?? "");
  const expected = new TextEncoder().encode(`Bearer ${key}`);
  if (!key || given.byteLength !== expected.byteLength) return false;
  return crypto.subtle.timingSafeEqual(given, expected);
}

function text(body: string, status: number): Response {
  return new Response(body, { status });
}
