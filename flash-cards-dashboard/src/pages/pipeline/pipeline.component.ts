import { Component, OnDestroy } from "@angular/core";  
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";
import { geminiJson } from "../../utils/gemini-json";
import { KeyPool } from "../../utils/key-pool";
import { fmtDuration, fmtEstimate } from "../../utils/duration";
import { JobEstimateComponent } from "../../components/job-estimate/job-estimate.component";

interface Lec { id: string; name: string; file: File | null; naming?: boolean }
interface Doc { id: string; name: string; names: string; lectures: Lec[]; styleText: string; styleFile: File | null; zipMsg?: string; over?: boolean }
const uid = () => Math.random().toString(36).slice(2, 9);
const MAX_BYTES = 18 * 1024 * 1024, MAX_TITLE = 60;

// One workflow, runs ON THE SERVER: create cards -> AI polish (review, fix, duplicates) -> pictures -> report.
// This page only sends the files + settings, then shows progress and the final report.
@Component({
    selector: "app-pipeline",
    standalone: true,
    imports: [CommonModule, FormsModule, JobEstimateComponent],
    template: `
        <section class="panel">
            <div class="h"><b>Server pipeline</b>
                <span class="small">Upload once, close the browser. The server creates the cards, the second AI polishes them, adds pictures and prepares a report.</span></div>
            @if (keys.length === 0) { <div class="bad">The server has no AI keys yet. Add them below.</div> }
            @else { <div class="small">Server keys: {{ keysText() }}. If one fails the next one is used, until all are used up.</div> }
        </section>

        <section class="panel">
            <div class="h"><b>AI keys</b><span class="small">Saved on the server. Add as many as you like.</span></div>
            <div class="bar">
                <label class="grow">Paste keys (one per line). Gemini as is, Mistral as mistral:KEY, Claude as sk-ant-…
                    <textarea [(ngModel)]="newKeys" rows="3" style="width:100%" dir="ltr"></textarea></label>
                <label>Use for
                    <select [(ngModel)]="newRole" style="width:170px">
                        <option value="any">Any job</option><option value="write">Creating cards</option>
                        <option value="review">Reviewing cards</option><option value="pics">Pictures</option></select></label>
                <button class="primary" (click)="addKeys()" [disabled]="!newKeys.trim()">Add keys</button>
                <button (click)="reviveKeys()" [disabled]="!keys.length">Retry all keys</button>
            </div>
            @for (k of keys; track $index) {
                <div class="row">
                    <code>{{ k.label }}</code><span class="chip" [attr.data-s]="k.state === 'ready' ? 'done' : k.state === 'cooling' ? 'waiting' : 'error'">{{ k.state }}</span>
                    <span class="small">{{ k.role }} · {{ k.ok }} ok @if (k.reason) { · {{ k.reason }} }</span>
                    @if (k.id) { <button class="ghost" (click)="removeKey(k)">Remove</button> } @else { <span class="small">(from Render settings)</span> }
                </div>
            }
        </section>

        <section class="panel">
            <div class="bar">
                <label>Year
                    <select [(ngModel)]="yearId" style="min-width:200px" dir="auto">
                        <option [ngValue]="null">Choose the year…</option>
                        @for (y of years; track y.id) { <option [ngValue]="y.id">{{ y.title }}</option> }
                    </select></label>
                <label>Subject (max {{ MAX_TITLE }} characters)
                    <input [(ngModel)]="subject" dir="auto" list="subj" style="width:240px" />
                    <datalist id="subj">@for (t of subjectOptions(); track t) { <option [value]="t"></option> }</datalist></label>
                <button (click)="addDoctor()">+ Add doctor</button>
            </div>
            @for (d of doctors; track d.id) {
                <div class="doc">
                    <div class="bar">
                        <label>Doctor name <input [(ngModel)]="d.name" dir="auto" style="width:220px" /></label>
                        <button class="ghost" (click)="rmDoctor(d)">Remove doctor</button>
                    </div>
                    <div class="drop" [class.over]="d.over" (dragover)="$event.preventDefault(); d.over = true" (dragleave)="d.over = false" (drop)="onDrop(d, $event)">
                        <b>Drop the ZIP of lectures here</b>
                        <span class="small">The AI reads each file and writes the lecture names for you. You can also drop PDFs directly.</span>
                        <input type="file" accept=".zip,application/zip,application/pdf,image/*" multiple (change)="onPick(d, $event)" />
                        @if (d.zipMsg) { <span class="small">{{ d.zipMsg }}</span> }
                    </div>
                    <div class="bar">
                        <label class="grow">…or type your lecture list (one name per line)
                            <textarea [(ngModel)]="d.names" rows="5" dir="auto" style="width:100%" placeholder="1. Introduction&#10;2. Cell injury&#10;3. Inflammation"></textarea></label>
                        <button class="primary" (click)="addLectures(d)" [disabled]="!d.names.trim()">Make lectures from this list</button>
                        @if (d.lectures.length) {
                            <label>Choose ALL the PDFs at once (matched in order)
                                <input type="file" multiple accept="application/pdf,image/*" (change)="assignMany(d, $event)" /></label>
                        }
                    </div>
                    <div class="bar">
                        <label class="grow">Previous questions of this doctor (optional: the AI learns how he asks)
                            <textarea [(ngModel)]="d.styleText" rows="3" dir="auto" style="width:100%" placeholder="Paste old exam questions here…"></textarea></label>
                        <label>…or a file of previous questions
                            <input type="file" accept="application/pdf,image/*" (change)="styleOne(d, $event)" /></label>
                        @if (d.styleFile) { <span class="small">{{ d.styleFile.name }} <a (click)="d.styleFile = null" style="cursor:pointer">✕</a></span> }
                    </div>
                    @for (l of d.lectures; track l.id) {
                        <div class="row">
                            <input [(ngModel)]="l.name" dir="auto" style="width:240px" />
                            @if (l.naming) { <span class="small">✨ AI is naming…</span> }
                            <span class="small">{{ l.file ? l.file.name + " · " + mb(l.file.size) + " MB" : "no file yet" }}</span>
                            @if (!l.file) { <input type="file" accept="application/pdf,image/*" (change)="one(l, $event)" /> }
                            <button class="ghost" (click)="rmLecture(d, l)">✕</button>
                        </div>
                    }
                </div>
            }
        </section>

        <section class="panel">
            <div class="bar">
                <label class="grow">Instructions for the AI (optional)
                    <textarea [(ngModel)]="instructions" rows="3" dir="auto" style="width:100%"></textarea></label>
                <label>Cards per lecture <input type="number" min="1" max="400" [(ngModel)]="cardCount" placeholder="Auto" style="width:90px" /></label>
                <label>Completeness passes
                    <select [(ngModel)]="passes" style="width:70px"><option [ngValue]="0">0</option><option [ngValue]="1">1</option><option [ngValue]="2">2</option></select></label>
                <label>Auto-apply fixes / pictures from confidence <input type="number" min="50" max="100" [(ngModel)]="threshold" style="width:80px" /></label>
                <label>Auto-add pictures from confidence <input type="number" min="40" max="100" [(ngModel)]="pictureThreshold" [disabled]="!photos" style="width:80px" /></label>
                <label>Auto-delete only from confidence <input type="number" min="70" max="100" [(ngModel)]="deleteThreshold" style="width:80px" /></label>
            </div>
            <div class="bar">
                <label class="check"><input type="checkbox" [(ngModel)]="colorize" /> AI colours the answers</label>
                <input type="color" [(ngModel)]="mainColor" [disabled]="!colorize" style="width:52px;height:34px;padding:0" />
                <input type="color" [(ngModel)]="hiColor" [disabled]="!colorize" style="width:52px;height:34px;padding:0" />
                <label class="check"><input type="checkbox" [(ngModel)]="polishWithFile" /> Reviewer checks cards against the lecture file</label>
                <label class="check"><input type="checkbox" [(ngModel)]="cutout" [disabled]="!photos" /> Remove plain white picture backgrounds</label>
                <label>Pictures for new cards
                    <select [(ngModel)]="photos" (ngModelChange)="onPhotosChange()"><option [ngValue]="true">Web photos + 3D models</option><option [ngValue]="false">3D models only (no web photos)</option></select></label>
                <label>3D models from the library
                    <select [(ngModel)]="models3dMode"><option value="anatomy">Anatomy decks only (AI decides)</option><option value="all">Every deck</option><option value="off" [disabled]="!photos">Off</option></select></label>
                <label class="check"><input type="checkbox" [(ngModel)]="replacePhotos" [disabled]="models3dMode === 'off'" /> Also add a model to cards that already have a picture</label>
                <label class="check"><input type="checkbox" [(ngModel)]="modelBones" [disabled]="models3dMode === 'off'" /> Show a muscle together with the bones it attaches to</label>
                <label>3D model shows on the
                    <select [(ngModel)]="modelSide" [disabled]="models3dMode === 'off'"><option value="back">back (with the answer)</option><option value="front">front (with the question)</option></select></label>
                <label>Lectures at the same time
                    <select [(ngModel)]="parallel" style="width:70px"><option [ngValue]="1">1</option><option [ngValue]="2">2</option><option [ngValue]="3">3</option></select></label>
                <label class="check"><input type="checkbox" [(ngModel)]="hideNew" /> Hide new folders until everything is finished</label>
            </div>
            <app-job-estimate [request]="estimateRequest"></app-job-estimate>
            <div class="bar">
                <label>Start at (optional, leave empty to start now)
                    <input type="datetime-local" [(ngModel)]="runAt" /></label>
                <button class="primary" (click)="submit()" [disabled]="sending || !canStart()">{{ sending ? sendMsg : runAt ? "Upload and schedule" : "Send to the server and start" }}</button>
                @if (error) { <span class="bad">{{ error }}</span> }
                @if (startedMsg && !error) { <span class="small">{{ startedMsg }}</span> }
            </div>
        </section>

        <section class="panel">
            <div class="h"><b>Jobs</b><button class="ghost" (click)="refresh()">Refresh</button></div>
            @for (j of jobs; track j.id) {
                <div class="job">
                    <div class="bar">
                        <b dir="auto">#{{ j.id }} · {{ j.title }}</b>
                        <span class="chip" [attr.data-s]="j.status">{{ j.status }}</span>
                        <span class="small">{{ j.done }}/{{ j.total }} lectures · {{ j.cards }} cards</span>
                        @if (j.estimate && ["running", "queued", "scheduled", "waiting", "paused"].includes(j.status)) { <span class="small" [title]="'Estimated when the job was started'">⏱ ≈ {{ dur(j.estimate.seconds) }}@if (j.status === "running") { · about {{ left(j) }} left }</span> }
                        @if (j.status === "scheduled" && j.runAt) { <span class="small">starts {{ j.runAt | date: 'medium' }}</span> }
                        <span class="grow"></span>
                        @if (j.status === "running" || j.status === "queued" || j.status === "scheduled") { <button (click)="act(j, 'pause')">{{ j.status === "scheduled" ? "Cancel schedule" : "Pause" }}</button> }
                        @if (j.status === "scheduled") { <button (click)="act(j, 'start')">Start now</button> }
                        @if (["paused", "waiting", "error", "done"].includes(j.status) && j.done < j.total) { <button (click)="act(j, 'start')">Resume</button> }
                        @if (j.status === "done" || j.status === "error") { <button class="primary" (click)="openReport(j)">Open report</button> }
                        <button class="ghost" (click)="open[j.id] = !open[j.id]">{{ open[j.id] ? "Hide" : "Details" }}</button>
                        <button class="ghost" (click)="del(j)">Delete</button>
                    </div>
                    @if (j.message) { <div class="small" [class.bad]="j.status === 'error'">{{ j.message }}</div> }
                    @if (open[j.id]) {
                        @for (l of j.lectures; track l.id) { <div class="small">{{ l.name }} — {{ l.status }} {{ l.progress }} {{ l.msg }} ({{ l.cards }} cards)</div> }
                        @if (logs[j.id]?.length) { <details open class="log"><summary>Activity</summary>@for (x of logs[j.id]; track $index) { <div>{{ x }}</div> }</details> }
                    }
                </div>
            } @empty { <div class="small">No jobs yet.</div> }
        </section>

        @if (report) {
            <div class="overlay" (click)="report = null">
                <div class="win" (click)="$event.stopPropagation()">
                    <div class="bar"><b>Report · {{ report.title }}</b><span class="grow"></span>
                        <button (click)="print()">Print / save PDF</button><button class="ghost" (click)="report = null">Close</button></div>
                    <div class="stats">
                        <div><b>{{ report.totals.lecturesDone }}/{{ report.totals.lectures }}</b>lectures</div>
                        <div><b>{{ report.totals.cards }}</b>cards now</div>
                        <div><b>{{ report.totals.fixed }}</b>fixed</div>
                        <div><b>{{ report.totals.deleted }}</b>deleted</div>
                        <div><b>{{ report.totals.models || 0 }}</b>3D models</div>
                        <div><b>{{ report.totals.pictures }}</b>pictures</div>
                        <div><b>{{ report.totals.attention }}</b>need you</div>
                    </div>
                    <div class="small">Finished {{ report.finishedAt | date: 'medium' }} · applied from confidence {{ report.settings.threshold }}, deleted from {{ report.settings.deleteThreshold }}</div>
                    @if (report.styles?.length) {
                        <details class="lec"><summary><b>Exam style learned from previous questions</b></summary>
                            @for (x of report.styles; track $index) { <h4 dir="auto">{{ x.doctor }}</h4><div class="small" dir="auto" style="white-space:pre-wrap">{{ x.guide }}</div> }
                        </details>
                    }
                    @for (l of report.lectures; track $index) {
                        <details class="lec" [open]="l.error || l.lowConf?.length">
                            <summary><b dir="auto">{{ l.doctor }} › {{ l.name }}</b> — {{ l.status }} · {{ l.cards }} cards · {{ l.fixes?.length || 0 }} fixed · {{ l.deleted?.length || 0 }} deleted · {{ l.models?.length || 0 }} 3D models · {{ l.pictures?.length || 0 }} pictures · {{ l.lowConf?.length || 0 }} for you</summary>
                            @if (l.error) { <div class="bad">{{ l.error }}</div> }
                            @if (l.fixes?.length) { <h4>Fixed</h4>
                                @for (x of l.fixes; track x.id) { <div class="item" dir="auto"><s>{{ x.q }} → {{ x.a }}</s><br>{{ x.newQ }} → {{ x.newA }}<br><span class="small">{{ x.reason }} ({{ x.conf }}%)</span></div> } }
                            @if (l.deleted?.length) { <h4>Deleted (text kept here)</h4>
                                @for (x of l.deleted; track x.id) { <div class="item" dir="auto">{{ x.q }} → {{ x.a }}<br><span class="small">{{ x.kind }}: {{ x.reason }} ({{ x.conf }}%) @if (x.keptInstead) { · kept: {{ x.keptInstead.q }} }</span></div> } }
                            @if (l.models?.length) { <h4>3D models added</h4>
                                @for (x of l.models; track x.id) { <div class="item" dir="auto">{{ x.q }}<br><span class="small">→ {{ x.model }} ({{ x.conf }}%) · {{ x.reason }}</span></div> } }
                            @if (l.pictures?.length) { <h4>Pictures added (sources)</h4>
                                @for (x of l.pictures; track x.id) { <div class="item" dir="auto">{{ x.q }}<br><span class="small">{{ x.title }} · {{ x.lic }} · <a [href]="x.src" target="_blank">source</a></span></div> } }
                            @if (l.lowConf?.length) { <h4>Needs your attention (not applied)</h4>
                                @for (x of l.lowConf; track $index) { <div class="item warn" dir="auto"><b>{{ x.kind }}</b> · {{ x.q }}<br>@if (x.newQ) { → {{ x.newQ }} → {{ x.newA }}<br> }<span class="small">{{ x.reason }} ({{ x.conf }}%)</span></div> } }
                            @if (l.noPicture?.length) { <h4>Wanted a picture, none good enough</h4>
                                @for (x of l.noPicture; track $index) { <div class="small" dir="auto">{{ x }}</div> } }
                        </details>
                    }
                </div>
            </div>
        }
    `,
    styles: [`
        :host { display: block; padding: 8px 40px 40px; }
        .panel { background: #fff; border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 12px 16px; margin-bottom: 14px; box-shadow: var(--mk-shadow); }
        .h { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; margin-bottom: 8px; }
        .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 10px; }
        .bar label { display: flex; flex-direction: column; font-size: 12px; gap: 2px; }
        .grow { flex: 1; min-width: 200px; } .check { flex-direction: row !important; align-items: center; gap: 6px; font-size: 13px !important; }
        .small { font-size: 12px; color: var(--mk-text-soft); } .bad { color: #b91c1c; font-size: 13px; }
        .doc { border: 1px dashed #cbd5e1; border-radius: 10px; padding: 8px 12px; margin-bottom: 10px; }
        .drop { border: 2px dashed #94a3b8; border-radius: 12px; padding: 14px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 6px; align-items: center; text-align: center; }
        .drop.over { border-color: var(--mk-accent); background: #f0fdfa; }
        .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; padding: 3px 0; }
        .job { border-top: 1px solid var(--mk-border); padding-top: 8px; margin-top: 8px; }
        .chip { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #e5e7eb; }
        .chip[data-s=done] { background: #bbf7d0; } .chip[data-s=running] { background: #fde68a; } .chip[data-s=error] { background: #fecaca; } .chip[data-s=waiting] { background: #fed7aa; } .chip[data-s=scheduled] { background: #bfdbfe; }
        .log { font-size: 12px; max-height: 200px; overflow: auto; }
        button { cursor: pointer; padding: 6px 10px; } button.ghost { background: transparent; border: 1px solid var(--mk-border); border-radius: 8px; }
        .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; } .primary:disabled { opacity: .5; cursor: default; }
        .overlay { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 50; display: flex; justify-content: center; align-items: flex-start; overflow: auto; padding: 30px 12px; }
        .win { background: #fff; border-radius: 14px; padding: 16px 20px; width: min(980px, 100%); }
        .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; margin: 8px 0; }
        .stats div { background: #f1f5f9; border-radius: 10px; padding: 8px; text-align: center; font-size: 12px; } .stats b { display: block; font-size: 22px; }
        .lec { border: 1px solid var(--mk-border); border-radius: 10px; padding: 8px 12px; margin-top: 8px; } .lec h4 { margin: 10px 0 4px; }
        .item { font-size: 13px; padding: 4px 0; border-bottom: 1px solid #f1f5f9; } .item.warn { background: #fffbeb; }
    `],
})
export class PipelineComponent implements OnDestroy {
    readonly MAX_TITLE = MAX_TITLE;
    years: { id: number; title: string }[] = []; private roots: any[] = [];
    yearId: number | null = null; subject = ""; doctors: Doc[] = [];
    instructions = ""; cardCount: number | null = null; passes = 1; threshold = 85; deleteThreshold = 92; pictureThreshold = 70;
    colorize = true; mainColor = "#009688"; hiColor = "#673ab7"; polishWithFile = true; cutout = true; hideNew = false; models3dMode: 'anatomy' | 'all' | 'off' = 'anatomy'; replacePhotos = true; modelBones = true; modelSide: 'front' | 'back' = 'back'; photos = true; parallel = 2;
    sending = false; sendMsg = ""; error = ""; startedMsg = "";
    keys: any[] = []; jobs: any[] = []; open: Record<number, boolean> = {}; logs: Record<number, string[]> = {};
    report: any = null; newKeys = ""; newRole = "any"; runAt = "";
    private timer: any; private seen = new Map<number, string>();

