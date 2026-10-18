import { Component, OnDestroy } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";
import { CardEditorComponent } from "../../components/card-editor/card-editor.component";
import { cleanCardHtml } from "../../utils/card-html";
import { geminiJson } from "../../utils/gemini-json";
import { KeyPool, PoolExhausted, PoolStopped, keyLabel } from "../../utils/key-pool";

interface Draft { question: string; answer: string; status: "pending" | "saving" | "saved" | "error"; msg: string }
type LStatus = "queued" | "needs-file" | "extracting" | "checking" | "review" | "saving" | "done" | "error";
interface Lecture {
    id: string; name: string; fileName: string; size: number; file: File | null;
    status: LStatus; msg: string; progress: string;
    drafts: Draft[]; saved: { q: string; a: string }[]; rejected: string[];
    deckId: number | null; open: boolean; shown: number; extracted: boolean;
}
interface Doctor { id: string; name: string; deckId: number | null; lectures: Lecture[]; names?: string }
interface Missed { location: string; topic: string; detail: string }

const MAX_BYTES = 18 * 1024 * 1024;
const JOB_KEY = "auto_import_job";
const uid = () => Math.random().toString(36).slice(2, 9);
const plain = (h: string) => (h ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

@Component({
    selector: "app-auto-import",
    standalone: true,
    imports: [CommonModule, FormsModule, MatProgressSpinnerModule, CardEditorComponent],
    template: `
        <!-- ============ 1. API KEYS ============ -->
        <section class="panel">
            <div class="h"><b>1 · API keys</b>
                <span class="small">{{ pool.usable().length }} ready · {{ pool.keys.length }} total. The AI switches to the next key by itself when one hits its limit.</span>
            </div>
            <div class="bar">
                <label class="grow">One key per line (Gemini key as it is, <code>mistral:KEY</code> for Mistral, or a Claude <code>sk-ant-…</code> key)
                    <textarea rows="4" [(ngModel)]="keysText" (blur)="applyKeys()" placeholder="AIza…&#10;AIza…&#10;mistral:…" style="font-family:monospace;font-size:12px;width:100%"></textarea>
                </label>
                <div class="keys">
                    @for (k of pool.keys; track k.key) {
                        <div class="key" [class.cool]="pool.state(k)==='cooling'" [class.dead]="pool.state(k)==='dead'">
                            <b>{{ label(k.key) }}</b>
                            <span>{{ pool.state(k)==='ready' ? 'ready' : pool.state(k)==='dead' ? k.reason : k.reason + ' · back ' + backIn(k.until) }}</span>
                            <span class="small">{{ k.ok }} calls</span>
                        </div>
                    }
                </div>
                <button (click)="applyKeys(); pool.reviveAll()">Retry all keys</button>
            </div>
            @if (pool.waitingMsg) { <p class="warn">{{ pool.waitingMsg }}</p> }
        </section>

        <!-- ============ 2. STRUCTURE ============ -->
        <section class="panel">
            <div class="h"><b>2 · Subject, doctors and lectures</b>
                <span class="small">Folders are created for you: Subject (package) › Doctor (package) › Lecture (cards deck). Existing folders with the same name are reused.</span>
            </div>
            <div class="bar">
                <label>Year
                    <select [(ngModel)]="yearId" (ngModelChange)="persist()" [disabled]="running" style="min-width:200px" dir="auto">
                        <option [ngValue]="null">Choose the year…</option>
                        @for (y of years; track y.id) { <option [ngValue]="y.id">{{ y.title }}</option> }
                    </select>
                </label>
                <button class="ghost" (click)="loadYears()" [disabled]="running">Refresh years</button>
                <label>Subject name (pick an existing one or type a new one)
                    <input [(ngModel)]="subject" (ngModelChange)="persist()" [disabled]="running || yearId == null" dir="auto" list="subjectList" style="width:280px" />
                    <datalist id="subjectList">@for (t of subjectOptions(); track t) { <option [value]="t"></option> }</datalist>
                </label>
                <button (click)="addDoctor()" [disabled]="running">+ Add doctor</button>
                <button (click)="resetJob()" [disabled]="running" class="ghost">Start a new subject</button>
            </div>
            @for (d of doctors; track d.id) {
                <div class="doc">
                    <div class="bar">
                        <label>Doctor name
                            <input [(ngModel)]="d.name" (ngModelChange)="persist()" [disabled]="running" dir="auto" style="width:220px" />
                        </label>
                        <button class="ghost" (click)="removeDoctor(d)" [disabled]="running">Remove doctor</button>
                    </div>
                    <div class="bar">
                        <label class="grow">Lecture names of this doctor (one per line, in order)
                            <textarea [(ngModel)]="d.names" rows="3" dir="auto" [disabled]="running" style="width:100%" placeholder="Lecture 1&#10;Lecture 2&#10;Lecture 3"></textarea>
                        </label>
                        <button (click)="addLectures(d)" [disabled]="running || !(d.names || '').trim()">Add these lectures</button>
                        @if (d.lectures.length) {
                            <label>Or choose ALL the PDFs at once (matched in order to the lectures that have no file yet)
                                <input type="file" multiple accept="application/pdf,image/*" [disabled]="running" (change)="assignMany(d, $event)" />
                            </label>
                        }
                    </div>
                    @for (l of d.lectures; track l.id) {
                        <div class="lec-row">
                            <input [(ngModel)]="l.name" (ngModelChange)="persist()" [disabled]="running || l.status==='done'" dir="auto" />
                            @if (l.fileName) { <span class="small">{{ l.fileName }} · {{ mb(l.size) }} MB</span> }
                            <span class="chip" [attr.data-s]="l.status">{{ l.status }}</span>
                            @if (!l.file && l.status !== 'done' && l.status !== 'review') {
                                <input type="file" accept="application/pdf,image/*" [disabled]="running" (change)="reattach(l, $event)" />
                            }
                            <button class="ghost" (click)="removeLecture(d, l)" [disabled]="running">✕</button>
                            @if (l.msg) { <span class="small" [class.bad]="l.status==='error'">{{ l.msg }}</span> }
                        </div>
                    }
                </div>
            }
        </section>

        <!-- ============ 3. SETTINGS ============ -->
        <section class="panel">
            <div class="h"><b>3 · How the AI should work</b></div>
            <div class="bar">
                <label class="grow">Instructions for the AI (optional)
                    <textarea [(ngModel)]="instructions" (ngModelChange)="saveSettings()" rows="3" dir="auto" style="width:100%"
                        placeholder="e.g. Write the cards in Arabic, keep medical terms in English, focus on exam facts…"></textarea>
                </label>
                <label>Cards per lecture
                    <input type="number" min="1" max="400" [(ngModel)]="cardCount" (ngModelChange)="saveSettings()" placeholder="Auto" style="width:90px" />
                    <span class="hint">Empty = as many as the lecture needs</span>
                </label>
                <label>Completeness passes
                    <select [(ngModel)]="passes" (ngModelChange)="saveSettings()" style="width:150px">
                        <option [ngValue]="0">0 (fastest)</option>
                        <option [ngValue]="1">1 (recommended)</option>
                        <option [ngValue]="2">2 (most complete)</option>
                    </select>
                    <span class="hint">The AI re-reads the file and adds what it missed</span>
                </label>
                <label>Lectures in parallel
                    <select [(ngModel)]="parallel" (ngModelChange)="saveSettings()" style="width:90px">
                        <option [ngValue]="1">1</option><option [ngValue]="2">2</option><option [ngValue]="3">3</option>
                    </select>
                    <span class="hint">More = faster, uses keys faster</span>
                </label>
            </div>
            <div class="bar colors">
                <label class="check"><input type="checkbox" [(ngModel)]="colorize" (ngModelChange)="saveSettings()" /> AI colours the answers</label>
                <label>Answer colour <input type="color" [(ngModel)]="mainColor" (ngModelChange)="saveSettings()" [disabled]="!colorize" style="width:52px;height:34px;padding:0" /></label>
                <label>Key-term colour <input type="color" [(ngModel)]="hiColor" (ngModelChange)="saveSettings()" [disabled]="!colorize" style="width:52px;height:34px;padding:0" /></label>
                <label class="check"><input type="checkbox" [(ngModel)]="hideNew" (ngModelChange)="saveSettings()" /> Hide new folders from the app until I press Publish</label>
                <label class="check"><input type="checkbox" [(ngModel)]="autoApprove" (ngModelChange)="saveSettings()" /> Skip review: save every card automatically</label>
            </div>
        </section>

        <!-- ============ RUN ============ -->
        <section class="panel run">
            <button class="primary" (click)="start()" [disabled]="running || !canStart()">
                {{ running ? "Working…" : (hasProgress() ? "Resume" : "Start") }}
            </button>
            @if (running) { <button (click)="pause()">Pause</button><mat-spinner diameter="22"></mat-spinner> }
            <span class="small">{{ summary() }}</span>
            @if (banner) { <span class="warn">{{ banner }}</span> }
        </section>

        @if (log.length) {
            <details class="log"><summary>Activity log ({{ log.length }})</summary>
                @for (x of log; track $index) { <div>{{ x }}</div> }
            </details>
        }

        <!-- ============ 4. REVIEW ============ -->
        @if (reviewCount() > 0 || savedTotal() > 0) {
            <section class="panel">
                <div class="h"><b>4 · Review and approve</b>
                    <span class="small">{{ reviewCount() }} cards waiting · {{ savedTotal() }} saved</span>
                </div>
                <div class="bar">
                    <button class="primary" (click)="approveEverything()" [disabled]="saving || running || !reviewCount()">
                        {{ saving ? "Saving…" : "Approve everything (" + reviewCount() + ")" }}
                    </button>
                    @if (hideNew && allDone()) { <button class="primary" (click)="publish()" [disabled]="publishing">{{ publishing ? "Publishing…" : "Publish subject to the app" }}</button> }
                </div>
                @for (d of doctors; track d.id) {
                    @for (l of d.lectures; track l.id) {
                        @if (l.drafts.length || l.saved.length) {
                            <div class="lec">
                                <div class="lec-h" (click)="l.open = !l.open">
                                    <b dir="auto">{{ d.name }} › {{ l.name }}</b>
                                    <span class="chip" [attr.data-s]="l.status">{{ l.status }}</span>
                                    <span class="small">{{ l.drafts.length }} to review · {{ l.saved.length }} saved</span>
                                    <span class="grow"></span>
                                    <button (click)="$event.stopPropagation(); approveLecture(l)" [disabled]="saving || (running && l.status==='extracting') || !l.drafts.length">Approve lecture</button>
                                    <span>{{ l.open ? "▾" : "▸" }}</span>
                                </div>
                                @if (l.open) {
                                    <div class="grid">
                                        @for (c of l.drafts.slice(0, l.shown); track c; let i = $index) {
                                            <div class="card" [class.err]="c.status==='error'">
                                                <app-card-editor [(question)]="c.question" [(answer)]="c.answer" [apiKey]="pool.first()" [model]="MODEL"
                                                    [mainColor]="mainColor" [hiColor]="hiColor" [disabled]="c.status==='saving'"></app-card-editor>
                                                <div class="row">
                                                    <button (click)="rejectCard(l, c)" [disabled]="c.status==='saving'">Reject</button>
                                                    @if (c.msg) { <span class="small bad">{{ c.msg }}</span> }
                                                </div>
                                            </div>
                                        }
                                    </div>
                                    @if (l.drafts.length > l.shown) {
                                        <button (click)="l.shown = l.shown + 50">Show 50 more ({{ l.drafts.length - l.shown }} hidden)</button>
                                    }
                                }
                            </div>
                        }
                    }
                }
            </section>
        }
    `,
    styles: [`
        :host { display: block; padding: 8px 40px 40px; }
        .panel { background: #fff; border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 12px 16px; margin-bottom: 14px; box-shadow: var(--mk-shadow); }
        .h { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; margin-bottom: 8px; }
        .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 10px; }
        .bar label { display: flex; flex-direction: column; font-size: 12px; gap: 2px; }
        .bar .grow, .grow { flex: 1; min-width: 260px; }
        .check { flex-direction: row !important; align-items: center; gap: 6px; font-size: 13px !important; }
        .hint, .small { font-size: 11px; color: var(--mk-text-soft); }
        .warn { color: #92400e; font-size: 13px; } .bad { color: #b91c1c; }
        .keys { display: flex; flex-direction: column; gap: 4px; min-width: 300px; }
        .key { display: flex; gap: 10px; align-items: center; font-size: 12px; padding: 3px 8px; border-radius: 6px; background: #ecfdf5; border: 1px solid #a7f3d0; }
        .key.cool { background: #fffbeb; border-color: #fde68a; } .key.dead { background: #fef2f2; border-color: #fecaca; }
        .doc { border: 1px dashed #cbd5e1; border-radius: 10px; padding: 8px 12px; margin-bottom: 10px; }
        .lec-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; padding: 3px 0; }
        .lec-row input:not([type=file]) { width: 240px; }
        .chip { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #e5e7eb; }
        .chip[data-s=done] { background: #bbf7d0; } .chip[data-s=review] { background: #bfdbfe; }
        .chip[data-s=extracting], .chip[data-s=checking], .chip[data-s=saving] { background: #fde68a; } .chip[data-s=error] { background: #fecaca; }
        .run { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; position: sticky; top: 0; z-index: 5; }
        .log { font-size: 12px; margin-bottom: 14px; max-height: 220px; overflow: auto; background: #fff; border: 1px solid var(--mk-border); border-radius: 8px; padding: 6px 10px; }
        .lec { border: 1px solid var(--mk-border); border-radius: 10px; margin-bottom: 8px; }
        .lec-h { display: flex; gap: 10px; align-items: center; padding: 8px 12px; cursor: pointer; background: #f8fafc; border-radius: 10px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 10px; padding: 10px; }
        .card { border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 8px; display: flex; flex-direction: column; gap: 6px; background: #fff; }
        .card.err { border-color: #b91c1c; } .row { display: flex; gap: 8px; align-items: center; }
        button { cursor: pointer; padding: 6px 10px; } button.ghost { background: transparent; border: 1px solid var(--mk-border); border-radius: 8px; }
        .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; } .primary:disabled { opacity: .5; cursor: default; }
    `],
})
export class AutoImportComponent implements OnDestroy {
    readonly MODEL = "gemini-3.5-flash";
    private readonly BATCH = 25;
    pool = new KeyPool();
    keysText = "";
    subject = "";
    yearId: number | null = null;
    years: { id: number; title: string }[] = [];
    private roots: any[] = [];
    doctors: Doctor[] = [];
    instructions = ""; cardCount: number | null = null; passes = 1; parallel = 1;
    colorize = true; mainColor = "#009688"; hiColor = "#673ab7"; hideNew = false; autoApprove = false;
    running = false; saving = false; publishing = false; banner = ""; log: string[] = [];
    private wake: any = null;
    private subjectId: number | null = null;
    private persistTimer: any;
    private onUnload = (e: BeforeUnloadEvent) => {
        if (this.running || this.reviewCount() > 0) { e.preventDefault(); e.returnValue = ""; }
    };

    constructor(private http: HttpClient, private auth: AuthService) {
        this.keysText = this.pool.text();
        try {
            const c = JSON.parse(localStorage.getItem("ai_import_colors") || "null");
            if (c) { this.colorize = c.colorize !== false; this.mainColor = c.main || this.mainColor; this.hiColor = c.hi || this.hiColor; }
            this.instructions = localStorage.getItem("ai_import_instructions") || "";
            const s = JSON.parse(localStorage.getItem("auto_import_settings") || "null");
            if (s) { this.cardCount = s.cardCount ?? null; this.passes = s.passes ?? 1; this.parallel = s.parallel ?? 1; this.hideNew = !!s.hideNew; this.autoApprove = !!s.autoApprove; }
            const j = JSON.parse(localStorage.getItem(JOB_KEY) || "null");
            if (j) {
                this.subject = j.subject || ""; this.yearId = j.yearId ?? null; this.subjectId = j.subjectId ?? null; this.doctors = j.doctors ?? [];
                for (const d of this.doctors) for (const l of d.lectures) {
                    l.file = null; l.open = false; l.shown = 50;
                    if (l.status === "saving") l.status = "review";
                    if (["queued", "extracting", "checking", "error"].includes(l.status) && !l.extracted) {
                        l.status = "needs-file"; l.msg = "Choose this file again to continue";
                    } else if (["extracting", "checking", "error"].includes(l.status)) l.status = l.drafts.length ? "review" : "done";
                }
            }
        } catch {}
        window.addEventListener("beforeunload", this.onUnload);
        this.loadYears().catch(() => {});
    }
    ngOnDestroy() { window.removeEventListener("beforeunload", this.onUnload); }

    // ---------- years and subjects ----------
    async loadYears() {
        this.roots = await this.hierarchy();
        this.years = this.roots.filter((r) => r.by_admin !== false).map((r) => ({ id: r.id, title: r.title }));
    }
    subjectOptions(): string[] {
        const y = this.roots.find((r) => r.id === this.yearId);
        return (y?.children ?? []).filter((c: any) => c.by_admin !== false).map((c: any) => c.title);
    }

    // ---------- small helpers ----------
    label = keyLabel;
    mb(n: number) { return (n / 1048576).toFixed(1); }
    backIn(t: number) { const s = Math.max(0, Math.round((t - Date.now()) / 1000)); return s > 3600 ? Math.round(s / 3600) + "h" : s > 60 ? Math.round(s / 60) + "m" : s + "s"; }
    private say(m: string) { this.log = [`${new Date().toLocaleTimeString()}  ${m}`, ...this.log].slice(0, 300); }
    applyKeys() { this.pool.setFromText(this.keysText); }
    persist() {
        clearTimeout(this.persistTimer);
        this.persistTimer = setTimeout(() => {
            try {
                const doctors = this.doctors.map((d) => ({ ...d, lectures: d.lectures.map(({ file, ...l }) => l) }));
                localStorage.setItem(JOB_KEY, JSON.stringify({ subject: this.subject, yearId: this.yearId, subjectId: this.subjectId, doctors }));
            } catch { /* storage full: work continues, just not restorable */ }
        }, 400);
    }
    saveSettings() {
        try {
            localStorage.setItem("ai_import_instructions", this.instructions);
            localStorage.setItem("ai_import_colors", JSON.stringify({ colorize: this.colorize, main: this.mainColor, hi: this.hiColor }));
            localStorage.setItem("auto_import_settings", JSON.stringify({ cardCount: this.cardCount, passes: this.passes, parallel: this.parallel, hideNew: this.hideNew, autoApprove: this.autoApprove }));
        } catch {}
    }
    allLectures() { return this.doctors.flatMap((d) => d.lectures.map((l) => ({ d, l }))); }
    reviewCount() { return this.doctors.reduce((n, d) => n + d.lectures.reduce((m, l) => m + l.drafts.length, 0), 0); }
    savedTotal() { return this.doctors.reduce((n, d) => n + d.lectures.reduce((m, l) => m + l.saved.length, 0), 0); }
    allDone() { return this.allLectures().length > 0 && this.allLectures().every(({ l }) => l.status === "done"); }
    hasProgress() { return this.allLectures().some(({ l }) => l.status !== "queued"); }
    canStart() {
        return this.yearId != null && !!this.subject.trim() && this.pool.keys.some((k) => !k.dead) &&
            this.allLectures().some(({ l }) => l.status === "queued" || (l.status === "error" && l.file));
    }
    summary() {
        const all = this.allLectures();
        const done = all.filter(({ l }) => ["review", "done"].includes(l.status)).length;
        return all.length ? `${done}/${all.length} lectures extracted · ${this.reviewCount()} cards to review · ${this.savedTotal()} saved` : "Add a subject, a doctor and lecture files to begin.";
    }

    // ---------- structure editing ----------
    addDoctor() { this.doctors.push({ id: uid(), name: "", deckId: null, lectures: [] }); this.persist(); }
    removeDoctor(d: Doctor) { this.doctors = this.doctors.filter((x) => x !== d); this.persist(); }
    removeLecture(d: Doctor, l: Lecture) { d.lectures = d.lectures.filter((x) => x !== l); this.persist(); }
    resetJob() {
        if (this.reviewCount() && !confirm("There are cards still waiting for review. Throw them away and start a new subject?")) return;
        this.doctors = []; this.subject = ""; this.yearId = null; this.subjectId = null; this.log = []; this.banner = "";
        try { localStorage.removeItem(JOB_KEY); } catch {}
    }
    private newLecture(name: string): Lecture {
        return { id: uid(), name, fileName: "", size: 0, file: null, status: "needs-file", msg: "Choose the PDF for this lecture", progress: "", drafts: [], saved: [], rejected: [], deckId: null, open: false, shown: 50, extracted: false };
    }
    addLectures(d: Doctor) {
        const names = (d.names ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
        for (const n of names) if (!d.lectures.some((l) => l.name.trim().toLowerCase() === n.toLowerCase())) d.lectures.push(this.newLecture(n));
        d.names = ""; this.persist();
    }
    private setFile(l: Lecture, f: File) {
        if (!(f.type === "application/pdf" || f.type.startsWith("image/"))) { l.status = "error"; l.msg = "Only PDF or image files are supported."; return; }
        l.fileName = f.name; l.size = f.size;
        if (f.size > MAX_BYTES) { l.file = null; l.status = "error"; l.msg = "File is over 18 MB, the AI cannot take it. Split the PDF into parts."; return; }
        l.file = f; l.status = "queued"; l.msg = "";
    }
    reattach(l: Lecture, ev: Event) {
        const input = ev.target as HTMLInputElement;
        const f = input.files?.[0];
        if (f) { this.setFile(l, f); this.persist(); }
        input.value = "";
    }
    /** Many files at once: matched in order to this doctor's lectures that still have no file. */
    assignMany(d: Doctor, ev: Event) {
        const input = ev.target as HTMLInputElement;
        const files = Array.from(input.files ?? []).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const empty = d.lectures.filter((l) => !l.file && l.status !== "done" && l.status !== "review");
        files.slice(0, empty.length).forEach((f, i) => this.setFile(empty[i], f));
        if (files.length !== empty.length) this.say(`${d.name}: you chose ${files.length} files for ${empty.length} lectures without a file. Check the matching below.`);
        input.value = ""; this.persist();
    }

    // ---------- backend: decks and cards ----------
    private headers() { return { "Content-Type": "application/json", Authorization: `${this.auth.getToken()}` }; }
    private async hierarchy(): Promise<any[]> { return (await firstValueFrom(this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`))) ?? []; }
    private childrenOf(roots: any[], parentId: number | null): any[] {
        if (parentId == null) return roots;
        const find = (ns: any[]): any => { for (const n of ns ?? []) { if (n.id === parentId) return n; const h = find(n.children); if (h) return h; } };
        return find(roots)?.children ?? [];
    }
    private async ensureDeck(title: string, type: "PACKAGE_DECK" | "CARDS_DECK", parentId: number | null, order: number): Promise<number> {
        const t = title.trim();
        const match = (roots: any[]) => this.childrenOf(roots, parentId).find((n: any) => n.by_admin !== false && String(n.title).trim().toLowerCase() === t.toLowerCase());
        const hit = match(await this.hierarchy());
        if (hit) { this.say(`Using existing folder "${t}"`); return hit.id; }
        const body: any = { title: t, type, order, visible: !this.hideNew, public: false };
        if (parentId != null) body.parent_id = parentId;
        const res = await fetch(`${ENV.BASE_URL}/decks/`, { method: "POST", headers: this.headers(), body: JSON.stringify(body) });
        if (!res.ok) throw new Error(`Could not create "${t}" (${res.status})`);
        let id: any; try { const j = await res.json(); id = j?.id ?? j?.data?.id; } catch {}
        if (!id) id = match(await this.hierarchy())?.id;
        if (!id) throw new Error(`Created "${t}" but could not find its id`);
        this.say(`Created ${type === "PACKAGE_DECK" ? "package" : "deck"} "${t}"`);
        return id;
    }
    private async buildFolders() {
        this.subjectId = await this.ensureDeck(this.subject, "PACKAGE_DECK", this.yearId, 0);
        let di = 0;
        for (const d of this.doctors) {
            di++;
            const todo = d.lectures.filter((l) => l.file && l.deckId == null && l.name.trim() && l.status === "queued");
            if (!d.name.trim() || !todo.length) continue;
            d.deckId = d.deckId ?? (await this.ensureDeck(d.name, "PACKAGE_DECK", this.subjectId, di));
            for (const l of todo) l.deckId = await this.ensureDeck(l.name, "CARDS_DECK", d.deckId, d.lectures.indexOf(l) + 1);
        }
        this.loadYears().catch(() => {});
        this.persist();
    }

    // ---------- AI ----------
    private styleParts(): string[] {
        const out: string[] = [];
        if (this.colorize) out.push(`Formatting: the text of "question" and "answer" is simple HTML. Use ONLY the tags <b>, <i>, <u>, <br> and <span style="color: #rrggbb;">, and keep it valid.
- "question": wrap the whole question in <b>...</b>, with no colour.
- "answer": wrap the whole answer as <span style="color: ${this.mainColor};"><b>...</b></span>.
- Inside the answer, YOU decide which 1-3 words matter most (the actual answer term, a drug or structure name, a key number, a critical qualifier) and wrap only those in <span style="color: ${this.hiColor};">...</span> inside the answer. Never colour the whole answer with that second colour.
- Use only these two colours, ${this.mainColor} and ${this.hiColor}.`);
        if (this.instructions.trim()) out.push(`Extra instructions from the user (follow them, but still return ONLY the JSON in the shape above):\n${this.instructions.trim()}`);
        return out;
    }
    private ctx(d: Doctor, l: Lecture) { return `Context: subject "${this.subject}", lecturer "${d.name}", lecture "${l.name}".`; }
    private readonly BASE = `You are helping build flashcards for a medical-education app from the attached document/image.
Read all the content and extract the important, testable facts as flashcards.
Skip filler text, headers, and anything too trivial to quiz on.
Prefer clear, atomic questions (one fact per card) over broad ones. Take facts from the document only; never invent anything.
Return ONLY a JSON array, no markdown fences, no commentary, in this exact shape:
[ { "question": "...", "answer": "..." } ]`;
    private covered(l: Lecture) { return [...l.saved, ...l.drafts.map((x) => ({ q: plain(x.question), a: plain(x.answer) }))]; }
    private cardsPrompt(d: Doctor, l: Lecture, want: number, target: number) {
        const have = this.covered(l);
        const p = [this.BASE, this.ctx(d, l)];
        if (want > 0) p.push(`Create exactly ${want} NEW flashcards in this request (overall goal: ${target} cards from this material). Cover different facts from the cards already created. If the material has no more testable facts, return fewer or []. Never pad with trivial cards.`);
        else if (have.length) p.push("Continue: write cards for every testable fact NOT yet covered by the cards below. Return [] if everything is covered.");
        if (have.length) p.push("Already created (do NOT repeat or rephrase):\n" + have.map((c) => "- " + c.q.slice(0, 90)).join("\n"));
        return [...p, ...this.styleParts()].join("\n\n");
    }
    private addDrafts(l: Lecture, cards: any[], max: number) {
        const seen = new Set([...l.saved.map((s) => s.q), ...l.drafts.map((x) => plain(x.question)), ...l.rejected].map((x) => x.toLowerCase()));
        let n = 0;
        for (const c of cards ?? []) {
            if (n >= max) break;
            if (typeof c?.question !== "string" || typeof c?.answer !== "string") continue;
            const k = plain(c.question).toLowerCase();
            if (!k || seen.has(k)) continue;
            seen.add(k); n++;
            l.drafts.push({ question: this.colorize ? cleanCardHtml(c.question) : c.question, answer: this.colorize ? cleanCardHtml(c.answer) : c.answer, status: "pending", msg: "" });
        }
        return n;
    }
    private ai(prompt: string, src: { base64: string; mime: string }, schema?: any) {
        return this.pool.run((key) => geminiJson({ apiKey: key, model: this.MODEL, prompt, file: src, schema, fast: true }));
    }
    private chk() { if (this.pool.stopped) throw new PoolStopped("Paused"); }

    private async extract(d: Doctor, l: Lecture, src: { base64: string; mime: string }) {
        const target = Math.floor(Number(this.cardCount)) || 0;
        const have = () => l.drafts.length + l.saved.length;
        if (target > 0) {
            let round = 0, empty = 0;
            while (have() < target && empty < 2 && round < Math.ceil(target / this.BATCH) + 4) {
                this.chk(); round++;
                l.progress = `${have()}/${target} cards`;
                const want = Math.min(this.BATCH, target - have());
                const { data } = await this.ai(this.cardsPrompt(d, l, want, target), src);
                const n = this.addDrafts(l, Array.isArray(data) ? data : [], want);
                empty = n === 0 ? empty + 1 : 0; this.persist();
            }
        } else {
            for (let round = 0; round < 8; round++) {
                this.chk();
                l.progress = `${have()} cards so far`;
                const { data, truncated } = await this.ai(this.cardsPrompt(d, l, 0, 0), src);
                const n = this.addDrafts(l, Array.isArray(data) ? data : [], Infinity);
                this.persist();
                if (!truncated || n === 0) break; // the AI finished (not cut off), or nothing new
            }
        }
    }

    private async audit(d: Doctor, l: Lecture, src: { base64: string; mime: string }) {
        for (let pass = 1; pass <= this.passes; pass++) {
            this.chk();
            l.status = "checking"; l.progress = `completeness pass ${pass}/${this.passes}`;
            const made = this.covered(l).map((c, i) => `${i + 1}. ${c.q.slice(0, 120)} => ${c.a.slice(0, 80)}`).join("\n");
            const rej = l.rejected.length ? `\nThe user REJECTED these on purpose, do not report their topics as missed:\n${l.rejected.map((q) => "- " + q.slice(0, 90)).join("\n")}` : "";
            const { data } = await this.ai(`You are auditing flashcards made from the attached document/image. ${this.ctx(d, l)}

Flashcards already made (question => short answer):
${made}
${rej}

Read the attached document again from start to end. Find every important, testable fact, definition, list item, number, mechanism, classification or exception that NO card above covers, even partly. A fact counts as covered if a card tests it, even if worded differently. Ignore headers, filler and trivial details.
List at most 40 missed items, most important first. In "detail" quote the key facts from the document so cards can be written from it. "location" is the page or section. "coverage_percent" is your honest estimate (0-100). Write in the document's language. Return ONLY JSON.`, src, {
                type: "OBJECT",
                properties: { coverage_percent: { type: "NUMBER" }, missed: { type: "ARRAY", items: { type: "OBJECT", properties: { location: { type: "STRING" }, topic: { type: "STRING" }, detail: { type: "STRING" } }, required: ["location", "topic", "detail"] } } },
                required: ["coverage_percent", "missed"],
            });
            const missed: Missed[] = (Array.isArray(data?.missed) ? data.missed : []).filter((m: any) => m && typeof m.detail === "string");
            if (!missed.length || Number(data?.coverage_percent) >= 96) { this.say(`${l.name}: complete (pass ${pass})`); break; }
            l.status = "extracting";
            let added = 0;
            for (let i = 0; i < missed.length; i += 12) {
                this.chk();
                const chunk = missed.slice(i, i + 12);
                const prompt = [`You are helping build flashcards for a medical-education app from the attached document/image. ${this.ctx(d, l)}
An earlier pass already made cards, but the information below was MISSED. Find each item in the document (use the location hint) and write flashcards that cover it completely. Never invent anything. One item can need more than one card.
Return ONLY a JSON array: [ { "question": "...", "answer": "..." } ]`,
                    "Missed information:\n" + chunk.map((m) => `- [${m.location}] ${m.topic}: ${m.detail}`).join("\n"),
                    "Already created (do NOT repeat):\n" + this.covered(l).map((c) => "- " + c.q.slice(0, 90)).join("\n"), ...this.styleParts()].join("\n\n");
                const r = await this.ai(prompt, src);
                added += this.addDrafts(l, Array.isArray(r.data) ? r.data : [], Infinity); this.persist();
            }
            this.say(`${l.name}: pass ${pass} added ${added} cards`);
            if (!added) break;
        }
    }

    private async processLecture(d: Doctor, l: Lecture) {
        if (!l.file) { l.status = "needs-file"; return; }
        l.status = "extracting"; l.msg = "";
        try {
            const base64: string = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(l.file!); });
            const src = { base64, mime: l.file.type };
            await this.extract(d, l, src);
            if (this.passes > 0 && l.drafts.length + l.saved.length > 0) await this.audit(d, l, src);
            l.extracted = true; l.status = "review"; l.progress = "";
            this.say(`${l.name}: ${l.drafts.length} cards ready`);
            this.persist();
            if (this.autoApprove) await this.approveLecture(l);
        } catch (e: any) {
            if (e instanceof PoolStopped) { l.status = "queued"; l.msg = "Paused: will continue where it stopped"; }
            else if (e instanceof PoolExhausted) { l.status = "queued"; l.msg = "Waiting for a working key"; throw e; }
            else { l.status = "error"; l.msg = String(e?.message || e); this.say(`${l.name}: ${l.msg}`); }
            this.persist();
        }
    }

    // ---------- run control ----------
    async start() {
        this.applyKeys();
        this.banner = ""; this.running = true; this.pool.stopped = false;
        try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch {}
        try { this.wake = await (navigator as any).wakeLock?.request("screen"); } catch {}
        try {
            this.say("Preparing folders…");
            await this.buildFolders();
            const queue = this.allLectures().filter(({ l }) => (l.status === "queued" || (l.status === "error" && l.file)) && l.deckId != null);
            let next = 0, exhausted = false;
            const worker = async () => {
                while (!this.pool.stopped && !exhausted) {
                    const job = queue[next++];
                    if (!job) return;
                    try { await this.processLecture(job.d, job.l); }
                    catch (e) { if (e instanceof PoolExhausted) { exhausted = true; this.banner = e.message; this.pool.stopped = true; } }
                }
            };
            await Promise.all(Array.from({ length: Math.min(this.parallel, Math.max(1, queue.length)) }, worker));
            this.finish(exhausted ? this.banner : this.pool.stopped ? "Paused. Press Resume to continue." : "All lectures extracted. Time to review.");
        } catch (e: any) {
            this.banner = String(e?.message || e); this.finish(this.banner);
        }
    }
    pause() { this.pool.stopped = true; this.banner = "Pausing after the current step…"; }
    private finish(msg: string) {
        this.running = false; this.pool.stopped = false; this.banner = msg;
        try { this.wake?.release(); } catch {}
        document.title = "✅ " + msg;
        try { if ("Notification" in window && Notification.permission === "granted") new Notification("Auto Import", { body: msg }); } catch {}
        this.persist();
    }

    // ---------- review / approve ----------
    rejectCard(l: Lecture, c: Draft) {
        l.rejected.push(plain(c.question));
        l.drafts = l.drafts.filter((x) => x !== c); this.persist();
    }
    async approveLecture(l: Lecture) {
        if (l.deckId == null) return;
        const prev = l.status; l.status = "saving"; this.saving = true;
        let fails = 0;
        for (const c of [...l.drafts]) {
            if (c.status === "saving" || c.status === "saved") continue;
            c.status = "saving"; c.msg = "";
            try {
                const res = await fetch(`${ENV.BASE_URL}/cards/${l.deckId}`, {
                    method: "POST", headers: this.headers(),
                    body: JSON.stringify({ type: "BASIC", data: { front: { text: c.question, size: 14, align: "center" }, back: { text: c.answer, size: 14, align: "center" } } }),
                });
                if (!res.ok) throw new Error(`save failed (${res.status})`);
                c.status = "saved"; fails = 0;
                l.saved.push({ q: plain(c.question), a: plain(c.answer) });
                l.drafts = l.drafts.filter((x) => x !== c);
            } catch (e: any) {
                c.status = "error"; c.msg = String(e?.message || e);
                if (++fails >= 3) { l.msg = "Saving stopped: the server keeps failing. Try again in a minute."; break; }
            }
        }
        l.status = l.drafts.length ? (prev === "saving" ? "review" : prev) : "done";
        if (l.drafts.length) l.status = "review";
        this.saving = this.doctors.some((d) => d.lectures.some((x) => x.status === "saving"));
        this.persist();
    }
    async approveEverything() {
        this.saving = true;
        for (const { l } of this.allLectures()) if (l.drafts.length && !["extracting", "checking"].includes(l.status)) await this.approveLecture(l);
        this.saving = false;
    }
    async publish() {
        this.publishing = true;
        try {
            const ids = [this.subjectId, ...this.doctors.flatMap((d) => [d.deckId, ...d.lectures.map((l) => l.deckId)])].filter((x): x is number => x != null);
            for (const id of ids) await fetch(`${ENV.BASE_URL}/decks/${id}`, { method: "PUT", headers: this.headers(), body: JSON.stringify({ visible: true }) });
            this.banner = "Published: the subject is now visible in the app."; this.say(this.banner);
        } catch (e: any) { this.banner = "Publish failed: " + String(e?.message || e); }
        this.publishing = false;
    }
}
