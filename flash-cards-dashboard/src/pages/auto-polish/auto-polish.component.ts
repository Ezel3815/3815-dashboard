import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { RouterLink } from "@angular/router";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";
import { cleanCardHtml } from "../../utils/card-html";
import { geminiJson } from "../../utils/gemini-json";
import { KeyPool, PoolExhausted, PoolStopped, isClaudeKey, canSeePictures } from "../../utils/key-pool";
import { KeyPanelComponent } from "../../components/key-panel/key-panel.component";
import { JobEstimateComponent } from "../../components/job-estimate/job-estimate.component";
import { fmtEstimate } from "../../utils/duration";

interface Cand { thumb: string; title: string; src: string; lic: string }
interface PCard { id: number; deckId: number; deck: string; type: string; data: any; q: string; a: string; side: "front" | "back"; noPic: boolean }
type St = "idle" | "working" | "done" | "error";
interface Fix { c: PCard; newQ: string; newA: string; reason: string; conf: number; apply: boolean; st: St; msg: string }
interface Dup { c: PCard; keeper: PCard; reason: string; conf: number; apply: boolean; st: St; msg: string }
interface Rem { c: PCard; reason: string; conf: number; apply: boolean; st: St; msg: string }
interface Img { c: PCard; idea: string; cands: Cand[]; pick: number; reason: string; conf: number; apply: boolean; bg: boolean; st: St; msg: string; preview: string }
interface Mod { c: PCard; modelId: number; name: string; category: string; file: string; reason: string; conf: number; hadPic: boolean; apply: boolean; st: St; msg: string; bones?: number[]; boneNames?: string; keepSide?: string }
interface Node { id: number; title: string; type: string; path: string; cardDecks: { id: number; title: string }[] }

const plain = (h: string) => (h ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
const norm = (h: string) => plain(h).toLowerCase().replace(/[ً-ٰٟ]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const toks = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 1));
const jacc = (a: Set<string>, b: Set<string>) => { if (!a.size && !b.size) return 1; let i = 0; a.forEach((x) => b.has(x) && i++); return i / (a.size + b.size - i); };
const clamp = (n: any) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

const BG_VERSION = "1.5.8";
const BG_URLS = [`https://cdn.jsdelivr.net/npm/@imgly/background-removal@${BG_VERSION}/dist/index.mjs`, `https://esm.sh/@imgly/background-removal@${BG_VERSION}`];
const BG_PATHS = [undefined, `https://cdn.jsdelivr.net/npm/@imgly/background-removal-data@${BG_VERSION}/dist/`];

