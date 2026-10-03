import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";

interface DeckOpt {
    id: number;
    label: string;
    path: string;
    type: string; // CARDS_DECK | PACKAGE_DECK
    title: string;
    subtreeIds: number[]; // this deck + every deck below it
    cardsDeckIds: number[]; // only the decks that really hold cards
    subtreeCards: number;
    subtreeOcclusion: number;
    ownCards: number; // cards sitting directly on this deck
    ownOcclusion: number;
}

interface Row {
    id: number;
    deck_id: number;
    deckTitle: string;
    type: string;
    text: string;
    img: string | null;
    selected: boolean;
    status: "idle" | "working" | "error";
    msg: string;
}

@Component({
    selector: "app-cards-manage",
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <p class="info">
            Pick a chapter, load its cards, tick the ones you want, then <b>move</b> them to another deck or
            <b>delete</b> them. Moving keeps the card's content and every student's progress. Deleting is permanent.
        </p>

        <div class="bar">
            <label>Search deck by name
                <input [(ngModel)]="deckSearch" placeholder="type to filter…" style="width:180px" dir="auto" />
            </label>
            <label>Deck / chapter
                <select [(ngModel)]="deckId" style="min-width:240px" dir="rtl">
                    <option [ngValue]="null">Choose a deck…</option>
                    @for (d of filteredDecks(); track d.id) {
                        <option [ngValue]="d.id">{{ deckSearch ? d.path : d.label }}</option>
                    }
                </select>
            </label>
            <label class="chk"><input type="checkbox" [(ngModel)]="includeSub" /> Include sub-decks</label>
            <button (click)="load()" [disabled]="!deckId || busy">Load cards</button>
        </div>

        @if (deckId && selectedDeck(); as sd) {
            <p class="small">
                This selection has {{ includeSub ? sd.subtreeCards : sd.ownCards }} cards, of which
                {{ includeSub ? sd.subtreeOcclusion : sd.ownOcclusion }} are occlusion cards.
            </p>
        }

        @if (status) { <p class="info"><b>{{ status }}</b></p> }
        @if (error) { <p class="err-text">{{ error }}</p> }

        @if (rows.length) {
            <p class="info">
                {{ rows.length }} cards loaded:
                @for (t of typeCounts(); track t.type) { <span class="tag">{{ t.type }} {{ t.count }}</span> }
            </p>

            <div class="bar">
                <label>Show type
                    <select [(ngModel)]="typeFilter">
                        <option value="ALL">All</option>
                        <option value="BASIC">BASIC</option>
                        <option value="CLOZE">CLOZE</option>
                        <option value="OCCLUSION">OCCLUSION</option>
                    </select>
                </label>
                <label>Search text
                    <input [(ngModel)]="textFilter" dir="auto" style="width:160px" />
                </label>
                <button (click)="selectShown(true)">Select all shown ({{ shown().length }})</button>
                <button (click)="selectShown(false)">Select none</button>
                <button (click)="pickOcclusion()">Select all occlusion</button>
            </div>

            <div class="actions">
                <b>{{ selectedRows().length }} selected</b>
                <label>Move to
                    <select [(ngModel)]="targetId" style="min-width:240px" dir="rtl">
                        <option [ngValue]="null">Choose target deck…</option>
                        @for (d of targetDecks(); track d.id) {
                            <option [ngValue]="d.id">{{ d.path }}</option>
                        }
                    </select>
                </label>
                <label>filter targets
                    <input [(ngModel)]="targetSearch" placeholder="type to filter…" style="width:140px" dir="auto" />
                </label>
                <button class="primary" (click)="moveSelected()" [disabled]="busy || !selectedRows().length || !targetId">
                    Move selected
                </button>
                <button class="danger" (click)="deleteSelected()" [disabled]="busy || !selectedRows().length">
                    Delete selected
                </button>
            </div>

            <div class="list">
                @for (r of shown(); track r.id) {
                    <div class="item" [class.sel]="r.selected" [class.err]="r.status === 'error'">
                        <input type="checkbox" [(ngModel)]="r.selected" [disabled]="busy" />
                        @if (r.img) {
                            <img [src]="r.img" class="thumb" (error)="r.img = null" alt="" />
                        }
                        <div class="body">
                            <div class="small">#{{ r.id }} · <span class="tag" [class.occ]="r.type === 'OCCLUSION'">{{ r.type }}</span> · {{ r.deckTitle }}</div>
                            <div class="text" dir="auto">{{ r.text || "(no text)" }}</div>
                            @if (r.msg) { <div class="small err-text">{{ r.msg }}</div> }
                        </div>
                    </div>
                }
            </div>
        } @else if (loaded && !busy && !error) {
            <p class="info">No cards found in this selection.</p>
        }
    `,
    styles: [
        `
            :host { display: block; padding: 8px 40px 32px; }
            .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 12px; }
            .bar label, .actions label { display: flex; flex-direction: column; font-size: 12px; gap: 2px; }
            .chk { flex-direction: row !important; align-items: center; gap: 6px !important; }
            .info { font-size: 13px; } .small { font-size: 11px; color: var(--mk-text-soft); }
            .err-text { color: #b91c1c; font-size: 13px; }
            .actions { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; padding: 8px 0; }
            .list { display: flex; flex-direction: column; gap: 6px; }
            .item { display: flex; gap: 10px; align-items: center; border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 6px 8px; background: #fff; }
            .item.sel { border-color: #1565c0; background: #f0f7ff; } .item.err { border-color: #b91c1c; }
            .thumb { width: 64px; height: 48px; object-fit: contain; background: #f1f5f9; border-radius: 4px; }
            .body { flex: 1; min-width: 0; }
            .text { font-size: 13px; max-height: 40px; overflow: hidden; }
            .tag { display: inline-block; font-size: 11px; padding: 1px 6px; border-radius: 10px; background: #e2e8f0; margin-right: 4px; }
            .tag.occ { background: #fde68a; }
            button { cursor: pointer; padding: 6px 10px; }
            .primary { background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; }
            .danger { background: #b91c1c; color: #fff; border: 0; border-radius: 8px; }
            button:disabled { opacity: 0.5; cursor: default; }
        `,
    ],
})
export class CardsManageComponent {
    deckOptions: DeckOpt[] = [];
    deckSearch = "";
    deckId: number | null = null;
    includeSub = true;

    rows: Row[] = [];
    loaded = false;
    busy = false;
    status = "";
    error = "";

    typeFilter = "ALL";
    textFilter = "";
    targetId: number | null = null;
    targetSearch = "";

    constructor(
        private http: HttpClient,
        private auth: AuthService,
    ) {
        this.loadDecks();
    }

    // ---------- decks ----------
    async loadDecks() {
        let roots: any[];
        try {
            roots = await firstValueFrom(this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`));
        } catch (e: any) {
            this.error = "Could not load decks: " + String(e?.message || e);
            return;
        }
        const flat: DeckOpt[] = [];
        const walk = (d: any, trail: string[]): DeckOpt => {
            const names = [...trail, d.title];
            const opt: DeckOpt = {
                id: d.id,
                label: "— ".repeat(trail.length) + d.title,
                path: names.join(" › "),
                type: d.type,
                title: d.title,
                subtreeIds: [d.id],
                cardsDeckIds: d.type === "CARDS_DECK" ? [d.id] : [],
                subtreeCards: (d.cards ?? []).length,
                subtreeOcclusion: (d.cards ?? []).filter((c: any) => c.type === "OCCLUSION").length,
                ownCards: (d.cards ?? []).length,
                ownOcclusion: (d.cards ?? []).filter((c: any) => c.type === "OCCLUSION").length,
            };
            flat.push(opt);
            for (const c of d.children ?? []) {
                const child = walk(c, names);
                opt.subtreeIds.push(...child.subtreeIds);
                opt.cardsDeckIds.push(...child.cardsDeckIds);
                opt.subtreeCards += child.subtreeCards;
                opt.subtreeOcclusion += child.subtreeOcclusion;
            }
            return opt;
        };
        for (const d of roots ?? []) {
            if (d.by_admin === false) continue;
            walk(d, []);
        }
        this.deckOptions = flat;
    }

    filteredDecks() {
        const q = this.deckSearch.trim().toLowerCase();
        if (!q) return this.deckOptions;
        return this.deckOptions.filter((d) => d.id === this.deckId || d.path.toLowerCase().includes(q));
    }

    targetDecks() {
        const q = this.targetSearch.trim().toLowerCase();
        return this.deckOptions.filter(
            (d) => d.type === "CARDS_DECK" && (!q || d.id === this.targetId || d.path.toLowerCase().includes(q)),
        );
    }

    selectedDeck() {
        return this.deckOptions.find((d) => d.id === this.deckId) ?? null;
    }

    // ---------- loading cards ----------
    private headers() {
        return { Authorization: `${this.auth.getToken()}` };
    }

    private plain(html: string) {
        return String(html ?? "")
            .replace(/<[^>]*>/g, " ")
            .replace(/&nbsp;/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    private previewText(data: any): string {
        if (!data || typeof data !== "object") return "";
        const f = this.plain(data?.front?.text);
        const b = this.plain(data?.back?.text);
        if (f || b) return [f, b].filter(Boolean).join("  →  ").slice(0, 200);
        const out: string[] = [];
        const walk = (v: any) => {
            if (typeof v === "string") {
                const t = this.plain(v);
                if (t.length > 1 && !/^(https?:|#|rgb)/.test(t)) out.push(t);
            } else if (Array.isArray(v)) v.forEach(walk);
            else if (v && typeof v === "object") Object.values(v).forEach(walk);
        };
        walk(data);
        return out.join(" | ").slice(0, 200);
    }

    async load() {
        const d = this.selectedDeck();
        if (!d) return;
        this.busy = true;
        this.error = "";
        this.status = "";
        this.rows = [];
        this.loaded = false;
        this.typeFilter = "ALL";
        this.textFilter = "";
        try {
            const ids = this.includeSub ? d.cardsDeckIds : d.type === "CARDS_DECK" ? [d.id] : [];
            if (!ids.length) {
                this.error = "This deck only holds other decks, not cards. Tick \"Include sub-decks\".";
                return;
            }
            const titles = new Map(this.deckOptions.map((x) => [x.id, x.title]));
            let n = 0;
            for (const id of ids) {
                this.status = `Loading deck ${++n} of ${ids.length}…`;
                const res = await fetch(`${ENV.BASE_URL}/cards/${id}`, { headers: this.headers() });
                if (!res.ok) throw new Error(`load failed for deck ${id} (${res.status}${res.status === 401 ? " - log in again" : ""})`);
                const list: any[] = await res.json();
                for (const r of list) {
                    let data = r.data;
                    for (let i = 0; i < 3 && typeof data === "string"; i++) {
                        try { data = JSON.parse(data); } catch { data = null; }
                    }
                    this.rows.push({
                        id: r.id,
                        deck_id: r.deck_id ?? id,
                        deckTitle: titles.get(r.deck_id ?? id) ?? String(id),
                        type: String(r.type),
                        text: this.previewText(data),
                        img: r.front_image_url || r.back_image_url || null,
                        selected: false,
                        status: "idle",
                        msg: "",
                    });
                }
            }
            this.status = "";
            this.loaded = true;
        } catch (e: any) {
            this.error = "Could not load cards: " + String(e?.message || e);
        } finally {
            this.busy = false;
        }
    }

    // ---------- list helpers ----------
    typeCounts() {
        const m = new Map<string, number>();
        for (const r of this.rows) m.set(r.type, (m.get(r.type) ?? 0) + 1);
        return [...m].map(([type, count]) => ({ type, count }));
    }
    shown() {
        const q = this.textFilter.trim().toLowerCase();
        return this.rows.filter(
            (r) => (this.typeFilter === "ALL" || r.type === this.typeFilter) && (!q || r.text.toLowerCase().includes(q)),
        );
    }
    selectedRows() {
        return this.rows.filter((r) => r.selected);
    }
    selectShown(on: boolean) {
        if (on) for (const r of this.shown()) r.selected = true;
        else for (const r of this.rows) r.selected = false;
    }
    pickOcclusion() {
        this.typeFilter = "OCCLUSION";
        this.textFilter = "";
        for (const r of this.rows) r.selected = r.type === "OCCLUSION";
    }

    // ---------- move ----------
    async moveSelected() {
        const sel = this.selectedRows();
        const target = this.deckOptions.find((d) => d.id === this.targetId);
        if (!sel.length || !target) return;
        if (!confirm(`Move ${sel.length} card(s) to:\n${target.path}\n\nThey will be added at the end of that deck.`)) return;

        this.busy = true;
        this.error = "";
        let moved = 0;
        try {
            for (let i = 0; i < sel.length; i += 200) {
                const chunk = sel.slice(i, i + 200);
                this.status = `Moving ${Math.min(i + 200, sel.length)} / ${sel.length}…`;
                const res = await fetch(`${ENV.BASE_URL}/cards/move`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", ...this.headers() },
                    body: JSON.stringify({ card_ids: chunk.map((c) => c.id), target_deck_id: target.id }),
                });
                if (!res.ok) {
                    let m = "";
                    try { m = (await res.json())?.message; } catch {}
                    throw new Error(`move failed (${res.status}) ${Array.isArray(m) ? m.join(", ") : (m ?? "")}`.trim());
                }
                moved += chunk.length;
                const gone = new Set(chunk.map((c) => c.id));
                this.rows = this.rows.filter((r) => !gone.has(r.id));
            }
            this.status = `Moved ${moved} card(s) to "${target.title}".`;
        } catch (e: any) {
            this.error = `${moved} moved, then it stopped: ` + String(e?.message || e);
        } finally {
            this.busy = false;
        }
    }

    // ---------- delete ----------
    async deleteSelected() {
        const sel = this.selectedRows();
        if (!sel.length) return;
        const typed = prompt(
            `You are about to PERMANENTLY delete ${sel.length} card(s).\n` +
                `Their pictures and every student's answers for them are deleted too. This cannot be undone.\n\n` +
                `Type DELETE to confirm:`,
        );
        if (typed !== "DELETE") return;

        this.busy = true;
        this.error = "";
        let ok = 0;
        let failed = 0;
        try {
            for (const r of sel) {
                this.status = `Deleting ${ok + failed + 1} / ${sel.length}…`;
                r.status = "working";
                try {
                    const res = await fetch(`${ENV.BASE_URL}/cards/${r.deck_id}/${r.id}`, {
                        method: "DELETE",
                        headers: this.headers(),
                    });
                    if (res.status === 401) {
                        r.status = "error";
                        r.msg = "401 - you were logged out (another login?). Log in again.";
                        throw new Error("stopped: log in again, then continue");
                    }
                    if (!res.ok) throw new Error(`delete failed (${res.status})`);
                    ok++;
                    this.rows = this.rows.filter((x) => x.id !== r.id);
                } catch (e: any) {
                    if (r.status !== "error") {
                        r.status = "error";
                        r.msg = String(e?.message || e);
                        failed++;
                    } else throw e;
                }
            }
            this.status = `Deleted ${ok} card(s)${failed ? `, ${failed} failed (red rows - see the message on each)` : ""}.`;
        } catch (e: any) {
            this.error = `${ok} deleted, then ` + String(e?.message || e);
        } finally {
            this.busy = false;
        }
    }
}
