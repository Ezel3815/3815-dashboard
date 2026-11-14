import { Component, CUSTOM_ELEMENTS_SCHEMA } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";

interface DeckOpt { id: number; label: string; path: string; }
interface CardRow { id: number; deck_id: number; type: string; text: string; data: any; modelUrl: string; side: "front" | "back"; }

const VIEWER_JS = "https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js";

// Attaches a 3D model (.glb) to an EXISTING card. It lives in card.data.model = { side, url };
// the card's type, text and everything else stay untouched. In the app the student turns it with a finger.
@Component({
    selector: "app-models-3d",
    standalone: true,
    imports: [CommonModule, FormsModule],
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
    template: `
        <p class="info">
            Pick a deck, choose a card, then upload a <b>.glb</b> 3D model (for example one muscle).
            In the app it replaces the card's normal photo: on the <b>front</b> it is shown with the question
            (and stays while the answer is shown); on the <b>back</b> it appears when the answer is shown.
            The student turns it with a finger and zooms with two. The same model can be used on several cards.
        </p>

        <div class="bar">
            <label>Search deck <input [(ngModel)]="deckSearch" placeholder="type to filter…" dir="auto" /></label>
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
                            @if (r.modelUrl) { <span class="tag on">3D · {{ r.side }}</span> }
                            <div dir="auto" class="txt">{{ r.text || '(no text)' }}</div>
                        </div>
                    }
                </div>
            }

            @if (cur) {
                <div class="editor">
                    <h3>Card #{{ cur.id }}</h3>
                    <div dir="auto" class="txt big">{{ cur.text }}</div>
                    @if (cur.type === 'OCCLUSION') {
                        <p class="err">Occlusion cards keep their own picture; the 3D model is not shown on them in the app.</p>
                    }

                    <div class="bar">
                        <label>Show the model on the
                            <select [(ngModel)]="side">
                                <option value="front">front (with the question)</option>
                                <option value="back">back (with the answer)</option>
                            </select>
                        </label>
                        <input #pick type="file" accept=".glb,model/gltf-binary" hidden (change)="onFile($event); pick.value = ''" />
                        <button (click)="pick.click()" [disabled]="busy">Upload .glb…</button>
                        @if (library.length) {
                            <label>or choose from the library
                                <select (change)="fromLibrary($any($event.target).value)">
                                    <option value="">choose…</option>
                                    @for (m of library; track m.id) { <option [value]="m.id">{{ m.category ? m.category + ' · ' : '' }}{{ m.name }}</option> }
                                </select>
                            </label>
                        }
                    </div>
                    <div class="bar">
                        <label style="flex:1">or paste a direct link to a .glb
                            <input [(ngModel)]="link" placeholder="https://…/muscle.glb" style="width:100%" />
                        </label>
                        <button (click)="useLink()" [disabled]="!link.trim()">Use link</button>
                    </div>

                    @if (previewUrl) {
                        <model-viewer [attr.src]="previewUrl" camera-controls touch-action="none" auto-rotate
                            shadow-intensity="1" style="width:100%;height:380px;background:#f1f5f9;border-radius:12px"></model-viewer>
                        <p class="small">Preview: drag to turn, scroll/pinch to zoom. (A saved model's preview can be blank here if its host blocks browsers; the app still loads it.)</p>
                    } @else {
                        <p class="small">No 3D model chosen for this card.</p>
                    }

                    <div class="bar">
                        <button class="go" (click)="save()" [disabled]="busy || !previewUrl">Save 3D model</button>
                        @if (cur.modelUrl) { <button class="danger" (click)="removeModel()" [disabled]="busy">Remove 3D model</button> }
                    </div>
                </div>
            }
        </div>
    `,
    styles: [
        `
            :host { display: block; padding: 16px; }
            .info { max-width: 760px; color: #475569; }
            .bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin: 10px 0; }
            .bar label { display: flex; flex-direction: column; font-size: 13px; gap: 3px; }
            .cols { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
            .list { width: 320px; max-height: 75vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 8px; }
            .row { padding: 8px 10px; border-bottom: 1px solid #eef2f7; cursor: pointer; }
            .row.sel { background: #e0f2f1; }
            .txt { font-size: 13px; max-height: 3.6em; overflow: hidden; }
            .txt.big { max-height: none; margin: 6px 0 10px; font-size: 15px; }
            .tag { font-size: 11px; background: #f1f5f9; border-radius: 6px; padding: 1px 6px; margin-right: 4px; }
            .tag.on { background: #ccfbf1; }
            .editor { flex: 1; min-width: 320px; max-width: 760px; }
            .go { background: #009688; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
            .go:disabled { opacity: .5; cursor: not-allowed; }
            .danger { color: #b91c1c; }
            .small { font-size: 12px; color: #64748b; }
            .err { color: #b91c1c; font-size: 13px; }
        `,
    ],
})
export class Models3dComponent {
    deckOptions: DeckOpt[] = [];
    deckSearch = "";
    deckId: number | null = null;
    rows: CardRow[] = [];
    cur: CardRow | null = null;
    side: "front" | "back" = "front";
    link = "";
    previewUrl = "";
    private pendingFile: File | null = null; // chosen but not uploaded yet
    private chosenUrl = ""; // an already-stored model or a pasted link
    library: { id: number; name: string; category: string; file_name: string; url: string }[] = [];
    busy = false;
    status = "";
    error = "";