    constructor(private auth: AuthService) {
        const s = JSON.parse(localStorage.getItem("pipeline_settings") || "null");
        if (s) Object.assign(this, s);
        if (!this.photos && this.models3dMode === 'off') this.models3dMode = 'anatomy';
        fetch(`${ENV.BASE_URL}/decks/hierarchy`, { headers: this.h() }).then((r) => r.json()).then((j) => {
            this.roots = j ?? []; this.years = this.roots.filter((r) => r.by_admin !== false).map((r) => ({ id: r.id, title: r.title }));
        }).catch(() => {});
        this.loadKeys();
        this.refresh(); this.timer = setInterval(() => this.refresh(), 6000);
    }
    /** 3D-only needs the library on: switch "Off" to "Anatomy decks only" automatically. */
    onPhotosChange() { if (!this.photos && this.models3dMode === 'off') this.models3dMode = 'anatomy'; }
    ngOnDestroy() { clearInterval(this.timer); }
    dur = fmtDuration;
    /** Time left of a running job: the estimate made at the start minus the time since then (never below a minute). */
    left(j: any) { return fmtDuration(Math.max(60, j.estimate.seconds - (Date.now() - (j.estimate.at || Date.now())) / 1000)); }
    /** What the server needs to estimate the job from the form (null until there is at least one lecture). */
    estimateRequest = () => {
        const ls = this.doctors.reduce((n, d) => n + d.lectures.length, 0);
        if (!ls) return null;
        return {
            kind: "create",
            config: { cardCount: this.cardCount, passes: this.passes, polishWithFile: this.polishWithFile, photos: this.photos, models3dMode: this.models3dMode, parallel: this.parallel },
            doctors: this.doctors.map((d) => ({ styleText: d.styleText, styleFile: !!d.styleFile, lectures: d.lectures.map((l) => ({ name: l.name, size: l.file?.size ?? 0 })) })),
        };
    };

