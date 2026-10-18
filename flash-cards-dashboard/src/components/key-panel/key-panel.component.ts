import { Component, Input } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { KeyPool, PoolKey, Role, ROLE_LABEL, keyLabel } from "../../utils/key-pool";

// Shared "API keys" box: add keys for a job, change a key's job, remove keys, see their state.
@Component({
    selector: "app-key-panel",
    standalone: true,
    imports: [CommonModule, FormsModule],
    template: `
        <section class="panel">
            <div class="h"><b>API keys</b>
                <span class="small">{{ pool.usable().length }} ready · {{ pool.keys.length }} total. When a key runs out, the next key of the same job takes over by itself.</span>
            </div>
            <div class="bar">
                <label class="grow">Paste keys (one per line)
                    <textarea rows="3" [(ngModel)]="text" style="font-family:monospace;font-size:12px;width:100%" placeholder="AIza…&#10;AIza…"></textarea>
                </label>
                <label>Use them for
                    <select [(ngModel)]="role">
                        @for (r of roles; track r) { <option [ngValue]="r">{{ names[r] }}</option> }
                    </select>
                </label>
                <button (click)="add()" [disabled]="!text.trim()">Add keys</button>
                <button (click)="pool.reviveAll()">Retry all keys</button>
                <label class="check"><input type="checkbox" [(ngModel)]="pool.borrow" (ngModelChange)="pool.saveSettings()" /> If a job's own keys run out, let the other keys help</label>
            </div>
            @if (msg) { <p class="small">{{ msg }}</p> }
            @if (pool.waitingMsg) { <p class="warn">{{ pool.waitingMsg }}</p> }
            <div class="keys">
                @for (k of pool.keys; track k.key) {
                    <div class="key" [class.cool]="pool.state(k)==='cooling'" [class.dead]="pool.state(k)==='dead'">
                        <b>{{ label(k.key) }}</b>
                        <select [ngModel]="k.role" (ngModelChange)="pool.setRole(k, $event)">
                            @for (r of roles; track r) { <option [ngValue]="r">{{ names[r] }}</option> }
                        </select>
                        <span>{{ pool.state(k)==='ready' ? 'ready' : pool.state(k)==='dead' ? k.reason : k.reason + ' · back ' + backIn(k) }}</span>
                        <span class="small">{{ k.ok }} calls</span>
                        <button class="x" (click)="pool.remove(k)" title="Remove this key">✕</button>
                    </div>
                }
            </div>
            <p class="small">Tip: give "Pictures" its own keys: it makes one call per picture card, and a picture needs a Gemini (or Claude) key.</p>
        </section>
    `,
    styles: [`
        .panel { background: #fff; border: 1px solid var(--mk-border); border-radius: var(--mk-radius); padding: 12px 16px; margin-bottom: 14px; box-shadow: var(--mk-shadow); }
        .h { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; margin-bottom: 8px; }
        .bar { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-bottom: 8px; }
        .bar label { display: flex; flex-direction: column; font-size: 12px; gap: 2px; } .grow { flex: 1; min-width: 260px; }
        .check { flex-direction: row !important; align-items: center; gap: 6px; }
        .small { font-size: 11px; color: var(--mk-text-soft); margin: 4px 0; } .warn { color: #92400e; font-size: 13px; }
        .keys { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 4px; max-height: 260px; overflow: auto; }
        .key { display: flex; gap: 10px; align-items: center; font-size: 12px; padding: 3px 8px; border-radius: 6px; background: #ecfdf5; border: 1px solid #a7f3d0; }
        .key.cool { background: #fffbeb; border-color: #fde68a; } .key.dead { background: #fef2f2; border-color: #fecaca; }
        .key select { font-size: 12px; } .x { border: 0; background: transparent; cursor: pointer; margin-left: auto; }
        button { cursor: pointer; padding: 6px 10px; }
    `],
})
export class KeyPanelComponent {
    @Input() pool!: KeyPool;
    text = ""; role: Role = "any"; msg = "";
    roles: Role[] = ["any", "write", "review", "pics"];
    names = ROLE_LABEL;
    label = keyLabel;
    add() {
        const n = this.pool.addKeys(this.text, this.role);
        this.msg = `${n} new key(s) added for "${this.names[this.role]}".`;
        this.text = "";
    }
    backIn(k: PoolKey) { const s = Math.max(0, Math.round((k.until - Date.now()) / 1000)); return s > 3600 ? Math.round(s / 3600) + "h" : s > 60 ? Math.round(s / 60) + "m" : s + "s"; }
}
