import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { Router, NavigationEnd } from "@angular/router";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";
import { geminiFetch } from "../../utils/gemini-json";
import { CardEditorComponent } from "../../components/card-editor/card-editor.component";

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
    imports: [CommonModule, FormsModule, CardEditorComponent],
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
        }
        @if (cards.length) {
            <div class="prog">
                <progress [value]="doneCount()" [max]="cards.length"></progress>
                <div class="info">
                    <b>{{ doneCount() }}</b> done ({{ savedCount() }} saved, {{ keptCount() }} kept as-is)
                    · <b>{{ cards.length - doneCount() }}</b> left of {{ cards.length }} cards in this deck
                    @if (proposals.length) { · {{ pendingCount() }} waiting for your approval }
                </div>
                <div class="row">
                    <label class="chk"><input type="checkbox" [(ngModel)]="skipDone" /> Skip cards already done</label>
                    <button (click)="resetProgress()">Reset progress</button>
                </div>
                @if (cards.length - doneCount() === 0) { <p class="info ok">All cards in this deck are done ✓</p> }
            </div>
            <label class="wide">What should the AI do?
                <textarea [(ngModel)]="instruction" rows="3" dir="auto"></textarea>
            </label>
            <div class="actions">
                <label class="chk"><input type="checkbox" [(ngModel)]="colorize" /> Apply colouring</label>
                @if (colorize) {
                    <label class="chk">Answer colour <input type="color" [(ngModel)]="mainColor" /></label>
                    <label class="chk">Highlight colour <input type="color" [(ngModel)]="hiColor" /></label>
                }
            </div>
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
                                <div class="box" dir="auto"><b>Front:</b> <span [innerHTML]="html(p.oldQ)"></span></div>
                                <div class="box" dir="auto"><b>Back:</b> <span [innerHTML]="html(p.oldA)"></span></div>
                            </div>
                            <div class="col new">
                                <div class="small">New: edit it, format it, or ask the AI to revise it</div>
                                <app-card-editor
                                    [(question)]="p.newQ"
                                    [(answer)]="p.newA"
                                    [apiKey]="apiKey"
                                    [model]="modelName"
                                    [mainColor]="mainColor"
                                    [hiColor]="hiColor"
                                    [disabled]="p.status === 'saving' || p.status === 'saved'"
                                ></app-card-editor>
                            </div>
                        </div>
                        <div class="row">
                            <button (click)="approveOne(p)" [disabled]="p.status === 'saving' || p.status === 'saved'">
                                {{ p.status === "saved" ? "✓ Saved" : "Approve" }}
                            </button>
                            <button (click)="reject(i)" [disabled]="p.status === 'saving'">Reject</button>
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
            .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); gap: 10px; }
            .col { display: flex; flex-direction: column; gap: 4px; }
            .box { font-size: 13px; padding: 6px; border-radius: 4px; white-space: pre-wrap; }
            .old .box { background: #fef2f2; } .new textarea { width: 100%; font-size: 13px; background: #f0fdf4; }
            .small { font-size: 11px; color: var(--mk-text-soft); } .ok { color: #15803d; font-weight: 700; }
            .row { display: flex; gap: 6px; align-items: center; }
            .chk { flex-direction: row !important; align-items: center; gap: 6px !important; font-size: 13px; }
            .prev { background: #f8fafc; border: 1px solid #e2e8f0; }
            .prog { display: flex; flex-direction: column; gap: 4px; max-width: 700px; margin: 6px 0 10px; }
            .prog progress { width: 100%; height: 10px; }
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
    colorize = true;
    mainColor = "#009688";
    hiColor = "#673ab7";
    instruction =
        "Fix spelling and grammar, make each question clear and atomic (one fact per card), and make the answer short and consistent in style. Do not change the meaning or the language of a card.";
    busy = false;
    saving = false;
    ran = false;
    progress = "";
    error = "";
    proposals: Proposal[] = [];

    private readonly GEMINI_MODEL = "gemini-3.5-flash"; // 2.5-flash shuts down 16 Oct 2026
    get modelName() {
        return this.GEMINI_MODEL;
    }
    private readonly BATCH = 10;
    failedCards = 0;
    savedIds = new Set<number>(); // cards whose edit was approved and saved
    keptIds = new Set<number>(); // cards reviewed and left as they are (AI found nothing, or you rejected the change)
    skipDone = true;

    constructor(
        private http: HttpClient,
        private auth: AuthService,
        private sanitizer: DomSanitizer,
        private router: Router,
    ) {
        try {
            this.apiKey = localStorage.getItem("gemini_api_key") || "";
        } catch {}
        this.loadDecks();
        // The page stays alive while you're elsewhere, so refresh the deck list when you come back.
        this.router.events.subscribe((ev) => {
            if (ev instanceof NavigationEnd && ev.urlAfterRedirects.split("?")[0] === "/ai-cards-edit") {
                this.loadDecks().catch(() => {});
            }
        });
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
                if (["BASIC", "CLOZE"].includes(String(r.type).toUpperCase()) && typeof q === "string" && typeof a === "string") {
                    this.cards.push({ id: r.id, type: r.type, q, a, data });
                } else {
                    this.skipped++;
                    if (!this.skipNote)
                        this.skipNote = `Example of a skipped card (#${r.id}): type=${r.type}, data keys=${data && typeof data === "object" ? Object.keys(data).join(", ") : typeof data}`;
                }
            }
            this.loadProgress();
            this.loaded = true;
        } catch (e: any) {
            this.error = "Could not load cards: " + String(e?.message || e);
        } finally {
            this.busy = false;
        }
    }

    // ---- progress per deck, remembered in this browser ----
    private progressKey() {
        return `ai_edit_progress_${this.deckId}`;
    }
    private loadProgress() {
        this.savedIds = new Set();
        this.keptIds = new Set();
        try {
            const raw = JSON.parse(localStorage.getItem(this.progressKey()) || "null");
            if (raw) {
                this.savedIds = new Set<number>(raw.saved ?? []);
                this.keptIds = new Set<number>(raw.kept ?? []);
            }
        } catch {}
    }
    private persistProgress() {
        try {
            localStorage.setItem(
                this.progressKey(),
                JSON.stringify({ saved: [...this.savedIds], kept: [...this.keptIds] }),
            );
        } catch {}
    }
    isDone(id: number) {
        return this.savedIds.has(id) || this.keptIds.has(id);
    }
    doneCount() {
        return this.cards.filter((c) => this.isDone(c.id)).length;
    }
    savedCount() {
        return this.cards.filter((c) => this.savedIds.has(c.id)).length;
    }
    keptCount() {
        return this.cards.filter((c) => !this.savedIds.has(c.id) && this.keptIds.has(c.id)).length;
    }
    resetProgress() {
        if (!confirm("Forget which cards are done in this deck?")) return;
        this.savedIds = new Set();
        this.keptIds = new Set();
        this.persistProgress();
    }
    reject(i: number) {
        const p = this.proposals[i];
        if (p) {
            this.keptIds.add(p.id);
            this.persistProgress();
        }
        this.proposals.splice(i, 1);
    }

    pendingCount() {
        return this.proposals.filter((p) => p.status === "pending" || p.status === "error").length;
    }

    // ---- safe HTML (cards store simple HTML such as <b> and <span style="color:#...">) ----
    private readonly ALLOWED_TAGS = new Set(["B", "I", "U", "STRONG", "EM", "BR", "SPAN", "DIV", "P", "SUB", "SUP", "UL", "OL", "LI"]);
    private readonly DROP_TAGS = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "LINK", "META"]);
    private htmlCache = new Map<string, SafeHtml>();

    /** Keeps only simple formatting tags and colour styles; removes everything else. */
    cleanHtml(raw: string): string {
        const doc = new DOMParser().parseFromString(`<body>${raw ?? ""}</body>`, "text/html");
        const walk = (node: Element) => {
            for (const child of Array.from(node.childNodes)) {
                if (child.nodeType === 3) continue;
                if (child.nodeType !== 1) { child.remove(); continue; }
                const el = child as Element;
                if (this.DROP_TAGS.has(el.tagName)) { el.remove(); continue; }
                if (!this.ALLOWED_TAGS.has(el.tagName)) {
                    walk(el);
                    el.replaceWith(...Array.from(el.childNodes));
                    continue;
                }
                const style = el.getAttribute("style") ?? "";
                for (const at of Array.from(el.attributes)) el.removeAttribute(at.name);
                const safe = style
                    .split(";")
                    .map((x) => x.trim())
                    .filter((x) => /^(color|background-color)\s*:\s*(#[0-9a-f]{3,8}|rgba?\([\d\s,.%]+\)|[a-z]+)$/i.test(x));
                if (safe.length) el.setAttribute("style", safe.join("; ") + ";");
                walk(el);
            }
        };
        walk(doc.body);
        return doc.body.innerHTML;
    }

    html(raw: string): SafeHtml {
        let v = this.htmlCache.get(raw);
        if (!v) {
            v = this.sanitizer.bypassSecurityTrustHtml(this.cleanHtml(raw));
            if (this.htmlCache.size > 2000) this.htmlCache.clear();
            this.htmlCache.set(raw, v);
        }
        return v;
    }

    private buildPrompt(batch: { id: number; q: string; a: string }[]) {
        const style = this.colorize
            ? `Formatting (the text of each card is simple HTML, keep it valid): use ONLY the tags <b>, <i>, <u>, <br> and <span style="color: #rrggbb;">.
- The question (front) stays wrapped in <b>...</b> with no colour.
- The answer (back) is wrapped as <span style="color: ${this.mainColor};"><b>...</b></span>.
- Inside the answer, wrap only the 1-3 most important key terms (not the whole answer) in <span style="color: ${this.hiColor};">...</span>.
- Keep any other existing colours the card already uses.`
            : `Formatting: the text of each card is simple HTML. Keep every existing HTML tag and colour exactly as it is; only change the wording, and keep the result valid HTML.`;
        return `
You are editing existing flashcards for a medical-education app.
Task from the user: ${this.instruction}

Rules:
- Keep each card in its original language. Never change the medical meaning.
- If the text contains cloze markers like {{c1::...}}, keep every marker exactly as it is.
- ${style}
- Only return cards you actually changed. If a card is already fine, leave it out.
- Return ONLY a JSON array, no markdown, in this shape: [{"id": 1, "question": "...", "answer": "..."}]
- "question" and "answer" are the full HTML text of the front and the back.
- "id" must be copied exactly from the input.

Cards:
${JSON.stringify(batch.map((c) => ({ id: c.id, question: c.q, answer: c.a })))}
`.trim();
    }

    /** Sends one batch to Gemini. If the answer is cut off or unreadable, retries with smaller batches. */
    private async processBatch(batch: { id: number; type: string; q: string; a: string; data: any }[]): Promise<number[]> {
        const res = await geminiFetch(this.apiKey, this.GEMINI_MODEL, {
                contents: [{ parts: [{ text: this.buildPrompt(batch) }] }],
                generationConfig: {
                    temperature: 0.2,
                    maxOutputTokens: 8192,
                    responseMimeType: "application/json",
                    responseSchema: {
                        type: "ARRAY",
                        items: {
                            type: "OBJECT",
                            properties: {
                                id: { type: "INTEGER" },
                                question: { type: "STRING" },
                                answer: { type: "STRING" },
                            },
                            required: ["id", "question", "answer"],
                        },
                    },
                },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message || `Gemini error ${res.status}`);

        const cand = json?.candidates?.[0];
        const raw: string = (cand?.content?.parts ?? []).map((x: any) => x?.text ?? "").join("");
        let out: { id: number; question: string; answer: string }[] | null = null;
        if (cand?.finishReason !== "MAX_TOKENS") {
            try {
                const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim() || "[]");
                if (Array.isArray(parsed)) out = parsed;
            } catch {}
        }

        if (!out) {
            // cut off or malformed: split the batch and try again; give up on a single bad card
            if (batch.length > 1) {
                const mid = Math.ceil(batch.length / 2);
                const first = await this.processBatch(batch.slice(0, mid));
                const second = await this.processBatch(batch.slice(mid));
                return [...first, ...second];
            }
            this.failedCards++;
            return [];
        }

        for (const o of out) {
            const card = batch.find((c) => c.id === o?.id); // ignore ids the AI invented
            if (!card || typeof o.question !== "string" || typeof o.answer !== "string") continue;
            if (o.question.trim() === card.q.trim() && o.answer.trim() === card.a.trim()) continue;
            const markers = (t: string) => (t.match(/\{\{c\d+::/g) || []).length;
            if (markers(card.q + card.a) !== markers(o.question + o.answer)) continue; // never allow broken cloze markers
            this.proposals.push({
                id: card.id,
                type: card.type,
                oldQ: card.q,
                oldA: card.a,
                newQ: this.cleanHtml(o.question),
                newA: this.cleanHtml(o.answer),
                rawData: card.data,
                status: "pending",
                msg: "",
            });
        }
        return batch.map((c) => c.id); // these cards were reviewed by the AI
    }

    async run() {
        this.busy = true;
        this.error = "";
        this.ran = false;
        this.proposals = [];
        this.failedCards = 0;
        try {
            const todo = this.skipDone ? this.cards.filter((c) => !this.isDone(c.id)) : this.cards;
            for (let i = 0; i < todo.length; i += this.BATCH) {
                const batch = todo.slice(i, i + this.BATCH);
                this.progress = `Working… ${Math.min(i + this.BATCH, todo.length)}/${todo.length}`;
                const reviewed = await this.processBatch(batch);
                // reviewed and the AI had nothing to change -> counts as done
                for (const id of reviewed)
                    if (!this.proposals.some((p) => p.id === id)) this.keptIds.add(id);
                this.persistProgress();
            }
            this.ran = true;
            if (this.failedCards)
                this.error = `${this.failedCards} card(s) were skipped because the AI returned an unreadable answer for them. Run again to retry them.`;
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
            this.savedIds.add(p.id);
            this.keptIds.delete(p.id);
            this.persistProgress();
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