    private h(json = true): any { return { ...(json ? { "Content-Type": "application/json" } : {}), Authorization: `${this.auth.getToken()}` }; }
    private async get(path: string) { const r = await fetch(ENV.BASE_URL + path, { headers: this.h() }); if (!r.ok) throw new Error(path + " " + r.status); return r.json(); }
    private async post(path: string, body?: any) {
        const r = await fetch(ENV.BASE_URL + path, { method: "POST", headers: this.h(), body: body ? JSON.stringify(body) : undefined });
        if (!r.ok) throw new Error(`${path} ${r.status}`); return r.json();
    }
    private loadKeys() { this.get("/pipeline/keys").then((k) => (this.keys = k)).catch(() => {}); }
    async addKeys() {
        try { KeyPool.shared().addKeys(this.newKeys, this.newRole as any); const r = await this.post("/pipeline/keys", { text: this.newKeys, role: this.newRole }); this.newKeys = ""; this.error = r.added ? "" : "Those keys were already saved."; }
        catch (e: any) { this.error = String(e?.message || e); }
        this.loadKeys();
    }
    async removeKey(k: any) { await fetch(`${ENV.BASE_URL}/pipeline/keys/${k.id}`, { method: "DELETE", headers: this.h() }); this.loadKeys(); }
    async reviveKeys() { try { await this.post("/pipeline/keys/revive"); } catch {} this.loadKeys(); this.refresh(); }
    mb(n: number) { return (n / 1048576).toFixed(1); }
    keysText() { const c = (st: string) => this.keys.filter((k) => k.state === st).length; return `${c("ready")} ready · ${c("cooling")} cooling · ${c("dead")} invalid`; }
    subjectOptions() { return (this.roots.find((r) => r.id === this.yearId)?.children ?? []).filter((c: any) => c.by_admin !== false).map((c: any) => c.title); }

