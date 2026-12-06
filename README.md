# codex-relay

The laptop's Codex login is the source of truth. Every Pi gets the same login
from a small Cloudflare Worker, without ever holding the refresh token.

```
laptop Codex ──(push job)──▶ codex-relay Worker ◀──(Pi extension)── every Pi
```

- `worker/`: stores the latest access token. `PUT /login` (push key) stores it;
  `GET /login` (read key) returns `{access, accountId, expires}`.
- `laptop/codex-relay-push`: sends `~/.codex/auth.json`'s access token to the
  Worker. launchd runs it when that file changes and every 30 minutes
  (`dotfiles/config/Library/LaunchAgents/com.m0hill.codex-relay-push.plist`).
- `pi-extension/`: replaces Pi's `openai-codex` login. When Pi's login is about
  to expire, Pi fetches the latest one from the Worker instead of renewing with
  OpenAI.

## Set up another machine

1. Add to the shell environment (keys are in the laptop's `~/.config/secrets.zsh`):

   ```sh
   export CODEX_RELAY_URL=https://codex-relay.mohil.workers.dev
   export CODEX_RELAY_KEY=...   # the read key, never the push key
   ```

2. Install the extension: `pi install git:github.com/m0hill/codex-relay` (private repo, so the machine needs GitHub access).
3. In Pi, run `/login` and pick **OpenAI Codex (via codex-relay)**.

## When it stops working

The Worker only has what Codex last pushed. Codex renews its login around
expiry and only when used, so if Pi says the server's login has expired, open
Codex on the laptop; Pi picks up the new login on its next request.

## Deploy

```sh
cd worker && nub run deploy
nub exec wrangler secret put PUSH_KEY   # rotate keys this way
nub exec wrangler secret put READ_KEY
```
