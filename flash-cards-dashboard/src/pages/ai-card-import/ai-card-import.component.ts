import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";
import { CardEditorComponent } from "../../components/card-editor/card-editor.component";
import { cleanCardHtml } from "../../utils/card-html";

interface DraftCard {
    question: string;
    answer: string;
    suggested_deck: string;
    status: "pending" | "saving" | "saved" | "error";
    msg: string;
}

@Component({
    selector: "app-ai-card-import",
    standalone: true,
    imports: [CommonModule, FormsModule, MatProgressSpinnerModule, CardEditorComponent],
    template: `
        <div class="bar">
            <label>Gemini API key (free, from aistudio.google.com)
                <input [(ngModel)]="apiKey" (ngModelChange)="saveKey()" type="password" style="width:260px" />
            </label>
            <label>Search deck by name
                <input [(ngModel)]="deckSearch" placeholder="type to filter…" style="width:180px" dir="auto" />
            </label>
            <label>Deck
                <select [(ngModel)]="deckId" style="min-width:220px" dir="rtl">
                    <option [ngValue]="null">Choose a deck…</option>
                    @for (d of filteredDecks(); track d.id) {
                        <option [ngValue]="d.id">{{ deckSearch ? d.path : d.label }}</option>
                    }
                </select>
            </label>
            <label>File (image or PDF)
                <input type="file" accept="application/pdf,image/*" (change)="onFile($event)" />
            </label>
        </div>

        <div class="bar">
            <label class="grow">Tell the AI what you want (optional)
                <textarea
                    [(ngModel)]="instructions"
                    (ngModelChange)="saveInstructions()"
                    rows="3"
                    dir="auto"
                    placeholder="e.g. Focus on drug side effects, write the cards in Arabic, keep medical terms in English…"
                ></textarea>
            </label>
            <label>How many cards?
                <input
                    type="number"
                    min="1"
                    max="200"
                    [(ngModel)]="cardCount"
                    placeholder="Auto"
                    style="width:110px"
                />
                <span class="hint">Leave empty to let the AI decide</span>
            </label>
            <button class="primary" (click)="extract()" [disabled]="busy || !file || !apiKey">
                {{ busy ? "Working…" : "Extract Cards" }}
            </button>
        </div>

        <div class="bar colors">
            <label class="check">
                <input type="checkbox" [(ngModel)]="colorize" (ngModelChange)="saveColors()" />
                Let the AI colour the answers
            </label>
            <label>Answer colour
                <input type="color" [(ngModel)]="mainColor" (ngModelChange)="saveColors()" [disabled]="!colorize" style="width:52px;height:34px;padding:0" />
            </label>
            <label>Key-term colour
                <input type="color" [(ngModel)]="hiColor" (ngModelChange)="saveColors()" [disabled]="!colorize" style="width:52px;height:34px;padding:0" />
            </label>
            @if (colorize) {
                <div class="sample" dir="auto">
                    <span class="small">Sample:</span>
                    <b>Question</b> →
                    <span [style.color]="mainColor"><b>The answer, with a <span [style.color]="hiColor">key term</span> picked by the AI</b></span>
                </div>
            }
        </div>

        @if (busy) {
            <div class="loading" role="status">
                <mat-spinner diameter="28"></mat-spinner>
                <div>
                    <b>The AI is reading your file and writing cards…</b>
                    @if (progress) { <div class="small"><b>{{ progress }}</b></div> }
                    <div class="small">{{ elapsed }}s · big requests run in batches and can take a few minutes. Keep this page open.</div>
                </div>
            </div>
        }

        @if (notice) { <p class="info">{{ notice }}</p> }
        @if (error) {
            <p class="warn">{{ error }}</p>
        }

        @if (drafts.length) {
            <p class="info">{{ drafts.length }} draft cards. Edit anything wrong, then approve.</p>
            <div class="actions">
                <button class="primary" (click)="approveAll()" [disabled]="saving || !deckId">
                    {{ saving ? "Saving…" : "Approve all (" + pendingCount() + ")" }}
                </button>
                @if (!deckId) { <span class="warn">Pick a deck first</span> }
            </div>
            <div class="grid">
                @for (c of drafts; track c; let i = $index) {
                    <div class="card" [class.done]="c.status === 'saved'" [class.err]="c.status === 'error'">
                        <div class="small">Deck guess: {{ c.suggested_deck || "—" }}</div>
                        <app-card-editor
                            [(question)]="c.question"
                            [(answer)]="c.answer"
                            [apiKey]="apiKey"
                            [model]="modelName"
                            [mainColor]="mainColor"
                            [hiColor]="hiColor"
                            [disabled]="c.status === 'saving' || c.status === 'saved'"
                        ></app-card-editor>
                        <div class="row">
                            <button (click)="approveOne(c)" [disabled]="c.status === 'saving' || c.status === 'saved' || !deckId">
                                {{ c.status === 'saved' ? '✓ Saved' : c.status === 'saving' ? 'Saving…' : 'Approve' }}
                            </button>
                            <button (click)="drafts.splice(i, 1)" [disabled]="c.status === 'saving'">Reject</button>
                        </div>
                        @if (c.msg) { <div class="small" [class.ok]="c.status === 'saved'">{{ c.msg }}</div> }
                    </div>
                }
            </div>
        }
    `,
    styles: [
        `
            :host { display: block; padding: 8px 40px 32px; }
            .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 12px; }
            .bar label { display: flex; flex-direction: column; font-size: 12px; gap: 2px; }
            .bar .grow { flex: 1; min-width: 300px; }
            .bar .grow textarea { width: 100%; font-size: 14px; }
            .colors { align-items: center; }
            .check { flex-direction: row !important; align-items: center; gap: 6px; font-size: 14px !important; }
            .sample { padding: 8px 12px; border: 1px dashed #cbd5e1; border-radius: 8px; background: #f8fafc; font-size: 14px; }
            .hint { font-size: 11px; color: var(--mk-text-soft); }
            .loading { display: flex; align-items: center; gap: 14px; padding: 12px 16px; margin-bottom: 12px; background: var(--mk-accent-soft); border: 1px solid #c7d2fe; border-radius: var(--mk-radius); }
            .info { font-size: 13px; } .warn { color: #92400e; font-size: 13px; }
            .actions { display: flex; gap: 12px; align-items: center; padding: 8px 0; }
            .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 10px; }
            .card { border: 1px solid var(--mk-border); border-radius: var(--mk-radius); box-shadow: var(--mk-shadow); padding: 8px; display: flex; flex-direction: column; gap: 6px; background: #fff; }
            .card.done { border-color: #15803d; } .card.err { border-color: #b91c1c; }
            .card textarea { width: 100%; font-size: 13px; }
            .small { font-size: 11px; color: var(--mk-text-soft); display: flex; flex-direction: column; gap: 2px; }
            .ok { color: #15803d; font-weight: 700; }
            .row { display: flex; gap: 6px; }
            button { cursor: pointer; padding: 6px 10px; }
            .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; }
        `,
    ],
})
export class AiCardImportComponent {
    apiKey = "";
    deckId: number | null = null;
    deckOptions: { id: number; label: string; path: string }[] = [];
    deckSearch = "";
    file: File | null = null;
    busy = false;
    saving = false;
    error = "";
    drafts: DraftCard[] = [];
    instructions = "";
    colorize = true;
    mainColor = "#009688";
    hiColor = "#673ab7";
    cardCount: number | null = null;
    elapsed = 0;
    progress = "";
    notice = "";
    private readonly BATCH = 25;
    private timer: any;

