/** 95 -> "2 min", 4000 -> "1 h 7 min". Used for the job time estimates. */
export function fmtDuration(sec: number): string {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 45) return "under a minute";
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
}

/** "about 41 min (usually 29 min – 1 h 18 min)" */
export function fmtEstimate(e: { seconds: number; lowSeconds: number; highSeconds: number } | null | undefined): string {
    if (!e || !e.seconds) return "";
    return `about ${fmtDuration(e.seconds)} (usually ${fmtDuration(e.lowSeconds)} – ${fmtDuration(e.highSeconds)})`;
}