@Component({
    selector: "app-auto-polish",
    standalone: true,
    imports: [CommonModule, FormsModule, MatProgressSpinnerModule, RouterLink, KeyPanelComponent, JobEstimateComponent],
    template: `
        <app-key-panel [pool]="pool"></app-key-panel>

        <section class="panel">
            <div class="h"><b>2 · What to polish</b>
                <span class="small">Pick a year, subject, doctor or lecture, then press “+ Add” to build a list. Every lecture deck inside each item is checked.</span></div>
            <div class="bar">
                <label>Search
                    <input [(ngModel)]="search" placeholder="type to filter…" dir="auto" style="width:180px;max-width:100%" />
                </label>
                <label>Where
                    <select [(ngModel)]="nodeId" style="min-width:min(320px,100%);max-width:100%" dir="auto">
                        <option [ngValue]="null">Choose…</option>
                        @for (n of filtered(); track n.id) {
                            <option [ngValue]="n.id">{{ done.has(n.id) ? '✓ ' : '' }}{{ n.path }} ({{ n.cardDecks.length }} lecture decks)</option>
                        }
                    </select>
                </label>
                <button (click)="addPick()" [disabled]="running || !nodeId">+ Add to list</button>
                <button class="ghost" (click)="loadTree()" [disabled]="running">Refresh list</button>
                <label>Lecture PDF (optional, only when a single lecture deck is chosen: the AI can then check facts against it)
                    <input type="file" accept="application/pdf,image/*" (change)="onFile($event)" [disabled]="running" />
                </label>
            </div>
            @if (picks.length) {
                <div class="bar">
                    @for (id of picks; track id) { <span class="chip" dir="auto">{{ pathOf(id) }} <a (click)="removePick(id)" style="cursor:pointer">✕</a></span> }
                    <button class="ghost" (click)="picks = []" [disabled]="running">Clear list</button>
                </div>
            }
            <div class="bar colors">
                <label class="check"><input type="checkbox" [(ngModel)]="only3d" (ngModelChange)="onOnly3d()" /> <b>Only assign 3D models</b> (no review, no duplicates, no pictures)</label>
                <label class="check"><input type="checkbox" [(ngModel)]="opt3d" [disabled]="only3d" /> <b>Assign 3D models from the library</b> (the AI reads each card, you review the matches below, then Apply. A card that already has a picture gets the model instead, a card without one just gets the model.)</label>
                <label class="check"><input type="checkbox" [(ngModel)]="assumeAnatomy" [disabled]="models3dMode === 'off'" /> These are anatomy decks (don't check, always look for 3D models)</label>
                <label class="check"><input type="checkbox" [(ngModel)]="optQuality" [disabled]="only3d" /> Review card quality (fix / remove)</label>
                <label class="check"><input type="checkbox" [(ngModel)]="optDups" [disabled]="only3d" /> Find duplicates</label>
                <label class="check"><input type="checkbox" [(ngModel)]="optImages" [disabled]="only3d" /> Pictures (decide, find, judge)</label>
                <label>3D models (server jobs)
                    <select [(ngModel)]="models3dMode"><option value="anatomy">Anatomy decks only</option><option value="all">Every deck</option><option value="off">Off</option></select></label>
                <label class="check"><input type="checkbox" [(ngModel)]="replacePhotos" [disabled]="models3dMode === 'off' && !opt3d" /> also on cards that already have a picture</label>
                <label>Assign 3D models from ≥ <input type="number" min="40" max="100" [(ngModel)]="modelThreshold" [disabled]="models3dMode === 'off' && !opt3d" style="width:80px" /></label>
                <label class="check"><input type="checkbox" [(ngModel)]="modelBones" [disabled]="models3dMode === 'off'" /> Show a muscle together with the bones it attaches to (server jobs)</label>
                <label class="check"><input type="checkbox" [(ngModel)]="reboneExisting" [disabled]="models3dMode === 'off' && !opt3d" /> <b>Add bones to cards that already have a muscle model</b> (only those cards are touched, only the model file is replaced; set "Every deck" and "Only assign 3D models")</label>
                <label>Show the 3D model on
                    <select [(ngModel)]="modelSide" [disabled]="models3dMode === 'off' && !opt3d"><option value="front">Front (with the question)</option><option value="back">Back (with the answer)</option></select></label>
                <label class="check"><input type="checkbox" [(ngModel)]="optBg" /> Remove picture background</label>
                <label>Cards that get a picture
                    <select [(ngModel)]="pictureMode" [disabled]="!optImages">
                        <option value="smart">Only what the reviewer flags (few)</option>
                        <option value="generous">Generous: re-check every card without a picture</option>
                        <option value="all">All: try a picture for every card without one</option>
                    </select>
                </label>
                <label>Pre-tick results with confidence ≥
                    <input type="number" min="50" max="100" [(ngModel)]="threshold" style="width:70px" />
                </label>
            </div>
        </section>

        <section class="panel">
            <div class="h"><b>Or run it on the server</b>
                <span class="small">The server does the whole job (review, fixes, duplicates, pictures) with its own AI keys, so you can close the phone. Changes are applied automatically from the confidence below; anything less sure is left for you in the report.</span></div>
            <div class="bar">
                <label>Apply fixes / pictures from ≥ <input type="number" min="50" max="100" [(ngModel)]="threshold" style="width:80px" /></label>
                <label>Add pictures from ≥ <input type="number" min="40" max="100" [(ngModel)]="pictureThreshold" style="width:80px" /></label>
                <label>Delete only from ≥ <input type="number" min="70" max="100" [(ngModel)]="deleteThreshold" style="width:80px" /></label>
                <button class="primary" (click)="sendToServer()" [disabled]="sending || running || (!nodeId && !picks.length)">{{ sending ? "Sending…" : "Send to the server" }}</button>
                <a routerLink="/pipeline" class="small">Open Pipeline (jobs and reports)</a>
            </div>
            <app-job-estimate [request]="estimateRequest"></app-job-estimate>
            @if (serverMsg) { <div class="small" [class.bad]="serverBad">{{ serverMsg }}</div> }
        </section>

        <section class="panel run">
            <button class="primary" (click)="analyze()" [disabled]="running || (!nodeId && !picks.length) || !pool.keys.length">{{ running ? "Working…" : "Analyze" }}</button>
            @if (running) { <button (click)="pause()">Pause</button><mat-spinner diameter="22"></mat-spinner> }
            <span class="small">{{ progress }}</span>
            @if (banner) { <span class="warn">{{ banner }}</span> }
        </section>

        @if (log.length) { <details class="log"><summary>Activity log ({{ log.length }})</summary>@for (x of log; track $index) { <div>{{ x }}</div> }</details> }

        @if (fixes.length || dups.length || rems.length || imgs.length || models.length) {
            <section class="panel">
                <div class="h"><b>3 · Review the AI's decisions</b>
                    <span class="small">Nothing is changed until you press Apply. Deleting is permanent.</span></div>
                <div class="bar">
                    <button (click)="selectByThreshold()">Tick only confidence ≥ {{ threshold }}</button>
                    <button (click)="tickAll(true)">Tick all</button><button (click)="tickAll(false)">Untick all</button>
                    @if (applyTotal > 0) {
                        <div class="applybox">
                            <div class="track"><div class="fill" [class.fail]="applyBad > 0" [style.width.%]="applyPct()"></div></div>
                            <span class="small"><b>{{ applyStep }}</b> · {{ applyDone }}/{{ applyTotal }} saved ({{ applyPct() }}%)@if (applyBad) { · <span style="color:#b91c1c">{{ applyBad }} failed</span> }@if (applying) { · keep this tab open }</span>
                        </div>
                    }
                    <button class="primary" (click)="applyAll()" [disabled]="running || applying || !tickedCount()">
                        {{ applying ? "Applying…" : "Apply selected (" + tickedCount() + ")" }}
                    </button>
                </div>

                @if (fixes.length) {
                    <h4>Fixes ({{ fixes.length }})</h4>
                    @for (f of fixes; track f) {
                        <div class="item" [class.off]="!f.apply">
                            <input type="checkbox" [(ngModel)]="f.apply" />
                            <div class="body" dir="auto">
                                <div class="small">{{ f.c.deck }} · <span class="chip">{{ f.conf }}%</span> {{ f.reason }}</div>
                                <div class="old">Before: <b>{{ plainText(f.c.q) }}</b> → {{ plainText(f.c.a) }}</div>
                                <div class="new">After: <b>{{ plainText(f.newQ) }}</b> → {{ plainText(f.newA) }}</div>
                                @if (f.msg) { <div class="small" [class.bad]="f.st==='error'">{{ f.msg }}</div> }
                            </div>
                        </div>
                    }
                }
                @if (dups.length) {
                    <h4>Duplicates ({{ dups.length }}): the card shown first is deleted, the second is kept</h4>
                    @for (d of dups; track d) {
                        <div class="item" [class.off]="!d.apply">
                            <input type="checkbox" [(ngModel)]="d.apply" />
                            <div class="body" dir="auto">
                                <div class="small">{{ d.c.deck }} · <span class="chip">{{ d.conf }}%</span> {{ d.reason }}</div>
                                <div class="old">Delete: <b>{{ plainText(d.c.q) }}</b> → {{ plainText(d.c.a) }}</div>
                                <div class="new">Keep: <b>{{ plainText(d.keeper.q) }}</b> → {{ plainText(d.keeper.a) }}</div>
                                @if (d.msg) { <div class="small" [class.bad]="d.st==='error'">{{ d.msg }}</div> }
                            </div>
                        </div>
                    }
                }
                @if (rems.length) {
                    <h4>Suggested removals ({{ rems.length }})</h4>
                    @for (r of rems; track r) {
                        <div class="item" [class.off]="!r.apply">
                            <input type="checkbox" [(ngModel)]="r.apply" />
                            <div class="body" dir="auto">
                                <div class="small">{{ r.c.deck }} · <span class="chip">{{ r.conf }}%</span> {{ r.reason }}</div>
                                <div class="old"><b>{{ plainText(r.c.q) }}</b> → {{ plainText(r.c.a) }}</div>
                                @if (r.msg) { <div class="small" [class.bad]="r.st==='error'">{{ r.msg }}</div> }
                            </div>
                        </div>
                    }
                }
                @if (models.length) {
                    <h4>3D models ({{ models.length }}): the model is shown on the {{ modelSide }} of the card; a picture on the card stays saved but the model is shown instead</h4>
                    @for (m of models; track m) {
                        <div class="item" [class.off]="!m.apply">
                            <input type="checkbox" [(ngModel)]="m.apply" />
                            <div class="body" dir="auto">
                                <div class="small">{{ m.c.deck }} · <span class="chip">{{ m.conf }}%</span> <span class="chip">{{ m.hadPic ? 'replaces the picture' : 'no picture yet' }}</span> {{ m.reason }}</div>
                                <div><b>{{ plainText(m.c.q) }}</b> → {{ plainText(m.c.a) }}</div>
                                <div class="new">3D model: <b>{{ m.category ? m.category + ' · ' : '' }}{{ m.name }}{{ m.boneNames ? ' + ' + m.boneNames : '' }}</b></div>
                                @if (m.msg) { <div class="small" [class.bad]="m.st==='error'">{{ m.msg }}</div> }
                            </div>
                        </div>
                    }
                }
                @if (imgs.length) {
                    <h4>Pictures ({{ imgs.length }})</h4>
                    <div class="grid">
                    @for (m of imgs; track m) {
                        <div class="pic" [class.off]="!m.apply">
                            <div class="row"><input type="checkbox" [(ngModel)]="m.apply" /><span class="chip">{{ m.conf }}%</span><span class="small">{{ m.c.deck }}</span></div>
                            <div class="thumb"><img [src]="m.preview" alt="" /></div>
                            <div class="small" dir="auto"><b>{{ plainText(m.c.q) }}</b> → {{ plainText(m.c.a) }}</div>
                            <div class="small" dir="auto"><i>{{ m.reason }}</i></div>
                            <div class="thumbs">
                                @for (cd of m.cands; track cd.thumb; let i = $index) {
                                    <img [src]="cd.thumb" [class.on]="i === m.pick" (click)="choose(m, i)" alt="" />
                                }
                            </div>
                            @if (m.msg) { <div class="small" [class.bad]="m.st==='error'">{{ m.msg }}</div> }
                        </div>
                    }
                    </div>
                }
            </section>
        }
        @if (noPicture.length) {
            <details class="log"><summary>{{ noPicture.length }} cards need a picture but none was good enough (add them by hand in "Restore images")</summary>
                @for (x of noPicture; track $index) { <div dir="auto">{{ x }}</div> }
            </details>
        }
    `,
    styles: [`
        .applybox { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 4px; }
        .track { height: 10px; background: #e5e7eb; border-radius: 999px; overflow: hidden; }
        .fill { height: 100%; background: #16a34a; transition: width .25s; } .fill.fail { background: #f59e0b; }
        :host { display: block; padding: 8px 40px 40px; } @media (max-width: 700px) { :host { padding: 8px 10px 32px; } .panel { padding: 10px; } .bar label { min-width: 0; max-width: 100%; } .bar select { max-width: 100%; } }
        .panel { background: #fff; border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 12px 16px; margin-bottom: 14px; box-shadow: var(--mk-shadow); }
        .h { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; margin-bottom: 8px; }
        .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 10px; }
        .bar label { display: flex; flex-direction: column; font-size: 12px; gap: 2px; } .grow { flex: 1; min-width: 260px; }
        .check { flex-direction: row !important; align-items: center; gap: 6px; font-size: 13px !important; }
        .small { font-size: 11px; color: var(--mk-text-soft); } .warn { color: #92400e; font-size: 13px; } .bad { color: #b91c1c; }
        .keys { display: flex; flex-direction: column; gap: 4px; min-width: 260px; }
        .key { display: flex; gap: 10px; font-size: 12px; padding: 3px 8px; border-radius: 6px; background: #ecfdf5; border: 1px solid #a7f3d0; }
        .key.cool { background: #fffbeb; border-color: #fde68a; } .key.dead { background: #fef2f2; border-color: #fecaca; }
        .run { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; position: sticky; top: 0; z-index: 5; }
        .log { font-size: 12px; margin-bottom: 14px; max-height: 220px; overflow: auto; background: #fff; border: 1px solid var(--mk-border); border-radius: 8px; padding: 6px 10px; }
        .item { display: flex; gap: 10px; align-items: flex-start; padding: 8px 0; border-bottom: 1px solid var(--mk-border); } .item.off { opacity: .55; }
        .item .body { flex: 1; font-size: 13px; } .old { color: #7f1d1d; } .new { color: #14532d; }
        .chip { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #e5e7eb; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; }
        .pic { border: 1px solid var(--mk-border); border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 6px; } .pic.off { opacity: .55; }
        .row { display: flex; gap: 8px; align-items: center; }
        .thumb { height: 170px; display: flex; align-items: center; justify-content: center; background: repeating-conic-gradient(#eee 0% 25%, #fff 0% 50%) 50% / 16px 16px; border-radius: 8px; overflow: hidden; }
        .thumb img { max-width: 100%; max-height: 170px; }
        .thumbs { display: flex; gap: 4px; flex-wrap: wrap; } .thumbs img { width: 44px; height: 44px; object-fit: cover; border: 2px solid transparent; border-radius: 6px; cursor: pointer; } .thumbs img.on { border-color: #43a047; }
        button { cursor: pointer; padding: 6px 10px; } button.ghost { background: transparent; border: 1px solid var(--mk-border); border-radius: 8px; }
        .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; } .primary:disabled { opacity: .5; cursor: default; }
    `],
})
export class AutoPolishComponent {
    readonly GEMINI = "gemini-3.5-flash"; // writer model (Auto Import)
    readonly JUDGE = "gemini-3.8-flash"; // judge model: a different, newer model than the writer; falls back by itself if busy
    readonly CLAUDE = "claude-sonnet-5-5";
    pool = KeyPool.shared();
    nodes: Node[] = []; nodeId: number | null = null; search = ""; picks: number[] = []; private lastTargets: number[] = [];
    done = new Set<number>();
    srcFile: File | null = null;
    optQuality = true; optDups = true; optImages = true; models3dMode: 'anatomy' | 'all' | 'off' = 'anatomy'; replacePhotos = true; modelBones = true; reboneExisting = false; modelSide: 'front' | 'back' = 'back'; only3d = false; assumeAnatomy = false; modelThreshold = 65; optBg = true; threshold = 85; pictureThreshold = 70; deleteThreshold = 92;
    pictureMode: "smart" | "generous" | "all" = "generous"; sending = false; serverMsg = ""; serverBad = false;
    running = false; applying = false; applyTotal = 0; applyDone = 0; applyBad = 0; applyStep = ""; banner = ""; progress = ""; log: string[] = [];
    fixes: Fix[] = []; dups: Dup[] = []; rems: Rem[] = []; imgs: Img[] = []; models: Mod[] = []; noPicture: string[] = [];
    opt3d = false;
    private library: { id: number; name: string; aliases: string; category: string; file_name: string }[] = [];
    private src: { base64: string; mime: string } | null = null;