    rmDoctor(d: Doc) { this.doctors = this.doctors.filter((x) => x !== d); }
    rmLecture(d: Doc, l: Lec) { d.lectures = d.lectures.filter((x) => x !== l); }
    addDoctor() { this.doctors.push({ id: uid(), name: "", names: "", lectures: [], styleText: "", styleFile: null }); }
    addLectures(d: Doc) {
        for (const n of d.names.split("\n").map((x) => x.replace(/^\s*(?:\d+\s*[.)\-:]|[-*•])\s*/, "").trim()).filter(Boolean)) if (!d.lectures.some((l) => l.name.toLowerCase() === n.toLowerCase())) d.lectures.push({ id: uid(), name: n, file: null });
        d.names = "";
    }
    // The browser/phone-reported type can be WRONG (e.g. "text/html" for a real PDF downloaded from Drive/Telegram), so the file NAME decides here;
    // the real content is checked by badFiles() before uploading.
    private ok(f: File) { return f.size <= MAX_BYTES && (/\.(pdf|png|jpe?g|webp)$/i.test(f.name) || f.type === "application/pdf" || f.type.startsWith("image/")); }
    private async realType(f: File): Promise<string> {
        const b = new Uint8Array(await f.slice(0, 1024).arrayBuffer()); const t = String.fromCharCode(...b);
        return t.includes("%PDF-") ? "application/pdf" : b[0] === 0x89 ? "image/png" : b[0] === 0xff ? "image/jpeg" : t.startsWith("RIFF") ? "image/webp" : f.type;
    }
    styleOne(d: Doc, e: Event) { const i = e.target as HTMLInputElement; const f = i.files?.[0]; if (f && this.ok(f)) d.styleFile = f; else if (f) this.error = `${f.name}: ${f.size > MAX_BYTES ? "bigger than 18 MB" : "not a PDF or image"}`; i.value = ""; }
    one(l: Lec, e: Event) { const i = e.target as HTMLInputElement; const f = i.files?.[0]; if (f && this.ok(f)) l.file = f; else if (f) this.error = `${f.name}: ${f.size > MAX_BYTES ? "bigger than 18 MB" : "not a PDF or image"}`; i.value = ""; }
    assignMany(d: Doc, e: Event) {
        const i = e.target as HTMLInputElement;
        const files = Array.from(i.files ?? []).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const empty = d.lectures.filter((l) => !l.file);
        files.slice(0, empty.length).forEach((f, k) => { if (this.ok(f)) empty[k].file = f; else this.error = `${f.name}: ${f.size > MAX_BYTES ? "bigger than 18 MB" : "not a PDF or image"}`; });
        i.value = "";
    }
    // ---- ZIP / bulk drop: unzip in the browser, make one lecture per file, then let the AI write the names ----
    onPick(d: Doc, e: Event) { const i = e.target as HTMLInputElement; const fs = Array.from(i.files ?? []); i.value = ""; return this.ingest(d, fs); }
    onDrop(d: Doc, e: DragEvent) { e.preventDefault(); d.over = false; return this.ingest(d, Array.from(e.dataTransfer?.files ?? [])); }

    private async ingest(d: Doc, dropped: File[]) {
        this.error = ""; d.zipMsg = "Reading…";
        const files: File[] = [];
        for (const f of dropped) {
            if (/\.zip$/i.test(f.name) || f.type === "application/zip" || f.type === "application/x-zip-compressed") {
                try {
                    const JSZip = (await import("jszip")).default;
                    const zip = await JSZip.loadAsync(f);
                    for (const en of Object.values(zip.files)) {
                        const base = en.name.split("/").pop() ?? "";
                        if (en.dir || en.name.startsWith("__MACOSX/") || base.startsWith(".") || !/\.(pdf|png|jpe?g|webp)$/i.test(base)) continue;
                        const blob = await en.async("blob");
                        const mime = /\.pdf$/i.test(base) ? "application/pdf" : /\.png$/i.test(base) ? "image/png" : /\.webp$/i.test(base) ? "image/webp" : "image/jpeg";
                        files.push(new File([blob], en.name.replace(/\//g, " - "), { type: mime }));
                    }
                } catch { this.error = `${f.name}: could not open this ZIP.`; }
            } else files.push(f);
        }
        files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const added: Lec[] = []; let skipped = 0;
        for (const f of files) {
            if (!this.ok(f)) { skipped++; continue; }
            const l: Lec = { id: uid(), name: this.fromFileName(f.name), file: f, naming: true };
            d.lectures.push(l); added.push(l);
        }
        d.zipMsg = `${added.length} lectures added${skipped ? ` · ${skipped} skipped (not PDF/image or over 18 MB)` : ""}. The AI is naming them…`;
        await this.nameLectures(d, added);
    }

    /** "03_Cell-injury (final).pdf" -> "Cell injury (final)" : used as a hint for the AI and as the fallback name. */
    private fromFileName(n: string) {
        return n.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").replace(/^\s*(?:lec(?:ture)?\.?\s*)?\d+\s*[.)\-:]*\s*/i, "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE) || n.replace(/\.[^.]+$/, "").slice(0, MAX_TITLE);
    }

    private async nameLectures(d: Doc, ls: Lec[]) {
        const pool = KeyPool.shared();
        if (!pool.keys.some((k) => !k.dead)) {
            ls.forEach((l) => (l.naming = false));
            d.zipMsg = `${ls.length} lectures added with names taken from the file names. Add an AI key above to let the AI write better names.`;
            return;
        }
        const schema = { type: "OBJECT", properties: { name: { type: "STRING" } }, required: ["name"] };
        const queue = [...ls]; let fails = 0, done = 0;
        const worker = async () => {
            for (let l = queue.shift(); l; l = queue.shift()) {
                try {
                    const base64: string = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(l.file!); });
                    const mime = await this.realType(l.file!);
                    const prompt = `This file is one university lecture (slides or notes). Write its lecture title: short (max 8 words, under ${MAX_TITLE} characters), taken from the title slide or the main topic, in the SAME language as the document. No numbering, no doctor name, no file extension. The file is called "${l.file!.name}" (a hint only; ignore it if the content says otherwise). Answer as JSON: {"name": "..."}`;
                    const { data } = await pool.run((key) => geminiJson({ apiKey: key, model: "gemini-3.5-flash-lite", prompt, file: { base64, mime }, schema, maxTokens: 200, fast: true }), 90e3, { role: "write" });
                    const n = String(data?.name ?? "").replace(/^\s*\d+\s*[.)\-:]\s*/, "").trim().slice(0, MAX_TITLE);
                    if (n) l.name = n;
                } catch { fails++; }
                l.naming = false; done++;
                d.zipMsg = `AI named ${done}/${ls.length}…`;
            }
        };
        await Promise.all([worker(), worker()]);
        d.zipMsg = fails ? `${ls.length - fails}/${ls.length} named by the AI. ${fails} kept the file name — check them below.` : `All ${ls.length} named by the AI. Check them below, then start.`;
    }

    canStart() {
        const ls = this.doctors.flatMap((d) => d.lectures);
        return this.yearId != null && !!this.subject.trim() && this.subject.trim().length <= MAX_TITLE && ls.length > 0 && ls.every((l) => l.file && l.name.trim().length <= MAX_TITLE)
            && this.doctors.every((d) => d.name.trim() && d.name.trim().length <= MAX_TITLE);
    }

    /** Checks the first bytes of every file: a ".pdf" that is really an HTML page (failed download) is caught BEFORE uploading. */
    private async badFiles(): Promise<string> {
        const files: File[] = [...this.doctors.flatMap((d) => d.lectures.map((l) => l.file)), ...this.doctors.map((d) => d.styleFile)].filter((f): f is File => !!f);
        const bad: string[] = [];
        for (const f of files) {
            const b = new Uint8Array(await f.slice(0, 1024).arrayBuffer());
            const t = String.fromCharCode(...b);
            const real = t.includes("%PDF-") || (b[0] === 0x89 && t.slice(1, 4) === "PNG") || (b[0] === 0xff && b[1] === 0xd8) || (t.startsWith("RIFF") && t.slice(8, 12) === "WEBP");
            if (!real) bad.push(`${f.name} (${t.trimStart().toLowerCase().startsWith("<") ? "an HTML page, not a PDF" : "not a PDF or image"})`);
        }
        return bad.length ? `These files are not real PDFs: ${bad.slice(0, 5).join("; ")}${bad.length > 5 ? ` and ${bad.length - 5} more` : ""}. Download them again from the source and choose them again.` : "";
    }

    async submit() {
        this.error = ""; this.startedMsg = ""; this.sending = true;
        try {
            this.sendMsg = "Checking the files…";
            const bad = await this.badFiles();
            if (bad) throw new Error(bad);
            localStorage.setItem("pipeline_settings", JSON.stringify({ instructions: this.instructions, cardCount: this.cardCount, passes: this.passes, threshold: this.threshold, deleteThreshold: this.deleteThreshold, pictureThreshold: this.pictureThreshold, colorize: this.colorize, mainColor: this.mainColor, hiColor: this.hiColor, polishWithFile: this.polishWithFile, cutout: this.cutout, hideNew: this.hideNew, models3dMode: this.models3dMode, replacePhotos: this.replacePhotos, modelSide: this.modelSide, modelBones: this.modelBones, photos: this.photos, parallel: this.parallel }));
            this.sendMsg = "Creating the job…";
            const { id } = await this.post("/pipeline/jobs", {
                title: this.subject.trim(),
                config: { subject: this.subject.trim(), yearId: this.yearId, instructions: this.instructions, cardCount: this.cardCount, passes: this.passes, colorize: this.colorize, mainColor: this.mainColor, hiColor: this.hiColor, hideNew: this.hideNew, threshold: this.threshold, deleteThreshold: this.deleteThreshold, pictureThreshold: this.pictureThreshold, polishWithFile: this.polishWithFile, cutout: this.cutout, models3dMode: this.models3dMode, replacePhotos: this.replacePhotos, modelSide: this.modelSide, modelBones: this.modelBones, photos: this.photos, parallel: this.parallel },
                doctors: this.doctors.map((d) => ({ id: d.id, name: d.name, styleText: d.styleText, lectures: d.lectures.map((l) => ({ id: l.id, name: l.name, fileName: l.file!.name, size: l.file!.size })) })),
            });
            const all = this.doctors.flatMap((d) => d.lectures); let n = 0;
            for (const l of all) {
                this.sendMsg = `Uploading ${++n}/${all.length}: ${l.name}`;
                const fd = new FormData(); fd.append("file", new Blob([l.file!], { type: await this.realType(l.file!) }), l.file!.name);
                const r = await fetch(`${ENV.BASE_URL}/pipeline/jobs/${id}/files/${l.id}`, { method: "POST", headers: this.h(false), body: fd });
                if (!r.ok) throw new Error(`Upload of "${l.name}" failed (${r.status}). The job #${id} was not started.`);
            }
            for (const d of this.doctors.filter((x) => x.styleFile)) {
                this.sendMsg = `Uploading previous questions of ${d.name}`;
                const fd = new FormData(); fd.append("file", new Blob([d.styleFile!], { type: await this.realType(d.styleFile!) }), d.styleFile!.name);
                const r = await fetch(`${ENV.BASE_URL}/pipeline/jobs/${id}/files/style_${d.id}`, { method: "POST", headers: this.h(false), body: fd });
                if (!r.ok) throw new Error(`Upload of the previous questions of "${d.name}" failed (${r.status}). The job #${id} was not started.`);
            }
            const scheduled = !!this.runAt;
            const st = await this.post(`/pipeline/jobs/${id}/start`, this.runAt ? { runAt: new Date(this.runAt).getTime() } : undefined);
            this.startedMsg = `Job #${id} ${scheduled ? "scheduled" : "started"}.${st?.estimate?.seconds ? ` Estimated time: ${fmtEstimate(st.estimate)}.` : ""}`;
            this.runAt = ""; this.doctors = []; this.subject = "";
            this.refresh();
        } catch (e: any) { this.error = String(e?.message || e); }
        this.sending = false;
    }

    async refresh() {
        try {
            this.loadKeys();
            const jobs = await this.get("/pipeline/jobs");
            for (const j of jobs) {
                const prev = this.seen.get(j.id);
                if (prev && prev !== j.status && j.status === "done") { this.openReport(j); document.title = "✅ Pipeline finished"; try { new Notification("Pipeline finished", { body: j.title }); } catch {} }
                this.seen.set(j.id, j.status);
                if (this.open[j.id]) this.get("/pipeline/jobs/" + j.id + "/log").then((d) => (this.logs[j.id] = d.log ?? [])).catch(() => {});
            }
            this.jobs = jobs.filter((j: any) => j.kind !== "mcq"); // MCQ jobs have their own page
        } catch {}
    }
    async act(j: any, a: "start" | "pause") { try { await this.post(`/pipeline/jobs/${j.id}/${a}`); } catch (e: any) { this.error = String(e?.message || e); } this.refresh(); }
    async del(j: any) { if (!confirm("Delete this job and its report? Cards already created stay.")) return; await fetch(`${ENV.BASE_URL}/pipeline/jobs/${j.id}`, { method: "DELETE", headers: this.h() }); this.refresh(); }
    async openReport(j: any) { try { this.report = (await this.get("/pipeline/jobs/" + j.id)).report; } catch (e: any) { this.error = String(e?.message || e); } }
    print() { window.print(); }
}