    private readonly GEMINI_MODEL = "gemini-3.5-flash-lite";
    get modelName() {
        return this.GEMINI_MODEL;
    }
    private readonly PROMPT = `
You are helping build flashcards for a medical-education app from the attached document/image.
Read all the content and extract the important, testable facts as flashcards.
Skip filler text, headers, and anything too trivial to quiz on.
Prefer clear, atomic questions (one fact per card) over broad ones.

Return ONLY a JSON array, no markdown fences, no commentary, in this exact shape:
[
  { "question": "...", "answer": "...", "suggested_deck": "..." }
]
"suggested_deck" is a short topic guess (e.g. "Cardiology"), just for your own reference.
`.trim();

    constructor(
        private http: HttpClient,
        private auth: AuthService,
    ) {
        try {
            this.apiKey = localStorage.getItem("gemini_api_key") || "";
            this.instructions = localStorage.getItem("ai_import_instructions") || "";
            const c = JSON.parse(localStorage.getItem("ai_import_colors") || "null");
            if (c) {
                this.colorize = c.colorize !== false;
                this.mainColor = c.main || this.mainColor;
                this.hiColor = c.hi || this.hiColor;
            }
        } catch {}
        this.loadDecks();
    }

    saveInstructions() {
        try {
            localStorage.setItem("ai_import_instructions", this.instructions);
        } catch {}
    }

