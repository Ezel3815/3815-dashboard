import { Component, CUSTOM_ELEMENTS_SCHEMA } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { ENV } from "../../environments/environment";
import { AuthService } from "../../services/http-services/auth.service";

interface Item { id: number; name: string; aliases: string; category: string; file_name: string; url: string; _n: string; _a: string; _c: string; }

const VIEWER_JS = "https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js";

// The library of ready 3D models. The AI pipeline reads THIS list to choose a model for each card,
// so give every model its exact English name and add other names / Arabic names as "aliases".
@Component({
    selector: "app-models-library",
    standalone: true,
    imports: [CommonModule, FormsModule],
    schemas: [CUSTOM_ELEMENTS_SCHEMA],
    template: `
        <p class="info">
            The AI pipeline chooses 3D models from this list. For each model write its <b>exact English name</b>
            (e.g. <i>Biceps brachii</i>) and put other names in <b>aliases</b>, separated by commas, including the Arabic name
            (e.g. <i>عضلة العضد ذات الرأسين, biceps</i>). The better the names, the better the AI matches cards to models.
        </p>

        <div class="bar">
            <label>Category for the new files <input [(ngModel)]="newCategory" placeholder="e.g. Muscle" list="cats" /></label>
            <input #pick type="file" accept=".glb,.json,.zip" multiple hidden (change)="addFiles($event); pick.value = ''" />
            <button class="go" (click)="pick.click()" [disabled]="busy">Add .glb files…</button>
            <span class="small">You can drop the <b>.zip</b> files directly (several at once are fine), or loose .glb files. The name is taken from the file name (biceps_brachii.glb → "biceps brachii") and can be edited after. If you also select a <b>manifest.json</b>, it supplies the names, aliases and categories.</span>
        </div>
        <datalist id="cats">@for (c of categories(); track c) { <option [value]="c"></option> }</datalist>
        @if (status) { <p class="small">{{ status }}</p> }
        @if (error) { <p class="err" style="white-space:pre-line">{{ error }}</p> }

        <div class="bar">
            <label>Search <input [(ngModel)]="q" placeholder="name or alias…" dir="auto" /></label>
            <label>Category
                <select [(ngModel)]="cat"><option value="">All</option>@for (c of categories(); track c) { <option [value]="c">{{ c }}</option> }</select></label>
            <span class="small">{{ shown().length }} of {{ items.length }} models</span>
        </div>

        <div class="cols">
            <div class="tbl">
                @for (m of shown(); track m.id) {
                    <div class="row" [class.sel]="cur?.id === m.id">
                        <input class="n" [(ngModel)]="m._n" dir="auto" placeholder="Name" />
                        <input class="a" [(ngModel)]="m._a" dir="auto" placeholder="aliases, other languages…" />
                        <input class="c" [(ngModel)]="m._c" list="cats" placeholder="category" />
                        <button (click)="view(m)">Preview</button>
                        <button (click)="save(m)" [disabled]="busy || !dirty(m)">Save</button>
                        <button class="danger" (click)="del(m)" [disabled]="busy">Delete</button>
                    </div>
                }
                @if (!items.length && loaded) { <p class="small">The library is empty. Add some .glb files above.</p> }
            </div>
            @if (cur) {
                <div class="pv">
                    <b dir="auto">{{ cur.name }}</b>
                    <model-viewer [attr.src]="cur.url" camera-controls touch-action="none" auto-rotate shadow-intensity="1"
                        style="width:100%;height:340px;background:#f1f5f9;border-radius:12px"></model-viewer>
                    <p class="small">Drag to turn, scroll or pinch to zoom.</p>
                </div>
            }
        </div>
    `,
    styles: [
        `
            :host { display: block; padding: 16px; }
            .info { max-width: 820px; color: #475569; }
            .bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin: 10px 0; }
            .bar label { display: flex; flex-direction: column; font-size: 13px; gap: 3px; }
            .cols { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
            .tbl { flex: 1; min-width: 360px; max-width: 900px; }
            .row { display: flex; gap: 6px; align-items: center; padding: 4px 0; border-bottom: 1px solid #eef2f7; flex-wrap: wrap; }
            .row.sel { background: #e0f2f1; }
            .row .n { width: 200px; } .row .a { flex: 1; min-width: 160px; } .row .c { width: 110px; }
            .pv { width: 380px; position: sticky; top: 8px; }
            .go { background: #009688; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
            .danger { color: #b91c1c; }
            .small { font-size: 12px; color: #64748b; }
            .err { color: #b91c1c; font-size: 13px; }
        `,
    ],
})
export class ModelsLibraryComponent {
    items: Item[] = [];
    loaded = false;
    cur: Item | null = null;
    q = ""; cat = ""; newCategory = "";
    busy = false; status = ""; error = "";

    constructor(private auth: AuthService) {
        this.load();
        if (!document.querySelector(`script[src="${VIEWER_JS}"]`)) {
            const s = document.createElement("script");
            s.type = "module"; s.src = VIEWER_JS;
            document.head.appendChild(s);
        }
    }

    private headers() { return { Authorization: `${this.auth.getToken()}` }; }

    private wrap(m: any): Item { return { ...m, _n: m.name, _a: m.aliases, _c: m.category }; }