    constructor(private auth: AuthService) {
        try { this.done = new Set(JSON.parse(localStorage.getItem("auto_polish_done") || "[]")); } catch {}
        this.loadTree().catch(() => {});
        window.addEventListener("beforeunload", (e) => { if (this.running || this.applying) { e.preventDefault(); e.returnValue = ""; } });
    }

    // ---------- helpers ----------
    private say(m: string) { this.log = [`${new Date().toLocaleTimeString()}  ${m}`, ...this.log].slice(0, 300); }
    private headers() { return { "Content-Type": "application/json", Authorization: `${this.auth.getToken()}` }; }
    plainText = plain;
    pathOf(id: number) { return this.nodes.find((n) => n.id === id)?.path ?? String(id); }
    addPick() { if (this.nodeId != null && !this.picks.includes(this.nodeId)) this.picks = [...this.picks, this.nodeId]; }
    removePick(id: number) { this.picks = this.picks.filter((x) => x !== id); }
    filtered() { const q = this.search.trim().toLowerCase(); return this.nodes.filter((n) => n.id === this.nodeId || !q || n.path.toLowerCase().includes(q)); }
    async loadTree() {
        const res = await fetch(`${ENV.BASE_URL}/decks/hierarchy`, { headers: this.headers() });
        if (!res.ok) throw new Error("decks " + res.status);
        const roots: any[] = (await res.json()) ?? [];
        const out: Node[] = [];
        const walk = (d: any, trail: string[]): { id: number; title: string }[] => {
            if (d.by_admin === false) return [];
            const path = [...trail, d.title];
            let cds: { id: number; title: string }[] = d.type === "CARDS_DECK" ? [{ id: d.id, title: d.title }] : [];
            const idx = out.length; out.push({ id: d.id, title: d.title, type: d.type, path: path.join(" › "), cardDecks: [] });
            for (const c of d.children ?? []) cds = cds.concat(walk(c, path));
            out[idx].cardDecks = cds;
            return cds;
        };
        for (const r of roots) walk(r, []);
        this.nodes = out.filter((n) => n.cardDecks.length);
    }
    onFile(e: Event) { this.srcFile = (e.target as HTMLInputElement).files?.[0] ?? null; this.src = null; }
    pause() { this.pool.stopped = true; this.banner = "Pausing after the current step…"; }
    private chk() { if (this.pool.stopped) throw new PoolStopped("Paused"); }

    // best judge first: Claude keys (strongest), else Gemini. `pics` = the step looks at pictures.
    private ai(prompt: string, schema: any, o: { file?: any; files?: any[]; pics?: boolean; maxTokens?: number } = {}) {
        return this.pool.run((key) => geminiJson({
            apiKey: key, model: isClaudeKey(key) ? this.CLAUDE : this.JUDGE, prompt, schema, file: o.file, files: o.files, fast: true, maxTokens: o.maxTokens,
        }), 120e3, o.pics
            ? { only: canSeePictures, role: "pics", onlyMsg: "Pictures need a Gemini or Claude key. Add one." }
            : { prefer: isClaudeKey, role: "review" });
    }

    // ---------- loading cards of one deck ----------
    private async loadCards(deckId: number, deck: string): Promise<{ cards: PCard[]; skipped: number }> {
        const res = await fetch(`${ENV.BASE_URL}/cards/${deckId}`, { headers: this.headers() });
        if (!res.ok) throw new Error(`could not load "${deck}" (${res.status})`);
        const rows: any[] = await res.json();
        const cards: PCard[] = []; let skipped = 0;
        for (const r of rows) {
            let data = r.data;
            for (let n = 0; n < 3 && typeof data === "string"; n++) { try { data = JSON.parse(data); } catch { data = null; } }
            const q = data?.front?.text, a = data?.back?.text;
            if (["BASIC", "CLOZE"].includes(String(r.type).toUpperCase()) && typeof q === "string" && typeof a === "string")
                cards.push({ id: r.id, deckId, deck, type: r.type, data, q, a, side: "back", noPic: false });
            else skipped++;
        }
        // which cards have no picture yet (same list the "Restore images" page uses)
        if (this.optImages || this.opt3d) {
            let after: number | null = null;
            for (let page = 0; page < 200; page++) {
                const u = new URL(`${ENV.BASE_URL}/image-restore`);
                u.searchParams.set("mode", "missing"); u.searchParams.set("deck_id", String(deckId)); u.searchParams.set("limit", "100");
                if (after) u.searchParams.set("after", String(after));
                const r = await fetch(u.toString(), { headers: this.headers() });
                if (!r.ok) break;
                const j: any = await r.json();
                for (const c of j.cards ?? []) { const pc = cards.find((x) => x.id === c.id); if (pc) { pc.noPic = true; pc.side = c.side === "front" ? "front" : "back"; } }
                after = j.next_after; if (!after) break;
            }
        }
        return { cards, skipped };
    }

