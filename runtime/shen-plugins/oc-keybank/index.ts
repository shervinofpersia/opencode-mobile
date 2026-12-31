/**
 * oc-keybank — multi-account OpenCode (Zen) key rotation, inside the server.
 *
 * Behaviour is a faithful reimplementation of the plugin Shervin runs on his
 * phone (see keybank-rotation-spec.md in the SHΞN build workspace):
 *
 *  - NO proxy, NO custom provider. Free Zen models are only accepted from the
 *    official OpenCode client; a local proxy / openai-compatible provider is
 *    treated as a foreign client and gets FreeUsageLimitError (HTTP 429) for
 *    every key. So rotation happens here, in the OpenCode server process,
 *    swapping only the Authorization header of the genuine request.
 *  - Only requests whose URL pathname contains "/inference/" are rewritten.
 *    Console/MCP/other calls keep their own tokens (rewriting those yields
 *    "Workspace access denied" from the gateway).
 *  - The signed-in account's key (the Authorization the app itself sent) is
 *    adopted to the head of the pool on first sight, so nothing changes while
 *    that account works. Pool = adopted key + keys-file keys.
 *  - Per-session stickiness, reactive exhaustion detection on HTTP status /
 *    error text, 3 min rate-class / 60 min auth-class cooldowns, forced
 *    250 ms retry so the server re-issues the identical call in the same
 *    session and this plugin picks the next healthy key. No session reset,
 *    no model change, no prompt to the user.
 *  - Keys can be appended to the keys file live (hot-add, no restart).
 *  - State is in-memory only (a restart resets cooldowns; the startup probe
 *    re-cools bad keys). A masked status JSON is written for UI consumption;
 *    raw keys never appear in the log or the state file.
 *
 * Plugin API verified against anomalyco/opencode v2.7.0 source:
 *  - Promise plugin shape `{ id, setup(ctx) }`, `ctx.options` for config
 *    (packages/plugin/src/promise/plugin.ts, src/options.ts). `Plugin.define`
 *    there is an identity function, so this file exports the plain object and
 *    stays zero-dependency / directly importable for tests; the host loader
 *    accepts the structural shape.
 *  - Hooks: `ctx.session.hook("http.request" | "http.response" | "retry",
 *    callback, { providerID })`
 *    (packages/plugin/src/promise/session.ts, registration.ts).
 *    http.request event: { sessionID, agent, model, kind, request, response? }
 *    http.response event: { sessionID, agent, model, kind, request, response }
 *    retry event: { sessionID, agent, model, error, attempt, decision }
 *    with error: { type, message, status?, response?: { body } }
 *    (packages/schema/src/session-error.ts) and
 *    decision: { retry: false } | { retry: true, delay }.
 *  - Mutating `event.request.headers` in place is the supported rewrite:
 *    core sends the original body untouched when the request object is kept
 *    (packages/core/src/session/model-request.ts; built-in providers such as
 *    bifrost/portkey rewrite headers the same way).
 *  - The retry hook runs even when core's own policy would not retry (the
 *    initial decision is `{ retry: false }` and a plugin may flip it), bounded
 *    by core's retry schedule (packages/core/src/session/runner/retry.ts,
 *    packages/core/src/model-retry.ts).
 *
 * Registration (opencode.jsonc, verified in
 * packages/schema/src/config/plugin.ts + packages/core/src/config/plugin/source.ts):
 *   "plugins": ["/absolute/path/to/oc-keybank"]
 *   "plugins": [{ "package": "/absolute/path/to/oc-keybank", "options": { ... } }]
 * A directory entrypoint resolves `server` then `index` inside it
 * (packages/plugin/src/host.ts). Dropping this directory into
 * <config-dir>/plugins/ also auto-discovers it with no config entry
 * (packages/core/src/plugin/source-directory.ts).
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, truncateSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"

export interface KeybankOptions {
  /** Explicit keys. Highest priority source. */
  keys?: string[]
  /** Keys file path. Default: $XDG_CONFIG_HOME/opencode-keys.env or ~/.config/opencode-keys.env */
  keysFile?: string
  /** Rate-class cooldown in ms. Default 180_000 (3 min). Auth-class is max(this, 3_600_000). */
  cooldownMs?: number
  /** Forced-retry delay in ms. Default 250. */
  retryDelayMs?: number
  /** Provider the hooks are scoped to. Default "opencode". */
  providerID?: string
  /** Write the masked log file. Default true. */
  debug?: boolean
  /** Adopt the signed-in key to the pool head. Default true. */
  adopt?: boolean
  /** Startup GET /models probe per key. Default true. */
  validate?: boolean
  /** Probe base URL only. Default "https://opencode.ai/inference/openai/v1". */
  baseURL?: string
  /** Masked status JSON path. Default: $OC_KEYBANK_STATE or <data>/opencode/oc-keybank-state.json */
  stateFile?: string
  /** Log path. Default: <data>/opencode/log/oc-keybank.log */
  logFile?: string
  /** Test seams (not part of the config surface): environment, fetch, clock. */
  env?: Record<string, string | undefined>
  fetchFn?: typeof fetch
  now?: () => number
}

