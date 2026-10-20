import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { MatIconModule } from "@angular/material/icon";
import { MatButtonModule } from "@angular/material/button";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";

interface DeckNode {
    id: number;
    title: string;
    type: string;
    cards: number; // all cards inside, including sub-decks
    pics: number; // cards with a picture, including sub-decks
    broken: number; // of those, pictures whose link is dead
    priv: boolean; // locked: users need a code to open it
    children: DeckNode[];
}

@Component({
    selector: "app-subjects",
    standalone: true,
    imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule],
    template: `
        <div class="head">
            <div class="title">Subjects</div>
            @if (!loading && !error) {
                <div class="stats">
                    <span><b>{{ roots.length }}</b> subjects</span>
                    <span><b>{{ totalDecks }}</b> decks in total</span>
                    <span><b>{{ totalCards }}</b> cards</span>
                    <span><b>{{ totalPics }}</b> with pictures</span>
                </div>
            }
        </div>

        <div class="bar">
            <input [(ngModel)]="query" placeholder="Search subjects and decks…" dir="auto" />
            <button mat-stroked-button (click)="expandAll()">Expand all</button>
            <button mat-stroked-button (click)="collapseAll()">Collapse all</button>
            <button mat-stroked-button (click)="copy()">{{ copied ? "Copied ✓" : "Copy list" }}</button>
        </div>

        @if (loading) { <p class="info">Loading…</p> }
        @if (error) { <p class="err">{{ error }}</p> }

        @if (!loading && !error) {
            <div class="list">
                @for (r of rows(); track r.node.id) {
                    <div
                        class="row"
                        [class.top]="r.depth === 0"
                        [style.padding-inline-start.px]="14 + r.depth * 26"
                        (click)="toggle(r.node)"
                    >
                        <span class="chev">
                            @if (r.node.children.length) {
                                <mat-icon class="material-symbols-outlined" [fontIcon]="r.open ? 'expand_more' : 'chevron_right'">
                                    {{ r.open ? "expand_more" : "chevron_right" }}
                                </mat-icon>
                            }
                        </span>
                        <span class="name" dir="auto">{{ r.node.title }}</span>
                        @if (r.node.priv) {
                            <mat-icon class="material-symbols-outlined lock" fontIcon="lock" title="Private (needs a code)">lock</mat-icon>
                        }
                        <span class="chip">{{ r.node.type === "PACKAGE_DECK" ? "Folder" : "Cards" }}</span>
                        <span class="count">{{ r.node.cards }} cards</span>
                        <a class="pics" [class.zero]="!r.node.pics" (click)="openPics(r.node, $event)" title="Show the cards that have a picture">🖼 {{ r.node.pics }}@if (r.node.broken) { <span class="warn" title="dead picture links"> · {{ r.node.broken }} lost</span> }</a>
                    </div>
                } @empty {
                    <p class="info">No decks match your search.</p>
                }
            </div>
        }

        @if (panel) {
            <div class="overlay" (click)="panel = null">
                <div class="win" (click)="$event.stopPropagation()">
                    <div class="bar"><b dir="auto">Cards with pictures · {{ panel.title }}</b><span style="flex:1"></span><button mat-stroked-button (click)="panel = null">Close</button></div>
                    @for (c of panelCards; track c.id) {
                        <div class="pcard">
                            <div class="thumbs">
                                @for (u of imgs(c); track u.name) {
                                    @if (u.ok) { <a [href]="u.name" target="_blank"><img [src]="u.name" loading="lazy" /></a> }
                                    @else { <span class="lostimg" title="Picture lives on the old server and is lost">lost</span> }
                                }
                            </div>
                            <div class="ptxt" dir="auto"><div>{{ c.q || "(no text)" }}</div><div class="small">{{ c.a }}</div><div class="small">📂 {{ c.deck }} · card #{{ c.id }}</div></div>
                        </div>
                    } @empty { @if (!panelLoading) { <p class="info">No cards with pictures here.</p> } }
                    @if (panelLoading) { <p class="info">Loading…</p> }
                    @if (panelNext != null && !panelLoading) { <button mat-stroked-button (click)="loadPanel()">Load more</button> }
                </div>
            </div>
        }
    `,
    styles: [
        `
            :host { display: block; padding: 28px 40px 40px; }
            .head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
            .title { font-size: 26px; font-weight: 600; color: var(--mk-text); }
            .stats { display: flex; gap: 10px; flex-wrap: wrap; }
            .stats span { background: var(--mk-accent-soft); color: var(--mk-text); border-radius: 999px; padding: 6px 14px; font-size: 13px; }
            .stats b { color: var(--mk-accent); }
            .bar { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 14px; }
            .bar input { flex: 1; min-width: 220px; max-width: 420px; }
            .list { background: var(--mk-surface); border: 1px solid var(--mk-border); border-radius: var(--mk-radius); box-shadow: var(--mk-shadow); overflow: hidden; }
            .row { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid #eef0f5; cursor: pointer; font-size: 15px; }
            .row:last-child { border-bottom: 0; }
            .row:hover { background: #f7f8fc; }
            .row.top { background: #f8f9fc; font-weight: 600; font-size: 16px; }
            .chev { width: 24px; display: inline-flex; color: var(--mk-text-soft); }
            .name { flex: 1; }
            .lock { color: #b45309; font-size: 18px; width: 18px; height: 18px; }
            .chip { font-size: 12px; color: var(--mk-text-soft); border: 1px solid var(--mk-border); border-radius: 6px; padding: 2px 8px; }
            .count { font-size: 13px; color: var(--mk-text-soft); min-width: 80px; text-align: end; }
            .pics { font-size: 13px; color: var(--mk-accent); min-width: 70px; text-align: end; cursor: pointer; text-decoration: none; }
            .pics.zero { color: var(--mk-text-soft); } .pics .warn { color: #b45309; }
            .overlay { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 50; display: flex; justify-content: center; align-items: flex-start; overflow: auto; padding: 30px 12px; }
            .win { background: #fff; border-radius: 14px; padding: 16px 20px; width: min(860px, 100%); }
            .pcard { display: flex; gap: 12px; padding: 8px 0; border-bottom: 1px solid #eef0f5; align-items: center; }
            .thumbs { display: flex; gap: 6px; min-width: 64px; } .thumbs img { width: 64px; height: 64px; object-fit: contain; background: #f1f5f9; border-radius: 8px; }
            .lostimg { width: 64px; height: 64px; display: flex; align-items: center; justify-content: center; background: #fef3c7; color: #92400e; border-radius: 8px; font-size: 12px; }
            .ptxt { flex: 1; font-size: 14px; } .small { font-size: 12px; color: var(--mk-text-soft); }
            .info { color: var(--mk-text-soft); padding: 12px 14px; }
            .err { color: #b91c1c; }
        `,
    ],
})
export class SubjectsComponent {
    roots: DeckNode[] = [];
    loading = true;
    error = "";
    query = "";
    copied = false;
    private openIds = new Set<number>();
    private picCounts: Record<number, { pics: number; broken: number }> = {};
    panel: DeckNode | null = null; panelCards: any[] = []; panelNext: number | null = null; panelLoading = false;

