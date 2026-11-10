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
import { cleanCardHtml, clozeCount } from "../../utils/card-html";
import { reviseCardWithAi } from "../../utils/ai-card-revise";
import { CardEditorComponent } from "../../components/card-editor/card-editor.component";

interface FixCard {
    id: number;
    deckId: number;
    deckPath: string;
    type: string;
    q: string;
    a: string;
    data: any;
    tokens: Set<string>;
}

interface FixItem {
    n: number;
    request: string;
    // working: AI busy | found: has a proposal | none: no card found | error
    state: "working" | "found" | "none" | "error";
    card?: FixCard;
    newQ: string;
    newA: string;
    reason: string;
    alternatives: FixCard[];
    save: "idle" | "saving" | "saved" | "error";
    msg: string;
    trying?: boolean;
}

@Component({
    selector: "app-ai-card-fix",
    standalone: true,
    imports: [CommonModule, FormsModule, CardEditorComponent],
    template: `
        <div class="bar">
            <label>Gemini API key
                <input [(ngModel)]="apiKey" (ngModelChange)="saveKey()" type="password" style="width:240px" />
            </label>
            <label>Search year / deck by name
                <input [(ngModel)]="deckSearch" placeholder="type to filter…" style="width:180px" dir="auto" />
            </label>
            <label>Year (or any deck)
                <select [(ngModel)]="scopeId" (ngModelChange)="onScopeChange()" style="min-width:240px" dir="rtl">
                    <option [ngValue]="null">Choose a year…</option>
                    @for (d of filteredDecks(); track d.id) {
                        <option [ngValue]="d.id">{{ deckSearch ? d.path : d.label }}</option>
                    }
                </select>
            </label>
            <button (click)="loadCards()" [disabled]="!scopeId || loading">
                {{ loading ? "Loading…" : cards.length ? "Reload cards" : "Load cards" }}
            </button>
        </div>

        @if (loading) { <p class="info">{{ loadMsg }} (the server may take up to a minute to wake up)</p> }
        @if (cards.length && !loading) {
            <p class="info">
                {{ cards.length }} cards loaded from {{ deckCount }} decks inside this year{{ skipped ? " (" + skipped + " skipped: not plain front/back text)" : "" }}.
            </p>
        }
        @if (error) { <p class="err-text">{{ error }}</p> }

        @if (cards.length) {
            <label class="wide">What do you want changed?
                <textarea
                    [(ngModel)]="requests"
                    rows="6"
                    dir="auto"
                    placeholder="Describe the card and the change, in your own words. For example:&#10;The card about the nerve supply of the diaphragm: the answer should say phrenic nerve C3-C5.&#10;&#10;Separate several requests with an empty line."
                ></textarea>
            </label>
            <div class="actions">
                <button class="primary" (click)="run()" [disabled]="running || !apiKey || !requests.trim()">
                    {{ running ? "Working…" : "Find the cards and suggest edits" }}
                </button>
                <span class="small">Nothing is saved until you press Approve.</span>
            </div>
        }

        @if (items.length) {
            <div class="list">
                @for (it of items; track it.n) {
                    <div class="item" [class.done]="it.save === 'saved'" [class.err]="it.state === 'error' || it.save === 'error'">
                        <div class="req"><b>Request {{ it.n }}:</b> <span dir="auto">{{ it.request }}</span></div>

                        @if (it.state === "working") {
                            <p class="info">Looking for the card…</p>
                        }
                        @if (it.state === "error") {
                            <p class="err-text">{{ it.msg }}</p>
                        }
                        @if (it.state === "none") {
                            <p class="info">{{ it.reason || "No card in this year clearly matches this request." }}</p>
                            @if (it.alternatives.length) {
                                <p class="small">Closest cards — pick the right one and the AI will apply your request to it:</p>
                                @for (alt of it.alternatives; track alt.id) {
                                    <div class="alt">
                                        <div class="box" dir="auto">
                                            <div class="small">{{ alt.deckPath }} · card #{{ alt.id }}</div>
                                            <b>Front:</b> <span [innerHTML]="html(alt.q)"></span><br />
                                            <b>Back:</b> <span [innerHTML]="html(alt.a)"></span>
                                        </div>
                                        <button (click)="tryCard(it, alt)" [disabled]="it.trying || !apiKey">
                                            {{ it.trying ? "Working…" : "Edit this card" }}
                                        </button>
                                    </div>
                                }
                            }
                        }
                        @if (it.state === "found" && it.card) {
                            <div class="small">{{ it.card.deckPath }} · card #{{ it.card.id }}</div>
                            @if (it.reason) { <div class="small">{{ it.reason }}</div> }
                            <div class="cols">
                                <div class="col old">
                                    <div class="small">Old</div>
                                    <div class="box" dir="auto"><b>Front:</b> <span [innerHTML]="html(it.card.q)"></span></div>
                                    <div class="box" dir="auto"><b>Back:</b> <span [innerHTML]="html(it.card.a)"></span></div>
                                </div>
                                <div class="col new">
                                    <div class="small">New: edit it, format it, or ask the AI to revise it</div>
                                    <app-card-editor
                                        [(question)]="it.newQ"
                                        [(answer)]="it.newA"
                                        [apiKey]="apiKey"
                                        [model]="modelName"
                                        [mainColor]="mainColor"
                                        [hiColor]="hiColor"
                                        [disabled]="it.save === 'saving' || it.save === 'saved'"
                                    ></app-card-editor>
                                </div>
                            </div>
                            <div class="row">
                                <button class="primary" (click)="approve(it)" [disabled]="it.save === 'saving' || it.save === 'saved'">
                                    {{ it.save === "saved" ? "✓ Saved" : it.save === "saving" ? "Saving…" : "Approve & save" }}
                                </button>
                                <button (click)="dismiss(it)" [disabled]="it.save === 'saving'">Dismiss</button>
                                @if (it.msg) { <span class="small" [class.ok]="it.save === 'saved'">{{ it.msg }}</span> }
                            </div>
                        }
                    </div>
                }
            </div>
        }
    `,
    styles: [
        `
            :host { display: block; padding: 8px 40px 32px; }
            .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 12px; }
            .bar label, .wide { display: flex; flex-direction: column; font-size: 12px; gap: 2px; }
            .wide textarea { width: 100%; max-width: 700px; }
            .info { font-size: 13px; } .err-text { color: #b91c1c; font-size: 13px; }
            .actions { display: flex; gap: 12px; align-items: center; padding: 8px 0; flex-wrap: wrap; }
            .list { display: flex; flex-direction: column; gap: 10px; margin-top: 8px; }
            .item { border: 1px solid var(--mk-border); border-radius: var(--mk-radius); box-shadow: var(--mk-shadow); padding: 8px; background: #fff; display: flex; flex-direction: column; gap: 6px; }
            .item.done { border-color: #15803d; } .item.err { border-color: #b91c1c; }
            .req { font-size: 13px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 6px; white-space: pre-wrap; }
            .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); gap: 10px; }
            .col { display: flex; flex-direction: column; gap: 4px; }
            .box { font-size: 13px; padding: 6px; border-radius: 4px; white-space: pre-wrap; }
            .old .box { background: #fef2f2; }
            .alt { display: flex; gap: 8px; align-items: flex-start; }
            .alt .box { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; }
            .small { font-size: 11px; color: var(--mk-text-soft); } .ok { color: #15803d; font-weight: 700; }
            .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
            button { cursor: pointer; padding: 6px 10px; }
            .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; }
            @media (max-width: 700px) {
                :host { padding: 8px 12px 32px; }
                .cols { grid-template-columns: 1fr; }
                .alt { flex-direction: column; }
            }
        `,
    ],
})
export class AiCardFixComponent {
    apiKey = "";
    deckOptions: { id: number; label: string; path: string }[] = [];
    private tree: any[] = [];
    deckSearch = "";
    scopeId: number | null = null;