    // ---------- analysis ----------
    async analyze() {
        const ids = this.picks.length ? this.picks : this.nodeId != null ? [this.nodeId] : [];
        const decks = new Map<number, { id: number; title: string }>();
        for (const id of ids) for (const d of this.nodes.find((n) => n.id === id)?.cardDecks ?? []) decks.set(d.id, d);
        const node = { cardDecks: [...decks.values()] };
        this.lastTargets = ids;
        if (!node.cardDecks.length) return;
        this.running = true; this.banner = ""; this.applyTotal = 0; this.pool.stopped = false;
        this.fixes = []; this.dups = []; this.rems = []; this.imgs = []; this.models = []; this.noPicture = [];
        try {
            if (this.opt3d) await this.loadLibrary();
            if (this.srcFile && node.cardDecks.length === 1 && !this.src) this.src = await this.fileSrc(this.srcFile);
            let i = 0;
            for (const d of node.cardDecks) {
                i++; this.chk();
                this.progress = `Lecture ${i}/${node.cardDecks.length}: ${d.title}`;
                await this.analyzeDeck(d, node.cardDecks.length === 1 ? this.src : null);
            }
            this.finish(`Analysis finished: ${this.fixes.length} fixes, ${this.dups.length} duplicates, ${this.rems.length} removals, ${this.models.length} 3D models, ${this.imgs.length} pictures.`);
        } catch (e: any) {
            if (e instanceof PoolStopped) this.finish("Paused. Press Analyze to run again.");
            else this.finish(String(e?.message || e));
        }
    }
    private finish(msg: string) {
        this.running = false; this.pool.stopped = false; this.banner = msg; this.progress = ""; this.selectByThreshold();
        document.title = "✅ " + msg;
        try { if ("Notification" in window && Notification.permission === "granted") new Notification("Auto Polish", { body: msg }); } catch {}
    }
    private fileSrc(f: File) {
        return new Promise<{ base64: string; mime: string }>((res, rej) => { const r = new FileReader(); r.onload = () => res({ base64: String(r.result).split(",")[1], mime: f.type }); r.onerror = rej; r.readAsDataURL(f); });
    }

    private async analyzeDeck(d: { id: number; title: string }, src: { base64: string; mime: string } | null) {
        const { cards, skipped } = await this.loadCards(d.id, d.title);
        this.say(`${d.title}: ${cards.length} cards${skipped ? ` (${skipped} special cards skipped)` : ""}`);
        if (!cards.length) return;
        const byId = new Map(cards.map((c) => [c.id, c]));
        const gone = new Set<number>(); // cards already marked for deletion

        // 1) duplicates: local similarity first (free), then one AI pass over the whole deck
        if (this.optDups) {
            const t = cards.map((c) => ({ c, q: toks(c.q), a: toks(c.a) }));
            for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
                if (gone.has(t[i].c.id) || gone.has(t[j].c.id)) continue;
                const same = norm(t[i].c.q) === norm(t[j].c.q) ? jacc(t[i].a, t[j].a) >= 0.6 : jacc(t[i].q, t[j].q) >= 0.9 && jacc(t[i].a, t[j].a) >= 0.8;
                if (!same) continue;
                const [keep, del] = t[i].c.a.length >= t[j].c.a.length ? [t[i].c, t[j].c] : [t[j].c, t[i].c];
                gone.add(del.id);
                this.dups.push({ c: del, keeper: keep, reason: "Same question and answer", conf: 97, apply: false, st: "idle", msg: "" });
            }
            this.chk();
            const live = cards.filter((c) => !gone.has(c.id));
            for (let s = 0; s < live.length; s += 300) {
                const part = live.slice(s, s + 300);
                const { data } = await this.ai(`You are checking medical flashcards of the lecture "${d.title}" for DUPLICATES.
Two cards are duplicates only when they test exactly the same fact (even if worded differently or in another order). Cards that are merely related, or test different facts about the same topic, are NOT duplicates.
For each group choose the ONE card to keep (the clearest and most complete) and list the others to remove. Give a confidence 0-100 per group and a short reason in the cards' language.
Return ONLY JSON: {"groups":[{"keep":1,"remove":[2,3],"confidence":90,"reason":"..."}]}  (empty array if none)

Cards:
${JSON.stringify(part.map((c) => ({ id: c.id, q: plain(c.q).slice(0, 140), a: plain(c.a).slice(0, 80) })))}`,
                    { type: "OBJECT", properties: { groups: { type: "ARRAY", items: { type: "OBJECT", properties: { keep: { type: "INTEGER" }, remove: { type: "ARRAY", items: { type: "INTEGER" } }, confidence: { type: "NUMBER" }, reason: { type: "STRING" } }, required: ["keep", "remove", "confidence", "reason"] } } }, required: ["groups"] });
                for (const g of data?.groups ?? []) {
                    const keep = byId.get(g.keep); if (!keep || gone.has(keep.id)) continue;
                    for (const id of g.remove ?? []) {
                        const del = byId.get(id); if (!del || del.id === keep.id || gone.has(del.id)) continue;
                        gone.add(del.id);
                        this.dups.push({ c: del, keeper: keep, reason: String(g.reason ?? ""), conf: clamp(g.confidence), apply: false, st: "idle", msg: "" });
                    }
                }
            }
            this.say(`${d.title}: ${this.dups.filter((x) => x.c.deckId === d.id).length} duplicates found`);
        }

        // 2) quality review + "does it need a picture?" (one call per 20 cards)
        const needPics: { c: PCard; idea: string; terms: string[]; conf: number }[] = [];
        if (this.optQuality || this.optImages) {
            const live = cards.filter((c) => !gone.has(c.id));
            for (let s = 0; s < live.length; s += 20) {
                this.chk();
                this.progress = `${d.title}: reviewing cards ${s + 1}-${Math.min(s + 20, live.length)} of ${live.length}`;
                const part = live.slice(s, s + 20);
                const { data } = await this.ai(this.reviewPrompt(d.title, part, !!src), {
                    type: "ARRAY", items: { type: "OBJECT", properties: {
                        id: { type: "INTEGER" }, verdict: { type: "STRING" }, confidence: { type: "NUMBER" }, reason: { type: "STRING" },
                        new_q: { type: "STRING" }, new_a: { type: "STRING" },
                        needs_image: { type: "BOOLEAN" }, image_conf: { type: "NUMBER" }, image_idea: { type: "STRING" }, en_terms: { type: "ARRAY", items: { type: "STRING" } },
                    }, required: ["id", "verdict", "confidence", "reason", "needs_image", "image_conf", "image_idea", "en_terms"] },
                }, { file: src ?? undefined, maxTokens: 8192 });
                for (const o of Array.isArray(data) ? data : []) {
                    const c = byId.get(o?.id); if (!c || gone.has(c.id)) continue;
                    const conf = clamp(o.confidence);
                    if (this.optQuality && o.verdict === "remove") { gone.add(c.id); this.rems.push({ c, reason: String(o.reason ?? ""), conf, apply: false, st: "idle", msg: "" }); continue; }
                    if (this.optQuality && o.verdict === "fix" && typeof o.new_q === "string" && typeof o.new_a === "string" && o.new_q.trim() && o.new_a.trim()) {
                        const nq = cleanCardHtml(o.new_q), na = cleanCardHtml(o.new_a);
                        if (norm(nq) !== norm(c.q) || norm(na) !== norm(c.a)) this.fixes.push({ c: { ...c, q: c.q, a: c.a }, newQ: nq, newA: na, reason: String(o.reason ?? ""), conf, apply: false, st: "idle", msg: "" });
                    }
                    if (this.optImages && c.noPic && o.needs_image && clamp(o.image_conf) >= this.minImgConf())
                        needPics.push({ c, idea: String(o.image_idea ?? ""), terms: (Array.isArray(o.en_terms) ? o.en_terms : []).map(String).filter(Boolean).slice(0, 4), conf: clamp(o.image_conf) });
                }
            }
            this.say(`${d.title}: review done, ${needPics.length} cards want a picture`);
        }

