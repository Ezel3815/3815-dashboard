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
                    </div>
                } @empty {
                    <p class="info">No decks match your search.</p>
                }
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

    constructor(private http: HttpClient) {
        this.load();
    }

    async load() {
        try {
            const raw = await firstValueFrom(this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`));
            this.roots = (raw ?? []).filter((d) => d.by_admin !== false).map((d) => this.toNode(d));
        } catch (e: any) {
            this.error = "Could not load decks: " + String(e?.message || e);
        } finally {
            this.loading = false;
        }
    }

    private toNode(d: any): DeckNode {
        return {
            id: d.id,
            title: d.title,
            type: d.type,
            cards: d.totalCards ?? d.cards?.length ?? 0,
            priv: !!d.public,
            children: (d.children ?? []).filter((c: any) => c.by_admin !== false).map((c: any) => this.toNode(c)),
        };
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
                lines.push("  ".repeat(depth) + n.title + ` (${n.cards} cards)`);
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