export interface HttpRequestEvent {
  sessionID: string
  request: Request
  response?: Response
}

export interface HttpResponseEvent {
  sessionID: string
  request: Request
  response: Response
}

export interface RetryEvent {
  sessionID: string
  error: { type?: string; message?: string; status?: number; response?: { body?: string } }
  attempt: number
  decision: { retry: false } | { retry: true; delay: number }
}

export interface KeybankSnapshot {
  version: 1
  providerID: string
  poolSize: number
  currentIndex: number
  updatedAt: string
  keys: Array<{
    index: number
    masked: string
    coolingUntil: string | null
    coolingUntilMs: number | null
    lastStatus: number | null
  }>
}

const AUTH_STATUSES = new Set([401, 402, 403])
const RATE_STATUSES = new Set([408, 409, 425, 429])
const RETRY_MESSAGE = /limit|rate|quota|usage|workspace access/i
const AUTH_COOLDOWN_FLOOR_MS = 3_600_000
const RELOAD_THROTTLE_MS = 5_000
const LOG_MAX_BYTES = 1_000_000
const PROBE_TIMEOUT_MS = 10_000

export function isAuthStatus(status: number): boolean {
  return AUTH_STATUSES.has(status)
}

export function isRateStatus(status: number): boolean {
  return RATE_STATUSES.has(status) || (status >= 500 && status <= 599)
}

export function isRotateStatus(status: number): boolean {
  return isAuthStatus(status) || isRateStatus(status)
}

/** first10…last4, shortened for short keys so masking never reveals the whole key. */
export function maskKey(key: string): string {
  if (key.length > 14) return `${key.slice(0, 10)}…${key.slice(-4)}`
  if (key.length > 6) return `${key.slice(0, 3)}…${key.slice(-2)}`
  return "…"
}

/**
 * Parse a keys file. Supported shapes:
 *   KEYS="k1,k2,k3"   (single/double/unquoted, optional `export ` prefix)
 *   one key per line  (# comments and blank lines ignored; commas also split)
 */