    cards: FixCard[] = [];
    deckCount = 0;
    skipped = 0;
    loading = false;
    loadMsg = "";
    error = "";
    private loadedScope: number | null = null;

    requests = "";
    running = false;
    items: FixItem[] = [];
    mainColor = "#009688";
    hiColor = "#673ab7";

    private readonly GEMINI_MODEL = "gemini-3.5-flash";
    get modelName() {
        return this.GEMINI_MODEL;
    }
    private readonly CANDIDATES = 25;
    private df = new Map<string, number>();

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
        // keep-alive page: refresh the deck list when you come back
        this.router.events.subscribe((ev) => {
            if (ev instanceof NavigationEnd && ev.urlAfterRedirects.split("?")[0] === "/ai-cards-fix") {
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
            roots = await firstValueFrom(this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`));
        } catch (e: any) {
            this.error = "Could not load decks: " + String(e?.message || e);
            return;
        }
        this.tree = roots ?? [];
        const flat: { id: number; label: string; path: string }[] = [];
        const walk = (d: any, trail: string[]) => {
            if (d.by_admin === false) return; // hide decks created by regular users
            const names = [...trail, d.title];
            flat.push({ id: d.id, label: "— ".repeat(trail.length) + d.title, path: names.join(" › ") });
            for (const c of d.children ?? []) walk(c, names);
        };
        for (const d of this.tree) walk(d, []);
        this.deckOptions = flat;
    }

    filteredDecks() {
        const q = this.deckSearch.trim().toLowerCase();
        if (!q) return this.deckOptions;
        return this.deckOptions.filter((d) => d.id === this.scopeId || d.path.toLowerCase().includes(q));
    }

    onScopeChange() {
        if (this.scopeId !== this.loadedScope) {
            this.cards = [];
            this.items = [];
            this.error = "";
        }
    }

    // ---------- loading every card inside the chosen year ----------

    private findNode(nodes: any[], id: number): any {
        for (const n of nodes ?? []) {
            if (n.id === id) return n;
            const hit = this.findNode(n.children, id);
            if (hit) return hit;
        }
        return null;
    }

    async loadCards() {
        if (!this.scopeId) return;
        this.loading = true;
        this.error = "";
        this.items = [];
        this.cards = [];
        this.skipped = 0;
        try {
            await this.loadDecks(); // fresh tree, so new decks are included
            const root = this.findNode(this.tree, this.scopeId);
            if (!root) throw new Error("That deck was not found any more. Pick it again.");

            // every deck that can hold cards, at any depth under the year
            const decks: { id: number; path: string }[] = [];
            const walk = (n: any, trail: string[]) => {
                if (n.by_admin === false) return;
                const names = [...trail, n.title];
                if (n.type !== "PACKAGE_DECK") decks.push({ id: n.id, path: names.join(" › ") });
                for (const c of n.children ?? []) walk(c, names);
            };
            walk(root, []);
            this.deckCount = decks.length;

            const out: FixCard[] = [];
            let done = 0;
            const worker = async (queue: { id: number; path: string }[]) => {
                for (let d = queue.shift(); d; d = queue.shift()) {
                    this.loadMsg = `Loading cards… deck ${++done}/${decks.length}`;
                    const res = await fetch(`${ENV.BASE_URL}/cards/${d.id}`, {
                        headers: { Authorization: `${this.auth.getToken()}` },
                    });
                    if (!res.ok) continue; // a deck that can't be read is skipped
                    const rows: any[] = await res.json();
                    for (const r of rows ?? []) {
                        let data = r.data;
                        for (let k = 0; k < 3 && typeof data === "string"; k++) {
                            try { data = JSON.parse(data); } catch { data = null; }
                        }
                        const q = data?.front?.text;
                        const a = data?.back?.text;
                        if (["BASIC", "CLOZE"].includes(String(r.type).toUpperCase()) && typeof q === "string" && typeof a === "string") {
                            out.push({ id: r.id, deckId: d.id, deckPath: d.path, type: r.type, q, a, data, tokens: this.tokenize(q + " " + a) });
                        } else {
                            this.skipped++;
                        }
                    }
                }
            };
            const queue = [...decks];
            await Promise.all([worker(queue), worker(queue), worker(queue), worker(queue)]);

            this.cards = out;
            this.loadedScope = this.scopeId;
            this.df = new Map();
            for (const c of out) for (const t of c.tokens) this.df.set(t, (this.df.get(t) ?? 0) + 1);
            if (!out.length) this.error = "No editable cards were found inside this year.";
        } catch (e: any) {
            this.error = "Could not load cards: " + String(e?.message || e);
        } finally {
            this.loading = false;
        }
    }

    // ---------- finding the card ----------

    private plain(h: string): string {
        return String(h ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ");
    }

    // lower-case words; Arabic diacritics removed and alef/ya/ta-marbuta variants unified
    private tokenize(text: string): Set<string> {
        const s = this.plain(text)
            .toLowerCase()
            .replace(/[ً-ٰٟـ]/g, "")
            .replace(/[أإآٱ]/g, "ا")
            .replace(/ى/g, "ي")
            .replace(/ة/g, "ه");
        const out = new Set<string>();
        for (const w of s.split(/[^\p{L}\p{N}]+/u)) if (w.length >= 2) out.add(w);
        return out;
    }

    /** The cards that share the most (rare) words with the request. */
    private candidates(request: string): FixCard[] {
        const want = this.tokenize(request);
        const N = this.cards.length;
        const scored: { c: FixCard; s: number }[] = [];
        for (const c of this.cards) {
            let s = 0;
            for (const t of want) if (c.tokens.has(t)) s += Math.log(1 + N / (1 + (this.df.get(t) ?? 0)));
            if (s > 0) scored.push({ c, s });
        }
        scored.sort((a, b) => b.s - a.s);
        return scored.slice(0, this.CANDIDATES).map((x) => x.c);
    }

    private buildPrompt(request: string, cands: FixCard[]) {
        return `
You help an admin fix flashcards for a medical-education app. Students send correction requests.

Request (written by the admin, may be in any language):
"""${request}"""

Candidate cards (the text of each card is simple HTML):
${JSON.stringify(cands.map((c) => ({ id: c.id, deck: c.deckPath, question: c.q, answer: c.a })))}

Steps:
1. Decide which ONE candidate card the request is about. Judge by meaning, not only by shared words.
2. If no candidate clearly matches, or two or more match equally well, return found=false and explain in "reason" (one short sentence).
3. If one card matches, apply exactly the change the request asks for and nothing else.

Rules for the edited card:
- Keep the card's language. Never change anything the request does not ask about.
- Keep the existing HTML tags and colours; only change what is needed. Use ONLY <b>, <i>, <u>, <br>, <span style="color: #rrggbb;">. Keep the result valid HTML. If you add coloured text, use ${this.mainColor} for answer text and ${this.hiColor} for key terms.
- If the text contains cloze markers like {{c1::...}}, keep every marker exactly as it is.
- "question" and "answer" are the FULL HTML of the front and the back after the edit.
- "id" must be copied exactly from the candidate.
- "reason": one short sentence saying why this card was chosen (or why none was).
Return ONLY a JSON object: {"found": true, "id": 1, "question": "...", "answer": "...", "reason": "..."}
`.trim();
    }

    private async askAi(request: string, cands: FixCard[]): Promise<{ card: FixCard; q: string; a: string; reason: string } | { none: string }> {
        const res = await geminiFetch(this.apiKey, this.GEMINI_MODEL, {
            contents: [{ parts: [{ text: this.buildPrompt(request, cands) }] }],
            generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 4096,
                responseMimeType: "application/json",
                responseSchema: {
                    type: "OBJECT",
                    properties: {
                        found: { type: "BOOLEAN" },
                        id: { type: "INTEGER" },
                        question: { type: "STRING" },
                        answer: { type: "STRING" },
                        reason: { type: "STRING" },
                    },
                    required: ["found", "reason"],
                },
            },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message || `Gemini error ${res.status}`);
        const cand = json?.candidates?.[0];
        if (cand?.finishReason === "MAX_TOKENS") throw new Error("The AI answer was cut off. Try a shorter request.");
        const raw: string = (cand?.content?.parts ?? []).map((x: any) => x?.text ?? "").join("");
        let out: any;
        try {
            out = JSON.parse(raw.replace(/```json|```/g, "").trim());
        } catch {
            throw new Error("The AI returned an unreadable answer. Try again.");
        }
        if (Array.isArray(out)) out = out[0];
        const reason = typeof out?.reason === "string" ? out.reason : "";
        if (!out?.found) return { none: reason };
        const card = cands.find((c) => c.id === out.id); // ignore ids the AI invented
        if (!card || typeof out.question !== "string" || typeof out.answer !== "string")
            return { none: reason || "The AI could not point to one card." };
        if (clozeCount(card.q + card.a) !== clozeCount(out.question + out.answer))
            throw new Error("The AI changed the cloze markers ({{c1::…}}), so its change was ignored. Try again.");
        return { card, q: cleanCardHtml(out.question), a: cleanCardHtml(out.answer), reason };
    }

    // ---------- actions ----------

    async run() {
        const blocks = this.requests
            .split(/\n\s*\n/)
            .map((b) => b.trim())
            .filter(Boolean);
        if (!blocks.length) return;
        this.running = true;
        const base = this.items.length;
        const fresh: FixItem[] = blocks.map((r, i) => ({
            n: base + i + 1,
            request: r,
            state: "working",
            newQ: "",
            newA: "",
            reason: "",
            alternatives: [],
            save: "idle",
            msg: "",
        }));
        this.items = [...fresh, ...this.items];
        try {
            for (const it of fresh) {
                const cands = this.candidates(it.request);
                if (!cands.length) {
                    it.state = "none";
                    it.reason = "No card in this year shares any words with this request. Try describing the card with words from its text.";
                    continue;
                }
                try {
                    const r = await this.askAi(it.request, cands);
                    if ("none" in r) {
                        it.state = "none";
                        it.reason = r.none;
                        it.alternatives = cands.slice(0, 3);
                    } else {
                        it.state = "found";
                        it.card = r.card;
                        it.newQ = r.q;
                        it.newA = r.a;
                        it.reason = r.reason;
                        it.alternatives = cands.slice(0, 3);
                    }
                } catch (e: any) {
                    it.state = "error";
                    it.msg = String(e?.message || e);
                }
            }
            this.requests = "";
        } finally {
            this.running = false;
        }
    }

    /** The AI was unsure: apply the request to the card you picked. */
    async tryCard(it: FixItem, card: FixCard) {
        it.trying = true;
        try {
            const r = await reviseCardWithAi({
                apiKey: this.apiKey,
                model: this.GEMINI_MODEL,
                question: card.q,
                answer: card.a,
                instruction: it.request,
                mainColor: this.mainColor,
                hiColor: this.hiColor,
            });
            it.card = card;
            it.newQ = r.question;
            it.newA = r.answer;
            it.reason = "You picked this card.";
            it.state = "found";
        } catch (e: any) {
            it.reason = String(e?.message || e);
        } finally {
            it.trying = false;
        }
    }

    async approve(it: FixItem) {
        if (!it.card) return;
        it.save = "saving";
        it.msg = "";
        try {
            // keep everything else on the card (size, align, images...) and only swap the text
            const data = JSON.parse(JSON.stringify(it.card.data));
            data.front.text = it.newQ;
            data.back.text = it.newA;
            const res = await fetch(`${ENV.BASE_URL}/cards/${it.card.deckId}/${it.card.id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `${this.auth.getToken()}`,
                },
                body: JSON.stringify({ type: it.card.type, data }),
            });
            if (!res.ok) throw new Error(`save failed (${res.status})`);
            // the loaded copy now holds the new text, so later requests see it
            it.card.data = data;
            it.card.q = it.newQ;
            it.card.a = it.newA;
            it.card.tokens = this.tokenize(it.newQ + " " + it.newA);
            it.save = "saved";
            it.msg = "Saved.";
        } catch (e: any) {
            it.save = "error";
            it.msg = String(e?.message || e);
        }
    }

    dismiss(it: FixItem) {
        this.items = this.items.filter((x) => x !== it);
    }

    // ---- safe HTML ----
    private htmlCache = new Map<string, SafeHtml>();
    html(raw: string): SafeHtml {
        let v = this.htmlCache.get(raw);
        if (!v) {
            v = this.sanitizer.bypassSecurityTrustHtml(cleanCardHtml(raw));
            if (this.htmlCache.size > 2000) this.htmlCache.clear();
            this.htmlCache.set(raw, v);
        }
        return v;
    }
}
