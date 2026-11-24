// Backend servers, in order of preference. The dashboard uses the first one that answers,
// so if one is suspended / down it works on the next. ALL of them must use the SAME database.
// Add another server by putting its address on its own line below.
export const SERVERS: string[] = [
    "https://three815-backend-iv.onrender.com",
    // Old servers, switched off. Put one back on its own line if you want it as a fallback.
    // They must use the SAME database as the server above.
    // "https://three815-backend-iii.onrender.com",
    // "https://three815-backend.onrender.com",
    // "https://mozaik-backend-e981d.containers.snapdeploy.app",
];

export const ENV = {
    // Set at start-up by selectServer(); every request reads it when it is sent.
    BASE_URL: SERVERS[0],
};

// A server counts as alive when it answers with anything below 500. A suspended Render
// service answers 503, a sleeping one answers after about a minute, a dead one never answers.
async function ping(base: string, ms: number): Promise<boolean> {
    try {
        const r = await fetch(base + "/", { signal: AbortSignal.timeout(ms), cache: "no-store" });
        return r.status < 500;
    } catch {
        return false; 
    }
}

/**
 * Picks the server to use before the app starts.
 * 1) Open the dashboard once with ?api=https://some-server to force that server (remembered on this device;
 *    ?api=reset forgets it).
 * 2) Otherwise ask every server at once and take the first one in the list that answers within 8 seconds.
 * 3) If none answers (all asleep), take whichever wakes up first, waiting up to 75 seconds.
 */
export async function selectServer(): Promise<void> {
    const bar = showStatus("Connecting to the server… a sleeping server can take up to a minute to wake.");
    try { await choose(bar); } finally { bar?.remove(); }
}

function showStatus(text: string): HTMLElement | null {
    try {
        const el = document.createElement("div");
        el.textContent = text;
        el.style.cssText = "position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font:16px sans-serif;background:#fff;color:#334155;z-index:99999";
        document.body.appendChild(el);
        return el;
    } catch { return null; }
}

async function choose(bar: HTMLElement | null): Promise<void> {
    try {
        const forced = new URLSearchParams(location.search).get("api");
        if (forced === "reset") localStorage.removeItem("api_base_url");
        else if (forced && /^https?:\/\//i.test(forced)) localStorage.setItem("api_base_url", forced.replace(/\/+$/, ""));
    } catch {}
    let pinned: string | null = null;
    try { pinned = localStorage.getItem("api_base_url"); } catch {}
    if (pinned) { ENV.BASE_URL = pinned; console.log("[server] pinned:", pinned); return; }

    if (SERVERS.length < 2) { ENV.BASE_URL = SERVERS[0]; return; }

    const quick = await Promise.all(SERVERS.map((s) => ping(s, 8000)));
    const first = quick.findIndex(Boolean);
    if (first >= 0) { ENV.BASE_URL = SERVERS[first]; console.log("[server] using:", ENV.BASE_URL); return; }

    if (bar) bar.textContent = "No server answered yet. Waiting for one to wake up… (up to 75 seconds)";
    try {
        ENV.BASE_URL = await Promise.any(SERVERS.map(async (s) => { if (await ping(s, 75000)) return s; throw new Error("down"); }));
        console.log("[server] woke up:", ENV.BASE_URL);
    } catch {
        ENV.BASE_URL = SERVERS[0]; // nothing answers: keep the first so the usual error is shown
        console.warn("[server] no server answered");
    }
}