export function parseKeysFile(text: string): string[] {
  const keys: string[] = []
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith("#")) continue
    const assignment = line.match(/^(?:export\s+)?KEYS\s*=\s*(.*)$/)
    if (assignment) {
      let value = assignment[1].trim()
      if (
        (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
        (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
      ) {
        value = value.slice(1, -1)
      }
      keys.push(...splitKeys(value))
      continue
    }
    // Other KEY=value lines are not keys; bare lines are one-per-line keys.
    if (/^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(line)) continue
    keys.push(...splitKeys(line.replace(/^["']|["']$/g, "")))
  }
  return dedupe(keys)
}

export function splitKeys(value: string): string[] {
  return value
    .split(/[,\s]+/)
    .map((key) => key.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean)
}

function dedupe(keys: string[]): string[] {
  return [...new Set(keys.filter(Boolean))]
}

function expandHome(file: string, home: string): string {
  if (file === "~") return home
  if (file.startsWith("~/")) return path.join(home, file.slice(2))
  return file
}

export class Keybank {
  readonly providerID: string
  private readonly options: KeybankOptions
  private readonly env: Record<string, string | undefined>
  private readonly fetchFn: typeof fetch
  private readonly now: () => number
  private readonly cooldownMs: number
  private readonly retryDelayMs: number
  private readonly keysFile: string
  private readonly stateFile: string
  private readonly logFile: string
  /** Hot-reload the keys file only when it is (or was explicitly named as) the source. */
  private readonly reloadFromFile: boolean

  private pool: string[] = []
  private current = 0
  private cooling = new Map<number, number>()
  private lastStatus = new Map<number, number>()
  private lastBySession = new Map<string, number>()
  private usedByRequest = new WeakMap<Request, number>()
  private keysFileMtimeMs: number | undefined
  private lastReloadCheckMs = 0
  private lastStateJson = ""

  constructor(options: KeybankOptions = {}) {
    this.options = options
    this.env = options.env ?? process.env
    this.fetchFn = options.fetchFn ?? fetch
    this.now = options.now ?? Date.now
    this.providerID = options.providerID ?? "opencode"
    this.cooldownMs = options.cooldownMs ?? 180_000
    this.retryDelayMs = options.retryDelayMs ?? 250

    const home = this.env.HOME || homedir()
    const configHome = this.env.XDG_CONFIG_HOME || path.join(home, ".config")
    const dataHome = this.env.XDG_DATA_HOME || path.join(home, ".local", "share")
    this.keysFile = expandHome(
      options.keysFile ?? this.env.OC_KEYBANK_KEYS_FILE ?? path.join(configHome, "opencode-keys.env"),
      home,
    )
    this.stateFile = expandHome(
      options.stateFile ?? this.env.OC_KEYBANK_STATE ?? path.join(dataHome, "opencode", "oc-keybank-state.json"),
      home,
    )
    this.logFile = expandHome(
      options.logFile ?? this.env.OC_KEYBANK_LOG ?? path.join(dataHome, "opencode", "log", "oc-keybank.log"),
      home,
    )
    this.reloadFromFile =
      options.keysFile !== undefined ||
      this.env.OC_KEYBANK_KEYS_FILE !== undefined ||
      (!options.keys?.length && !this.env.OC_KEYBANK_KEYS)
  }

  /** Load the pool (options > env OC_KEYBANK_KEYS > keys file), probe, log, publish state. */
  async init(): Promise<void> {
    if (this.options.keys?.length) {
      this.pool = dedupe(this.options.keys)
    } else if (this.env.OC_KEYBANK_KEYS) {
      this.pool = dedupe(splitKeys(this.env.OC_KEYBANK_KEYS))
    } else {
      this.pool = this.readKeysFile()
    }
    this.keysFileMtimeMs = this.keysFileMtime()
    this.lastReloadCheckMs = this.now()
    if (this.options.validate !== false && this.pool.length > 0) await this.probe()
    this.log(`ready with ${this.pool.length} key(s): ${this.pool.map(maskKey).join(", ") || "(none)"}`)
    this.writeState()
  }

  // ---- hooks ---------------------------------------------------------------

  handleHttpRequest(event: HttpRequestEvent): void {
    try {
      if (!isInferenceRequest(event.request)) return
      this.maybeReloadKeys()
      if (this.options.adopt !== false) this.adopt(event.request)
      if (this.pool.length === 0) return
      const index = this.pick(event.sessionID)
      const key = this.pool[index]
      try {
        event.request.headers.set("authorization", `Bearer ${key}`)
      } catch {
        const headers = new Headers(event.request.headers)
        headers.set("authorization", `Bearer ${key}`)
        event.request = new Request(event.request, { headers })
      }
      this.usedByRequest.set(event.request, index)
      this.writeState()
    } catch (error) {
      this.log(`http.request hook error: ${this.scrub(error)}`)
    }
  }

  handleHttpResponse(event: HttpResponseEvent): void {
    try {
      if (!isInferenceRequest(event.request)) return
      const index = this.usedByRequest.get(event.request) ?? this.lastBySession.get(event.sessionID)
      if (index === undefined || index >= this.pool.length) return
      const status = event.response.status
      this.lastStatus.set(index, status)
      if (isRotateStatus(status)) {
        this.cool(index, status)
        this.current = (index + 1) % this.pool.length
        this.lastBySession.delete(event.sessionID)
        this.log(
          `key #${index} (${maskKey(this.pool[index])}) cooled HTTP ${status} for ${Math.round(this.cooldownFor(status) / 1000)}s`,
        )
      }
      this.writeState()
    } catch (error) {
      this.log(`http.response hook error: ${this.scrub(error)}`)
    }
  }

  handleRetry(event: RetryEvent): void {
    try {
      if (this.pool.length === 0) return
      const status = event.error?.status
      const text = [event.error?.message, event.error?.type, event.error?.response?.body]
        .filter(Boolean)
        .join(" ")
      const matched = (status !== undefined && isRotateStatus(status)) || RETRY_MESSAGE.test(text)
      if (!matched) return

      // If the response hook already cooled this session's key it also cleared
      // the sticky mapping, so this only fires for failures that never produced
      // a rotate-status response (e.g. a mid-stream limit error): cool the
      // session's key here so the retry really lands on the next key.
      const index = this.lastBySession.get(event.sessionID)
      if (index !== undefined && index < this.pool.length && !this.isCooling(index)) {
        this.cool(index, status ?? 429)
        this.current = (index + 1) % this.pool.length
        this.lastBySession.delete(event.sessionID)
        this.log(
          `key #${index} (${maskKey(this.pool[index])}) cooled on retryable error${status ? ` HTTP ${status}` : ""}`,
        )
      }

      let delay = this.retryDelayMs
      if (this.pool.every((_, i) => this.isCooling(i))) {
        const soonest = Math.min(...this.pool.map((_, i) => this.cooling.get(i) ?? 0))
        delay = Math.max(delay, soonest - this.now())
      }
      event.decision = { retry: true, delay }
      this.log(`retry #${event.attempt} after ${delay}ms`)
      this.writeState()
    } catch (error) {
      this.log(`retry hook error: ${this.scrub(error)}`)
    }
  }

  // ---- core ----------------------------------------------------------------

  /** Sticky per session while healthy; else scan forward from current; else soonest expiry. */
  pick(sessionID: string): number {
    const sticky = this.lastBySession.get(sessionID)
    if (sticky !== undefined && sticky < this.pool.length && !this.isCooling(sticky)) return sticky
    for (let step = 0; step < this.pool.length; step++) {
      const index = (this.current + step) % this.pool.length
      if (!this.isCooling(index)) {
        this.current = index
        this.lastBySession.set(sessionID, index)
        return index
      }
    }
    let soonest = 0
    for (let i = 1; i < this.pool.length; i++) {
      if ((this.cooling.get(i) ?? 0) < (this.cooling.get(soonest) ?? 0)) soonest = i
    }
    this.current = soonest
    this.lastBySession.set(sessionID, soonest)
    return soonest
  }

  cooldownFor(status: number): number {
    return isAuthStatus(status) ? Math.max(this.cooldownMs, AUTH_COOLDOWN_FLOOR_MS) : this.cooldownMs
  }

  snapshot(): KeybankSnapshot {
    const now = this.now()
    return {
      version: 1,
      providerID: this.providerID,
      poolSize: this.pool.length,
      currentIndex: this.pool.length === 0 ? -1 : this.current,
      updatedAt: new Date(now).toISOString(),
      keys: this.pool.map((key, index) => {
        const until = this.cooling.get(index)
        const cooling = until !== undefined && until > now
        return {
          index,
          masked: maskKey(key),
          coolingUntil: cooling ? new Date(until).toISOString() : null,
          coolingUntilMs: cooling ? until : null,
          lastStatus: this.lastStatus.get(index) ?? null,
        }
      }),
    }
  }

  private isCooling(index: number): boolean {
    const until = this.cooling.get(index)
    return until !== undefined && until > this.now()
  }

  private cool(index: number, status: number): void {
    this.cooling.set(index, this.now() + this.cooldownFor(status))
    this.lastStatus.set(index, status)
  }

  private adopt(request: Request): void {
    const authorization = request.headers.get("authorization")
    if (!authorization?.startsWith("Bearer ")) return
    const key = authorization.slice("Bearer ".length).trim()
    if (!key || this.pool.includes(key)) return
    this.pool.unshift(key)
    // Keep per-index state attached to the same keys after the unshift.
    this.cooling = shiftMap(this.cooling)
    this.lastStatus = shiftMap(this.lastStatus)
    this.lastBySession.clear()
    this.current = 0
    this.log(`adopted signed-in key ${maskKey(key)} to pool head (pool ${this.pool.length})`)
  }

  private maybeReloadKeys(): void {
    if (!this.reloadFromFile) return
    const now = this.now()
    if (now - this.lastReloadCheckMs < RELOAD_THROTTLE_MS) return
    this.lastReloadCheckMs = now
    const mtime = this.keysFileMtime()
    if (mtime === undefined || mtime === this.keysFileMtimeMs) return
    this.keysFileMtimeMs = mtime
    const fresh = this.readKeysFile().filter((key) => !this.pool.includes(key))
    if (fresh.length === 0) return
    this.pool.push(...fresh)
    this.log(`reloaded +${fresh.length} key(s): ${fresh.map(maskKey).join(", ")} (pool ${this.pool.length})`)
    this.writeState()
  }

  private readKeysFile(): string[] {
    try {
      if (!existsSync(this.keysFile)) return []
      return parseKeysFile(readFileSync(this.keysFile, "utf8"))
    } catch (error) {
      this.log(`keys file unreadable: ${this.scrub(error)}`)
      return []
    }
  }

  private keysFileMtime(): number | undefined {
    try {
      return statSync(this.keysFile).mtimeMs
    } catch {
      return undefined
    }
  }

  /**
   * Startup probe: GET <baseURL>/models per key, in parallel.
   * 2xx or 429 = valid (429 means valid but currently limited).
   * Network error = treated OK (don't punish keys for being offline).
   * Anything else starts the key cooled for the auth cooldown, not deleted.
   */
  private async probe(): Promise<void> {
    const base = (this.options.baseURL ?? "https://opencode.ai/inference/openai/v1").replace(/\/+$/, "")
    const url = base.endsWith("/models") ? base : `${base}/models`
    await Promise.all(
      this.pool.map(async (key, index) => {
        try {
          const response = await this.fetchFn(url, {
            method: "GET",
            headers: { authorization: `Bearer ${key}` },
            signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
          })
          this.lastStatus.set(index, response.status)
          const ok = (response.status >= 200 && response.status < 300) || response.status === 429
          if (!ok) {
            this.cooling.set(index, this.now() + Math.max(this.cooldownMs, AUTH_COOLDOWN_FLOOR_MS))
            this.log(`key #${index} (${maskKey(key)}) failed startup probe HTTP ${response.status}, cooled`)
          }
        } catch {
          // Network error: treated OK, key stays in rotation.
        }
      }),
    )
  }

  // ---- log + state -----------------------------------------------------------

  private log(message: string): void {
    if (this.options.debug === false) return
    try {
      mkdirSync(path.dirname(this.logFile), { recursive: true })
      try {
        if (statSync(this.logFile).size > LOG_MAX_BYTES) truncateSync(this.logFile, 0)
      } catch {
        // No log file yet.
      }
      appendFileSync(this.logFile, `${new Date(this.now()).toISOString()} ${this.scrub(message)}\n`)
    } catch {
      // Logging must never break a model call.
    }
  }

  private writeState(): void {
    try {
      const snapshot = this.snapshot()
      const { updatedAt: _ignored, ...comparable } = snapshot
      const json = JSON.stringify(comparable)
      if (json === this.lastStateJson) return
      this.lastStateJson = json
      mkdirSync(path.dirname(this.stateFile), { recursive: true })
      const tmp = `${this.stateFile}.tmp-${process.pid}`
      writeFileSync(tmp, `${JSON.stringify(snapshot, null, 2)}\n`, { mode: 0o600 })
      renameSync(tmp, this.stateFile)
    } catch {
      // State publishing must never break a model call.
    }
  }

  /** Remove any raw pool key from text before it reaches the log. */
  private scrub(value: unknown): string {
    let text = value instanceof Error ? value.message : String(value)
    for (const key of this.pool) {
      if (key) text = text.split(key).join(maskKey(key))
    }
    return text
  }
}

function shiftMap<V>(map: Map<number, V>): Map<number, V> {
  return new Map([...map.entries()].map(([index, value]) => [index + 1, value]))
}

function isInferenceRequest(request: Request): boolean {
  try {
    return new URL(request.url).pathname.includes("/inference/")
  } catch {
    return false
  }
}

// ---- plugin entry ------------------------------------------------------------

interface PluginContext {
  options?: KeybankOptions
  session: {
    hook: (
      name: "http.request" | "http.response" | "retry",
      callback: (event: never) => void,
      options?: { providerID?: string },
    ) => Promise<unknown>
  }
}

export default {
  id: "oc-keybank",
  async setup(ctx: PluginContext): Promise<void> {
    const bank = new Keybank(ctx.options ?? {})
    await bank.init()
    const scope = { providerID: bank.providerID }
    await ctx.session.hook("http.request", (event: HttpRequestEvent) => bank.handleHttpRequest(event), scope)
    await ctx.session.hook("http.response", (event: HttpResponseEvent) => bank.handleHttpResponse(event), scope)
    await ctx.session.hook("retry", (event: RetryEvent) => bank.handleRetry(event), scope)
  },
}
