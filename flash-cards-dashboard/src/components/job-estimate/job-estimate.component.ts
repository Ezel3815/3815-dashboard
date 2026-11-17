import { Component, DoCheck, Input, OnDestroy } from "@angular/core";
import { CommonModule } from "@angular/common";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";
import { fmtDuration, fmtEstimate } from "../../utils/duration";

/**
 * Shows how long a pipeline / polish job will probably take, BEFORE it is started.
 * `request` returns what the server needs ({ kind: "create" | "polish", config, ... }) or null while nothing is chosen yet.
 * The page is edited with ngModel, so the request is read on every check and the server is only asked again when it changed
 * (and the user stopped typing for a moment).
 */
@Component({
    selector: "app-job-estimate",
    standalone: true,
    imports: [CommonModule],
    template: `
        @if (est) {
            <div class="est" [class.stale]="loading">
                <div class="line">
                    <b>⏱ Estimated time: {{ text }}</b>
                    <span class="small">{{ est.lectures }} {{ est.lectures === 1 ? "lecture" : "lectures" }} · {{ est.cards }} cards · {{ est.lanes }} at a time · {{ est.keys }} AI {{ est.keys === 1 ? "key" : "keys" }}</span>
                    <a class="small" (click)="open = !open">{{ open ? "Hide" : "Details" }}</a>
                </div>
                @if (est.warning) { <div class="bad">{{ est.warning }}</div> }
                @if (open) {
                    <div class="small parts">@for (p of est.parts; track p.key) { <span>{{ p.label }} ≈ {{ dur(p.seconds) }}</span> }</div>
                    <div class="small">
                        @if (est.calibrated) { Adjusted using {{ est.samples }} lectures that already finished on this server (real time was {{ est.factor }}× the first guess). }
                        @else { A first guess: it gets more accurate after a few jobs have finished on this server. }
                        Slow or cooling AI keys can make it longer. It keeps running on the server if you close the page.
                    </div>
                }
            </div>
        } @else if (failed) { <div class="small">Could not work out the time estimate.</div> }
    `,
    styles: [`
        :host { display: block; }
        .est { background: #f0fdfa; border: 1px solid var(--mk-border); border-radius: 10px; padding: 8px 12px; margin: 4px 0 10px; }
        .est.stale { opacity: .6; }
        .line { display: flex; gap: 12px; flex-wrap: wrap; align-items: baseline; }
        .small { font-size: 12px; color: var(--mk-text-soft); } .bad { color: #b91c1c; font-size: 13px; }
        .small a, a.small { cursor: pointer; text-decoration: underline; }
        .parts { display: flex; gap: 6px 16px; flex-wrap: wrap; margin-top: 4px; }
    `],
})
export class JobEstimateComponent implements DoCheck, OnDestroy {
    @Input() request: () => any = () => null;
    est: any = null; loading = false; failed = false; open = false; text = "";
    private last = ""; private timer: any; private seq = 0;

    constructor(private auth: AuthService) {}
    dur = fmtDuration;

    ngDoCheck() {
        let body: any = null;
        try { body = this.request(); } catch { body = null; }
        const key = body ? JSON.stringify(body) : "";
        if (key === this.last) return;
        this.last = key; clearTimeout(this.timer);
        if (!body) { this.est = null; this.failed = false; this.loading = false; return; }
        this.loading = true;
        this.timer = setTimeout(() => this.ask(body, ++this.seq), 600);
    }
    ngOnDestroy() { clearTimeout(this.timer); }

    private async ask(body: any, n: number) {
        try {
            const r = await fetch(`${ENV.BASE_URL}/pipeline/estimate`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `${this.auth.getToken()}` }, body: JSON.stringify(body) });
            if (!r.ok) throw new Error(String(r.status));
            const e = await r.json();
            if (n !== this.seq) return; // a newer question is already on its way
            this.est = e?.lectures ? e : null; this.text = this.est ? fmtEstimate(this.est) : ""; this.failed = false;
        } catch { if (n === this.seq) { this.est = null; this.failed = true; } }
        if (n === this.seq) this.loading = false;
    }
}
