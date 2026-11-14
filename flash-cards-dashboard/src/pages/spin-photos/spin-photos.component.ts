import { Component } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";

interface DeckOpt { id: number; label: string; path: string; }
interface CardRow { id: number; deck_id: number; type: string; text: string; data: any; spinCount: number; }
interface Frame { key: number; url: string; file?: File; name?: string; label: string; }

const MAX_FRAMES = 72;

// Adds / edits the 360° photo set of an EXISTING card. The set lives in card.data.spin
// ({ side, frames, labels }); the card's type, text and everything else are left untouched.
@Component({
    selector: "app-spin-photos",
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <p class="info">
            Pick a deck, choose a card, then add photos of the same subject taken from evenly spaced angles
            (24 around is smooth; 3-6 labelled views also work). In the app the student drags the picture to rotate it.
            It replaces the card's normal photo on the chosen side. Photos are shrunk to 1080px WebP before upload.
        </p>

        <div class="bar">
            <label>Search deck
                <input [(ngModel)]="deckSearch" placeholder="type to filter…" dir="auto" />
            </label>
            <label>Deck
                <select [(ngModel)]="deckId" style="min-width:240px" dir="rtl">
                    <option [ngValue]="null">Choose a deck…</option>
                    @for (d of filteredDecks(); track d.id) {
                        <option [ngValue]="d.id">{{ deckSearch ? d.path : d.label }}</option>
                    }
                </select>
            </label>
            <button (click)="load()" [disabled]="!deckId || busy">Load cards</button>
        </div>
        @if (status) { <p class="small">{{ status }}</p> }
        @if (error) { <p class="err">{{ error }}</p> }

        <div class="cols">
            @if (rows.length) {
                <div class="list">
                    @for (r of rows; track r.id) {
                        <div class="row" [class.sel]="cur?.id === r.id" (click)="open(r)">
                            <span class="tag">#{{ r.id }} {{ r.type }}</span>
                            @if (r.spinCount) { <span class="tag on">360° · {{ r.spinCount }}</span> }
                            <div dir="auto" class="txt">{{ r.text || '(no text)' }}</div>
                        </div>
                    }
                </div>
            }

            @if (cur) {
                <div class="editor">
                    <h3>Card #{{ cur.id }}</h3>
                    <div dir="auto" class="txt big">{{ cur.text }}</div>

                    <label>Show the 360° viewer on the
                        <select [(ngModel)]="side">
                            <option value="front">front (with the question)</option>
                            <option value="back">back (with the answer)</option>
                        </select>
                    </label>

                    <input #pick type="file" accept="image/*" multiple hidden (change)="onFiles($event); pick.value = ''" />
                    <div class="bar">
                        <button (click)="pick.click()" [disabled]="busy">Add photos…</button>
                        <button (click)="sortByName()" [disabled]="busy || frames.length < 2">Sort by file name</button>
                        <span class="small">{{ frames.length }} photo(s) · max {{ max }}</span>
                    </div>
                    @if (warn) { <p class="err">{{ warn }}</p> }

                    @if (frames.length) {
                        <div class="preview"
                            (pointerdown)="pd($event)" (pointermove)="pm($event)" (pointerup)="pu()" (pointercancel)="pu()">
                            <img [src]="frames[idx].url" draggable="false" />
                            <span class="chip">{{ idx + 1 }} / {{ frames.length }}</span>
                        </div>
                        <input type="range" min="0" [max]="frames.length - 1" [(ngModel)]="idx" style="width:100%" />
                        <p class="small">Drag the picture or use the slider to check the rotation. Reorder below.</p>

                        <div class="thumbs">
                            @for (f of frames; track f.key; let i = $index) {
                                <div class="th" [class.cur]="i === idx" draggable="true"
                                    (dragstart)="dragFrom = i" (dragover)="$event.preventDefault()" (drop)="dropOn(i)"
                                    (click)="idx = i">
                                    <img [src]="f.url" />
                                    <input [(ngModel)]="f.label" placeholder="label" dir="auto" (click)="$event.stopPropagation()" />
                                    <div class="btns">
                                        <button (click)="move(i, -1); $event.stopPropagation()" [disabled]="i === 0">‹</button>
                                        <button (click)="move(i, 1); $event.stopPropagation()" [disabled]="i === frames.length - 1">›</button>
                                        <button (click)="remove(i); $event.stopPropagation()">✕</button>
                                    </div>
                                </div>
                            }
                        </div>
                    }

                    <div class="bar">
                        <button class="go" (click)="save()" [disabled]="busy || frames.length === 1">Save 360° photos</button>
                        @if (cur.spinCount) { <button class="danger" (click)="removeAll()" [disabled]="busy">Remove 360° from this card</button> }
                    </div>
                    @if (frames.length === 1) { <p class="small">Add at least 2 photos (or none to leave the card as it is).</p> }
                </div>
            }
        </div>
    `,
    styles: [
        `
            :host { display: block; padding: 16px; }
            .info { max-width: 760px; color: #475569; }
            .bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin: 10px 0; }
            .bar label, .editor > label { display: flex; flex-direction: column; font-size: 13px; gap: 3px; }
            .cols { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
            .list { width: 320px; max-height: 75vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 8px; }
            .row { padding: 8px 10px; border-bottom: 1px solid #eef2f7; cursor: pointer; }
            .row.sel { background: #e0f2f1; }
            .txt { font-size: 13px; max-height: 3.6em; overflow: hidden; }
            .txt.big { max-height: none; margin: 6px 0 10px; font-size: 15px; }
            .tag { font-size: 11px; background: #f1f5f9; border-radius: 6px; padding: 1px 6px; margin-right: 4px; }
            .tag.on { background: #ccfbf1; }
            .editor { flex: 1; min-width: 320px; max-width: 760px; }
            .preview { position: relative; aspect-ratio: 4/3; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; touch-action: pan-y; cursor: ew-resize; user-select: none; }
            .preview img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
            .chip { position: absolute; top: 8px; left: 8px; background: #0008; color: #fff; font-size: 12px; padding: 2px 8px; border-radius: 10px; }
            .thumbs { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; margin: 10px 0; }
            .th { border: 2px solid #e2e8f0; border-radius: 8px; padding: 4px; background: #fff; cursor: grab; }
            .th.cur { border-color: #009688; }
            .th img { width: 100%; aspect-ratio: 4/3; object-fit: cover; border-radius: 4px; }
            .th input { width: 100%; font-size: 11px; box-sizing: border-box; margin-top: 3px; }
            .btns { display: flex; justify-content: space-between; margin-top: 3px; }
            .btns button { padding: 0 8px; }
            .go { background: #009688; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
            .go:disabled { opacity: .5; cursor: not-allowed; }
            .danger { color: #b91c1c; }
            .small { font-size: 12px; color: #64748b; }
            .err { color: #b91c1c; font-size: 13px; }
        `,
    ],
})
export class SpinPhotosComponent {
    max = MAX_FRAMES;
    deckOptions: DeckOpt[] = [];
    deckSearch = "";
    deckId: number | null = null;
    rows: CardRow[] = [];
    cur: CardRow | null = null;
    side: "front" | "back" = "front";
    frames: Frame[] = [];
    idx = 0;
    dragFrom = -1;
    busy = false;
    status = "";
    error = "";
    warn = "";
    private key = 0;
    private dragX: number | null = null;
    private dragIdx = 0;

    constructor(private http: HttpClient, private auth: AuthService) {
        this.loadDecks();
    }

    private headers() {
        return { Authorization: `${this.auth.getToken()}` };
    }

    // ---------- decks / cards ----------
    async loadDecks() {
        try {
            const roots = await firstValueFrom(this.http.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`));
            const flat: DeckOpt[] = [];
            const walk = (d: any, trail: string[]) => {
                const names = [...trail, d.title];
                if (d.type === "CARDS_DECK") flat.push({ id: d.id, label: "— ".repeat(trail.length) + d.title, path: names.join(" › ") });
                for (const c of d.children ?? []) walk(c, names);
            };
            for (const d of roots ?? []) if (d.by_admin !== false) walk(d, []);
            this.deckOptions = flat;
        } catch (e: any) {
            this.error = "Could not load decks: " + String(e?.message || e);
        }
    }

    filteredDecks() {
        const q = this.deckSearch.trim().toLowerCase();
        return q ? this.deckOptions.filter((d) => d.id === this.deckId || d.path.toLowerCase().includes(q)) : this.deckOptions;
    }

    private plain(html: string) {
        return String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    }

    private parse(data: any): any {
        let v = data;
        for (let i = 0; i < 3 && typeof v === "string"; i++) {
            try { v = JSON.parse(v); } catch { return {}; }
        }
        return v && typeof v === "object" ? v : {};
    }

    async load() {
        if (!this.deckId) return;
        this.busy = true; this.error = ""; this.status = "Loading…"; this.cur = null; this.rows = [];
        try {
            const res = await fetch(`${ENV.BASE_URL}/cards/${this.deckId}`, { headers: this.headers() });
            if (!res.ok) throw new Error(`load failed (${res.status}${res.status === 401 ? " - log in again" : ""})`);
            const list: any[] = await res.json();
            this.rows = list.map((r) => {
                const data = this.parse(r.data);
                return {
                    id: r.id, deck_id: r.deck_id ?? this.deckId!, type: String(r.type),
                    text: this.plain(data?.front?.text), data,
                    spinCount: Array.isArray(data?.spin?.frames) ? data.spin.frames.length : 0,
                };
            });
            this.status = `${this.rows.length} card(s)`;
        } catch (e: any) {
            this.error = String(e?.message || e); this.status = "";
        } finally { this.busy = false; }
    }

    // ---------- editing ----------
    open(r: CardRow) {
        if (this.busy) return;
        this.cur = r; this.error = ""; this.warn = ""; this.idx = 0;
        const s = r.data?.spin;
        this.side = s?.side === "back" ? "back" : "front";
        const labels = new Map<number, string>((s?.labels ?? []).map((l: any) => [Number(l.frame), String(l.text)]));
        this.frames = Array.isArray(s?.frames)
            ? s.frames.map((u: string, i: number) => ({ key: ++this.key, url: u, name: u, label: labels.get(i) ?? "" }))
            : [];
        if (r.type === "OCCLUSION") this.warn = "Occlusion cards keep their own picture; the 360° viewer is not shown on them in the app.";
    }

    async onFiles(ev: Event) {
        const files = Array.from((ev.target as HTMLInputElement).files ?? [])
            .filter((f) => f.type.startsWith("image/"))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const room = MAX_FRAMES - this.frames.length;
        if (files.length > room) this.warn = `Only ${room} more photo(s) fit; the rest were skipped.`;
        for (const f of files.slice(0, Math.max(0, room)))
            this.frames.push({ key: ++this.key, url: URL.createObjectURL(f), file: f, label: "" });
        await this.checkSizes();
    }

    private async checkSizes() {
        try {
            const ratios: number[] = [];
            for (const f of this.frames) {
                const img = await createImageBitmap(await (await fetch(f.url)).blob());
                ratios.push(img.width / img.height);
                img.close();
            }
            if (Math.max(...ratios) / Math.min(...ratios) > 1.03)
                this.warn = "The photos do not all have the same shape/size. The rotation will jump; re-crop them to match.";
        } catch { /* only a hint */ }
    }

    sortByName() {
        this.frames.sort((a, b) => (a.file?.name ?? a.url).localeCompare(b.file?.name ?? b.url, undefined, { numeric: true }));
    }
    move(i: number, d: number) {
        const j = i + d;
        if (j < 0 || j >= this.frames.length) return;
        [this.frames[i], this.frames[j]] = [this.frames[j], this.frames[i]];
        this.idx = j;
    }
    remove(i: number) {
        this.frames.splice(i, 1);
        this.idx = Math.min(this.idx, Math.max(0, this.frames.length - 1));
    }
    dropOn(i: number) {
        if (this.dragFrom < 0 || this.dragFrom === i) return;
        const [f] = this.frames.splice(this.dragFrom, 1);
        this.frames.splice(i, 0, f);
        this.dragFrom = -1; this.idx = i;
    }

    // drag the preview to rotate (same feel as the app)
    pd(e: PointerEvent) { this.dragX = e.clientX; this.dragIdx = this.idx; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
    pm(e: PointerEvent) {
        if (this.dragX === null || !this.frames.length) return;
        const w = (e.currentTarget as HTMLElement).clientWidth;
        const n = this.frames.length;
        const step = Math.round(((this.dragX - e.clientX) / w) * n);
        this.idx = (((this.dragIdx + step) % n) + n) % n;
    }
    pu() { this.dragX = null; }

    // ---------- saving ----------
    private async shrink(file: File): Promise<File> {
        try {
            const bmp = await createImageBitmap(file);
            const scale = Math.min(1, 1080 / bmp.width);
            const c = document.createElement("canvas");
            c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
            c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
            bmp.close();
            const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.82));
            if (!blob) return file;
            const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
            return new File([blob], `frame.${ext}`, { type: blob.type });
        } catch { return file; }
    }

    private async upload(file: File): Promise<string> {
        const body = new FormData();
        body.append("file", await this.shrink(file));
        const res = await fetch(`${ENV.BASE_URL}/media/image`, { method: "POST", headers: this.headers(), body });
        if (!res.ok) throw new Error(`upload failed (${res.status}${res.status === 401 ? " - log in again" : ""})`);
        const m = await res.json();
        if (!m?.name) throw new Error("upload returned no file name");
        return m.name;
    }

    private async put(row: CardRow, data: any) {
        const res = await fetch(`${ENV.BASE_URL}/cards/${row.deck_id}/${row.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", ...this.headers() },
            body: JSON.stringify({ type: row.type, data }),
        });
        if (!res.ok) {
            let m: any = "";
            try { const j = await res.json(); m = j?.details ?? j?.message; } catch { /* ignore */ }
            throw new Error(`save failed (${res.status}) ${Array.isArray(m) ? m.join(", ") : (m ?? "")}`.trim());
        }
    }

    async save() {
        const row = this.cur;
        if (!row || this.busy) return;
        if (!this.frames.length) { this.error = "Add photos first, or use Remove."; return; }
        this.busy = true; this.error = "";
        try {
            let n = 0;
            const pending = this.frames.filter((f) => !f.name).length;
            for (const f of this.frames) {
                if (f.name) continue;
                this.status = `Uploading photo ${++n} of ${pending}…`;
                f.name = await this.upload(f.file!);
            }
            this.status = "Saving card…";
            const labels = this.frames.map((f, i) => ({ frame: i, text: f.label.trim() })).filter((l) => l.text);
            const data = { ...row.data, spin: { side: this.side, frames: this.frames.map((f) => f.name), ...(labels.length ? { labels } : {}) } };
            await this.put(row, data);
            row.data = data; row.spinCount = this.frames.length;
            this.status = "Saved. Open the card in the app to try it.";
        } catch (e: any) {
            this.error = String(e?.message || e) + " (photos already uploaded are kept; press Save again)";
        } finally { this.busy = false; }
    }

    async removeAll() {
        const row = this.cur;
        if (!row || !confirm("Remove the 360° photos from this card? The card text stays; its photos are deleted.")) return;
        this.busy = true; this.error = "";
        try {
            const data = { ...row.data, spin: null };
            await this.put(row, data);
            delete data.spin;
            row.data = data; row.spinCount = 0; this.frames = []; this.idx = 0;
            this.status = "360° photos removed.";
        } catch (e: any) {
            this.error = String(e?.message || e);
        } finally { this.busy = false; }
    }
}
