import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";

interface Proposal {
    id: number;
    type: string;
    oldQ: string;
    oldA: string;
    newQ: string;
    newA: string;
    rawData: any; // full original data, so images/size/align are kept on save
    status: "pending" | "saving" | "saved" | "error";
    msg: string;
}

@Component({
    selector: "app-ai-card-edit",
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <div class="bar">
            <label>Gemini API key
                <input [(ngModel)]="apiKey" (ngModelChange)="saveKey()" type="password" style="width:240px" />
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
            <button (click)="loadCards()" [disabled]="!deckId || busy">Load cards</button>
        </div>

        @if (busy && !progress) { <p class="info">Loading cards… (the server may take up to a minute to wake up)</p> }
        @if (loaded) {
            <p class="info">{{ cards.length }} cards loaded{{ skipped ? " (" + skipped + " skipped: not plain front/back text)" : "" }}.</p>
            @if (skipNote) { <p class="info">{{ skipNote }}</p> }
            @if (samples) {
                <details open>
                    <summary class="small">Raw card samples (copy this and send it to Claude)</summary>
                    <textarea [value]="samples" readonly rows="12" style="width:100%;max-width:700px;font-size:11px;font-family:monospace" (focus)="$any($event.target).select()"></textarea>
                    <button (click)="copySamples()">Copy</button>
                </details>
            }
        }
        @if (cards.length) {
            <label class="wide">What should the AI do?
                <textarea [(ngModel)]="instruction" rows="3" dir="auto"></textarea>
            </label>
            <div class="actions">
                <button class="primary" (click)="run()" [disabled]="busy || !apiKey">
                    {{ busy ? progress : "Suggest edits" }}
                </button>
            </div>
        }

        @if (error) { <p class="err-text">{{ error }}</p> }

        @if (proposals.length) {
            <p class="info">{{ proposals.length }} cards have a suggested change. Review each one — nothing is saved until you approve.</p>
            <div class="actions">
                <button class="primary" (click)="approveAll()" [disabled]="saving">Approve all ({{ pendingCount() }})</button>
            </div>
            <div class="list">
                @for (p of proposals; track p.id; let i = $index) {
                    <div class="item" [class.done]="p.status === 'saved'" [class.err]="p.status === 'error'">
                        <div class="cols">
                            <div class="col old">
                                <div class="small">Old (card #{{ p.id }})</div>
                                <div class="box" dir="auto"><b>Front:</b> {{ p.oldQ }}</div>
                                <div class="box" dir="auto"><b>Back:</b> {{ p.oldA }}</div>
                            </div>
                            <div class="col new">
                                <div class="small">New (editable)</div>
                                <textarea [(ngModel)]="p.newQ" rows="3" dir="auto"></textarea>
                                <textarea [(ngModel)]="p.newA" rows="3" dir="auto"></textarea>
                            </div>
                        </div>
                        <div class="row">
                            <button (click)="approveOne(p)" [disabled]="p.status === 'saving' || p.status === 'saved'">
                                {{ p.status === "saved" ? "✓ Saved" : "Approve" }}
                            </button>
                            <button (click)="proposals.splice(i, 1)" [disabled]="p.status === 'saving'">Reject</button>
                            @if (p.msg) { <span class="small" [class.ok]="p.status === 'saved'">{{ p.msg }}</span> }
                        </div>
                    </div>
                }
            </div>
        } @else if (ran && !busy && !error) {
            <p class="info">The AI suggested no changes.</p>
        }
    `,
    styles: [
        `
            :host { display: block; padding: 8px 40px 32px; }
            .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 12px; }
            .bar label, .wide { display: flex; flex-direction: column; font-size: 12px; gap: 2px; }
            .wide textarea { width: 100%; max-width: 700px; }
            .info { font-size: 13px; } .err-text { color: #b91c1c; font-size: 13px; }
            .actions { display: flex; gap: 12px; align-items: center; padding: 8px 0; }
            .list { display: flex; flex-direction: column; gap: 10px; }
            .item { border: 1px solid var(--mk-border); border-radius: var(--mk-radius); box-shadow: var(--mk-shadow); padding: 8px; background: #fff; display: flex; flex-direction: column; gap: 6px; }
            .item.done { border-color: #15803d; } .item.err { border-color: #b91c1c; }
            .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
            .col { display: flex; flex-direction: column; gap: 4px; }
            .box { font-size: 13px; padding: 6px; border-radius: 4px; white-space: pre-wrap; }
            .old .box { background: #fef2f2; } .new textarea { width: 100%; font-size: 13px; background: #f0fdf4; }
            .small { font-size: 11px; color: var(--mk-text-soft); } .ok { color: #15803d; font-weight: 700; }
            .row { display: flex; gap: 6px; align-items: center; }
            button { cursor: pointer; padding: 6px 10px; }
            .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; }
            @media (max-width: 700px) { .cols { grid-template-columns: 1fr; } }
        `,
    ],
})
export class AiCardEditComponent {
    apiKey = "";
    deckId: number | null = null;
    deckOptions: { id: number; label: string; path: string }[] = [];
    deckSearch = "";
    cards: { id: number; type: string; q: string; a: string; data: any }[] = [];
    skipped = 0;
    loaded = false;
    skipNote = "";
    samples = "";
    instruction =
        "Fix spelling and grammar, make each question clear and atomic (one fact per card), and make the answer short and consistent in style. Do not change the meaning or the language of a card.";
    busy = false;
    saving = false;
    ran = false;
    progress = "";
    error = "";
    proposals: Proposal[] = [];

    private readonly GEMINI_MODEL = "gemini-3.5-flash-lite";
    private readonly BATCH = 25;

    constructor(
        private http: HttpClient,
        private auth: AuthService,
    ) {
        try {
            this.apiKey = localStorage.getItem("gemini_api_key") || "";
        } catch {}
        this.loadDecks();
    }

    saveKey() {
        try {
            localStorage.setItem("gemini_api_key", this.apiKey);
        } catch {}
    }

    async loadDecks() {
        let roots: any[];
        try {
            roots = await firstValueFrom(
                this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`),
            );
        } catch (e: any) {
            this.error = "Could not load decks: " + String(e?.message || e);
            return;
        }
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

    async loadCards() {
        if (!this.deckId) return;
        this.busy = true;
        this.error = "";
        this.proposals = [];
        this.ran = false;
        this.loaded = false;
        this.skipNote = "";
        this.samples = "";
        this.cards = [];
        try {
            const res = await fetch(`${ENV.BASE_URL}/cards/${this.deckId}`, {
                headers: { Authorization: `${this.auth.getToken()}` },
            });
            if (!res.ok) throw new Error(`load failed (${res.status})`);
            const rows: any[] = await res.json();
            this.cards = [];
            this.skipped = 0;
            for (const r of rows) {
                let data = r.data;
                // data may be stored as a JSON string, sometimes stringified twice
                for (let n = 0; n < 3 && typeof data === "string"; n++) {
                    try { data = JSON.parse(data); } catch { data = null; }
                }
                const q = data?.front?.text;
                const a = data?.back?.text;
                if (String(r.type).toUpperCase() === "BASIC" && typeof q === "string" && typeof a === "string") {
                    this.cards.push({ id: r.id, type: r.type, q, a, data });
                } else {
                    this.skipped++;
                    if (!this.skipNote)
                        this.skipNote = `Example of a skipped card (#${r.id}): type=${r.type}, data keys=${data && typeof data === "object" ? Object.keys(data).join(", ") : typeof data}`;
                }
            }
            this.samples = this.collectSamples(rows);
            this.loaded = true;
        } catch (e: any) {
            this.error = "Could not load cards: " + String(e?.message || e);
        } finally {
            this.busy = false;
        }
    }

    // Picks example cards (one per type, plus ones that look coloured) so the real data format can be seen.
    private collectSamples(rows: any[]): string {
        const out: any[] = [];
        const seenTypes = new Set<string>();
        let colored = 0;
        for (const r of rows) {
            let data = r.data;
            for (let n = 0; n < 3 && typeof data === "string"; n++) {
                try { data = JSON.parse(data); } catch { break; }
            }
            const looksColored = /colou?r|background|bg|style|#[0-9a-f]{3,8}\b|rgb/i.test(JSON.stringify(data));
            const newType = !seenTypes.has(r.type);
            if (newType || (looksColored && colored < 2)) {
                seenTypes.add(r.type);
                if (looksColored && !newType) colored++;
                out.push({ id: r.id, type: r.type, data });
            }
            if (out.length >= 6) break;
        }
        return JSON.stringify(out, null, 1);
    }

    async copySamples() {
        try { await navigator.clipboard.writeText(this.samples); } catch {}
    }

    pendingCount() {
        return this.proposals.filter((p) => p.status === "pending" || p.status === "error").length;
    }

    private buildPrompt(batch: { id: number; q: string; a: string }[]) {
        return `
You are editing existing flashcards for a medical-education app.
Task from the user: ${this.instruction}

Rules:
- Keep each card in its original language. Never change the medical meaning.
- Only return cards you actually changed. If a card is already fine, leave it out.
- Return ONLY a JSON array, no markdown, in this shape: [{"id": 1, "question": "...", "answer": "..."}]
- "id" must be copied exactly from the input.

Cards:
${JSON.stringify(batch.map((c) => ({ id: c.id, question: c.q, answer: c.a })))}
`.trim();
    }

    async run() {
        this.busy = true;
        this.error = "";
        this.ran = false;
        this.proposals = [];
        try {
            for (let i = 0; i < this.cards.length; i += this.BATCH) {
                const batch = this.cards.slice(i, i + this.BATCH);
                this.progress = `Working… ${Math.min(i + this.BATCH, this.cards.length)}/${this.cards.length}`;
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.GEMINI_MODEL}:generateContent?key=${this.apiKey}`;
                const res = await fetch(url, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: this.buildPrompt(batch) }] }],
                        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
                    }),
                });
                const json = await res.json();
                if (!res.ok) throw new Error(json?.error?.message || `Gemini error ${res.status}`);
                const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]";
                const out: { id: number; question: string; answer: string }[] = JSON.parse(
                    raw.replace(/```json|```/g, "").trim(),
                );
                for (const o of out) {
                    const card = batch.find((c) => c.id === o.id); // ignore ids the AI invented
                    if (!card || typeof o.question !== "string" || typeof o.answer !== "string") continue;
                    if (o.question.trim() === card.q.trim() && o.answer.trim() === card.a.trim()) continue;
                    this.proposals.push({
                        id: card.id,
                        type: card.type,
                        oldQ: card.q,
                        oldA: card.a,
                        newQ: o.question,
                        newA: o.answer,
                        rawData: card.data,
                        status: "pending",
                        msg: "",
                    });
                }
            }
            this.ran = true;
        } catch (e: any) {
            this.error = "AI edit failed: " + String(e?.message || e);
        } finally {
            this.busy = false;
            this.progress = "";
        }
    }

    async approveOne(p: Proposal) {
        if (!this.deckId) return;
        p.status = "saving";
        p.msg = "";
        try {
            // keep everything else on the card (size, align, images...) and only swap the text
            const data = JSON.parse(JSON.stringify(p.rawData));
            data.front.text = p.newQ;
            data.back.text = p.newA;
            const res = await fetch(`${ENV.BASE_URL}/cards/${this.deckId}/${p.id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `${this.auth.getToken()}`,
                },
                body: JSON.stringify({ type: p.type, data }),
            });
            if (!res.ok) throw new Error(`save failed (${res.status})`);
            p.status = "saved";
        } catch (e: any) {
            p.status = "error";
            p.msg = String(e?.message || e);
        }
    }

    async approveAll() {
        this.saving = true;
        for (const p of this.proposals) {
            if (p.status === "pending" || p.status === "error") await this.approveOne(p);
        }
        this.proposals = this.proposals.filter((p) => p.status !== "saved");
        this.saving = false;
    }
}