    saveColors() {
        try {
            localStorage.setItem(
                "ai_import_colors",
                JSON.stringify({ colorize: this.colorize, main: this.mainColor, hi: this.hiColor }),
            );
        } catch {}
    }

    private plain(html: string) {
        return (html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    }

    // want = cards to ask for in THIS request (0 = let the AI decide), existing = cards already made
    private buildPrompt(want = 0, existing: string[] = [], batch = 1, target = 0) {
        const parts = [this.PROMPT];
        if (want > 0) {
            parts.push(
                `Create exactly ${want} NEW flashcards in this request (the overall goal is ${target} cards from this material${batch > 1 ? `; this is batch ${batch}` : ""}). Cover different facts from the cards already created. If the material has no more testable facts, return fewer or an empty array []. Never invent facts and never pad with trivial cards.`,
            );
            if (existing.length) {
                parts.push(
                    "Already created (do NOT repeat or rephrase these):\n" +
                        existing.map((q) => "- " + q.slice(0, 90)).join("\n"),
                );
            }
        }
        if (this.colorize) {
            parts.push(
                `Formatting: the text of "question" and "answer" is simple HTML. Use ONLY the tags <b>, <i>, <u>, <br> and <span style="color: #rrggbb;">, and keep it valid.
- "question": wrap the whole question in <b>...</b>, with no colour.
- "answer": wrap the whole answer as <span style="color: ${this.mainColor};"><b>...</b></span>.
- Inside the answer, YOU decide which 1-3 words matter most (the actual answer term, a drug or structure name, a key number, a critical qualifier) and wrap only those in <span style="color: ${this.hiColor};">...</span> inside the answer. Never colour the whole answer with that second colour.
- Use only these two colours, ${this.mainColor} and ${this.hiColor}.`,
            );
        }
        const extra = this.instructions.trim();
        if (extra) {
            parts.push(
                `Extra instructions from the user (follow them, but still return ONLY the JSON array in the shape above):\n${extra}`,
            );
        }
        return parts.join("\n\n");
    }

    saveKey() {
        try {
            localStorage.setItem("gemini_api_key", this.apiKey);
        } catch {}
    }

    async loadDecks() {
        const roots: any[] = await firstValueFrom(
            this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`),
        );
        const flat: { id: number; label: string; path: string }[] = [];
        const walk = (d: any, trail: string[]) => {
            if (d.by_admin === false) return; // hide decks created by regular users
            const names = [...trail, d.title];
            flat.push({ id: d.id, label: "— ".repeat(trail.length) + d.title, path: names.join(" › ") });
            for (const c of d.children ?? []) walk(c, names);
        };
        for (const d of roots ?? []) walk(d, []);
        this.deckOptions = flat;
    }

    filteredDecks() {
        const q = this.deckSearch.trim().toLowerCase();
        if (!q) return this.deckOptions;
        return this.deckOptions.filter((d) => d.id === this.deckId || d.path.toLowerCase().includes(q));
    }

    onFile(e: Event) {
        const input = e.target as HTMLInputElement;
        this.file = input.files?.[0] ?? null;
    }

    pendingCount() {
        return this.drafts.filter((d) => d.status === "pending" || d.status === "error").length;
    }

    private fileToBase64(file: File): Promise<string> {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    private parseCards(raw: string): { question: string; answer: string; suggested_deck?: string }[] {
        const cleaned = raw.replace(/```json|```/g, "").trim();
        try {
            const v = JSON.parse(cleaned);
            return Array.isArray(v) ? v : [];
        } catch {}
        // answer was cut off: keep every complete card before the break
        const end = cleaned.lastIndexOf("}");
        if (end > 0) {
            try {
                const v = JSON.parse(cleaned.slice(0, end + 1).replace(/,\s*$/, "") + "]");
                if (Array.isArray(v)) return v;
            } catch {}
        }
        throw new Error("The AI returned an unreadable answer. Try again.");
    }

    private async callGemini(base64: string, mime: string, prompt: string) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.GEMINI_MODEL}:generateContent?key=${this.apiKey}`;
        for (let attempt = 0; ; attempt++) {
            const res = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: base64 } }] }],
                    generationConfig: { temperature: 0.2, maxOutputTokens: 8192, responseMimeType: "application/json" },
                }),
            });
            const json = await res.json();
            if (res.ok) {
                const raw = (json?.candidates?.[0]?.content?.parts ?? []).map((x: any) => x?.text ?? "").join("");
                return this.parseCards(raw);
            }
            // busy / rate limited: wait and retry twice
            if ([429, 500, 503].includes(res.status) && attempt < 2) {
                await new Promise((r) => setTimeout(r, 8000));
                continue;
            }
            throw new Error(json?.error?.message || `Gemini error ${res.status}`);
        }
    }

    async extract() {
        if (!this.file) return;
        this.busy = true;
        this.error = "";
        this.notice = "";
        this.progress = "";
        this.elapsed = 0;
        this.timer = setInterval(() => this.elapsed++, 1000);
        const target = Math.floor(Number(this.cardCount)) || 0;
        let made = 0;
        try {
            const base64 = await this.fileToBase64(this.file);
            const mime = this.file.type;
            const seen = new Set(this.drafts.map((d) => this.plain(d.question).toLowerCase()));
            const asked: string[] = [];

            const addCards = (cards: { question: string; answer: string; suggested_deck?: string }[], max: number) => {
                const fresh: DraftCard[] = [];
                for (const c of cards) {
                    if (fresh.length >= max) break;
                    if (typeof c?.question !== "string" || typeof c?.answer !== "string") continue;
                    const key = this.plain(c.question).toLowerCase();
                    if (!key || seen.has(key)) continue; // skip repeats
                    seen.add(key);
                    asked.push(this.plain(c.question));
                    fresh.push({
                        question: this.colorize ? cleanCardHtml(c.question) : c.question,
                        answer: this.colorize ? cleanCardHtml(c.answer) : c.answer,
                        suggested_deck: c.suggested_deck ?? "",
                        status: "pending" as const,
                        msg: "",
                    });
                }
                this.drafts = [...this.drafts, ...fresh];
                return fresh.length;
            };

            if (target > 0) {
                // big requests are split into batches so the AI never stops early
                const batches = Math.ceil(target / this.BATCH);
                let round = 0;
                let empty = 0;
                while (made < target && empty < 2 && round < batches + 4) {
                    round++;
                    const want = Math.min(this.BATCH, target - made);
                    this.progress = `Batch ${Math.min(round, batches)} of ${batches} · ${made}/${target} cards`;
                    const cards = await this.callGemini(base64, mime, this.buildPrompt(want, asked, round, target));
                    const n = addCards(cards, want);
                    made += n;
                    empty = n === 0 ? empty + 1 : 0;
                }
                if (made < target) {
                    this.notice = `Made ${made} of ${target} cards. The material doesn't seem to have more facts worth a card.`;
                }
            } else {
                made = addCards(await this.callGemini(base64, mime, this.buildPrompt()), Infinity);
            }
            this.file = null;
        } catch (e: any) {
            this.error =
                (made > 0 ? `Stopped after ${made} cards (they are kept below). ` : "") +
                "Extraction failed: " +
                String(e?.message || e);
        } finally {
            clearInterval(this.timer);
            this.progress = "";
            this.busy = false;
        }
    }

    async approveOne(c: DraftCard) {
        if (!this.deckId) return;
        c.status = "saving";
        c.msg = "";
        try {
            const body = {
                type: "BASIC",
                data: {
                    front: { text: c.question, size: 14, align: "center" },
                    back: { text: c.answer, size: 14, align: "center" },
                },
            };
            const res = await fetch(`${ENV.BASE_URL}/cards/${this.deckId}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `${this.auth.getToken()}`,
                },
                body: JSON.stringify(body),
            });
            if (!res.ok) throw new Error(`save failed (${res.status})`);
            c.status = "saved";
        } catch (e: any) {
            c.status = "error";
            c.msg = String(e?.message || e);
        }
    }

    async approveAll() {
        this.saving = true;
        for (const c of this.drafts) {
            if (c.status === "pending" || c.status === "error") await this.approveOne(c);
        }
        this.drafts = this.drafts.filter((d) => d.status !== "saved");
        this.saving = false;
    }
}
