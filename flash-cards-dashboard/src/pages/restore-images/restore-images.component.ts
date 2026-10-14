// Small shared helper: one Gemini call that must answer in JSON.
// Retries when Gemini is busy, tells you if the answer was cut off,
// and rescues the complete part of a cut-off JSON answer.

export interface GeminiJsonOptions {
    apiKey: string;
    model: string;
    prompt: string;
    schema?: any;
    file?: { base64: string; mime: string };
    maxTokens?: number;
}

// Tries the preferred model first, then falls back to others when Google says
// "high demand" (503), "rate limit" (429), "error" (500) or "model not found" (404).
export const GEMINI_FALLBACKS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3.6-flash"];

export async function geminiFetch(apiKey: string, model: string, body: any): Promise<Response> {
    const models = [model, ...GEMINI_FALLBACKS.filter((m) => m !== model)];
    let last: Response | undefined;
    let netErr = "";
    for (let round = 0; round < 2; round++) {
        for (const m of models) {
            // 2.5 models "think" by default, which makes them very slow: turn it off
            const b = m.startsWith("gemini-2.5")
                ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingBudget: 0 } } }
                : body;
            try {
                last = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(b),
                });
            } catch (e: any) {
                // browser-level network failure ("Load failed"): try the next model
                netErr = String(e?.message || e);
                continue;
            }
            if (![404, 429, 500, 503].includes(last.status)) return last;
        }
        if (round === 0) await new Promise((r) => setTimeout(r, 3000));
    }
    if (last) return last;
    throw new Error(`Could not reach Google (${netErr}). Check your internet, turn off VPN/ad-blocker, or the file may be too big (keep it under ~15MB).`);
}

export async function geminiJson(o: GeminiJsonOptions): Promise<{ data: any; truncated: boolean }> {
    const parts: any[] = [{ text: o.prompt }];
    if (o.file) parts.push({ inline_data: { mime_type: o.file.mime, data: o.file.base64 } });

    {
        const res = await geminiFetch(o.apiKey, o.model, {
                contents: [{ parts }],
                generationConfig: {
                    temperature: 0.2,
                    maxOutputTokens: o.maxTokens ?? 8192,
                    responseMimeType: "application/json",
                    ...(o.schema ? { responseSchema: o.schema } : {}),
                },
            });
        const json = await res.json();
        if (res.ok) {
            const cand = json?.candidates?.[0];
            const raw: string = (cand?.content?.parts ?? []).map((x: any) => x?.text ?? "").join("");
            const truncated = cand?.finishReason === "MAX_TOKENS";
            const cleaned = raw.replace(/```json|```/g, "").trim();
            const end = cleaned.lastIndexOf("}");
            const tries = [cleaned];
            if (end > 0) {
                const cut = cleaned.slice(0, end + 1).replace(/,\s*$/, "");
                tries.push(cut + "]", cut + "]}");
            }
            for (const t of tries) {
                try {
                    return { data: JSON.parse(t), truncated };
                } catch {}
            }
            throw new Error("The AI returned an unreadable answer. Try again.");
        }
        throw new Error(json?.error?.message || `Gemini error ${res.status}`);
    }
}
