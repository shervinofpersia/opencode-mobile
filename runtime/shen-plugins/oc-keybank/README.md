# oc-keybank — multi-account OpenCode key rotation (SHΞN)

Server-side OpenCode plugin that rotates several OpenCode (Zen) accounts/keys
inside the OpenCode server process. When the active key's free credit/quota
runs out, the same request is retried in the same session with the next
healthy key — no session reset, no model change, nothing for the user to do.

**Why a plugin and not a proxy:** free Zen models are only accepted from the
official OpenCode client. A local HTTP proxy or a custom openai-compatible
provider is treated as a foreign client and gets `FreeUsageLimitError`
(HTTP 429) for *every* key, even a brand-new one. Rotation therefore has to
happen inside the server, swapping only the `Authorization` header of the
genuine request. That also means: **the client alone cannot rotate Zen keys —
this plugin + the keys file must live on the server the client connects to.**

Requires OpenCode v2 (verified against v2.7.0) plugin hooks
`session http.request / http.response / retry`, scoped to provider `opencode`.

## How it behaves

- **Pool:** the signed-in account's key is adopted to the head of the pool on
  the first request (so nothing changes while that account works), followed by
  the keys from the keys file. 10 file keys + signed-in key = up to 11 accounts.
- **Scope:** only requests whose URL path contains `/inference/` get their
  `Authorization` swapped. Console/MCP/other calls keep their own tokens.
- **Stickiness:** a session keeps its key while that key is healthy; there is
  no per-request round-robin.
- **Exhaustion detection (reactive):** HTTP 401/402/403 cools a key for
  60 minutes (auth class); 408/409/425/429/5xx cools it for 3 minutes
  (rate class). A retryable error whose message matches
  `limit|rate|quota|usage|workspace access` also forces a retry. The retry
  fires after 250 ms (or until the soonest cooldown expires if every key is
  cooling) and the re-issued request picks the next healthy key. A cooled key
  returns to the pool purely by time; if it is still exhausted it cools again.
  Mixed-workspace pools work: a 403 "Workspace access denied" key is cooled
  and skipped, never shown to the user.
- **Hot-add:** append a key to the keys file and it joins the pool live
  (mtime checked at most every 5 s), no restart. Keys are never removed by
  reload; restart the server to drop a key.
- **Startup probe:** each pool key is checked once with
  `GET https://opencode.ai/inference/openai/v1/models`. 2xx or 429 counts as
  valid (429 = valid but limited); a network error counts as OK; anything else
  starts that key cooled for 60 minutes instead of deleting it.
- **State:** cooldowns/stickiness are in-memory only; a server restart resets
  them (the probe re-cools bad keys). For UI/status, a masked JSON snapshot is
  written to `$OC_KEYBANK_STATE` or
  `~/.local/share/opencode/oc-keybank-state.json` (pool size, current index,
  per-key masked id / cooling-until / last HTTP status). A masked log goes to
  `~/.local/share/opencode/log/oc-keybank.log` (truncated at 1 MB). Raw keys
  never appear in either file.

Note: OpenCode core bounds retries per call (its own retry schedule), so if
every key in a large pool fails in a row the call eventually surfaces an error
instead of rotating forever. With a normal pool this is not reachable in
practice, because a single healthy key ends the rotation.

## Install on an external server (Universal flavor users)

Do this on the machine running your OpenCode server (the one the app connects
to), not on the phone.

1. Copy this directory to the server, e.g.:

   ```sh
   mkdir -p ~/.config/opencode/plugins
   cp -r oc-keybank ~/.config/opencode/plugins/oc-keybank
   ```

   Anything inside `<config-dir>/plugins/` is auto-discovered. (The config dir
   is `$OPENCODE_CONFIG_DIR`, else `$XDG_CONFIG_HOME/opencode`, else
   `~/.config/opencode`.)

   Alternatively keep it anywhere and register it explicitly in
   `~/.config/opencode/opencode.jsonc`:

   ```jsonc
   {
     "plugins": ["/absolute/path/to/oc-keybank"]
   }
   ```

   With options:

   ```jsonc
   {
     "plugins": [
       { "package": "/absolute/path/to/oc-keybank", "options": { "cooldownMs": 180000 } }
     ]
   }
   ```

   Use one method or the other, not both, or the plugin loads twice.

2. Create the keys file with the extra accounts' keys (one key per account you
   officially obtained; the signed-in account does not need to be listed, it
   is adopted automatically):

   ```sh
   printf 'KEYS="oc_sk_first,oc_sk_second,oc_sk_third"\n' > ~/.config/opencode-keys.env
   chmod 600 ~/.config/opencode-keys.env
   ```

   One-key-per-line also works:

   ```
   oc_sk_first
   oc_sk_second
   ```

   The file lives at `~/.config/opencode-keys.env` by default — note: directly
   in `~/.config`, not inside `~/.config/opencode`. Keep it mode `600`; it
   contains raw keys. Never commit it or paste it anywhere.

3. Restart the OpenCode server, then check the log:

   ```sh
   tail -f ~/.local/share/opencode/log/oc-keybank.log
   # … ready with N key(s): oc_sk_…wxyz, …
   # … adopted signed-in key oc_sk_…abcd to pool head (pool N+1)
   ```

   To add an account later, append its key to the keys file — no restart
   needed (`reloaded +1 key(s)` appears in the log).

### Options

All optional; set via the `{ "package": ..., "options": { ... } }` form.

| Option | Default | Meaning |
|---|---|---|
| `keys` | — | Explicit key array (highest priority; disables keys-file hot-reload unless `keysFile` is also set) |
| `keysFile` | `~/.config/opencode-keys.env` | Keys file path |
| `cooldownMs` | `180000` | Rate-class cooldown; auth-class is `max(cooldownMs, 3600000)` |
| `retryDelayMs` | `250` | Forced-retry delay |
| `providerID` | `"opencode"` | Provider the hooks are scoped to |
| `debug` | `true` | Write the masked log |
| `adopt` | `true` | Adopt the signed-in key to the pool head |
| `validate` | `true` | Startup `/models` probe |
| `baseURL` | `https://opencode.ai/inference/openai/v1` | Probe base URL only |
| `stateFile` | `$OC_KEYBANK_STATE` or `~/.local/share/opencode/oc-keybank-state.json` | Masked status JSON |
| `logFile` | `~/.local/share/opencode/log/oc-keybank.log` | Masked log |

Environment alternatives: `OC_KEYBANK_KEYS` (comma-separated keys, beats the
keys file), `OC_KEYBANK_KEYS_FILE`, `OC_KEYBANK_STATE`, `OC_KEYBANK_LOG`.
Key source priority: `options.keys` > `OC_KEYBANK_KEYS` > keys file.

## In-app (Full flavor)

In the SHΞN Full flavor the embedded OpenCode server ships this plugin in its
runtime; there is nothing to install. The app's account management writes the
pool to an app-private keys file (mode 600 equivalent) that the plugin
hot-reloads, the signed-in account stays in the server's own auth store and is
adopted as pool head, and the account/status UI reads the masked state JSON
(`OC_KEYBANK_STATE`). Adding an account in the app = appending a key; it takes
effect live, without restarting the embedded server.
