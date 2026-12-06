# codex-relay

Use one Codex (ChatGPT) login for [Pi](https://pi.dev) on all your machines.

Your main machine's Codex stays the only thing that logs in to and renews with
OpenAI. It sends its current access token to a small Cloudflare Worker, and a
Pi extension on every machine fetches the token from there. The refresh token
never leaves the main machine, so Codex and the Pis never fight over renewals.

```
main machine Codex ──(push job)──▶ Cloudflare Worker ◀──(Pi extension)── every Pi
```

- `worker/`: stores the latest access token in KV. `PUT /login` with the push
  key stores one; `GET /login` with the read key returns
  `{access, accountId, expires}`.
- `laptop/codex-relay-push`: sends the access token from `~/.codex/auth.json`
  to the Worker. `laptop/codex-relay-push.plist` runs it on macOS with launchd.
- `pi-extension/`: replaces Pi's `openai-codex` login. When Pi's login is about
  to expire, Pi fetches the latest one from the Worker instead of renewing with
  OpenAI.
- `web-extension/`: gives Pi `web_search`, `code_search` and `fetch_url` tools.
  Search goes through [Exa's hosted MCP server](https://exa.ai/mcp), which works
  without an API key at a free rate limit. Installing the package adds it too.

Use it only for your own account on your own machines.

## 1. Deploy the Worker

Needs a Cloudflare account and [Nub](https://nubjs.com/) (or swap in your
package manager).

```sh
cd worker
nub install
nub exec wrangler login
nub exec wrangler kv namespace create codex-relay-login
# put the printed id into wrangler.jsonc under kv_namespaces (binding "LOGIN")
(umask 077; openssl rand -hex 32 > push.key; openssl rand -hex 32 > read.key)
nub exec wrangler secret put PUSH_KEY < push.key
nub exec wrangler secret put READ_KEY < read.key
nub run deploy   # prints your Worker URL
```

Keep `push.key` and `read.key` somewhere safe, then delete them from the repo folder.

## 2. Push from the main machine

Log in with Codex (`codex login`), then install the push job:

```sh
sed -e "s|__REPO__|$PWD|" -e "s|__HOME__|$HOME|g" \
    -e "s|__URL__|https://codex-relay.<you>.workers.dev|" \
    -e "s|__PUSH_KEY__|<push key>|" \
    laptop/codex-relay-push.plist > ~/Library/LaunchAgents/codex-relay-push.plist
chmod 600 ~/Library/LaunchAgents/codex-relay-push.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/codex-relay-push.plist
```

On Linux, run `laptop/codex-relay-push` from cron or a systemd timer with
`CODEX_RELAY_URL` and `CODEX_RELAY_PUSH_KEY` set.

## 3. Set up Pi on each machine

1. Add to the shell environment Pi starts from:

   ```sh
   export CODEX_RELAY_URL=https://codex-relay.<you>.workers.dev
   export CODEX_RELAY_KEY=<read key>   # never the push key
   ```

2. Install the extension: `pi install git:github.com/m0hill/codex-relay`
   (needs git). Without git, download the single file into Pi's extensions folder instead:

   ```sh
   curl -fsSLo ~/.pi/agent/extensions/codex-relay.ts --create-dirs https://raw.githubusercontent.com/m0hill/codex-relay/main/pi-extension/index.ts
   ```

   ```powershell
   New-Item -ItemType Directory -Force "$HOME\.pi\agent\extensions" | Out-Null
   Invoke-WebRequest https://raw.githubusercontent.com/m0hill/codex-relay/main/pi-extension/index.ts -OutFile "$HOME\.pi\agent\extensions\codex-relay.ts"
   ```
3. In Pi, run `/login` and pick **OpenAI Codex (via codex-relay)**.

## When it stops working

The Worker only has what Codex last pushed. Codex renews its login around
expiry and only when it is used, so if Pi says the server's login has expired,
open Codex on the main machine; Pi picks up the new login on its next request.

To rotate a key, run `wrangler secret put` again and update the machines that use it.
