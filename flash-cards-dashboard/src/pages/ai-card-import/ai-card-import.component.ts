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
                    <div class="small">{{ elapsed }}s · large PDFs can take up to a minute. Keep this page open.</div>
                </div>
            </div>
        }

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

    private buildPrompt() {
        const parts = [this.PROMPT];
        const n = Math.floor(Number(this.cardCount));
        if (n > 0) {
            parts.push(
                `Create exactly ${n} flashcards, choosing the most important testable facts. If the material truly contains fewer, return fewer. Never invent facts.`,
            );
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

    async extract() {
        if (!this.file) return;
        this.busy = true;
        this.error = "";
        this.elapsed = 0;
        this.timer = setInterval(() => this.elapsed++, 1000);
        try {
            const base64 = await this.fileToBase64(this.file);
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.GEMINI_MODEL}:generateContent?key=${this.apiKey}`;
            const res = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [
                        {
                            parts: [
                                { text: this.buildPrompt() },
                                { inline_data: { mime_type: this.file.type, data: base64 } },
                            ],
                        },
                    ],
                    generationConfig: { temperature: 0.2 },
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json?.error?.message || `Gemini error ${res.status}`);

            const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
            const cleaned = rawText.replace(/```json|```/g, "").trim();
            let cards: { question: string; answer: string; suggested_deck?: string }[] = JSON.parse(cleaned);
            const limit = Math.floor(Number(this.cardCount));
            if (limit > 0) cards = cards.slice(0, limit); // never more than requested

            this.drafts = [
                ...this.drafts,
                ...cards.map((c) => ({
                    question: this.colorize ? cleanCardHtml(c.question) : c.question,
                    answer: this.colorize ? cleanCardHtml(c.answer) : c.answer,
                    suggested_deck: c.suggested_deck ?? "",
                    status: "pending" as const,
                    msg: "",
                })),
            ];
            this.file = null;
        } catch (e: any) {
            this.error = "Extraction failed: " + String(e?.message || e);
        } finally {
            clearInterval(this.timer);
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