    async load() {
        try {
            const res = await fetch(`${ENV.BASE_URL}/models3d`, { headers: this.headers() });
            if (!res.ok) throw new Error(`load failed (${res.status}${res.status === 401 ? " - log in again" : ""})`);
            this.items = (await res.json()).map((m: any) => this.wrap(m));
            this.loaded = true;
        } catch (e: any) { this.error = String(e?.message || e); }
    }

    categories() { return [...new Set(this.items.map((m) => m.category).filter(Boolean))].sort(); }

    shown() {
        const q = this.q.trim().toLowerCase();
        return this.items.filter((m) => (!this.cat || m.category === this.cat) && (!q || (m.name + " " + m.aliases).toLowerCase().includes(q)));
    }

    dirty(m: Item) { return m._n !== m.name || m._a !== m.aliases || m._c !== m.category; }
    view(m: Item) { this.cur = m; }

    async addFiles(ev: Event) {
        const picked = Array.from((ev.target as HTMLInputElement).files ?? []);
        const all: File[] = [];
        this.busy = true; this.error = ""; this.status = "Reading files…";
        try {
            for (const f of picked) {
                if (!/\.zip$/i.test(f.name)) { all.push(f); continue; }
                const JSZip = (await import("jszip")).default;
                const zip = await JSZip.loadAsync(f);
                for (const e of Object.values(zip.files)) {
                    if (e.dir || !/\.(glb|json)$/i.test(e.name)) continue;
                    const base = e.name.split("/").pop()!;
                    all.push(new File([await e.async("blob")], base, { type: /\.glb$/i.test(base) ? "model/gltf-binary" : "application/json" }));
                }
            }
        } catch { this.error = "A zip file could not be read."; }
        this.busy = false;
        let manifest: Record<string, { name?: string; aliases?: string; category?: string }> = {};
        for (const mf of all.filter((f) => /\.json$/i.test(f.name))) {
            try { Object.assign(manifest, JSON.parse(await mf.text())); } catch { this.error = "manifest.json could not be read; names come from the file names."; }
        }
        const have = new Set(this.items.map((m) => m.name.toLowerCase()));
        let dup = 0;
        const files = all.filter((f) => /\.glb$/i.test(f.name))
            .filter((f) => { const n = (manifest[f.name]?.name ?? "").toLowerCase(); if (n && have.has(n)) { dup++; return false; } return true; })
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        if (dup) this.status = `${dup} file(s) skipped: a model with the same name is already in the library.`;
        if (!files.length) return;
        this.busy = true; this.error = "";
        const failed: string[] = [];
        let n = 0;
        for (const f of files) {
            this.status = `Uploading ${++n} of ${files.length}: ${f.name}`;
            try {
                const body = new FormData();
                body.append("file", f);
                const mi = manifest[f.name] ?? {};
                body.append("name", mi.name || f.name.replace(/\.glb$/i, "").replace(/[_-]+/g, " ").trim());
                if (mi.aliases) body.append("aliases", mi.aliases);
                const cat = mi.category || this.newCategory.trim();
                if (cat) body.append("category", cat);
                const res = await fetch(`${ENV.BASE_URL}/models3d`, { method: "POST", headers: this.headers(), body });
                if (!res.ok) {
                    let m: any = "";
                    try { const j = await res.json(); m = j?.details ?? j?.message; } catch { /* ignore */ }
                    throw new Error(`${res.status} ${Array.isArray(m) ? m.join(", ") : (m ?? "")}`.trim());
                }
                this.items.push(this.wrap(await res.json()));
            } catch (e: any) { failed.push(`${f.name}: ${String(e?.message || e)}`); }
        }
        this.items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
        this.status = `Added ${files.length - failed.length} of ${files.length}.` + (dup ? ` ${dup} skipped (already in the library).` : "");
        if (failed.length) this.error = "Failed:\n" + failed.join("\n");
        this.busy = false;
    }

    async save(m: Item) {
        this.busy = true; this.error = "";
        try {
            const res = await fetch(`${ENV.BASE_URL}/models3d/${m.id}`, {
                method: "PUT", headers: { "Content-Type": "application/json", ...this.headers() },
                body: JSON.stringify({ name: m._n, aliases: m._a, category: m._c }),
            });
            if (!res.ok) throw new Error(`save failed (${res.status})`);
            const u = await res.json();
            Object.assign(m, u, { _n: u.name, _a: u.aliases, _c: u.category });
            this.status = `Saved "${m.name}".`;
        } catch (e: any) { this.error = String(e?.message || e); }
        finally { this.busy = false; }
    }

    async del(m: Item) {
        if (!confirm(`Delete "${m.name}" from the library?\nCards that already use it keep it; the file is removed only when no card uses it.`)) return;
        this.busy = true; this.error = "";
        try {
            const res = await fetch(`${ENV.BASE_URL}/models3d/${m.id}`, { method: "DELETE", headers: this.headers() });
            if (!res.ok) throw new Error(`delete failed (${res.status})`);
            this.items = this.items.filter((x) => x.id !== m.id);
            if (this.cur?.id === m.id) this.cur = null;
        } catch (e: any) { this.error = String(e?.message || e); }
        finally { this.busy = false; }
    }
}