        // 2a) 3D models from the library: a matching model is used INSTEAD of searching for a picture
        const modelled = new Set<number>();
        if (this.opt3d) {
            try {
                for (const m of await this.pickModels(d.title, cards, gone)) {
                    this.models.push(m);
                    if (m.conf >= this.modelThreshold) modelled.add(m.c.id);
                }
                for (let i = needPics.length - 1; i >= 0; i--) if (modelled.has(needPics[i].c.id)) needPics.splice(i, 1);
                this.say(`${d.title}: ${this.models.filter((m) => m.c.deckId === d.id).length} cards matched a 3D model`);
            } catch (e: any) { if (e instanceof PoolStopped || e instanceof PoolExhausted) throw e; this.say(`3D model matching failed: ${String(e?.message || e)}`); }
        }

        // 2b) the reviewer judges text AND pictures at once and says "no picture" for most cards:
        // in "generous" / "all" mode every card still without a picture gets a second, picture-only look
        if (this.optImages && this.pictureMode !== "smart") {
            const have = new Set([...needPics.map((p) => p.c.id), ...modelled]);
            const rest = cards.filter((c) => !gone.has(c.id) && c.noPic && !have.has(c.id));
            for (let s = 0; s < rest.length; s += 30) {
                this.chk();
                this.progress = `${d.title}: choosing pictures ${s + 1}-${Math.min(s + 30, rest.length)} of ${rest.length}`;
                const { data } = await this.ai(this.pictureSelectPrompt(d.title, rest.slice(s, s + 30)), {
                    type: "ARRAY", items: { type: "OBJECT", properties: {
                        id: { type: "INTEGER" }, needs_image: { type: "BOOLEAN" }, image_conf: { type: "NUMBER" }, image_idea: { type: "STRING" }, en_terms: { type: "ARRAY", items: { type: "STRING" } },
                    }, required: ["id", "needs_image", "image_conf", "image_idea", "en_terms"] },
                }, { maxTokens: 8192 });
                for (const o of Array.isArray(data) ? data : []) {
                    const c = byId.get(o?.id); if (!c || gone.has(c.id) || have.has(c.id) || !o.needs_image || clamp(o.image_conf) < this.minImgConf()) continue;
                    const terms = (Array.isArray(o.en_terms) ? o.en_terms : []).map(String).filter(Boolean).slice(0, 4);
                    if (!terms.length && !String(o.image_idea ?? "").trim()) continue;
                    have.add(c.id);
                    needPics.push({ c, idea: String(o.image_idea ?? ""), terms, conf: clamp(o.image_conf) });
                }
            }
            this.say(`${d.title}: picture selection (${this.pictureMode}) -> ${needPics.length} cards want a picture`);
        }

