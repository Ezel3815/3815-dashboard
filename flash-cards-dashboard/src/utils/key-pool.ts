// A pool of API keys. Every AI call goes through run(): if a key hits its limit,
// is invalid or the service is busy, the next key is tried automatically.
// Key formats: Gemini key as-is, "mistral:KEY", or a Claude key starting with "sk-ant-".

export interface PoolKey {
    key: string;
    until: number; // cooling down until this time (ms); 0 = ready
    dead: boolean; // invalid key: never used again
    reason: string;
    ok: number; // successful calls
    last: number; // last time used (for fair rotation)
}

export const isClaudeKey = (k: string) => k.trim().startsWith("sk-ant-");
export const isMistralKey = (k: string) => /^mistral:/i.test(k.trim());
export const canSeePictures = (k: string) => !isMistralKey(k);

export interface RunOpts {
    prefer?: (key: string) => boolean; // use these keys first (falls back to the others)
    only?: (key: string) => boolean; // use ONLY these keys
    onlyMsg?: string;
}

export class PoolExhausted extends Error {}
export class PoolStopped extends Error {}

const STORE = "auto_import_keys";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function keyLabel(k: string): string {
    const t = k.trim();
    const kind = /^mistral:/i.test(t) ? "Mistral" : t.startsWith("sk-ant-") ? "Claude" : "Gemini";
    const raw = t.replace(/^mistral:/i, "");
    return `${kind} …${raw.slice(-5)}`;
}

export class KeyPool {
    keys: PoolKey[] = [];
    stopped = false;
    waitingMsg = ""; // shown in the UI while every key is cooling down
    onChange: () => void = () => {};

    constructor() {
        try {
            const old = JSON.parse(localStorage.getItem(STORE) || "[]");
            if (Array.isArray(old)) this.keys = old.map((k: any) => ({ key: k.key, until: k.until || 0, dead: !!k.dead, reason: k.reason || "", ok: k.ok || 0, last: 0 }));
            if (!this.keys.length) {
                const single = localStorage.getItem("gemini_api_key"); // key from the old import page
                if (single) this.setFromText(single);
            }
        } catch {}
    }

    private save() {
        try {
            localStorage.setItem(STORE, JSON.stringify(this.keys.map(({ last, ...k }) => k)));
        } catch {}
        this.onChange();
    }

    /** One key per line (or separated by commas/spaces). Keeps the state of keys already known. */
    setFromText(text: string) {
        const list = [...new Set(text.split(/[\n,;\s]+/).map((x) => x.trim()).filter((x) => x.length > 8))];
        this.keys = list.map((key) => this.keys.find((k) => k.key === key) ?? { key, until: 0, dead: false, reason: "", ok: 0, last: 0 });
        this.save();
    }
    text() {
        return this.keys.map((k) => k.key).join("\n");
    }
    reviveAll() {
        this.keys.forEach((k) => { k.until = 0; k.dead = false; k.reason = ""; });
        this.save();
    }
    usable() {
        const now = Date.now();
        return this.keys.filter((k) => !k.dead && k.until <= now);
    }
    first(): string {
        return (this.usable()[0] ?? this.keys.find((k) => !k.dead))?.key ?? "";
    }
    state(k: PoolKey): "ready" | "cooling" | "dead" {
        return k.dead ? "dead" : k.until > Date.now() ? "cooling" : "ready";
    }

    private pick(opts?: RunOpts): PoolKey | undefined {
        let u = this.usable();
        if (opts?.only) u = u.filter((k) => opts.only!(k.key));
        else if (opts?.prefer) { const p = u.filter((k) => opts.prefer!(k.key)); if (p.length) u = p; }
        return u.sort((a, b) => a.last - b.last)[0]; // least recently used first = fair spread
    }

    private classify(k: PoolKey, e: any) {
        const status = Number(e?.status) || 0;
        const msg = String(e?.message || e);
        const now = Date.now();
        if (status === 401 || status === 403 || /api[_ ]?key.*(invalid|not valid|expired)|invalid x-api-key|unauthorized|leaked|permission.denied/i.test(msg)) {
            k.dead = true;
            k.reason = "Invalid or blocked key";
        } else if (status === 402 || /billing|credit balance|insufficient/i.test(msg)) {
            k.until = now + 6 * 3600e3;
            k.reason = "No credit left";
        } else if (status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(msg)) {
            const daily = /per day|daily|PerDay|exceeded your current quota|billing/i.test(msg);
            k.until = now + (daily ? 6 * 3600e3 : 70e3);
            k.reason = daily ? "Daily limit reached" : "Rate limit (short pause)";
        } else {
            k.until = now + 20e3; // busy / network hiccup
            k.reason = "Service busy, retrying";
        }
        this.save();
    }

    /** Runs fn with a working key. Switches keys on errors. Throws PoolExhausted when no key can work soon. */
    async run<T>(fn: (key: string) => Promise<T>, maxWaitMs = 120e3, opts?: RunOpts): Promise<T> {
        let failures = 0;
        for (;;) {
            if (this.stopped) throw new PoolStopped("Stopped");
            const k = this.pick(opts);
            if (!k) {
                const live = this.keys.filter((x) => !x.dead && (!opts?.only || opts.only(x.key)));
                if (!live.length && opts?.only) throw new PoolExhausted(opts.onlyMsg || "No suitable key for this step.");
                if (!live.length) throw new PoolExhausted("No working API key left. Add a new key.");
                const wait = Math.min(...live.map((x) => x.until)) - Date.now();
                if (wait > maxWaitMs) throw new PoolExhausted("Every key reached its limit. Add keys, or resume later when a limit resets.");
                for (let left = Math.ceil(wait / 1000); left > 0 && !this.stopped; left--) {
                    this.waitingMsg = `All keys are cooling down. Waiting ${left}s…`;
                    this.onChange();
                    await sleep(1000);
                }
                this.waitingMsg = "";
                this.onChange();
                continue;
            }
            k.last = Date.now();
            try {
                const r = await fn(k.key);
                k.ok++;
                this.save();
                return r;
            } catch (e: any) {
                if (this.stopped) throw new PoolStopped("Stopped");
                this.classify(k, e);
                if (++failures > Math.max(8, this.keys.length * 2 + 4)) throw e;
            }
        }
    }
}
