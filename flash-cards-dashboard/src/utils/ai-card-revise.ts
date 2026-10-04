import { cleanCardHtml, clozeCount } from "./card-html";

export interface ReviseOptions {
    apiKey: string;
    model: string;
    question: string;
    answer: string;
    instruction: string;
    mainColor: string;
    hiColor: string;
}

// Asks Gemini to rewrite ONE card following a short instruction from the user.
export async function reviseCardWithAi(o: ReviseOptions): Promise<{ question: string; answer: string }> {
    const prompt = `
You are revising ONE flashcard for a medical-education app.

Current card (the text is simple HTML):
FRONT: ${o.question}
BACK: ${o.answer}

Instruction from the user: ${o.instruction}

Rules:
- Do exactly what the instruction asks and nothing else. Never change the medical meaning.
- Keep the card in its current language unless the instruction says otherwise.
- Keep the existing HTML formatting (tags and colours) unless the instruction asks to change it. Keep the result valid HTML.
- Use ONLY these tags: <b>, <i>, <u>, <br>, <span style="color: #rrggbb;">. If you add colour, use ${o.mainColor} for the answer text and ${o.hiColor} for the 1-3 key terms.
- If the text contains cloze markers like {{c1::...}}, keep every marker exactly as it is.
- Return ONLY a JSON object: {"question": "<full HTML of the front>", "answer": "<full HTML of the back>"}
`.trim();

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${o.model}:generateContent?key=${o.apiKey}`;
    const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
                temperature: 0.3,
                maxOutputTokens: 2048,
                responseMimeType: "application/json",
                responseSchema: {
                    type: "OBJECT",
                    properties: { question: { type: "STRING" }, answer: { type: "STRING" } },
                    required: ["question", "answer"],
                },
            },
        }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || `Gemini error ${res.status}`);

    const cand = json?.candidates?.[0];
    if (cand?.finishReason === "MAX_TOKENS") throw new Error("The AI answer was cut off. Try a shorter instruction.");
    const raw: string = (cand?.content?.parts ?? []).map((x: any) => x?.text ?? "").join("");
    let out: any;
    try {
        out = JSON.parse(raw.replace(/```json|```/g, "").trim());
    } catch {
        throw new Error("The AI returned an unreadable answer. Try again.");
    }
    if (Array.isArray(out)) out = out[0];
    if (typeof out?.question !== "string" || typeof out?.answer !== "string") {
        throw new Error("The AI returned an unreadable answer. Try again.");
    }
    if (clozeCount(o.question + o.answer) !== clozeCount(out.question + out.answer)) {
        throw new Error("The AI changed the cloze markers ({{c1::…}}), so its change was ignored. Try again.");
    }
    return { question: cleanCardHtml(out.question), answer: cleanCardHtml(out.answer) };
}