    constructor(private http: HttpClient, private auth: AuthService) {
        this.loadDecks();
        fetch(`${ENV.BASE_URL}/models3d`, { headers: this.headers() }).then((r) => (r.ok ? r.json() : [])).then((j) => (this.library = j)).catch(() => {});
        if (!document.querySelector(`script[src="${VIEWER_JS}"]`)) {
            const s = document.createElement("script");
            s.type = "module";
            s.src = VIEWER_JS;
            document.head.appendChild(s);
        }
    }

    private headers() { return { Authorization: `${this.auth.getToken()}` }; }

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
        } catch (e: any) { this.error = "Could not load decks: " + String(e?.message || e); }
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
        for (let i = 0; i < 3 && typeof v === "string"; i++) { try { v = JSON.parse(v); } catch { return {}; } }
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
                    modelUrl: typeof data?.model?.url === "string" ? data.model.url : "",
                    side: data?.model?.side === "back" ? "back" : "front",
                } as CardRow;
            });
            this.status = `${this.rows.length} card(s)`;
        } catch (e: any) { this.error = String(e?.message || e); this.status = ""; }
        finally { this.busy = false; }
    }

    // ---------- editing ----------
    used(): string[] { return [...new Set(this.rows.map((r) => r.modelUrl).filter(Boolean))]; }
    short(u: string) { return decodeURIComponent(u.split("?")[0].split("/").pop() ?? u); }

    open(r: CardRow) {
        if (this.busy) return;
        this.cur = r; this.error = ""; this.link = ""; this.pendingFile = null;
        this.chosenUrl = r.modelUrl; this.previewUrl = r.modelUrl; this.side = r.side;
    }

    onFile(ev: Event) {
        const f = (ev.target as HTMLInputElement).files?.[0];
        if (!f) return;
        if (!/\.glb$/i.test(f.name)) { this.error = "Choose a .glb file (a single-file 3D model)."; return; }
        this.error = "";
        this.pendingFile = f; this.chosenUrl = "";
        if (this.previewUrl.startsWith("blob:")) URL.revokeObjectURL(this.previewUrl);
        this.previewUrl = URL.createObjectURL(f);
    }

    fromLibrary(id: string) {
        const m = this.library.find((x) => String(x.id) === id);
        if (!m) return;
        this.pendingFile = null; this.chosenUrl = m.file_name; this.previewUrl = m.url;
    }

    reuse(u: string) { if (!u) return; this.pendingFile = null; this.chosenUrl = u; this.previewUrl = u; }

    useLink() {
        const l = this.link.trim();
        if (!/^https:\/\/\S+/i.test(l)) { this.error = "The link must start with https://"; return; }
        this.error = ""; this.pendingFile = null; this.chosenUrl = l; this.previewUrl = l;
    }

    // ---------- saving ----------
    private async upload(file: File): Promise<string> {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch(`${ENV.BASE_URL}/media/model`, { method: "POST", headers: this.headers(), body });
        if (!res.ok) {
            let m: any = "";
            try { const j = await res.json(); m = j?.details ?? j?.message; } catch { /* ignore */ }
            throw new Error(`upload failed (${res.status}) ${Array.isArray(m) ? m.join(", ") : (m ?? "")}`.trim());
        }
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
        this.busy = true; this.error = "";
        try {
            if (this.pendingFile) {
                this.status = "Uploading model…";
                this.chosenUrl = await this.upload(this.pendingFile);
                this.pendingFile = null;
            }
            if (!this.chosenUrl) throw new Error("Choose a model first.");
            this.status = "Saving card…";
            const data = { ...row.data, model: { side: this.side, url: this.chosenUrl } };
            await this.put(row, data);
            row.data = data; row.modelUrl = this.chosenUrl; row.side = this.side;
            this.status = "Saved. Open the card in the app to try it.";
        } catch (e: any) {
            this.error = String(e?.message || e) + " (if the upload finished, press Save again)";
        } finally { this.busy = false; }
    }

    async removeModel() {
        const row = this.cur;
        if (!row || !confirm("Remove the 3D model from this card? The card text stays.")) return;
        this.busy = true; this.error = "";
        try {
            await this.put(row, { ...row.data, model: null });
            const data = { ...row.data }; delete data.model;
            row.data = data; row.modelUrl = ""; this.previewUrl = ""; this.chosenUrl = ""; this.pendingFile = null;
            this.status = "3D model removed.";
        } catch (e: any) { this.error = String(e?.message || e); }
        finally { this.busy = false; }
    }
}
