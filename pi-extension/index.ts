// Pi gets its OpenAI Codex login from codex-relay instead of from OpenAI.
// Pi calls "refresh" when the stored login is within five minutes of expiring;
// here that means fetching the latest login the laptop pushed to the relay.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

interface RelayLogin {
  access: string;
  accountId: string;
  expires: number;
}

const MINIMUM_VALIDITY_MS = 5 * 60 * 1000;

async function fetchLogin(signal?: AbortSignal) {
  const url = process.env.CODEX_RELAY_URL;
  const key = process.env.CODEX_RELAY_KEY;
  if (!url || !key) throw new Error("codex-relay: set CODEX_RELAY_URL and CODEX_RELAY_KEY");

  const response = await fetch(`${url.replace(/\/$/, "")}/login`, {
    headers: { Authorization: `Bearer ${key}` },
    signal,
  });
  if (!response.ok) {
    throw new Error(`codex-relay: server answered ${response.status}: ${await response.text()}`);
  }
  const login = (await response.json()) as RelayLogin;
  if (login.expires - Date.now() < MINIMUM_VALIDITY_MS) {
    throw new Error(
      "codex-relay: the server's login has expired. Open Codex on the laptop so it gets a fresh one, then retry.",
    );
  }
  // Empty refresh token: only the laptop's Codex ever renews with OpenAI.
  return { access: login.access, accountId: login.accountId, expires: login.expires, refresh: "" };
}

export default function codexRelay(pi: ExtensionAPI): void {
  pi.registerProvider("openai-codex", {
    oauth: {
      name: "OpenAI Codex (via codex-relay)",
      isSubscription: true,
      login: (callbacks) => fetchLogin(callbacks.signal),
      refreshToken: (_credentials, signal) => fetchLogin(signal),
      getApiKey: (credentials) => credentials.access,
    },
  });
}
