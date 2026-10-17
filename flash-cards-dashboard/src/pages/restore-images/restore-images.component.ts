import { Component, ElementRef, HostListener } from "@angular/core";
import { Router, NavigationEnd } from "@angular/router";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";
import { geminiJson } from "../../utils/gemini-json";

interface Cand {
    thumb: string;
    title: string;
    src: string;
    lic: string;
}
interface Row {
    id: number;
    deck: string;
    side: "front" | "back";
    fields: { path: string; raw: string; value: string }[];
    query: string;
    en: string;
    cands: Cand[];
    sel: number;
    skip: boolean;
    status: "searching" | "ready" | "none" | "working" | "done" | "error";
    msg: string;
    customUrl: string;
    bg: boolean;
    customBlob: Blob | null;
    idea: string; // main idea of the card, written by the AI
    terms: string[]; // English search terms chosen by the AI (searched first)
    local: string; // same subject in the card's own language (fallback search only)
    rec: number; // index of the picture the AI recommends (-1 = none)
    why: string; // short reason from the AI
    locked: boolean; // true = the picture is fixed: AI / re-search / field change never touch it
    pickUrl: string; // the exact picture URL frozen when you pressed Approve
    ver: number; // goes up whenever the candidate list is replaced (stops stale AI answers)
}

// Background-removal library, loaded from a CDN only when needed (no npm
// install). Tries the newer build first, then an older one known to work.
const BG_VERSION = "1.5.8";
const BG_URLS = [
    `https://cdn.jsdelivr.net/npm/@imgly/background-removal@${BG_VERSION}/dist/index.mjs`,
    `https://esm.sh/@imgly/background-removal@${BG_VERSION}`,
];
// Where the ~40MB model itself is downloaded from. staticimgly.com is the
// library's own default and is tried first; the jsdelivr copy is a fallback
// for networks that can't reach staticimgly.com.
const BG_PUBLIC_PATHS = [
    undefined,
    `https://cdn.jsdelivr.net/npm/@imgly/background-removal-data@${BG_VERSION}/dist/`,
];