    constructor(private http: HttpClient) {
        this.load();
    }

    async load() {
        try {
            const raw = await firstValueFrom(this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`));
            try { this.picCounts = (await firstValueFrom(this.http.get<any>(`${ENV.BASE_URL}/image-restore/counts`))) ?? {}; } catch { this.picCounts = {}; }
            this.roots = (raw ?? []).filter((d) => d.by_admin !== false).map((d) => this.toNode(d));
        } catch (e: any) {
            this.error = "Could not load decks: " + String(e?.message || e);
        } finally {
            this.loading = false;
        }
    }

    private toNode(d: any): DeckNode {
        const children = (d.children ?? []).filter((c: any) => c.by_admin !== false).map((c: any) => this.toNode(c));
        const own = this.picCounts[d.id];
        return {
            id: d.id,
            title: d.title,
            type: d.type,
            cards: d.totalCards ?? d.cards?.length ?? 0,
            pics: (own?.pics ?? 0) + children.reduce((n: number, c: DeckNode) => n + c.pics, 0),
            broken: (own?.broken ?? 0) + children.reduce((n: number, c: DeckNode) => n + c.broken, 0),
            priv: !!d.public,
            children,
        };
    }
    get totalPics() { return this.roots.reduce((n, d) => n + d.pics, 0); }
    imgs(c: any): { name: string; ok: boolean }[] {
        return [c.front_image, c.back_image].filter(Boolean).map((n: string) => ({ name: n, ok: /^https?:\/\//i.test(n) }));
    }
    openPics(n: DeckNode, e: Event) {
        e.stopPropagation();
        this.panel = n; this.panelCards = []; this.panelNext = null; this.loadPanel();
    }
    async loadPanel() {
        if (!this.panel || this.panelLoading) return;
        this.panelLoading = true;
        try {
            const after = this.panelNext != null ? `&after=${this.panelNext}` : "";
            const r: any = await firstValueFrom(this.http.get(`${ENV.BASE_URL}/image-restore/with-pictures?deck_id=${this.panel.id}&limit=50${after}`));
            this.panelCards = [...this.panelCards, ...(r.cards ?? [])]; this.panelNext = r.next ?? null;
        } catch (e: any) { this.error = "Could not load the cards: " + String(e?.message || e); }
        this.panelLoading = false;
    }

    private count(nodes: DeckNode[]): number {
        return nodes.reduce((n, d) => n + 1 + this.count(d.children), 0);
    }
    get totalDecks() { return this.count(this.roots); }
    get totalCards() { return this.roots.reduce((n, d) => n + d.cards, 0); }

    private matches(n: DeckNode, q: string): boolean {
        return n.title.toLowerCase().includes(q) || n.children.some((c) => this.matches(c, q));
    }

    rows() {
        const q = this.query.trim().toLowerCase();
        const out: { node: DeckNode; depth: number; open: boolean }[] = [];
        const walk = (nodes: DeckNode[], depth: number) => {
            for (const n of nodes) {
                if (q && !this.matches(n, q)) continue;
                const open = q ? n.children.length > 0 : this.openIds.has(n.id);
                out.push({ node: n, depth, open });
                if (open) walk(n.children, depth + 1);
            }
        };
        walk(this.roots, 0);
        return out;
    }

    toggle(n: DeckNode) {
        if (!n.children.length) return;
        if (this.openIds.has(n.id)) this.openIds.delete(n.id);
        else this.openIds.add(n.id);
    }

    expandAll() {
        const add = (nodes: DeckNode[]) => nodes.forEach((n) => { if (n.children.length) this.openIds.add(n.id); add(n.children); });
        add(this.roots);
    }

    collapseAll() {
        this.openIds.clear();
    }

    async copy() {
        const lines: string[] = [];
        const walk = (nodes: DeckNode[], depth: number) => {
            for (const n of nodes) {
                lines.push("  ".repeat(depth) + n.title + ` (${n.cards} cards, ${n.pics} with pictures)`);
                walk(n.children, depth + 1);
            }
        };
        walk(this.roots, 0);
        try {
            await navigator.clipboard.writeText(lines.join("\n"));
            this.copied = true;
            setTimeout(() => (this.copied = false), 2000);
        } catch {
            this.error = "Copy was blocked by the browser.";
        }
    }
}
