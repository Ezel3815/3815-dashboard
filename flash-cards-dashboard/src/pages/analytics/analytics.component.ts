import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";

// Admin page: who uses the app, who comes back, and where they stop. All numbers come from the server (GET /analytics).
// "Active" = the user answered at least one card that day (the app has no app-open / session log yet).
const COLS: { k: string; label: string; hint: string }[] = [
    { k: "d1", label: "Day 1", hint: "active exactly 1 day after signing up" },
    { k: "d3", label: "Day 3", hint: "active exactly 3 days after signing up" },
    { k: "d7", label: "Day 7", hint: "active exactly 7 days after signing up" },
    { k: "d14", label: "Day 14", hint: "active exactly 14 days after signing up" },
    { k: "d30", label: "Day 30", hint: "active exactly 30 days after signing up" },
    { k: "w1", label: "Week 2", hint: "active at least once on days 7-13" },
    { k: "w2", label: "Week 3", hint: "active at least once on days 14-20" },
    { k: "w3", label: "Week 4", hint: "active at least once on days 21-27" },
    { k: "w4", label: "Week 5", hint: "active at least once on days 28-34" },
    { k: "w6", label: "Week 7", hint: "active at least once on days 42-48" },
    { k: "w8", label: "Week 9", hint: "active at least once on days 56-62" },
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const BUCKETS = ["1 day", "2-3 days", "4-7 days", "8-14 days", "15-21 days", "22+ days"];
const LIFE = ["active (last 7 days)", "cooling (8-14 days)", "lapsed (15-30 days)", "gone (30+ days)", "new, not yet studied", "never studied"];

@Component({
    selector: "app-analytics",
    standalone: true,
    imports: [CommonModule, FormsModule, MatProgressSpinnerModule],
    template: `
        <section class="panel">
            <div class="bar">
                <b>Users, retention and usage</b>
                <label>Hours ahead of UTC (your users)
                    <input type="number" min="-12" max="14" [(ngModel)]="tz" style="width:70px" /></label>
                <button class="primary" (click)="load(true)" [disabled]="loading">{{ loading ? "Loading…" : "Refresh" }}</button>
                @if (loading) { <mat-spinner diameter="22"></mat-spinner> }
                @if (d) { <span class="small">Data until {{ d.anchor }} (last full day) · built {{ d.generatedAt | date: 'short' }} · {{ d.timings?.total }} ms</span> }
            </div>
            <div class="small">"Active" means the user answered a card that day. The app does not record app opens or time spent yet, so every number is a minimum. Full list of what is missing is at the bottom.</div>
            @if (error) { <div class="bad">{{ error }}</div> }
        </section>

        @if (d) {
            @if (notes().length) {
                <section class="panel">
                    <div class="h"><b>What the data says</b><span class="small">Rules applied to your numbers, not guesses. Check each one in the tables below.</span></div>
                    <ul class="notes">@for (n of notes(); track $index) { <li>{{ n }}</li> }</ul>
                </section>
            }

            <section class="tiles">
                <div class="tile"><b>{{ n(d.overview?.total_users) }}</b><span>registered students</span><i>{{ n(d.overview?.signups_7d) }} new in 7 days</i></div>
                <div class="tile"><b>{{ n(d.active?.mau) }}</b><span>active last 30 days</span><i>{{ growth(d.active?.mau, d.active?.mau_prev) }} vs the 30 days before</i></div>
                <div class="tile"><b>{{ n(d.active?.wau) }}</b><span>active last 7 days</span><i>{{ n(d.active?.dau) }} yesterday</i></div>
                <div class="tile"><b>{{ d.active?.stickiness ?? "–" }}%</b><span>stickiness (daily ÷ monthly)</span><i>above 20% is considered good</i></div>
                <div class="tile"><b>{{ overall('d1') }}</b><span>Day-1 return</span><i>education apps: about 14-15%</i></div>
                <div class="tile"><b>{{ overall('d7') }}</b><span>Day-7 return</span><i>all apps: about 11-13%</i></div>
                <div class="tile"><b>{{ overall('d30') }}</b><span>Day-30 return</span><i>education apps: about 2-3%</i></div>
                <div class="tile"><b>{{ overall('w1') }}</b><span>back in week 2</span><i>better for weekly study habits</i></div>
            </section>

            @if (ok(d.active)) {
                <section class="panel">
                    <div class="h"><b>Active students per day</b><span class="small">last 60 days · tallest bar {{ maxDau() }}</span></div>
                    <svg viewBox="0 0 600 110" preserveAspectRatio="none" class="chart" role="img" aria-label="Daily active students">
                        @for (b of bars(); track b.x) { <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" fill="var(--mk-accent, #0d9488)"><title>{{ b.t }}</title></rect> }
                    </svg>
                    <div class="small">{{ n(d.active?.mau_new) }} of the {{ n(d.active?.mau) }} active students this month signed up this month; the rest came back from before.</div>
                </section>
            }

            @if (ok(d.cohorts)) {
                <section class="panel">
                    <div class="h"><b>Retention by signup week</b><span class="small">Each row = students who signed up that week. Cells show the share who studied again. "–" = too early to know. Tap or hover a cell for the counts.</span></div>
                    <div class="scroll"><table class="heat">
                        <thead><tr><th>Signed up</th><th>Students</th><th title="studied on the signup day">Day 0</th>@for (c of cols; track c.k) { <th [title]="c.hint">{{ c.label }}</th> }</tr></thead>
                        <tbody>
                            @for (r of d.cohorts; track r.grp) {
                                <tr><td>{{ r.grp }}</td><td>{{ r.size }}</td><td>{{ share(r.day0, r.size) }}</td>
                                    @for (c of cols; track c.k) { <td [style.background]="heat(r['r_' + c.k], r['e_' + c.k])" [title]="r['r_' + c.k] + ' of ' + r['e_' + c.k]">{{ share(r['r_' + c.k], r['e_' + c.k]) }}</td> }</tr>
                            }
                            <tr class="total"><td>All</td><td>{{ total('size') }}</td><td>{{ share(total('day0'), total('size')) }}</td>
                                @for (c of cols; track c.k) { <td [title]="total('r_' + c.k) + ' of ' + total('e_' + c.k)">{{ share(total('r_' + c.k), total('e_' + c.k)) }}</td> }</tr>
                        </tbody>
                    </table></div>
                </section>
            } @else if (d.cohorts?.error) { <section class="panel bad">Retention: {{ d.cohorts.error }}</section> }

            <section class="grid2">
                @if (ok(d.firstDay)) {
                    <div class="panel">
                        <div class="h"><b>What they do on day 1 predicts if they stay</b></div>
                        <div class="small">Students grouped by how many new cards they answered on their signup day (last 4 months).</div>
                        <div class="scroll"><table><thead><tr><th>Day 1</th><th>Students</th><th>Back in week 2</th><th>Back in week 3</th><th>Back in week 5</th></tr></thead><tbody>
                            @for (r of d.firstDay; track r.grp) { <tr><td>{{ r.grp }}</td><td>{{ r.size }}</td><td>{{ share(r.r_w1, r.e_w1) }}</td><td>{{ share(r.r_w2, r.e_w2) }}</td><td>{{ share(r.r_w4, r.e_w4) }}</td></tr> }
                        </tbody></table></div>
                    </div>
                }
                @if (ok(d.funnel)) {
                    <div class="panel">
                        <div class="h"><b>Signup to habit</b></div>
                        <div class="small">Students who signed up 2 to 13 weeks ago ({{ d.funnel.signed_up }} students).</div>
                        @for (s of funnel(); track s.label) {
                            <div class="frow"><span>{{ s.label }}</span><div class="track"><div class="fill" [style.width.%]="s.pct"></div></div><b>{{ s.n }} · {{ s.pct }}%</b></div>
                        }
                    </div>
                }
            </section>

            <section class="grid2">
                @if (ok(d.lifecycle)) {
                    <div class="panel">
                        <div class="h"><b>Where every student is now</b></div>
                        @for (s of lifecycle(); track s.label) {
                            <div class="frow"><span>{{ s.label }}</span><div class="track"><div class="fill" [class.warn]="s.warn" [style.width.%]="s.pct"></div></div><b>{{ s.n }} · {{ s.pct }}%</b></div>
                        }
                        <div class="small">"Cooling" and "lapsed" are the students you can still win back with a reminder.</div>
                    </div>
                }
                @if (ok(d.usage)) {
                    <div class="panel">
                        <div class="h"><b>How much active students study</b><span class="small">last 30 days · {{ d.usage.users }} students</span></div>
                        @for (s of usageBuckets(); track s.label) {
                            <div class="frow"><span>{{ s.label }}</span><div class="track"><div class="fill" [style.width.%]="s.pct"></div></div><b>{{ s.n }} · {{ s.pct }}%</b></div>
                        }
                        <div class="small">Median student reviewed {{ d.usage.median_cards }} cards, top 10% reviewed {{ d.usage.p90_cards }}+. The most active 10% did {{ d.usage.top10_share }}% of all reviews.</div>
                    </div>
                }
            </section>

            @if (ok(d.timing)) {
                <section class="grid2">
                    <div class="panel">
                        <div class="h"><b>Hour of day</b><span class="small">when cards are answered (last 30 days, local time)</span></div>
                        <div class="hist">@for (v of hourBars(); track $index) { <div class="col" [title]="$index + ':00 · ' + v.c"><div class="b" [style.height.%]="v.h" [class.peak]="v.peak"></div><span>{{ $index % 3 === 0 ? $index : '' }}</span></div> }</div>
                        <div class="small">Best time for a reminder: shortly before {{ peakHour() }}.</div>
                    </div>
                    <div class="panel">
                        <div class="h"><b>Day of week</b></div>
                        <div class="hist">@for (v of dowBars(); track $index) { <div class="col" [title]="v.c + ' answers'"><div class="b" [style.height.%]="v.h" [class.peak]="v.peak"></div><span>{{ days[$index] }}</span></div> }</div>
                    </div>
                </section>
            }

            <section class="grid2">
                @if (ok(d.byYear)) {
                    <div class="panel"><div class="h"><b>Retention by study year</b></div>
                        <div class="scroll"><table><thead><tr><th>Year</th><th>Students</th><th>Day 1</th><th>Day 7</th><th>Week 2</th><th>Week 5</th></tr></thead><tbody>
                            @for (r of d.byYear; track r.grp) { <tr><td>{{ r.grp }}</td><td>{{ r.size }}</td><td>{{ share(r.r_d1, r.e_d1) }}</td><td>{{ share(r.r_d7, r.e_d7) }}</td><td>{{ share(r.r_w1, r.e_w1) }}</td><td>{{ share(r.r_w4, r.e_w4) }}</td></tr> }
                        </tbody></table></div></div>
                }
                @if (ok(d.byPush)) {
                    <div class="panel"><div class="h"><b>Notifications on vs off</b></div>
                        <div class="scroll"><table><thead><tr><th>Group</th><th>Students</th><th>Day 1</th><th>Day 7</th><th>Week 2</th><th>Week 5</th></tr></thead><tbody>
                            @for (r of d.byPush; track r.grp) { <tr><td>{{ r.grp }}</td><td>{{ r.size }}</td><td>{{ share(r.r_d1, r.e_d1) }}</td><td>{{ share(r.r_d7, r.e_d7) }}</td><td>{{ share(r.r_w1, r.e_w1) }}</td><td>{{ share(r.r_w4, r.e_w4) }}</td></tr> }
                        </tbody></table></div>
                        <div class="small">Students who switch notifications on may simply be the keener ones. This shows a link, not proof that notifications cause it.</div></div>
                }
            </section>

            @if (ok(d.notifications)) {
                <section class="panel">
                    <div class="h"><b>Notifications (last 30 days)</b><span class="small">{{ d.notifications.reach?.with_token }} of {{ d.notifications.reach?.users }} students can receive them</span></div>
                    <div class="scroll"><table><thead><tr><th>Type</th><th>Pool</th><th>Sent</th><th>Opened</th><th>Studied after</th><th>Converted</th><th>Avg cards</th></tr></thead><tbody>
                        @for (r of d.notifications.types; track $index) { <tr><td>{{ r.notification_type }}</td><td>{{ r.notification_pool }}</td><td>{{ r.sent }}</td><td>{{ share(r.opened, r.sent) }}</td><td>{{ share(r.studied, r.sent) }}</td><td>{{ share(r.converted, r.sent) }}</td><td>{{ r.avg_cards }}</td></tr> }
                        @empty { <tr><td colspan="7">No notification records in the last 30 days.</td></tr> }
                    </tbody></table></div>
                </section>
            }

            @if (ok(d.features)) {
                <section class="panel">
                    <div class="h"><b>Features and staying active</b><span class="small">Students who joined more than 30 days ago: share still active in the last 14 days (all: {{ d.features.active_overall }}%)</span></div>
                    <div class="scroll"><table><thead><tr><th>Feature</th><th>Students with it</th><th>Still active</th><th>Students without it</th><th>Still active</th></tr></thead><tbody>
                        @for (r of d.features.rows; track r.feature) { <tr><td>{{ r.feature }}</td><td>{{ r.with_users }}</td><td>{{ r.with_active ?? '–' }}%</td><td>{{ r.without_users }}</td><td>{{ r.without_active ?? '–' }}%</td></tr> }
                    </tbody></table></div>
                    <div class="small">Keen students use more features, so a gap does not prove a feature keeps people. Use it to decide what to test, not as a final answer.</div>
                </section>
            }

            @if (ok(d.money)) {
                <section class="grid2">
                    <div class="panel"><div class="h"><b>AI tools and subscriptions</b></div>
                        <div class="kv"><span>Students who ever used AI scan</span><b>{{ d.money.ai?.users_ever }}</b></div>
                        <div class="kv"><span>AI scans last 30 days</span><b>{{ d.money.ai?.uses_30d }} by {{ d.money.ai?.users_30d }} students</b></div>
                        <div class="kv"><span>AI quiz attempts last 30 days</span><b>{{ d.money.ai?.quiz_attempts_30d }}</b></div>
                        <div class="kv"><span>Active subscriptions</span><b>{{ d.money.ai?.subs_active }}</b></div>
                        <div class="kv"><span>Expired subscriptions</span><b>{{ d.money.ai?.subs_expired }}</b></div>
                        <div class="kv"><span>AI users who pay</span><b>{{ share(d.money.ai?.subs_active, d.money.ai?.users_ever) }}</b></div>
                        @for (p of d.money.plans; track $index) { <div class="kv"><span>Active {{ p.plan }} via {{ p.source }}</span><b>{{ p.n }}</b></div> }
                    </div>
                    <div class="panel"><div class="h"><b>Payments</b></div>
                        @for (p of d.money.payments; track p.status) { <div class="kv"><span>{{ p.status }}</span><b>{{ p.n }} · \${{ p.usd }}</b></div> }
                        <div class="h" style="margin-top:10px"><b>Approved revenue by month</b></div>
                        @for (p of d.money.revenue; track p.ym) { <div class="kv"><span>{{ p.ym }}</span><b>\${{ p.usd }} · {{ p.n }} payments</b></div> } @empty { <div class="small">No approved payments yet.</div> }
                    </div>
                </section>
            }

            @if (ok(d.content)) {
                <section class="panel">
                    <div class="h"><b>Content</b><span class="small">all-time answers. "Hard" = answered Again or Hard.</span></div>
                    <div class="grid2">
                        <div><h4>Most studied decks</h4><div class="scroll"><table><thead><tr><th>Deck</th><th>Students</th><th>Answers</th><th>Hard</th></tr></thead><tbody>
                            @for (r of d.content.top; track r.id) { <tr><td dir="auto">{{ r.title }}</td><td>{{ r.learners }}</td><td>{{ r.answers }}</td><td>{{ r.hard_pct }}%</td></tr> }</tbody></table></div></div>
                        <div><h4>Hardest decks (100+ answers)</h4><div class="scroll"><table><thead><tr><th>Deck</th><th>Students</th><th>Hard</th></tr></thead><tbody>
                            @for (r of d.content.hardest; track r.id) { <tr><td dir="auto">{{ r.title }}</td><td>{{ r.learners }}</td><td>{{ r.hard_pct }}%</td></tr> }</tbody></table></div></div>
                    </div>
                    @if (d.content.ignored?.length) {
                        <h4>Visible decks nobody has studied</h4>
                        <div class="scroll"><table><thead><tr><th>Deck</th><th>Cards</th></tr></thead><tbody>@for (r of d.content.ignored; track r.id) { <tr><td dir="auto">{{ r.title }}</td><td>{{ r.cards }}</td></tr> }</tbody></table></div>
                    }
                </section>
            }

            @if (ok(d.social) && d.social.length) {
                <section class="panel"><div class="h"><b>Social activity (last 30 days)</b></div>
                    <div class="chips">@for (s of d.social; track s.type) { <span class="chip">{{ s.type }} · {{ s.c }}</span> }</div></section>
            }

            <section class="panel">
                <div class="h"><b>Reference points from the web</b><span class="small">Rough guides from vendor articles. Your app is exam preparation, so use them only as a loose guide and compare your own weeks with each other.</span></div>
                <ul class="notes">
                    <li>Education apps: Day 1 about 14-15%, Day 30 about 2-3% (<a href="https://passion.io/blog/mobile-app-retention-benchmarks-for-creators-course-coaching-apps" target="_blank" rel="noopener">Passion.io, Oct 2025</a>). Day 30 by store: Education 2.7% on iOS and 2.2% on Android (<a href="https://www.braze.com/resources/articles/mobile-app-retention" target="_blank" rel="noopener">Braze, citing AppsFlyer data</a>).</li>
                    <li>Stickiness (daily active ÷ monthly active): above 20% is generally seen as good (<a href="https://linkrunner.io/glossary/what-is-stickiness-dau-mau-ratio" target="_blank" rel="noopener">Linkrunner</a>).</li>
                    <li>For learning apps the guide suggests treating the first finished lesson as "activation", then a 3-day streak (25-40% of those who finished a first lesson; exam-prep 40-50%), as the habit signal (<a href="https://linkrunner.io/blog/7-critical-events-every-edtech-app-should-track-from-day-one" target="_blank" rel="noopener">Linkrunner</a>).</li>
                    <li>Count a real action (a card answered), not just an app open, and look at cohorts by signup date so one release or campaign does not hide behind an average (<a href="https://www.braze.com/resources/articles/mobile-app-retention" target="_blank" rel="noopener">Braze</a>).</li>
                </ul>
            </section>

            <section class="panel">
                <div class="h"><b>What the app cannot tell you yet</b><span class="small">Add these so the next version of this page can answer them</span></div>
                <ul class="notes">
                    <li><b>App opens, session length and time spent.</b> Today only studying is recorded, so you cannot see students who open the app and leave, or how long a study session lasts.</li>
                    <li><b>Repeat reviews.</b> Each card keeps only its first and latest answer. Days in between are invisible, so activity is under-counted for students who revise the same cards.</li>
                    <li><b>Where students come from, and their phone.</b> No acquisition source, platform (Android or iPhone), app version, device or country (only time zone).</li>
                    <li><b>Why they leave.</b> No uninstall signal, no exit question, no rating or feedback. Add a one-tap "why did you stop?" message for students who go quiet for 14 days.</li>
                    <li><b>Onboarding and money steps.</b> No events for finishing the sign-up steps, opening the paywall or starting a payment, only for approved payments.</li>
                    <li><b>Exam dates.</b> Study here is driven by exams, so storing each student's exam date would explain the peaks and the drop after it.</li>
                    <li><b>Suggested events to log:</b> app_opened, study_session_started and study_session_ended (cards and seconds), first_card_answered, deck_opened, streak_3_days, paywall_viewed, payment_started, deck_shared, feedback_sent.</li>
                </ul>
            </section>
        }
    `,
    styles: [`
        :host { display: block; padding: 8px 40px 40px; }
        .panel { background: #fff; border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 12px 16px; margin-bottom: 14px; box-shadow: var(--mk-shadow); min-width: 0; }
        .h { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; margin-bottom: 8px; }
        .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 8px; }
        .bar label { display: flex; flex-direction: column; font-size: 12px; gap: 2px; }
        .small { font-size: 12px; color: var(--mk-text-soft); } .bad { color: #b91c1c; font-size: 13px; }
        h4 { margin: 10px 0 4px; }
        .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
        .tile { background: #fff; border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; box-shadow: var(--mk-shadow); }
        .tile b { font-size: 26px; line-height: 1.1; } .tile span { font-size: 13px; } .tile i { font-size: 11px; color: var(--mk-text-soft); font-style: normal; }
        .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; margin-bottom: 14px; } .grid2 > .panel { margin-bottom: 0; }
        .scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        table { border-collapse: collapse; width: 100%; font-size: 12.5px; } th, td { padding: 5px 8px; border-bottom: 1px solid #f1f5f9; text-align: left; white-space: nowrap; }
        td[dir=auto] { white-space: normal; min-width: 140px; }
        .heat th, .heat td { text-align: center; } .heat th:first-child, .heat td:first-child { text-align: left; position: sticky; left: 0; background: #fff; }
        .heat .total td { font-weight: 600; border-top: 2px solid #e2e8f0; }
        .notes { margin: 4px 0 0; padding-left: 18px; font-size: 13px; display: flex; flex-direction: column; gap: 5px; }
        .chart { width: 100%; height: 110px; display: block; }
        .frow { display: grid; grid-template-columns: minmax(110px, 190px) 1fr auto; gap: 8px; align-items: center; font-size: 12.5px; padding: 3px 0; }
        .track { height: 10px; background: #e5e7eb; border-radius: 999px; overflow: hidden; } .fill { height: 100%; background: var(--mk-accent, #0d9488); } .fill.warn { background: #f59e0b; }
        .hist { display: flex; align-items: flex-end; gap: 3px; height: 120px; } .col { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; min-width: 0; }
        .col .b { width: 100%; background: #99f6e4; border-radius: 3px 3px 0 0; min-height: 1px; } .col .b.peak { background: var(--mk-accent, #0d9488); } .col span { font-size: 10px; color: var(--mk-text-soft); height: 12px; }
        .kv { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; padding: 3px 0; border-bottom: 1px solid #f1f5f9; }
        .chips { display: flex; flex-wrap: wrap; gap: 6px; } .chip { font-size: 12px; padding: 2px 10px; border-radius: 999px; background: #e5e7eb; }
        button { cursor: pointer; padding: 6px 10px; } .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; } .primary:disabled { opacity: .5; cursor: default; }
        @media (max-width: 700px) { :host { padding: 8px 10px 32px; } .panel { padding: 10px; } .grid2 { grid-template-columns: 1fr; } .tile b { font-size: 22px; } .frow { grid-template-columns: 1fr auto; } .frow .track { grid-column: 1 / -1; order: 3; } }
    `],
})
export class AnalyticsComponent {
    d: any = null; loading = false; error = ""; tz = 3;
    readonly cols = COLS; readonly days = DAYS;
    constructor(private auth: AuthService) {
        try { const t = Number(localStorage.getItem("analytics_tz")); if (Number.isFinite(t) && localStorage.getItem("analytics_tz") !== null) this.tz = t; } catch {}
        this.load(false);
    }

    async load(refresh: boolean) {
        this.loading = true; this.error = "";
        try { localStorage.setItem("analytics_tz", String(this.tz)); } catch {}
        try {
            const r = await fetch(`${ENV.BASE_URL}/analytics?tz=${encodeURIComponent(String(this.tz))}${refresh ? "&refresh=1" : ""}`, { headers: { Authorization: `${this.auth.getToken()}` } });
            if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "Admin login needed." : `The server answered ${r.status}. Deploy the new backend files first.`);
            this.d = await r.json();
        } catch (e: any) { this.error = String(e?.message || e); }
        this.loading = false;
    }

    // ---------- small helpers ----------
    ok(s: any) { return !!s && !s.error; }
    n(v: any) { return v == null ? "–" : Number(v).toLocaleString(); }
    share(a: any, b: any) { const x = Number(a), y = Number(b); return y > 0 && Number.isFinite(x) ? `${Math.round((x / y) * 1000) / 10}%` : "–"; }
    private ratio(a: any, b: any): number | null { const x = Number(a), y = Number(b); return y > 0 && Number.isFinite(x) ? x / y : null; }
    growth(now: any, before: any) { const r = this.ratio(now, before); return r == null ? "no earlier data" : `${r >= 1 ? "+" : ""}${Math.round((r - 1) * 100)}%`; }
    heat(a: any, b: any) { const r = this.ratio(a, b); return r == null ? "transparent" : `rgba(13,148,136,${(0.06 + 0.62 * Math.min(1, r / 0.6)).toFixed(2)})`; }
    total(k: string) { return (this.d?.cohorts ?? []).reduce((s: number, r: any) => s + (Number(r[k]) || 0), 0); }
    overall(k: string) { return this.ok(this.d?.cohorts) ? this.share(this.total("r_" + k), this.total("e_" + k)) : "–"; }

    // ---------- charts ----------
    private series(): { d: string; dau: number }[] { return this.ok(this.d?.active) ? this.d.active.series ?? [] : []; }
    maxDau() { return Math.max(1, ...this.series().map((s) => s.dau)); }
    bars() {
        const s = this.series(), m = this.maxDau(), w = 600 / Math.max(1, s.length);
        return s.map((x, i) => ({ x: i * w + 0.5, w: Math.max(1, w - 1), h: Math.max(1, (x.dau / m) * 100), y: 108 - Math.max(1, (x.dau / m) * 100), t: `${x.d}: ${x.dau}` }));
    }
    private hist(v: number[]) { const m = Math.max(1, ...v); const top = v.indexOf(Math.max(...v)); return v.map((c, i) => ({ c, h: (c / m) * 100, peak: i === top && c > 0 })); }
    hourBars() { return this.hist(this.d?.timing?.hours ?? Array(24).fill(0)); }
    dowBars() { return this.hist(this.d?.timing?.dows ?? Array(7).fill(0)); }
    peakHour() { const h: number[] = this.d?.timing?.hours ?? []; const i = h.indexOf(Math.max(0, ...h)); return i < 0 ? "–" : `${i}:00`; }

    private rows(list: { label: string; n: number; warn?: boolean }[], base: number) { return list.map((x) => ({ ...x, pct: base ? Math.round((x.n / base) * 1000) / 10 : 0 })); }
    funnel() {
        const f = this.d.funnel;
        return this.rows([
            { label: "Signed up", n: f.signed_up }, { label: "Verified the account", n: f.verified }, { label: "Linked a deck (code or own)", n: f.linked_deck },
            { label: "Answered a first card", n: f.studied }, { label: "…within 24 hours", n: f.studied_24h }, { label: "Studied on 2+ days in week 1", n: f.days2_first_week },
            { label: "Studied on 3+ days in week 1", n: f.days3_first_week }, { label: "Back in week 2", n: f.back_in_week2 },
        ], f.signed_up);
    }
    lifecycle() {
        const m = new Map<string, number>((this.d.lifecycle ?? []).map((r: any) => [r.segment, r.users]));
        const tot = [...m.values()].reduce((a, b) => a + b, 0);
        return this.rows(LIFE.filter((k) => m.has(k)).map((k) => ({ label: k, n: m.get(k)!, warn: k.startsWith("never") || k.startsWith("gone") || k.startsWith("lapsed") })), tot);
    }
    usageBuckets() {
        const m = new Map<string, number>((this.d.usage.buckets ?? []).map((r: any) => [r.bucket, r.users]));
        return this.rows(BUCKETS.map((k) => ({ label: k, n: m.get(k) ?? 0 })), this.d.usage.users);
    }

    // ---------- plain-language findings ----------
    notes(): string[] {
        const d = this.d, out: string[] = [];
        if (!d) return out;
        const life = new Map<string, number>(this.ok(d.lifecycle) ? d.lifecycle.map((r: any) => [r.segment, r.users]) : []);
        const tot = d.overview?.total_users;
        const never = life.get("never studied") ?? 0;
        if (tot && never / tot > 0.2) out.push(`${Math.round((never / tot) * 100)}% of registered students (${never}) never answered a single card. Fixing the first minutes after signup is likely your biggest win.`);
        const pr = (k: string) => this.ratio(this.total("r_" + k), this.total("e_" + k));
        const d1 = pr("d1"), d30 = pr("d30"), w1 = pr("w1");
        if (this.ok(d.cohorts)) {
            if (d1 != null) out.push(`Day-1 return is ${Math.round(d1 * 1000) / 10}% (education apps are around 14-15%). ${d1 < 0.12 ? "Fewer students come back the next day than is typical." : "That is in or above the usual range."}`);
            if (w1 != null && d30 != null) out.push(`${Math.round(w1 * 1000) / 10}% are back in week 2 and ${Math.round(d30 * 1000) / 10}% are active exactly on day 30. A weekly study habit shows better in the week columns than in single days.`);
        }
        const st = d.active?.stickiness;
        if (typeof st === "number") out.push(`Stickiness is ${st}%: the average student who is active in a month studies on about ${Math.round((st / 100) * 30 * 10) / 10} days of it. ${st < 20 ? "Below the 20% rule of thumb, so most students use the app in bursts." : "At or above the 20% rule of thumb."}`);
        if (this.ok(d.firstDay)) {
            const g = new Map<string, any>(d.firstDay.map((r: any) => [r.grp, r]));
            const hi = g.get("30+ cards"), lo = g.get("0 cards");
            const a = hi ? this.ratio(hi.r_w2, hi.e_w2) : null, b = lo ? this.ratio(lo.r_w2, lo.e_w2) : null;
            if (a != null && b != null && b > 0) out.push(`Students who answer 30+ cards on day 1 are ${Math.round((a / b) * 10) / 10} times as likely to be active in week 3 as students who answer none. Aim your onboarding at getting new students through their first 30 cards.`);
        }
        if (this.ok(d.funnel) && d.funnel.signed_up > 0) {
            const f = this.funnel(); let worst = { label: "", drop: 0 };
            for (let i = 1; i < f.length; i++) { if (["…within 24 hours", "Linked a deck (code or own)"].includes(f[i].label)) continue; const prev = f[i - 1].label === "…within 24 hours" ? f[i - 2] : f[i - 1]; const drop = prev.n ? 1 - f[i].n / prev.n : 0; if (drop > worst.drop) worst = { label: f[i].label, drop }; }
            if (worst.label) out.push(`The biggest drop on the road to a habit is before "${worst.label}" (${Math.round(worst.drop * 100)}% of the previous step are lost).`);
        }
        if (this.ok(d.timing) && Math.max(...d.timing.hours) > 0) out.push(`Studying peaks around ${this.peakHour()} (your local time) and is busiest on ${DAYS[d.timing.dows.indexOf(Math.max(...d.timing.dows))]}. Send reminders shortly before the peak.`);
        if (this.ok(d.usage) && d.usage.top10_share >= 50) out.push(`The most active 10% of students do ${d.usage.top10_share}% of all reviews, so the app depends on a small group. Look at what they do differently.`);
        const cool = (life.get("cooling (8-14 days)") ?? 0) + (life.get("lapsed (15-30 days)") ?? 0);
        if (cool > 0) out.push(`${cool} students went quiet 8-30 days ago. They are the best group for a win-back reminder.`);
        if (this.ok(d.notifications)) {
            const best = (d.notifications.types ?? []).filter((t: any) => t.sent >= 50).map((t: any) => ({ t, r: t.converted / t.sent })).sort((a: any, b: any) => b.r - a.r)[0];
            if (best) out.push(`The notification that most often leads to studying is "${best.t.notification_type}" (${Math.round(best.r * 1000) / 10}% of ${best.t.sent} sent).`);
        }
        if (this.ok(d.features)) {
            const best = d.features.rows.filter((r: any) => r.with_users >= 30 && r.with_active != null && r.without_active != null).map((r: any) => ({ r, gap: r.with_active - r.without_active })).sort((a: any, b: any) => b.gap - a.gap)[0];
            if (best && best.gap > 5) out.push(`Students who use "${best.r.feature}" are still active ${Math.round(best.gap)} points more often than those who do not. Worth testing whether pushing that feature early helps.`);
        }
        return out;
    }
}