@Component({
    selector: "app-restore-images",
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <div class="panel">
            <div class="panel-title">1 · Which cards?</div>
            <div class="bar">
                <label>Deck
                    <select [(ngModel)]="deckId" style="min-width:220px" dir="rtl">
                        <option [ngValue]="null">All decks</option>
                        @for (d of deckOptions; track d.id) {
                            <option [ngValue]="d.id">{{ d.label }}</option>
                        }
                    </select>
                </label>
                <label>Cards
                    <select [(ngModel)]="mode">
                        <option value="broken">Lost old picture</option>
                        <option value="missing">No picture at all</option>
                    </select>
                </label>
                @if (mode === "missing") {
                    <label>Picture side
                        <select [(ngModel)]="defaultSide">
                            <option value="back">back</option>
                            <option value="front">front</option>
                        </select>
                    </label>
                }
                <label>Per page
                    <input type="number" [(ngModel)]="limit" min="1" max="100" style="width:64px" />
                </label>
                <button class="primary" (click)="load(false)" [disabled]="busy">Load cards</button>
                <button (click)="clearLost()" [disabled]="busy" style="color:#b42318">Remove lost pictures</button>
                @if (busy) { <span class="spin"></span><span class="small">Working…</span> }
            </div>
        </div>

        <div class="panel">
            <div class="panel-title">2 · Picture search</div>
            <div class="bar">
                <label>Extra search words
                    <input [(ngModel)]="hint" dir="rtl" placeholder="وراثة" style="width:120px" />
                </label>
                <label>Gemini API key
                    <input [(ngModel)]="apiKey" (ngModelChange)="saveAi()" type="password" style="width:170px" />
                </label>
                <label class="chk"><input type="checkbox" [(ngModel)]="useAi" (ngModelChange)="saveAi()" /> AI reads each card, searches in English and recommends a picture</label>
                <label class="chk"><input type="checkbox" [(ngModel)]="removeBg" (ngModelChange)="setAllBg()" /> Remove background (all cards)</label>
            </div>
        </div>

        @if (aiMsg) { <p class="warn">{{ aiMsg }}</p> }
        @if (total !== null) {
            <p class="info">
                {{ total }} cards still need a picture. Showing {{ rows.length }}.
                Click a small picture to choose it (it locks 🔒). Green border = locked, grey = skipped.
            </p>
            <div class="prog">
                <progress [value]="savedIds.size" [max]="savedIds.size + total"></progress>
                <div class="info">
                    <b>{{ savedIds.size }}</b> done · <b>{{ total }}</b> left · {{ savedIds.size + total }} in total
                    ({{ deckId === null ? "all decks" : "this deck" }}, {{ mode === "broken" ? "lost old picture" : "no picture at all" }})
                </div>
                <div class="row">
                    <button (click)="resetProgress()">Reset counter</button>
                    <span class="small">Cards you skip stay in "left".</span>
                </div>
                @if (total === 0) { <p class="info ok">Nothing left here ✓</p> }
            </div>
        }
        @if (paths.length) {
            <div class="bar">
                <label>Search using this card field
                    <select [(ngModel)]="field" (ngModelChange)="onField()">
                        <option value="">Auto (shortest text)</option>
                        @for (p of paths; track p.path) {
                            <option [value]="p.path">{{ p.path }} - {{ p.sample }}</option>
                        }
                    </select>
                </label>
            </div>
            <details>
                <summary class="small">Raw data of the first card (send me this if fields look wrong)</summary>
                <pre dir="ltr" class="small">{{ firstRaw }}</pre>
            </details>
        }
        @if (busy) {
            <div class="progress">
                <span class="spin"></span>
                Saving card {{ doneCount + 1 }} of {{ todoCount }}
                ({{ todoCount ? ((doneCount / todoCount) * 100 | number: "1.0-0") : 0 }}%)
                — first one is slow (downloading the cutout tool), please keep this tab open.
            </div>
        }
        <div class="grid">
            @for (r of rows; track r.id) {
                <div class="card" (mouseenter)="activeId = r.id" (click)="activeId = r.id" [class.skip]="r.skip" [class.locked]="r.locked" [class.done]="r.status === 'done'" [class.err]="r.status === 'error'">
                    <div class="head">
                        <span class="small">#{{ r.id }} · {{ r.deck }} · {{ r.side }}</span>
                        <span class="chip" [class.ok]="r.status === 'done'" [class.bad]="r.status === 'error'">{{ r.status === "done" ? "✓ Saved" : r.status }}</span>
                    </div>
                    <div class="flds" dir="auto">
                        @for (f of r.fields; track f.path) {
                            <div [class.used]="f.path === field"><b>{{ f.path }}:</b> {{ f.value }}</div>
                        }
                    </div>
                    @if (r.idea) { <div class="idea" dir="auto">💡 {{ r.idea }}</div> }
                    <div class="main" tabindex="0" (paste)="onPaste($event, r)" (dragover)="$event.preventDefault()" (drop)="onDrop($event, r)">
                        @if (r.status === "working") {
                            <span class="spin"></span>
                        } @else if (r.customUrl) {
                            <img [src]="r.customUrl" title="Your picture" />
                        } @else if (r.cands.length) {
                            <img [src]="r.cands[r.sel].thumb" [title]="r.cands[r.sel].title + ' (' + r.cands[r.sel].lic + ')'" />
                        } @else {
                            <span class="small">{{ r.status === "searching" ? "Searching..." : "No picture found" }}</span>
                        }
                    </div>
                    <div class="cap" dir="auto">
                        @if (r.locked) { <span title="Locked">🔒</span> }
                        @if (r.customUrl) {
                            <span class="t">Your own picture</span>
                        } @else if (r.cands.length) {
                            @if (r.sel === r.rec) { <b class="star">★ AI pick</b> }
                            <span class="t" [title]="r.cands[r.sel].title">{{ r.cands[r.sel].title }}</span>
                        }
                    </div>
                    @if (r.why) { <div class="small why" dir="auto">{{ r.why }}</div> }
                    @if (r.cands.length) {
                        <div class="thumbs">
                            @for (c of r.cands; track c.thumb; let i = $index) {
                                <img [src]="c.thumb" [class.on]="i === r.sel" [class.rec]="i === r.rec" [title]="(i === r.rec ? '★ AI pick: ' : '') + c.title" (click)="r.sel = i; r.locked = true; r.skip = false; r.customUrl = ''; r.customBlob = null; r.status = 'ready'" />
                            }
                        </div>
                    }
                    <div class="row">
                        <input [(ngModel)]="r.query" dir="auto" placeholder="Search words" (keyup.enter)="search(r, false)" />
                        <button (click)="search(r, false)" [disabled]="busy">Search</button>
                    </div>
                    <div class="btns">
                        <button (click)="search(r, true)" [disabled]="busy">More pictures</button>
                        <a class="btn" [href]="googleUrl(r)" target="_blank" rel="noopener">Google Images ↗</a>
                        <button (click)="r.skip = !r.skip">{{ r.skip ? "Include" : "Skip" }}</button>
                        <button [class.on]="r.locked" (click)="r.locked = !r.locked" [disabled]="busy" title="A locked picture is never changed by the AI, a new search or the field dropdown">{{ r.locked ? "🔓 Unlock" : "🔒 Lock" }}</button>
                    </div>
                    <details class="own">
                        <summary>Use my own picture</summary>
                        <div class="small">Point at this card and press Ctrl+V, drop an image on the picture, or choose a file:</div>
                        <input type="file" accept="image/*" class="small" (change)="onFile($event, r)" />
                    </details>
                    <label class="small bgchk"><input type="checkbox" [(ngModel)]="r.bg" /> Remove background</label>
                    @if (r.msg) { <div class="small">{{ r.msg }}</div> }
                </div>
            }
        </div>

        @if (bgErrors.length) {
            <p class="warn">Background removal problem: {{ bgErrors.join(" || ") }}</p>
        }
        @if (summary) {
            <p class="info"><b>{{ summary }}</b></p>
        }
        @if (rows.length) {
            <div class="actions"><ng-container *ngTemplateOutlet="actionsTpl" /></div>
        }
        <ng-template #actionsTpl>
            <button class="primary" (click)="approve()" [disabled]="busy">Approve page ({{ readyCount() }})</button>
            <button (click)="load(true)" [disabled]="busy">Next page</button>
            @if (busy) {
                <span>Saving {{ doneCount }} / {{ todoCount }} - keep this tab open</span>
            }
        </ng-template>
    `,
    styles: [
        `
            .panel { border: 1px solid #e2e6ea; border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; background: #fafbfc; }
            .panel-title { font-size: 12px; font-weight: 700; color: #475467; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 8px; }
            .bar { display: flex; gap: 10px 16px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 4px; }
            .bar label { display: flex; flex-direction: column; font-size: 12px; gap: 3px; color: #344054; }
            .bar .chk { flex-direction: row; align-items: center; gap: 6px; align-self: center; }
            .bar input, .bar select { padding: 5px 6px; }
            .info { font-size: 13px; } .warn { color: #b26a00; font-size: 13px; }
            .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; margin-top: 8px; }
            .card { border: 2px solid #e2e6ea; border-radius: 12px; padding: 10px; display: flex; flex-direction: column; gap: 8px; background: #fff; box-shadow: 0 1px 2px rgba(16, 24, 40, 0.06); min-width: 0; }
            .card.locked { border-color: #43a047; }
            .card.skip { border-color: #cfd4da; opacity: 0.6; }
            .card.done { border-color: #1565c0; } .card.err { border-color: #c62828; }
            .head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
            .chip { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #eef1f4; color: #475467; white-space: nowrap; }
            .chip.ok { background: #e6f4ea; color: #1e7a34; } .chip.bad { background: #fdeaea; color: #b42318; }
            .ok { color: #2e7d32; font-weight: 700; }
            .prog { display: flex; flex-direction: column; gap: 4px; max-width: 700px; margin: 6px 0 10px; }
            .prog progress { width: 100%; height: 10px; }
            .flds { font-size: 13px; background: #f7f8fa; border-radius: 8px; padding: 6px 8px; max-height: 84px; overflow: auto; }
            .flds .used { background: #e8f5e9; font-weight: 600; }
            .small { font-size: 11px; color: #666; }
            .idea { font-size: 12px; background: #fff8e1; border-radius: 6px; padding: 4px 8px; }
            .main { height: 180px; display: flex; align-items: center; justify-content: center; border-radius: 8px; overflow: hidden;
                background: repeating-conic-gradient(#eee 0% 25%, #fff 0% 50%) 50% / 16px 16px; }
            .main img { max-width: 100%; max-height: 180px; }
            .main:focus { outline: 2px solid #1565c0; }
            .cap { display: flex; gap: 6px; align-items: center; font-size: 12px; min-width: 0; }
            .cap .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }
            .star { color: #b26a00; white-space: nowrap; }
            .why { font-style: italic; }
            .thumbs { display: flex; gap: 4px; flex-wrap: wrap; }
            .thumbs img { width: 44px; height: 44px; object-fit: cover; cursor: pointer; border: 2px solid transparent; border-radius: 6px; }
            .thumbs img.on { border-color: #43a047; }
            .thumbs img.rec { outline: 2px solid #f9a825; }
            .row { display: flex; gap: 6px; align-items: center; } .row input { flex: 1; min-width: 0; padding: 5px 6px; }
            .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
            .btns button, .btns .btn { padding: 6px 4px; font-size: 12px; text-align: center; white-space: nowrap; border: 1px solid #c9ced6; border-radius: 6px;
                background: #fff; color: #1d2939; text-decoration: none; cursor: pointer; }
            .btns button.on { background: #e6f4ea; border-color: #43a047; }
            .btns button:disabled { opacity: 0.5; cursor: default; }
            .own summary { cursor: pointer; font-size: 12px; color: #475467; margin-bottom: 4px; }
            .bgchk { display: flex; gap: 6px; align-items: center; }
            .actions { display: flex; gap: 12px; align-items: center; padding: 10px 0; position: sticky; bottom: 0; background: #fff; border-top: 1px solid #ddd; z-index: 5; margin-top: 12px; }
            .actions.top { position: sticky; top: 0; background: #fff; z-index: 5; border-bottom: 1px solid #ddd; }
            .spin { display: inline-block; width: 14px; height: 14px; border: 2px solid #ccc; border-top-color: #1565c0;
                border-radius: 50%; animation: spin 0.8s linear infinite; vertical-align: middle; }
            .main .spin { width: 24px; height: 24px; border-width: 3px; }
            @keyframes spin { to { transform: rotate(360deg); } }
            .progress { position: sticky; top: 40px; z-index: 4; background: #e3f2fd; border: 1px solid #90caf9;
                border-radius: 6px; padding: 6px 10px; font-size: 13px; display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
            button { cursor: pointer; padding: 6px 10px; } .primary { background: #43a047; color: #fff; border: 0; border-radius: 6px; padding: 7px 14px; }
        `,
    ],
})
export class RestoreImagesComponent {
    deckId: number | null = null;
    deckOptions: { id: number; label: string }[] = [];
    field = ""; // which card field to search with ("" = auto)
    paths: { path: string; sample: string }[] = [];
    firstRaw = "";
    activeId: number | null = null; // card the mouse touched last (target of Ctrl+V)
    hint = ""; // extra words added to every search, e.g. وراثة
    mode: "broken" | "missing" = "broken";
    defaultSide: "front" | "back" = "back";
    limit = 10; // start small; raise to 50 after the test
    removeBg = true;
    rows: Row[] = [];
    total: number | null = null;
    nextAfter: number | null = null;
    busy = false;
    bgErrors: string[] = [];
    summary = "";
    doneCount = 0;
    todoCount = 0;
    savedIds = new Set<number>(); // cards that got their picture saved (remembered in this browser, per deck + mode)
    // ---- AI helper: reads the card, searches the web, recommends a picture ----
    apiKey = "";
    useAi = true;
    aiMsg = "";
    private readonly GEMINI_MODEL = "gemini-3.5-flash"; // 2.5-flash shuts down 16 Oct 2026
    private bgMods: any[] = [];
    private bgIdx = 0;

    constructor(
        private http: HttpClient,
        private auth: AuthService,
        private router: Router,
        private host: ElementRef<HTMLElement>,
    ) {
        try {
            this.field = localStorage.getItem("restore_field") || "";
            this.apiKey = localStorage.getItem("gemini_api_key") || "";
            this.useAi = localStorage.getItem("restore_use_ai") !== "0";
        } catch {}
        this.loadDecks();
        // The page stays alive while you're elsewhere, so refresh the deck list when you come back
        // (the card list you are working on is left untouched).
        this.router.events.subscribe((ev) => {
            if (ev instanceof NavigationEnd && ev.urlAfterRedirects.split("?")[0] === "/restore-images") {
                this.loadDecks().catch(() => {});
            }
        });
        this.load(false); // auto-load the first page on open, no need to click "Load cards"
    }

    // Removes only the dead picture link of cards in the selected deck (cards stay).
    async clearLost() {
        const params: any = {};
        if (this.deckId != null) params.deck_id = String(this.deckId);
        const where = this.deckId === null ? "ALL decks" : "this deck (and its sub-decks)";
        const pre: any = await firstValueFrom(
            this.http.get(`${ENV.BASE_URL}/image-restore/lost`, { params }),
        );
        if (!pre.pictures) return alert("No lost pictures found in " + where + ".");
        if (!confirm(`Remove ${pre.pictures} lost pictures from ${pre.cards} cards in ${where}?\nThe cards themselves are NOT deleted.`)) return;
        const res: any = await firstValueFrom(
            this.http.delete(`${ENV.BASE_URL}/image-restore/lost`, { params }),
        );
        alert(`Done: ${res.pictures} pictures removed from ${res.cards} cards.`);
        await this.load(false);
    }

    async loadDecks() {
        const roots: any[] = await firstValueFrom(
            this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`),
        );
        const flat: { id: number; label: string }[] = [];
        const walk = (d: any, depth: number) => {
            flat.push({ id: d.id, label: "— ".repeat(depth) + d.title });
            for (const c of d.children ?? []) walk(c, depth + 1);
        };
        for (const d of roots ?? []) walk(d, 0);
        this.deckOptions = flat;
    }

    saveAi() {
        try {
            localStorage.setItem("gemini_api_key", this.apiKey);
            localStorage.setItem("restore_use_ai", this.useAi ? "1" : "0");
        } catch {}
    }

    // ---- progress per deck + mode, remembered in this browser ----
    private progressKey() {
        return `restore_progress_${this.deckId ?? "all"}_${this.mode}`;
    }
    private loadProgress() {
        this.savedIds = new Set();
        try {
            const raw = JSON.parse(localStorage.getItem(this.progressKey()) || "[]");
            if (Array.isArray(raw)) this.savedIds = new Set<number>(raw);
        } catch {}
    }
    private persistProgress() {
        try {
            localStorage.setItem(this.progressKey(), JSON.stringify([...this.savedIds]));
        } catch {}
    }
    resetProgress() {
        if (!confirm("Reset the done counter for this selection? (Pictures already saved stay saved.)")) return;
        this.savedIds = new Set();
        this.persistProgress();
    }

    readyCount() {
        return this.rows.filter((r) => !r.skip && (r.status === "ready" || r.status === "error")).length;
    }
    setAllBg() {
        for (const r of this.rows) r.bg = this.removeBg;
    }

    async load(next: boolean) {
        this.loadProgress();
        const params: any = { mode: this.mode, limit: String(this.limit) };
        if (this.deckId != null) params.deck_id = String(this.deckId);
        if (next && this.nextAfter) params.after = String(this.nextAfter);
        const res: any = await firstValueFrom(
            this.http.get(`${ENV.BASE_URL}/image-restore`, { params }),
        );
        this.total = res.total;
        this.nextAfter = res.next_after;
        this.rows = res.cards.map((c: any): Row => {
            const fields = this.leaves(c.data, "");
            return {
                id: c.id,
                deck: c.deck_title ?? "",
                side: c.side ?? this.defaultSide,
                fields,
                query: "",
                en: "",
                cands: [],
                sel: 0,
                skip: false,
                status: "searching",
                msg: "",
                customUrl: "",
                customBlob: null,
                bg: this.removeBg,
                idea: "",
                terms: [],
                local: "",
                rec: -1,
                why: "",
                locked: false,
                pickUrl: "",
                ver: 0,
            };
        });
        this.firstRaw = this.rows.length ? JSON.stringify(res.cards[0].data, null, 1).slice(0, 1500) : "";
        const seen = new Map<string, string>();
        for (const r of this.rows)
            for (const f of r.fields) if (!seen.has(f.path)) seen.set(f.path, f.value.slice(0, 30));
        this.paths = [...seen].map(([path, sample]) => ({ path, sample }));
        if (this.field && !seen.has(this.field)) this.field = "";
        for (const r of this.rows) r.query = this.queryFor(r);
        if (this.removeBg) void this.warmUp(); // download the cutout model while the search runs
        await this.runPipeline(this.rows);
    }

    // ---------- AI: understand the card -> web search -> recommend ----------
    private aiOn() {
        return this.useAi && !!this.apiKey.trim();
    }
    private cardText(r: Row) {
        return r.fields.map((f) => f.value).join(" | ").slice(0, 500);
    }

    private async runPipeline(rows: Row[]) {
        this.aiMsg = "";
        if (this.aiOn()) {
            try {
                await this.aiPlan(rows); // 1 request for the whole page
            } catch (e: any) {
                this.aiMsg = "AI could not read the cards (using the plain guess instead): " + String(e?.message || e);
            }
        }
        await this.pool(rows, 4, (r) => this.search(r, false, true));
        if (this.aiOn()) {
            try {
                await this.aiRecommend(rows); // 1 request for the whole page
            } catch (e: any) {
                this.aiMsg += " AI could not rank the pictures: " + String(e?.message || e);
            }
        }
    }

    // Step 1: the AI reads every card, finds its main idea and decides what to look for.
    private async aiPlan(rows: Row[]) {
        const cards = rows.map((r) => ({ id: r.id, card: this.cardText(r) }));
        const prompt = `
You help find a good picture for medical flashcards. The cards may be in any language (often Arabic), but the picture search happens in ENGLISH, because English Wikipedia and Wikimedia Commons have far better pictures. For each card below:
1. Read the whole card and work out its MAIN IDEA: the one thing a picture should show (an organ, structure, drug, organism, disease sign, instrument, diagram...). Ignore side details.
2. "idea": the main idea in a few ENGLISH words.
3. "en_terms": 2-3 short ENGLISH search phrases, most specific first, using the proper English medical name (e.g. "Brachial plexus anatomy", then "Brachial plexus", then "Brachial plexus diagram"). Never put the card's non-English words here.
4. "local_term": the same subject as a short phrase in the card's own language (used only as a fallback; if the card is English, repeat the English term).
Return ONLY a JSON array: [{"id": 1, "idea": "...", "en_terms": ["..."], "local_term": "..."}]

Cards:
${JSON.stringify(cards)}`.trim();
        const { data } = await geminiJson({
            apiKey: this.apiKey,
            model: this.GEMINI_MODEL,
            prompt,
            schema: {
                type: "ARRAY",
                items: {
                    type: "OBJECT",
                    properties: {
                        id: { type: "INTEGER" },
                        idea: { type: "STRING" },
                        en_terms: { type: "ARRAY", items: { type: "STRING" } },
                        local_term: { type: "STRING" },
                    },
                    required: ["id", "idea", "en_terms", "local_term"],
                },
            },
        });
        for (const o of Array.isArray(data) ? data : []) {
            const r = rows.find((x) => x.id === o?.id);
            if (!r) continue;
            r.idea = String(o.idea ?? "");
            r.terms = (Array.isArray(o.en_terms) ? o.en_terms : []).map(String).filter(Boolean).slice(0, 3);
            if (r.terms.length) {
                r.en = r.terms[0];
                r.query = r.terms[0]; // the search box shows the English search
            }
            if (o.local_term && String(o.local_term).trim()) r.local = String(o.local_term).trim();
        }
    }

    // Step 3: the AI looks at what the web search found and recommends the best match.
    // It judges by title, source and licence (it does not see the pictures), so you still confirm by eye.
    private async aiRecommend(rows: Row[]) {
        const list = rows
            .filter((r) => r.cands.length > 0 && !r.locked)
            .map((r) => ({
                id: r.id,
                idea: r.idea || r.query,
                card: this.cardText(r).slice(0, 250),
                candidates: r.cands.map((c, i) => ({ i, title: c.title, licence: c.lic })),
            }));
        if (!list.length) return;
        const vers = new Map(rows.map((r) => [r.id, r.ver]));
        const prompt = `
For each flashcard below, choose the candidate picture that best shows the card's MAIN IDEA.
The picture must show the actual thing (the right organ / drug / organism / diagram), not something that only shares a word with it. Judge from the file title.
If no candidate fits, answer pick = -1.
"reason": one short sentence in the card's language.
Return ONLY a JSON array: [{"id": 1, "pick": 0, "reason": "..."}]

${JSON.stringify(list)}`.trim();
        const { data } = await geminiJson({
            apiKey: this.apiKey,
            model: this.GEMINI_MODEL,
            prompt,
            schema: {
                type: "ARRAY",
                items: {
                    type: "OBJECT",
                    properties: { id: { type: "INTEGER" }, pick: { type: "INTEGER" }, reason: { type: "STRING" } },
                    required: ["id", "pick", "reason"],
                },
            },
        });
        for (const o of Array.isArray(data) ? data : []) {
            const r = rows.find((x) => x.id === o?.id);
            if (!r) continue;
            // the answer took a while: skip it if you locked / approved this card or searched again meanwhile
            if (r.locked || r.ver !== vers.get(r.id)) continue;
            const pick = Number(o.pick);
            if (Number.isInteger(pick) && pick >= 0 && pick < r.cands.length) {
                r.rec = pick;
                r.sel = pick;
                r.locked = true; // the AI's pick is now fixed
                r.why = String(o.reason ?? "");
            } else {
                r.rec = -1;
                r.why = "AI: none of these look right. " + String(o.reason ?? "") + " Try Google Images or your own picture.";
            }
        }
    }

    // ---------- text helpers ----------
    // every text value of the card, with its key path (e.g. "front", "back.text")
    private leaves(v: any, prefix: string, out: { path: string; raw: string; value: string }[] = []) {
        if (typeof v === "string") {
            const value = this.clean(v);
            if (value.length > 1 && !/^(https?:|#|rgb)/.test(value)) out.push({ path: prefix, raw: v, value });
        } else if (Array.isArray(v)) v.forEach((x, i) => this.leaves(x, `${prefix}[${i}]`, out));
        else if (v && typeof v === "object")
            for (const [k, x] of Object.entries(v)) this.leaves(x, prefix ? `${prefix}.${k}` : k, out);
        return out;
    }
    private queryFor(r: Row): string {
        if (this.field) {
            const f = r.fields.find((x) => x.path === this.field);
            return f ? this.guessQuery([f.raw], [f.value]) : "";
        }
        return this.guessQuery(r.fields.map((f) => f.raw), r.fields.map((f) => f.value));
    }
    @HostListener("document:paste", ["$event"])
    onDocPaste(e: ClipboardEvent) {
        // This page can stay alive in the background: ignore pastes while it is not on screen.
        if (!this.host.nativeElement.isConnected) return;
        const t = e.target as HTMLElement | null;
        if (e.defaultPrevented || t?.tagName === "INPUT" || t?.tagName === "TEXTAREA") return;
        const r = this.rows.find((x) => x.id === this.activeId);
        if (r) this.onPaste(e, r);
    }
    onFile(e: Event, r: Row) {
        const f = (e.target as HTMLInputElement).files?.[0];
        if (f) this.setCustom(r, f);
    }
    googleUrl(r: Row) {
        return "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(r.query);
    }
    onPaste(e: ClipboardEvent, r: Row) {
        const it = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith("image/"));
        const f = it?.getAsFile();
        if (f) {
            e.preventDefault();
            this.setCustom(r, f);
        }
    }
    onDrop(e: DragEvent, r: Row) {
        e.preventDefault();
        const f = Array.from(e.dataTransfer?.files || []).find((x) => x.type.startsWith("image/"));
        if (f) this.setCustom(r, f);
    }
    private setCustom(r: Row, f: Blob) {
        const fr = new FileReader();
        fr.onload = () => {
            r.customBlob = f;
            r.locked = true;
            r.customUrl = String(fr.result);
            r.status = "ready";
            r.skip = false;
            r.msg = "";
        };
        fr.readAsDataURL(f);
    }
    onField() {
        try {
            localStorage.setItem("restore_field", this.field);
        } catch {}
        for (const r of this.rows) {
            if (r.locked) continue; // locked cards keep their picture and search
            r.query = this.queryFor(r);
            r.terms = []; // you picked a field yourself: search with that text, not the AI's terms
            r.local = "";
        }
        this.pool(this.rows, 4, (r) => this.search(r, false, true));
    }
    private clean(s: string) {
        return s
            .replace(/\{\{c\d+::(.*?)(::.*?)?\}\}/g, "$1")
            .replace(/<[^>]*>/g, " ")
            .replace(/&nbsp;|&[a-z]+;/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }
    // Cloze answer if there is one, otherwise the shortest text (usually the term).
    private guessQuery(raw: string[], texts: string[]) {
        const m = raw.join(" ").match(/\{\{c\d+::(.*?)(::.*?)?\}\}/);
        if (m) return this.clean(m[1]);
        if (!texts.length) return "";
        return [...texts].sort((a, b) => a.length - b.length)[0].slice(0, 80);
    }

    // ---------- search ----------
    private async getJson(url: string): Promise<any> {
        const r = await fetch(url);
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
    }
    private fromPages(pages: any): Cand[] {
        return Object.values(pages || {})
            .sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0))
            .map((p: any) => {
                const ii = p.imageinfo?.[0];
                if (!ii || !/^image\/(jpeg|png|webp|gif|svg\+xml)/.test(ii.mime)) return null;
                return {
                    thumb: ii.thumburl || ii.url,
                    title: String(p.title || "").replace(/^File:/, ""),
                    src: ii.descriptionurl || "",
                    lic: ii.extmetadata?.LicenseShortName?.value || "",
                } as Cand;
            })
            .filter((x): x is Cand => !!x);
    }
    private readonly IMG = "&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=600&iiextmetadatafilter=LicenseShortName";

    // Arabic Wikipedia full-text search -> lead photo of each matching article,
    // plus the English article title (used for a cleaner Commons search).
    private async wiki(q: string): Promise<{ cands: Cand[]; en: string }> {
        const term = (q + " " + this.hint).trim();
        const j = await this.getJson(
            `https://ar.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=6&gsrsearch=${encodeURIComponent(term)}&prop=pageimages|langlinks&piprop=thumbnail&pithumbsize=600&lllang=en&lllimit=50`,
        );
        const pages: any[] = Object.values(j?.query?.pages || {}).sort(
            (a: any, b: any) => (a.index ?? 0) - (b.index ?? 0),
        );
        const cands: Cand[] = [];
        const enTitles: string[] = [];
        for (const p of pages) {
            const l = p.langlinks?.[0];
            const en = l ? l["*"] || l.title : "";
            if (en) enTitles.push(en);
            if (p.thumbnail?.source)
                cands.push({
                    thumb: p.thumbnail.source,
                    title: p.title,
                    src: "https://ar.wikipedia.org/wiki/" + encodeURIComponent(p.title),
                    lic: "Wikipedia",
                });
        }
        if (enTitles.length) {
            try {
                const e = await this.getJson(
                    `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=600&titles=${encodeURIComponent(enTitles.slice(0, 4).join("|"))}`,
                );
                for (const p of Object.values(e?.query?.pages || {}) as any[])
                    if (p.thumbnail?.source && !cands.some((c) => c.thumb === p.thumbnail.source))
                        cands.push({
                            thumb: p.thumbnail.source,
                            title: p.title + " (en)",
                            src: "https://en.wikipedia.org/wiki/" + encodeURIComponent(p.title),
                            lic: "Wikipedia",
                        });
            } catch {}
        }
        return { cands, en: enTitles[0] || "" };
    }
    private async commonsSearch(q: string): Promise<Cand[]> {
        const j = await this.getJson(
            `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(q)}${this.IMG}`,
        );
        return this.fromPages(j?.query?.pages);
    }
    private async openverse(q: string): Promise<Cand[]> {
        const j = await this.getJson(
            `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=8&mature=false&license_type=all-cc`,
        );
        return (j.results || []).map((r: any): Cand => ({
            thumb: r.thumbnail || r.url,
            title: r.title || "",
            src: r.foreign_landing_url || "",
            lic: String(r.license || "").toUpperCase(),
        }));
    }

    async search(r: Row, more: boolean, batch = false) {
        if (batch && r.locked) return; // automatic searches never touch a locked card
        if (!r.query.trim()) {
            r.status = "none";
            r.skip = true;
            return;
        }
        r.status = "searching";
        r.msg = "";
        let found: Cand[] = [];
        if (!more) {
            if (!batch) {
                r.locked = false; // you pressed Search yourself, so you want new results
                // you typed this search yourself: use exactly your words (English text goes to the English search)
                const latin = /[a-z]/i.test(r.query) && !/[\u0600-\u06FF]/.test(r.query);
                r.terms = latin ? [r.query.trim()] : [];
                r.local = "";
                if (!latin && this.aiOn()) {
                    // you typed Arabic: the AI turns it into English search phrases first
                    try {
                        r.terms = await this.aiToEnglish(r.query);
                    } catch {}
                    if (r.terms.length) r.en = r.terms[0];
                }
                r.rec = -1;
                r.why = "";
            }
            // 1) English first: English Wikipedia + Wikimedia Commons with the AI's English terms
            for (const t of r.terms) {
                try {
                    found = found.concat(await this.enWiki(t));
                } catch {}
                try {
                    found = found.concat(await this.commonsSearch(t));
                } catch {}
            }
            // 2) fallback: Arabic Wikipedia, only when English found little (or there are no English terms)
            if (found.length < 4 || !r.terms.length) {
                try {
                    const w = await this.wiki(r.local || r.query);
                    found = found.concat(w.cands);
                    if (!r.terms.length) r.en = w.en;
                } catch {}
            }
            if (found.length < 4 && r.en) {
                try {
                    found = found.concat(await this.commonsSearch(r.en));
                } catch {}
            }
            r.cands = [];
            r.sel = 0;
            r.ver++; // any AI answer still on its way refers to the old list: ignore it
        } else {
            try {
                found = await this.openverse(r.en || r.query);
            } catch {
                r.msg = "(Openverse limit reached, try later)";
            }
        }
        const seen = new Set(r.cands.map((c) => c.thumb));
        for (const c of found) if (!seen.has(c.thumb)) (seen.add(c.thumb), r.cands.push(c));
        r.status = r.cands.length ? "ready" : "none";
        r.skip = !r.cands.length;
        if (!batch && !more && this.aiOn() && r.cands.length) {
            try {
                await this.aiRecommend([r]);
            } catch {}
        }
    }

    private async aiToEnglish(text: string): Promise<string[]> {
        const { data } = await geminiJson({
            apiKey: this.apiKey,
            model: this.GEMINI_MODEL,
            prompt: `Turn this medical search phrase into 1-3 precise ENGLISH phrases for finding a picture of it on Wikipedia / Wikimedia Commons (standard English name first, then a picture-oriented variant such as "... diagram"). Return ONLY a JSON array of strings.\n\nPhrase: ${text}`,
            schema: { type: "ARRAY", items: { type: "STRING" } },
            maxTokens: 300,
        });
        return (Array.isArray(data) ? data : []).map(String).filter(Boolean).slice(0, 3);
    }

    // English Wikipedia full-text search -> lead photo of each matching article
    private async enWiki(term: string): Promise<Cand[]> {
        const j = await this.getJson(
            `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=4&gsrsearch=${encodeURIComponent(term)}&prop=pageimages&piprop=thumbnail&pithumbsize=600`,
        );
        return (Object.values(j?.query?.pages || {}) as any[])
            .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
            .filter((p) => p.thumbnail?.source)
            .map((p): Cand => ({
                thumb: p.thumbnail.source,
                title: p.title + " (en)",
                src: "https://en.wikipedia.org/wiki/" + encodeURIComponent(p.title),
                lic: "Wikipedia",
            }));
    }

    private async pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
        let i = 0;
        await Promise.all(
            Array.from({ length: n }, async () => {
                while (i < items.length) await fn(items[i++]);
            }),
        );
    }

    // ---------- approve: download -> remove background -> resize -> upload ----------
    async approve() {
        const todo = this.rows.filter((r) => !r.skip && (r.status === "ready" || r.status === "error"));
        // freeze exactly what you see right now: nothing can change these pictures while saving
        for (const r of todo) {
            r.locked = true;
            r.pickUrl = r.customBlob ? "" : (r.cands[r.sel]?.thumb ?? "");
        }
        this.busy = true;
        this.doneCount = 0;
        this.todoCount = todo.length;
        this.bgErrors = [];
        this.summary = "";
        // 3 cards at a time: while one card is being cut out, the others download / upload
        await this.pool(todo, 3, async (r) => {
            await this.process(r);
            this.doneCount++;
            if (r.status === "done") {
                this.savedIds.add(r.id);
                if (this.total !== null && this.total > 0) this.total--; // keep "left" live without waiting for a reload
                this.persistProgress();
            }
        });
        const ok = todo.filter((r) => r.status === "done").length;
        this.summary = `Finished: ${ok} of ${todo.length} saved. ${todo.length - ok} failed (red cards - read the message on each).`;
        this.busy = false;
        this.rows = this.rows.filter((r) => r.status !== "done"); // drop cards you're done with
        if (!this.rows.length) await this.load(false); // page is clear, pull the next batch automatically
    }

    private async process(r: Row) {
        r.status = "working";
        r.msg = "";
        try {
            let blob: Blob;
            if (r.customBlob) blob = r.customBlob;
            else {
                const url = r.pickUrl || r.cands[r.sel]?.thumb;
                if (!url) throw new Error("no picture selected");
                const res = await fetch(url);
                if (!res.ok) throw new Error("download " + res.status);
                blob = await res.blob();
            }
            let note = "original kept";
            let finished = false; // true when the picture is already final-size PNG
            if (r.bg) {
                try {
                    blob = await this.toPng(blob, 800); // shrink BEFORE the cutout: big pictures are much slower to cut
                    blob = await this.removeBackgroundQueued(blob);
                    finished = true;
                    note = "background removed";
                } catch {
                    r.status = "error";
                    r.msg = 'Background removal failed - nothing saved. Untick "Remove background (this card)" to save it as is.';
                    return;
                }
            }
            if (!finished) blob = await this.toPng(blob, 800);
            const fd = new FormData();
            fd.append("side", r.side);
            fd.append("file", blob, `card_${r.id}.png`);
            const up = await fetch(`${ENV.BASE_URL}/image-restore/${r.id}`, {
                method: "POST",
                headers: { Authorization: `${this.auth.getToken()}` },
                body: fd,
            });
            if (!up.ok) throw new Error("upload " + up.status);
            // show exactly what was saved (checkerboard = transparent)
            r.customBlob = blob;
            r.customUrl = await new Promise<string>((res) => {
                const fr = new FileReader();
                fr.onload = () => res(String(fr.result));
                fr.readAsDataURL(blob);
            });
            r.status = "done";
            r.msg = `(${note})`;
        } catch (e: any) {
            r.status = "error";
            r.msg = String(e?.message || e);
        }
    }

    // The cutout model can only work on one picture at a time, so cutouts wait in line
    // while everything else (downloads, uploads) runs in parallel.
    private bgQueue: Promise<unknown> = Promise.resolve();
    private removeBackgroundQueued(b: Blob): Promise<Blob> {
        const run = this.bgQueue.then(() => this.removeBackground(b));
        this.bgQueue = run.catch(() => {});
        return run;
    }

    // Loads the cutout tool + 40MB model in the background as soon as cards appear,
    // so the first "Save" doesn't have to wait for the download.
    private warmed = false;
    private async warmUp() {
        if (this.warmed) return;
        this.warmed = true;
        const before = this.bgErrors.length;
        try {
            const c = document.createElement("canvas");
            c.width = c.height = 64;
            const g = c.getContext("2d")!;
            g.fillStyle = "#c33";
            g.fillRect(16, 16, 32, 32);
            const tiny = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej()), "image/png"));
            await this.removeBackgroundQueued(tiny);
        } catch {
            this.warmed = false; // try again next time
        }
        this.bgErrors.length = before; // a failed warm-up shouldn't show an error before you've saved anything
    }

    private async removeBackground(b: Blob): Promise<Blob> {
        const load = new Function("u", "return import(u)") as (u: string) => Promise<any>;
        for (let i = this.bgIdx; i < BG_URLS.length; i++) {
            let mod: any;
            try {
                mod = this.bgMods[i] ??= await load(BG_URLS[i]);
            } catch (e: any) {
                this.note(`Couldn't load the cutout tool itself (source ${i + 1}/${BG_URLS.length}): ${String(e?.message || e).slice(0, 100)}`);
                continue; // try the next JS source
            }
            const fn = mod.removeBackground || mod.default;
            for (let j = 0; j < BG_PUBLIC_PATHS.length; j++) {
                try {
                    const cfg = BG_PUBLIC_PATHS[j] ? { publicPath: BG_PUBLIC_PATHS[j], model: "small" } : { model: "small" };
                    const out = await fn(b, cfg);
                    this.bgIdx = i;
                    return out;
                } catch (e: any) {
                    this.note(`Cutout tool loaded, but its ~40MB model failed to download (attempt ${j + 1}/${BG_PUBLIC_PATHS.length}): ${String(e?.message || e).slice(0, 100)}`);
                }
            }
        }
        throw new Error("Could not run background removal on this network/browser. Untick the box for this card and save the plain picture instead.");
    }
    private note(msg: string) {
        if (!this.bgErrors.includes(msg)) this.bgErrors.push(msg);
    }

    private async toPng(b: Blob, max: number): Promise<Blob> {
        const bmp = await createImageBitmap(b);
        const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas");
        c.width = Math.round(bmp.width * k);
        c.height = Math.round(bmp.height * k);
        c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
        return new Promise<Blob>((res, rej) =>
            c.toBlob((x) => (x ? res(x) : rej(new Error("png"))), "image/png"),
        );
    }
}
