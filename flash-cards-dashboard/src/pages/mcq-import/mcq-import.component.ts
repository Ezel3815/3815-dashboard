import { Component, OnDestroy } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";

interface Item { id: string; name: string; file: File }
const uid = () => Math.random().toString(36).slice(2, 9);
const MAX_BYTES = 18 * 1024 * 1024;
const EXT = /\.(pdf|png|jpe?g|webp|txt|md|csv|json)$/i;

// MCQ import. The ZIP already contains the questions: the server AI only reads them (word for word) and finds / chooses the correct answer.
// This page uploads the files and shows progress + the review list. The work runs on the server (same worker as the cards pipeline).
@Component({
    selector: "app-mcq-import",
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <section class="panel">
            <div class="h"><b>MCQ import</b>
                <span class="small">Drop a ZIP (or files) that already contain the questions. The server reads each question and its options exactly as written and finds the correct answer. You can close the browser after sending.</span></div>
            @if (noKeys) { <div class="bad">The server has no AI keys yet. Add them in Pipeline > AI keys.</div> }
        </section>

        <section class="panel">
            <div class="bar">
                <label>Subject
                    <select [(ngModel)]="subjectId" style="min-width:240px" dir="auto">
                        <option value="">➕ New subject…</option>
                        @for (s of subjects; track s.id) { <option [value]="s.id">{{ s.name }}@if (s.name_en) { · {{ s.name_en }} } ({{ s._count?.questions ?? 0 }} q)</option> }
                    </select></label>
                @if (!subjectId) { <label>New subject name <input [(ngModel)]="subjectName" dir="auto" style="width:240px" /></label> }
            </div>

            <div class="drop" [class.over]="over" (dragover)="$event.preventDefault(); over = true" (dragleave)="over = false" (drop)="onDrop($event)">
                <b>Drop the ZIP of questions here</b>
                <span class="small">Each file in the ZIP becomes one collection (lecture / exam) of the subject. PDF, images, or text files. Max 18 MB per file.</span>
                <input type="file" accept=".zip,application/zip,application/pdf,image/*,.txt,.md,.csv,.json" multiple (change)="onPick($event)" />
                @if (zipMsg) { <span class="small">{{ zipMsg }}</span> }
            </div>

            @for (it of items; track it.id) {
                <div class="row">
                    <input [(ngModel)]="it.name" dir="auto" style="width:300px" title="Collection name shown in the app" />
                    <span class="small">{{ it.file.name }} · {{ mb(it.file.size) }} MB</span>
                    <button class="ghost" (click)="rm(it)">✕</button>
                </div>
            }
        </section>

        <section class="panel">
            <div class="bar">
                <label class="grow">Instructions for the AI (optional)
                    <textarea [(ngModel)]="instructions" rows="2" dir="auto" style="width:100%" placeholder="e.g. The answer key is on the last page of each file."></textarea></label>
                <label class="check"><input type="checkbox" [(ngModel)]="autoPublish" /> Publish to the app automatically</label>
                <label>Hold AI-chosen answers below confidence
                    <input type="number" min="50" max="100" [(ngModel)]="publishThreshold" style="width:90px" /></label>
                <label>Start at (optional)
                    <input type="datetime-local" [(ngModel)]="runAt" /></label>
            </div>
            <div class="small">Answers found in the file (answer key, ticked option…) are trusted. If the file shows no answer, the AI chooses it; those below the confidence above are saved as hidden and listed for your check.</div>
            <div class="bar" style="margin-top:10px">
                <button class="primary" (click)="submit()" [disabled]="sending || !canStart()">{{ sending ? sendMsg : runAt ? "Upload and schedule" : "Send to the server and start" }}</button>
                @if (error) { <span class="bad">{{ error }}</span> }
            </div>
        </section>

        <section class="panel">
            <div class="h"><b>MCQ jobs</b><button class="ghost" (click)="refresh()">Refresh</button></div>
            @for (j of jobs; track j.id) {
                <div class="job">
                    <div class="bar">
                        <b dir="auto">#{{ j.id }} · {{ j.title }}</b>
                        <span class="chip" [attr.data-s]="j.status">{{ j.status }}</span>
                        <span class="small">{{ j.done }}/{{ j.total }} files · {{ j.cards }} questions</span>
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
                        @for (l of j.lectures; track l.id) { <div class="small" dir="auto">{{ l.name }} — {{ l.status }} {{ l.progress }} {{ l.msg }} ({{ l.cards }} questions)</div> }
                        @if (logs[j.id]?.length) { <details open class="log"><summary>Activity</summary>@for (x of logs[j.id]; track $index) { <div>{{ x }}</div> }</details> }
                    }
                </div>
            } @empty { <div class="small">No MCQ jobs yet.</div> }
        </section>

        @if (report) {
            <div class="overlay" (click)="report = null">
                <div class="win" (click)="$event.stopPropagation()">
                    <div class="bar"><b>Report · {{ report.title }}</b><span class="grow"></span>
                        <button class="primary" (click)="publishReady()" [disabled]="publishing">{{ publishing ? "Publishing…" : "Publish all ready questions" }}</button>
                        <button class="ghost" (click)="report = null">Close</button></div>
                    @if (pubMsg) { <div class="small">{{ pubMsg }}</div> }
                    <div class="stats">
                        <div><b>{{ report.totals.lecturesDone }}/{{ report.totals.lectures }}</b>files</div>
                        <div><b>{{ report.totals.questions }}</b>questions</div>
                        <div><b>{{ report.totals.aiPicked }}</b>answer chosen by AI</div>
                        <div><b>{{ report.totals.attention }}</b>need your check</div>
                        <div><b>{{ report.totals.unreadable }}</b>not readable</div>
                    </div>
                    <div class="small">Finished {{ report.finishedAt | date: 'medium' }} · {{ report.settings.autoPublish ? "published automatically" : "saved hidden" }} · AI answers held below {{ report.settings.publishThreshold }}%</div>
                    @for (l of report.lectures; track $index) {
                        <details class="lec" [open]="l.error || l.lowConf?.length">
                            <summary><b dir="auto">{{ l.name }}</b> — {{ l.status }} · {{ l.questions }} questions · {{ l.aiPicked }} chosen by AI · {{ l.lowConf?.length || 0 }} to check</summary>
                            @if (l.error) { <div class="bad">{{ l.error }}</div> }
                            @for (x of l.lowConf; track x.id) {
                                <div class="item warn" dir="auto">
                                    <div><b>{{ x.q }}</b> <span class="small">(AI chose {{ x.a }} · {{ x.conf }}%)</span>
                                        <button class="ghost" (click)="toggleQ(x)">{{ qs[x.id] ? "Hide" : "Review" }}</button></div>
                                    @if (qs[x.id]; as q) {
                                        @if (q.loading) { <div class="small">Loading…</div> }
                                        @else if (q.err) { <div class="bad">{{ q.err }}</div> }
                                        @else {
                                            <div style="white-space:pre-wrap">{{ q.text }}</div>
                                            @for (o of q.options; track o.id) {
                                                <label class="opt"><input [type]="q.multi ? 'checkbox' : 'radio'" [name]="'q' + x.id" [checked]="q.correct.includes(o.id)" (change)="pick(q, o.id)" /> <b>{{ o.id.toUpperCase() }}.</b> {{ o.text }}</label>
                                            }
                                            <div class="bar" style="margin-top:6px">
                                                <button class="primary" (click)="approve(x, q)" [disabled]="q.saving || !q.correct.length">{{ q.saving ? "Saving…" : "Save answer and publish" }}</button>
                                                <button class="ghost" (click)="removeQ(x, q)">Delete question</button>
                                                @if (q.done) { <span class="small">✓ {{ q.done }}</span> }
                                            </div>
                                        }
                                    }
                                </div>
                            }
                            @if (l.unreadable?.length) { <h4>Could not be read</h4>@for (u of l.unreadable; track $index) { <div class="small" dir="auto">{{ u }}</div> } }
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
        .drop { border: 2px dashed #94a3b8; border-radius: 12px; padding: 14px; margin: 10px 0; display: flex; flex-direction: column; gap: 6px; align-items: center; text-align: center; }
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
        .item { font-size: 13px; padding: 6px 0; border-bottom: 1px solid #f1f5f9; } .item.warn { background: #fffbeb; padding: 6px 8px; }
        .opt { display: flex !important; flex-direction: row !important; gap: 6px; align-items: baseline; font-size: 13px !important; padding: 2px 0; }
    `],
})
export class McqImportComponent implements OnDestroy {
    subjects: any[] = []; subjectId = ""; subjectName = "";
    items: Item[] = []; over = false; zipMsg = "";
    instructions = ""; autoPublish = true; publishThreshold = 90; runAt = "";
    sending = false; sendMsg = ""; error = ""; noKeys = false;
    jobs: any[] = []; open: Record<number, boolean> = {}; logs: Record<number, string[]> = {};
    report: any = null; reportJobId = 0; publishing = false; pubMsg = "";
    qs: Record<string, any> = {};
    private timer: any;

    constructor(private auth: AuthService) {
        const s = JSON.parse(localStorage.getItem("mcq_import_settings") || "null");
        if (s) Object.assign(this, s);
        this.loadSubjects();
        this.refresh(); this.timer = setInterval(() => this.refresh(), 6000);
    }
    ngOnDestroy() { clearInterval(this.timer); }

    private h(json = true): any { return { ...(json ? { "Content-Type": "application/json" } : {}), Authorization: `${this.auth.getToken()}` }; }
    private async call(method: string, path: string, body?: any) {
        const r = await fetch(ENV.BASE_URL + path, { method, headers: this.h(), body: body !== undefined ? JSON.stringify(body) : undefined });
        if (!r.ok) { let m = `${path} ${r.status}`; try { const j = await r.json(); m = (Array.isArray(j?.message) ? j.message.join("; ") : j?.message) || m; } catch {} throw new Error(m); }
        return r.status === 204 ? null : r.json().catch(() => null);
    }
    private loadSubjects() { this.call("GET", "/admin/mcq/subjects").then((r) => (this.subjects = Array.isArray(r) ? r : r?.items ?? [])).catch(() => {}); }
    mb(n: number) { return (n / 1048576).toFixed(1); }

    // ---- files ----
    onPick(e: Event) { const i = e.target as HTMLInputElement; const fs = Array.from(i.files ?? []); i.value = ""; return this.ingest(fs); }
    onDrop(e: DragEvent) { e.preventDefault(); this.over = false; return this.ingest(Array.from(e.dataTransfer?.files ?? [])); }
    rm(it: Item) { this.items = this.items.filter((x) => x !== it); }
    private nameOf(n: string) { return n.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").replace(/^\s*\d+\s*[.)\-:]\s*/, "").replace(/\s+/g, " ").trim().slice(0, 120) || n; }
    private async ingest(dropped: File[]) {
        this.error = ""; this.zipMsg = "Reading…";
        const files: File[] = [];
        for (const f of dropped) {
            if (/\.zip$/i.test(f.name) || f.type === "application/zip" || f.type === "application/x-zip-compressed") {
                try {
                    const JSZip = (await import("jszip")).default;
                    const zip = await JSZip.loadAsync(f);
                    for (const en of Object.values(zip.files)) {
                        const base = en.name.split("/").pop() ?? "";
                        if (en.dir || en.name.startsWith("__MACOSX/") || base.startsWith(".") || !EXT.test(base)) continue;
                        files.push(new File([await en.async("blob")], en.name.replace(/\//g, " - ")));
                    }
                } catch { this.error = `${f.name}: could not open this ZIP.`; }
            } else files.push(f);
        }
        files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        let skipped = 0, added = 0;
        for (const f of files) {
            if (!EXT.test(f.name) || f.size > MAX_BYTES || f.size === 0) { skipped++; continue; }
            this.items.push({ id: uid(), name: this.nameOf(f.name), file: f }); added++;
        }
        this.zipMsg = `${added} files added${skipped ? ` · ${skipped} skipped (unsupported type, empty, or over 18 MB)` : ""}. Check the names below, then start.`;
    }
    canStart() { return this.items.length > 0 && this.items.every((i) => i.name.trim()) && (!!this.subjectId || !!this.subjectName.trim()); }

    private mimeOf(f: File) { const n = f.name.toLowerCase(); return n.endsWith(".pdf") ? "application/pdf" : n.endsWith(".png") ? "image/png" : n.endsWith(".webp") ? "image/webp" : /\.jpe?g$/.test(n) ? "image/jpeg" : "text/plain"; }

    async submit() {
        this.error = ""; this.sending = true;
        try {
            localStorage.setItem("mcq_import_settings", JSON.stringify({ instructions: this.instructions, autoPublish: this.autoPublish, publishThreshold: this.publishThreshold }));
            this.sendMsg = "Creating the job…";
            const { id } = await this.call("POST", "/pipeline/mcq-jobs", {
                subjectId: this.subjectId || undefined, subjectName: this.subjectId ? undefined : this.subjectName.trim(),
                instructions: this.instructions, autoPublish: this.autoPublish, publishThreshold: this.publishThreshold,
                files: this.items.map((i) => ({ id: i.id, name: i.name.trim(), fileName: i.file.name, size: i.file.size })),
            });
            let n = 0;
            for (const it of this.items) {
                this.sendMsg = `Uploading ${++n}/${this.items.length}: ${it.name}`;
                const fd = new FormData(); fd.append("file", new Blob([it.file], { type: this.mimeOf(it.file) }), it.file.name);
                const r = await fetch(`${ENV.BASE_URL}/pipeline/jobs/${id}/files/${it.id}`, { method: "POST", headers: this.h(false), body: fd });
                if (!r.ok) { let m = ""; try { m = (await r.json())?.message ?? ""; } catch {} throw new Error(`Upload of "${it.name}" failed (${r.status}) ${m}. The job #${id} was not started.`); }
            }
            await this.call("POST", `/pipeline/jobs/${id}/start`, this.runAt ? { runAt: new Date(this.runAt).getTime() } : {});
            this.runAt = ""; this.items = []; this.zipMsg = ""; this.loadSubjects();
            this.refresh();
        } catch (e: any) { this.error = String(e?.message || e); }
        this.sending = false;
    }

    // ---- jobs ----
    async refresh() {
        try {
            const all = await this.call("GET", "/pipeline/jobs");
            const jobs = (all ?? []).filter((j: any) => j.kind === "mcq");
            for (const j of jobs) if (this.open[j.id]) this.call("GET", "/pipeline/jobs/" + j.id).then((d) => (this.logs[j.id] = d.log ?? [])).catch(() => {});
            this.jobs = jobs;
            this.call("GET", "/pipeline/keys").then((k) => (this.noKeys = !(k ?? []).length)).catch(() => {});
        } catch {}
    }
    async act(j: any, a: "start" | "pause") { try { await this.call("POST", `/pipeline/jobs/${j.id}/${a}`, {}); } catch (e: any) { this.error = String(e?.message || e); } this.refresh(); }
    async del(j: any) { if (!confirm("Delete this job and its report? Questions already saved stay.")) return; await this.call("DELETE", `/pipeline/jobs/${j.id}`).catch(() => {}); this.refresh(); }
    async openReport(j: any) {
        try { this.report = (await this.call("GET", "/pipeline/jobs/" + j.id)).report; this.reportJobId = j.id; this.pubMsg = ""; this.qs = {}; }
        catch (e: any) { this.error = String(e?.message || e); }
    }
    async publishReady() {
        this.publishing = true; this.pubMsg = "";
        try { const r = await this.call("POST", `/pipeline/jobs/${this.reportJobId}/mcq-publish`, {}); this.pubMsg = `Published ${r?.questions ?? 0} questions (the ones to check below stay hidden until you approve them).`; this.loadSubjects(); }
        catch (e: any) { this.pubMsg = String(e?.message || e); }
        this.publishing = false;
    }

    // ---- review of the AI-chosen answers ----
    async toggleQ(x: any) {
        if (this.qs[x.id]) { delete this.qs[x.id]; return; }
        this.qs[x.id] = { loading: true };
        try {
            const q = await this.call("GET", `/admin/mcq/questions/${encodeURIComponent(x.id)}`);
            this.qs[x.id] = { text: q.text, options: q.options, correct: [...(q.correct ?? [])], multi: (q.correct ?? []).length > 1, published: q.published };
        } catch (e: any) { this.qs[x.id] = { err: String(e?.message || e) }; }
    }
    pick(q: any, optId: string) {
        if (q.multi) q.correct = q.correct.includes(optId) ? q.correct.filter((c: string) => c !== optId) : [...q.correct, optId];
        else q.correct = [optId];
    }
    async approve(x: any, q: any) {
        q.saving = true; q.done = "";
        try { await this.call("PUT", `/admin/mcq/questions/${encodeURIComponent(x.id)}`, { options: q.options, correct: q.correct, published: true }); q.done = "Saved and published."; }
        catch (e: any) { q.done = String(e?.message || e); }
        q.saving = false;
    }
    async removeQ(x: any, q: any) {
        if (!confirm("Delete this question?")) return;
        try { await this.call("DELETE", `/admin/mcq/questions/${encodeURIComponent(x.id)}`); q.done = "Deleted."; } catch (e: any) { q.done = String(e?.message || e); }
    }
}