        // 3) pictures: search, then a vision model LOOKS at the candidates and picks (or rejects all)
        let n = 0;
        for (const p of needPics) {
            this.chk(); n++;
            this.progress = `${d.title}: pictures ${n}/${needPics.length}`;
            try { await this.findPicture(p); } catch (e: any) { if (e instanceof PoolStopped || e instanceof PoolExhausted) throw e; this.say(`Picture search failed for card ${p.c.id}: ${String(e?.message || e)}`); }
        }
    }

    private async loadLibrary() {
        const res = await fetch(`${ENV.BASE_URL}/models3d`, { headers: this.headers() });
        if (!res.ok) throw new Error(`could not load the 3D library (${res.status})`);
        this.library = ((await res.json()) ?? []).filter((m: any) => m.category !== "Combined"); // muscle+bones files made by the server are not offered again
        this.say(`3D library: ${this.library.length} models`);
    }

    /** Asks the AI which cards are about exactly one model of the library. Text only, one call per 30 cards. Never saves anything. */
    private async pickModels(title: string, cards: PCard[], gone: Set<number>): Promise<Mod[]> {
        const lib = this.library.slice(0, 800);
        if (!lib.length) return [];
        const byId = new Map(lib.map((m) => [m.id, m]));
        const catalog = lib.map((m) => `${m.id}: ${m.name}${m.aliases ? " | " + m.aliases : ""}${m.category ? " [" + m.category + "]" : ""}`).join("\n");
        if (this.reboneExisting) return this.pickBonesForExisting(title, cards, gone, lib);
        const todo = cards.filter((c) => !gone.has(c.id) && !c.data?.model?.url && (c.noPic || this.replacePhotos));
        const out: Mod[] = [];
        for (let s = 0; s < todo.length; s += 30) {
            this.chk();
            const part = todo.slice(s, s + 30);
            this.progress = `${title}: 3D models ${s + 1}-${Math.min(s + 30, todo.length)} of ${todo.length}`;
            const { data } = await this.ai(`You match flashcards of the lecture "${title}" to a LIBRARY of ready 3D anatomy models.
LIBRARY (id: name | other names or languages [category]):
${catalog}

For EACH card decide whether ONE library model shows exactly the structure the card is about (for example a card about the origin or action of the biceps brachii -> the "Biceps brachii" model). This is only for the ANATOMY of a structure (what it is, where it is, its parts, attachments, relations). A card about the physiology, pathology, drugs, tests or treatment of an organ is NOT a match. Pick a model only when the card's main subject IS that structure. NEVER pick a model that only belongs to the same region, organ system or a neighbouring structure. If no model fits exactly, model_id = 0.
"confidence" 0-100: how sure you are that this model is the right one for this card. "reason": one short sentence in the card's language.
Return ONLY a JSON array with one entry per card: [{"id":1,"model_id":12,"confidence":90,"reason":"..."}]

CARDS:
${JSON.stringify(part.map((c) => ({ id: c.id, q: plain(c.q), a: plain(c.a) })))}`,
                { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "INTEGER" }, model_id: { type: "INTEGER" }, confidence: { type: "NUMBER" }, reason: { type: "STRING" } }, required: ["id", "model_id", "confidence", "reason"] } },
                { maxTokens: 4000 });
            const byCard = new Map(part.map((c) => [c.id, c]));
            for (const o of Array.isArray(data) ? data : []) {
                const c = byCard.get(Number(o?.id)); const m = byId.get(Number(o?.model_id));
                if (!c || !m) continue;
                out.push({ c, modelId: m.id, name: m.name, category: m.category, file: m.file_name, conf: clamp(o?.confidence), reason: String(o?.reason ?? ""), hadPic: !c.noPic, apply: false, st: "idle", msg: "" });
            }
        }
        return out;
    }

    /** Cards that already show a library muscle: the AI only chooses the bones it attaches to. Nothing is saved here. */
    private async pickBonesForExisting(title: string, cards: PCard[], gone: Set<number>, lib: { id: number; name: string; aliases: string; category: string; file_name: string }[]): Promise<Mod[]> {
        const isBone = (m: { category: string }) => /bone|skelet|osteo/i.test(m.category ?? "");
        const byFile = new Map(lib.map((m) => [m.file_name, m]));
        const todo = cards.filter((c) => !gone.has(c.id)).map((c) => ({ c, m: byFile.get(String(c.data?.model?.url ?? "")) })).filter((x): x is { c: PCard; m: (typeof lib)[number] } => !!x.m && !isBone(x.m));
        const hasBoneCat = lib.some(isBone);
        const cands = lib.filter((m) => !hasBoneCat || isBone(m));
        const byId = new Map(cands.map((m) => [m.id, m]));
        const catalog = cands.map((m) => `${m.id}: ${m.name}${m.aliases ? " | " + m.aliases : ""}`).join("\n");
        const out: Mod[] = [];
        for (let s = 0; s < todo.length; s += 30) {
            this.chk();
            const part = todo.slice(s, s + 30);
            this.progress = `${title}: bones for existing models ${s + 1}-${Math.min(s + 30, todo.length)} of ${todo.length}`;
            const { data } = await this.ai(`Each flashcard of the lecture "${title}" already shows a 3D MUSCLE (or soft structure) model. Choose the library BONES it attaches to or lies on (its origin and insertion), so it is not shown floating alone.
BONE LIBRARY (id: name | other names):
${catalog}

Use ONLY ids from this library, at most 4 per card, only bones the card's text is about or that carry the structure's origin and insertion. If no fitting bone exists, return [].
"confidence" 0-100: how sure you are of the chosen bones. "reason": one short sentence in the card's language.
Return ONLY a JSON array, one entry per card: [{"id":1,"confidence":90,"reason":"...","bone_ids":[3,8]}]

CARDS (model = the muscle already on the card):
${JSON.stringify(part.map((x) => ({ id: x.c.id, model: x.m.name, q: plain(x.c.q), a: plain(x.c.a) })))}`,
                { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "INTEGER" }, confidence: { type: "NUMBER" }, reason: { type: "STRING" }, bone_ids: { type: "ARRAY", items: { type: "INTEGER" } } }, required: ["id", "confidence", "reason", "bone_ids"] } },
                { maxTokens: 4000 });
            const byCard = new Map(part.map((x) => [x.c.id, x]));
            for (const o of Array.isArray(data) ? data : []) {
                const x = byCard.get(Number(o?.id)); if (!x) continue;
                const bones = [...new Set<number>((Array.isArray(o?.bone_ids) ? o.bone_ids : []).map(Number))].filter((id) => id !== x.m.id && byId.has(id)).slice(0, 4);
                if (!bones.length) continue;
                out.push({ c: x.c, modelId: x.m.id, name: x.m.name, category: x.m.category, file: x.m.file_name, conf: clamp(o?.confidence), reason: String(o?.reason ?? ""), hadPic: !x.c.noPic, apply: false, st: "idle", msg: "", bones, boneNames: bones.map((id) => byId.get(id)!.name).join(" + "), keepSide: x.c.data?.model?.side });
            }
        }
        return out;
    }

    private minImgConf() { return this.pictureMode === "all" ? 0 : this.pictureMode === "generous" ? 15 : 30; }
    private pictureSelectPrompt(title: string, part: PCard[]) {
        const all = this.pictureMode === "all";
        return `You are choosing which flashcards of the lecture "${title}" should get a PICTURE. None of these cards has a picture yet. Do not judge the text of the cards, only decide about pictures.
${all
    ? `Be as generous as possible: set "needs_image" to true for EVERY card unless nothing at all could be shown for it. For a card about a function, cause, symptom, treatment or a list, choose the closest thing that CAN be shown (the organ, structure, cell, organism, instrument, drug structure, diagram, scan, or a clinical photo of the condition).`
    : `Be generous: set "needs_image" to true whenever a student would learn better with a picture and a picture of the subject probably exists on Wikipedia / Wikimedia Commons: anatomy and structures, organs, cells and tissues, histology, pathology and gross specimens, radiology (X-ray, CT, MRI, ultrasound), ECG/EEG traces, microbiology and organisms, parasites, clinical signs and rashes, procedures, instruments, drug / molecule structures, pathways, algorithms and graphs, and also cards about the function, cause or treatment of something that can be seen. Set it to false only for pure text facts with nothing to look at (definitions, numbers, doses, names of people, legal or ethical rules).`}
"image_conf" is 0-100: how useful a picture would be. "image_idea" = the thing to show in a few English words. "en_terms" = 3-4 English search phrases for Wikipedia / Wikimedia Commons, most specific first, then broader (proper English medical names).
If "needs_image" is false, leave image_idea and en_terms empty.
Return ONLY a JSON array: [{"id":1,"needs_image":true,"image_conf":70,"image_idea":"...","en_terms":["..."]}] with one entry per card.

Cards (HTML):
${JSON.stringify(part.map((c) => ({ id: c.id, q: c.q, a: c.a })))}`;
    }

    // ---------- run on the server (keeps going when the phone is closed) ----------
    /** "Only assign 3D models": switches every other check off (and 3D on). */
    onOnly3d() {
        if (!this.only3d) { this.optQuality = true; this.optDups = true; this.optImages = true; this.optBg = true; this.opt3d = false; return; }
        this.optQuality = false; this.optDups = false; this.optImages = false; this.optBg = false; this.opt3d = true;
        if (this.models3dMode === 'off') this.models3dMode = 'anatomy';
    }

    /** What the server needs to estimate the job from the choices above (null until a lecture deck is chosen). */
    estimateRequest = () => {
        const ids = this.picks.length ? this.picks : this.nodeId != null ? [this.nodeId] : [];
        const decks = new Set<number>();
        for (const id of ids) for (const d of this.nodes.find((n) => n.id === id)?.cardDecks ?? []) decks.add(d.id);
        if (!decks.size) return null;
        return {
            kind: "polish", deckIds: [...decks], hasFile: !!this.srcFile && decks.size === 1,
            config: { optQuality: this.optQuality, optDups: this.optDups, optImages: this.optImages, pictureMode: this.pictureMode, models3dMode: this.models3dMode !== 'off' && this.assumeAnatomy ? 'all' : this.models3dMode },
        };
    };

    async sendToServer() {
        const ids = this.picks.length ? this.picks : this.nodeId != null ? [this.nodeId] : [];
        const decks = new Map<number, { id: number; title: string }>();
        for (const id of ids) for (const d of this.nodes.find((n) => n.id === id)?.cardDecks ?? []) decks.set(d.id, d);
        if (!decks.size) return;
        if (!this.optQuality && !this.optDups && !this.optImages && this.models3dMode === 'off') { this.serverBad = true; this.serverMsg = "Tick at least one check above."; return; }
        this.sending = true; this.serverBad = false; this.serverMsg = "";
        try {
            const title = ids.length === 1 ? `Polish · ${this.pathOf(ids[0])}`.slice(0, 120) : `Polish · ${ids.length} items (${decks.size} lectures)`;
            const res = await fetch(`${ENV.BASE_URL}/pipeline/polish-jobs`, {
                method: "POST", headers: this.headers(),
                body: JSON.stringify({ title, deckIds: [...decks.keys()], config: {
                    threshold: this.threshold, deleteThreshold: this.deleteThreshold, pictureThreshold: this.pictureThreshold, cutout: this.optBg,
                    optQuality: this.optQuality, optDups: this.optDups, optImages: this.optImages, pictureMode: this.pictureMode, models3dMode: this.models3dMode !== 'off' && this.assumeAnatomy ? 'all' : this.models3dMode, replacePhotos: this.replacePhotos, modelSide: this.modelSide, modelBones: this.modelBones, reboneExisting: this.reboneExisting, modelThreshold: this.modelThreshold,
                } }),
            });
            if (!res.ok) throw new Error(`could not create the job (${res.status})`);
            const { id } = await res.json();
            if (this.srcFile && decks.size === 1) { // optional lecture file: the reviewer checks facts against it
                const fd = new FormData(); fd.append("file", this.srcFile, this.srcFile.name);
                const up = await fetch(`${ENV.BASE_URL}/pipeline/jobs/${id}/files/d${[...decks.keys()][0]}`, { method: "POST", headers: { Authorization: `${this.auth.getToken()}` }, body: fd });
                if (!up.ok) throw new Error(`the file upload failed (${up.status}). Job #${id} was not started.`);
            }
            const st = await fetch(`${ENV.BASE_URL}/pipeline/jobs/${id}/start`, { method: "POST", headers: this.headers() });
            if (!st.ok) throw new Error(`could not start job #${id} (${st.status})`);
            const est = (await st.json().catch(() => null))?.estimate;
            this.serverMsg = `Job #${id} is running on the server (${decks.size} lecture decks).${est?.seconds ? ` Estimated time: ${fmtEstimate(est)}.` : ""} You can close this page. Progress and the final report are in Pipeline.`;
        } catch (e: any) { this.serverBad = true; this.serverMsg = String(e?.message || e); }
        this.sending = false;
    }

    private reviewPrompt(title: string, part: PCard[], hasSrc: boolean) {
        return `You are a strict senior medical educator reviewing flashcards for the lecture "${title}".${hasSrc ? " The lecture file is attached: check every card against it." : ""}
For EACH card decide:
- verdict "keep": the card is clear, correct, tests ONE useful fact. Do NOT rewrite cards only for style.
- verdict "fix": ambiguous or misleading question, an answer that is wrong or incomplete${hasSrc ? " compared with the file" : ""}, two facts in one card, typo. Provide "new_q" and "new_a": the corrected card in the SAME language and the SAME simple HTML style (<b>, <i>, <u>, <br>, <span style="color:#rrggbb">) as the original; keep any {{c1::...}} markers exactly; never change the meaning unless it was wrong.
- verdict "remove": too trivial, meaningless, garbled, or not worth testing.
Give "confidence" 0-100 (how sure you are of YOUR verdict) and a one-sentence "reason" in the card's language.
Then decide about a picture: "needs_image" is true whenever a picture would help a student see or memorise what the card is about: anatomy and structures, organs, histology, pathology and gross specimens, radiology (X-ray, CT, MRI, ultrasound), ECG/EEG traces, microbiology and organisms, parasites, clinical signs and rashes, procedures, instruments, drug / molecule structures, pathways and algorithms that have a well-known diagram, graphs. When in doubt and a picture of the subject is likely to exist, say true. It is false only for pure text facts with nothing to look at (definitions, numbers, doses, lists of names, legal or ethical rules). "image_conf" is 0-100. If true: "image_idea" = the thing to show in a few English words, "en_terms" = 3-4 English search phrases for Wikipedia / Wikimedia Commons, most specific first and then broader (proper English medical names). Otherwise leave them empty.
For "keep" cards, new_q and new_a must be empty strings.
Return ONLY a JSON array: [{"id":1,"verdict":"keep","confidence":90,"reason":"...","new_q":"","new_a":"","needs_image":false,"image_conf":0,"image_idea":"","en_terms":[]}]

Cards (HTML):
${JSON.stringify(part.map((c) => ({ id: c.id, q: c.q, a: c.a, has_picture: !c.noPic })))}`;
    }

    // ---------- pictures ----------
    private async getJson(url: string) { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
    private readonly IMGQ = "&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=600&iiextmetadatafilter=LicenseShortName";
    private async searchCands(terms: string[]): Promise<Cand[]> {
        let found: Cand[] = [];
        for (const t of terms) {
            try {
                const j = await this.getJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=6&gsrsearch=${encodeURIComponent(t)}&prop=pageimages&piprop=thumbnail&pithumbsize=600`);
                for (const p of (Object.values(j?.query?.pages || {}) as any[]).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)))
                    if (p.thumbnail?.source) found.push({ thumb: p.thumbnail.source, title: p.title + " (en)", src: "https://en.wikipedia.org/wiki/" + encodeURIComponent(p.title), lic: "Wikipedia" });
            } catch {}
            try {
                const j = await this.getJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=10&gsrsearch=${encodeURIComponent(t)}${this.IMGQ}`);
                for (const p of (Object.values(j?.query?.pages || {}) as any[]).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
                    const ii = p.imageinfo?.[0];
                    if (ii && /^image\/(jpeg|png|webp|gif)/.test(ii.mime)) found.push({ thumb: ii.thumburl || ii.url, title: String(p.title || "").replace(/^File:/, ""), src: ii.descriptionurl || "", lic: ii.extmetadata?.LicenseShortName?.value || "" });
                }
            } catch {}
        }
        if (found.length < 8 && terms[0]) {
            try {
                const j = await this.getJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(terms[0])}&page_size=10&mature=false&license_type=all-cc`);
                for (const r of j.results || []) found.push({ thumb: r.thumbnail || r.url, title: r.title || "", src: r.foreign_landing_url || "", lic: String(r.license || "").toUpperCase() });
            } catch {}
        }
        const seen = new Set<string>();
        return found.filter((c) => c.thumb && !seen.has(c.thumb) && (seen.add(c.thumb), true));
    }
    private async jpegB64(url: string): Promise<{ base64: string; mime: string } | null> {
        try {
            const r = await fetch(url); if (!r.ok) return null;
            const bmp = await createImageBitmap(await r.blob());
            const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
            const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
            const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
            const b: Blob = await new Promise((res, rej) => cv.toBlob((x) => (x ? res(x) : rej()), "image/jpeg", 0.82));
            const base64: string = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(b); });
            return { base64, mime: "image/jpeg" };
        } catch { return null; }
    }
    private async findPicture(p: { c: PCard; idea: string; terms: string[]; conf: number }) {
        const terms = [...p.terms, ...(p.idea ? [p.idea] : [])].filter((t, i, a) => a.indexOf(t) === i).slice(0, 4);
        if (!terms.length) return;
        const cands = (await this.searchCands(terms)).slice(0, 24);
        const ROUND = 6; // the vision model sees 6 candidates at a time; if it rejects them all, it gets a second set
        let why = "nothing found";
        for (let r = 0; r < 4 && r * ROUND < cands.length; r++) {
            const shots: { cand: Cand; img: { base64: string; mime: string } }[] = [];
            for (const c of cands.slice(r * ROUND, (r + 1) * ROUND)) { const img = await this.jpegB64(c.thumb); if (img) shots.push({ cand: c, img }); }
            if (!shots.length) continue;
            const { data } = await this.ai(`You are a medical-education picture editor. Look at the ${shots.length} attached pictures (picture 0, 1, 2... in the order attached) for this flashcard.
Card front: ${plain(p.c.q)}
Card back: ${plain(p.c.a)}
Thing to show: ${p.idea}
The picture will be placed on the ${p.c.side} of the card.
Candidate titles: ${shots.map((s, i) => `${i}: ${s.cand.title}`).join(" | ")}
Choose the ONE picture that best shows the thing (right organ / structure / drug / organism / diagram / sign) and would help a student memorise this card. A good, usable picture of the right subject is enough: it does not have to be perfect. Prefer clean diagrams and illustrations, but a clear photo, histology slide, scan or ECG of the right subject is fine too.
Reject ALL (pick = -1) ONLY if none shows the right subject, if they only share a word with it, contain watermarks or ads, are a collage, are unreadably small or blurry, or (when the picture goes on the FRONT) would print the answer as a text label.
"confidence" scale: 90-100 = unmistakably the right subject, clear and usable; 80-89 = right subject, small flaws; 60-79 = probably right but unsure; below 60 = doubtful. Judge the SUBJECT and usefulness, not artistic quality. "reason" is one sentence in the card's language.
Return ONLY JSON: {"pick": 0, "confidence": 90, "reason": "..."}`,
                { type: "OBJECT", properties: { pick: { type: "INTEGER" }, confidence: { type: "NUMBER" }, reason: { type: "STRING" } }, required: ["pick", "confidence", "reason"] },
                { files: shots.map((s) => s.img), pics: true, maxTokens: 600 });
            const pick = Number(data?.pick);
            if (!Number.isInteger(pick) || pick < 0 || pick >= shots.length) { why = String(data?.reason ?? "no picture fits"); continue; }
            const cs = shots.map((s) => s.cand);
            // confidence = how sure the picture editor is about the PICK (not how badly the card wanted a picture)
            this.imgs.push({ c: p.c, idea: p.idea, cands: cs, pick, reason: String(data?.reason ?? ""), conf: clamp(data?.confidence), apply: false, bg: this.optBg, st: "idle", msg: "", preview: cs[pick].thumb });
            return;
        }
        this.noPicture.push(`${plain(p.c.q).slice(0, 80)}  (${p.idea}: ${why})`);
    }
    choose(m: Img, i: number) { m.pick = i; m.preview = m.cands[i].thumb; m.apply = true; }

    // ---------- selection ----------
    private all(): { conf: number; th: number; set: (v: boolean) => void; get: () => boolean }[] {
        const mk = (list: any[], th: number) => list.map((x: any) => ({ conf: x.conf, th, set: (v: boolean) => (x.apply = v), get: () => x.apply }));
        return [...mk(this.fixes, this.threshold), ...mk(this.dups, this.threshold), ...mk(this.rems, this.threshold), ...mk(this.models, this.modelThreshold), ...mk(this.imgs, this.threshold)];
    }
    selectByThreshold() { for (const x of this.all()) x.set(x.conf >= x.th); }
    tickAll(v: boolean) { for (const x of this.all()) x.set(v); }
    tickedCount() { return this.all().filter((x) => x.get()).length; }

    // ---------- apply ----------
    applyPct() { return this.applyTotal ? Math.round((this.applyDone / this.applyTotal) * 100) : 0; }
    async applyAll() {
        // never delete a card that is also the "keeper" of another deletion, and skip fixes/pictures of deleted cards
        const delIds = new Set<number>([...this.dups.filter((d) => d.apply).map((d) => d.c.id), ...this.rems.filter((r) => r.apply).map((r) => r.c.id)]);
        const dupsToDo = this.dups.filter((d) => d.apply && !delIds.has(d.keeper.id));
        const remsToDo = this.rems.filter((r) => r.apply);
        const nDel = dupsToDo.length + remsToDo.length;
        if (nDel && !confirm(`${nDel} card(s) will be PERMANENTLY deleted (students' progress on them too).\n\nContinue?`)) return;
        this.applying = true;
        const fixes = this.fixes.filter((f) => f.apply && !delIds.has(f.c.id) && f.st !== "done");
        const imgs = this.imgs.filter((m) => m.apply && !delIds.has(m.c.id) && m.st !== "done");
        const mods = this.models.filter((m) => m.apply && !delIds.has(m.c.id) && m.st !== "done");
        let ok = 0, bad = 0;
        this.applyTotal = fixes.length + dupsToDo.length + remsToDo.length + mods.length + imgs.length; this.applyDone = 0; this.applyBad = 0;
        const mark = (st: St) => { st === "done" ? ok++ : bad++; this.applyDone = ok + bad; this.applyBad = bad; };
        this.applyStep = "Fixing cards";
        for (const f of fixes) { await this.doFix(f); mark(f.st); }
        this.applyStep = "Deleting cards";
        for (const x of [...dupsToDo, ...remsToDo]) { await this.doDelete(x); mark(x.st); }
        this.applyStep = "Assigning 3D models";
        for (const m of mods) { await this.doModel(m); mark(m.st); }
        this.applyStep = "Saving pictures";
        await this.runPool(imgs, 3, async (m) => { await this.doImage(m); mark(m.st); });
        this.applyStep = bad ? "Finished with errors" : "Finished";
        this.applying = false;
        this.banner = `Applied: ${ok} done, ${bad} failed (red messages).`;
        if (!bad && this.lastTargets.length) { this.lastTargets.forEach((id) => this.done.add(id)); try { localStorage.setItem("auto_polish_done", JSON.stringify([...this.done])); } catch {} }
        this.fixes = this.fixes.filter((x) => x.st !== "done"); this.dups = this.dups.filter((x) => x.st !== "done");
        this.rems = this.rems.filter((x) => x.st !== "done"); this.imgs = this.imgs.filter((x) => x.st !== "done"); this.models = this.models.filter((x) => x.st !== "done");
    }
    private async runPool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); })); }
    private async doFix(f: Fix) {
        f.st = "working"; f.msg = "";
        try {
            const data = JSON.parse(JSON.stringify(f.c.data)); data.front.text = f.newQ; data.back.text = f.newA;
            const res = await fetch(`${ENV.BASE_URL}/cards/${f.c.deckId}/${f.c.id}`, { method: "PUT", headers: this.headers(), body: JSON.stringify({ type: f.c.type, data }) });
            if (!res.ok) throw new Error(`save failed (${res.status})`);
            f.st = "done";
        } catch (e: any) { f.st = "error"; f.msg = String(e?.message || e); }
    }
    /** Sets card.data.model (the app shows it instead of the card's picture; the picture itself is not deleted). Everything else on the card stays as it is. */
    private async doModel(m: Mod) {
        m.st = "working"; m.msg = "";
        try {
            const data = JSON.parse(JSON.stringify(m.c.data));
            const fx = this.fixes.find((f) => f.c.id === m.c.id && f.st === "done"); // a fix saved a moment ago must not be undone
            if (fx) { data.front.text = fx.newQ; data.back.text = fx.newA; }
            let file = m.file;
            if (m.bones?.length) { // muscle + bones in one file (the server reuses the same combination)
                const cr = await fetch(`${ENV.BASE_URL}/models3d/combine`, { method: "POST", headers: this.headers(), body: JSON.stringify({ model_id: m.modelId, bone_ids: m.bones }) });
                if (cr.status === 401) throw new Error("401: you were logged out, log in again");
                if (!cr.ok) throw new Error(`could not add the bones (${cr.status})`);
                file = (await cr.json()).file_name || m.file;
            }
            data.model = { ...(data.model ?? {}), side: m.keepSide ?? (this.modelSide === "front" ? "front" : "back"), url: file };
            const res = await fetch(`${ENV.BASE_URL}/cards/${m.c.deckId}/${m.c.id}`, { method: "PUT", headers: this.headers(), body: JSON.stringify({ type: m.c.type, data }) });
            if (res.status === 401) throw new Error("401: you were logged out, log in again");
            if (!res.ok) throw new Error(`save failed (${res.status})`);
            m.st = "done";
        } catch (e: any) { m.st = "error"; m.msg = String(e?.message || e); }
    }
    private async doDelete(x: Dup | Rem) {
        x.st = "working"; x.msg = "";
        try {
            const res = await fetch(`${ENV.BASE_URL}/cards/${x.c.deckId}/${x.c.id}`, { method: "DELETE", headers: this.headers() });
            if (res.status === 401) throw new Error("401: you were logged out, log in again");
            if (!res.ok) throw new Error(`delete failed (${res.status})`);
            x.st = "done";
        } catch (e: any) { x.st = "error"; x.msg = String(e?.message || e); }
    }
    private async doImage(m: Img) {
        m.st = "working"; m.msg = "";
        try {
            const res = await fetch(m.cands[m.pick].thumb); if (!res.ok) throw new Error("download " + res.status);
            let blob = await this.toPng(await res.blob(), 800);
            if (m.bg) {
                try { blob = await this.cutQueued(blob); } catch { throw new Error("Background removal failed: nothing saved. Untick it for pictures and retry."); }
            }
            const fd = new FormData(); fd.append("side", m.c.side); fd.append("file", blob, `card_${m.c.id}.png`);
            const up = await fetch(`${ENV.BASE_URL}/image-restore/${m.c.id}`, { method: "POST", headers: { Authorization: `${this.auth.getToken()}` }, body: fd });
            if (!up.ok) throw new Error("upload " + up.status);
            m.st = "done";
        } catch (e: any) { m.st = "error"; m.msg = String(e?.message || e); }
    }
    private async toPng(b: Blob, max: number): Promise<Blob> {
        const bmp = await createImageBitmap(b); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
        return new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error("png"))), "image/png"));
    }
    private cutQ: Promise<unknown> = Promise.resolve();
    private cutQueued(b: Blob): Promise<Blob> { const run = this.cutQ.then(() => this.cut(b)); this.cutQ = run.catch(() => {}); return run; }
    private mods: any[] = [];
    private async cut(b: Blob): Promise<Blob> {
        const load = new Function("u", "return import(u)") as (u: string) => Promise<any>;
        for (let i = 0; i < BG_URLS.length; i++) {
            let mod: any;
            try { mod = this.mods[i] ??= await load(BG_URLS[i]); } catch { continue; }
            const fn = mod.removeBackground || mod.default;
            for (const pp of BG_PATHS) {
                try { return await fn(b, pp ? { publicPath: pp, model: "small" } : { model: "small" }); } catch {}
            }
        }
        throw new Error("cutout unavailable");
    }
}
