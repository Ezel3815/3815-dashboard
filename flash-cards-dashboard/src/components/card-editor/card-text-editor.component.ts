import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from "@angular/core";
import { CommonModule } from "@angular/common";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { cleanCardHtml } from "../../utils/card-html";

// One big text box for the front or back of a card, with formatting buttons and a live preview.
@Component({
    selector: "app-card-text-editor",
    standalone: true,
    imports: [CommonModule],
    template: `
        <div class="lbl">{{ label }}</div>
        <div class="tools">
            <button type="button" class="t" title="Bold" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="wrap('<b>', '</b>')"><b>B</b></button>
            <button type="button" class="t" title="Italic" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="wrap('<i>', '</i>')"><i>I</i></button>
            <button type="button" class="t" title="Underline" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="wrap('<u>', '</u>')"><u>U</u></button>
            <button type="button" class="t sw" title="Answer colour" [disabled]="disabled" [style.background]="mainColor" (mousedown)="$event.preventDefault()" (click)="color(mainColor)"></button>
            <button type="button" class="t sw" title="Highlight colour" [disabled]="disabled" [style.background]="hiColor" (mousedown)="$event.preventDefault()" (click)="color(hiColor)"></button>
            <label class="t pick" title="Pick any other colour">
                🎨
                <input type="color" [disabled]="disabled" (change)="color($any($event.target).value)" />
            </label>
            <button type="button" class="t" title="Remove formatting from the selection (or everything)" [disabled]="disabled" (mousedown)="$event.preventDefault()" (click)="clear()">Clear</button>
            @if (hint) { <span class="hint">{{ hint }}</span> }
        </div>
        <textarea
            #ta
            [value]="value"
            [disabled]="disabled"
            [attr.rows]="rows"
            dir="auto"
            (input)="onInput($event)"
            (select)="saveSel()"
            (keyup)="saveSel()"
            (mouseup)="saveSel()"
            (blur)="saveSel()"
        ></textarea>
        <div class="prev" dir="auto" [innerHTML]="preview"></div>
    `,
    styles: [
        `
            :host { display: block; margin-bottom: 8px; }
            .lbl { font-size: 12px; font-weight: 600; color: var(--mk-text-soft); margin-bottom: 4px; }
            .tools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 4px; }
            .t { min-width: 32px; height: 30px; padding: 0 8px; font-size: 14px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #c9cedb; border-radius: 6px; background: #fff; cursor: pointer; }
            .t:hover:not(:disabled) { background: var(--mk-accent-soft); }
            .t.sw { min-width: 30px; width: 30px; padding: 0; border-color: rgba(0, 0, 0, 0.25); }
            .pick { position: relative; gap: 2px; }
            .pick input { width: 22px; height: 22px; padding: 0; border: 0; background: none; cursor: pointer; }
            .hint { font-size: 12px; color: #92400e; margin-inline-start: 6px; }
            textarea { width: 100%; box-sizing: border-box; font-size: 15px; line-height: 1.5; min-height: 96px; resize: vertical; }
            .prev { margin-top: 4px; padding: 8px 10px; font-size: 15px; line-height: 1.6; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; white-space: pre-wrap; min-height: 22px; }
        `,
    ],
})
export class CardTextEditorComponent {
    @Input() label = "";
    @Input() value = "";
    @Input() disabled = false;
    @Input() mainColor = "#009688";
    @Input() hiColor = "#673ab7";
    @Output() valueChange = new EventEmitter<string>();

    @ViewChild("ta") ta!: ElementRef<HTMLTextAreaElement>;
    hint = "";
    private sel = { start: 0, end: 0 };
    private cache = new Map<string, SafeHtml>();

    constructor(private sanitizer: DomSanitizer) {}

    get rows() {
        const v = this.value ?? "";
        const n = v.split("\n").length + Math.floor(v.length / 60);
        return Math.max(4, Math.min(16, n + 1));
    }

    get preview(): SafeHtml {
        const v = this.value ?? "";
        let s = this.cache.get(v);
        if (!s) {
            s = this.sanitizer.bypassSecurityTrustHtml(cleanCardHtml(v));
            if (this.cache.size > 200) this.cache.clear();
            this.cache.set(v, s);
        }
        return s;
    }

    onInput(e: Event) {
        this.value = (e.target as HTMLTextAreaElement).value;
        this.valueChange.emit(this.value);
        this.saveSel();
    }

    saveSel() {
        const t = this.ta?.nativeElement;
        if (t) this.sel = { start: t.selectionStart, end: t.selectionEnd };
    }

    private flash(msg: string) {
        this.hint = msg;
        setTimeout(() => (this.hint = ""), 2500);
    }

    // replaces start..end with text, keeping the browser's undo history when possible
    private replace(start: number, end: number, text: string, selStart: number, selEnd: number) {
        const t = this.ta.nativeElement;
        t.focus();
        t.setSelectionRange(start, end);
        const ok = document.execCommand("insertText", false, text);
        if (!ok) {
            t.setRangeText(text, start, end, "end");
            t.dispatchEvent(new Event("input", { bubbles: true }));
        }
        t.setSelectionRange(selStart, selEnd);
        this.saveSel();
    }

    wrap(open: string, close: string) {
        const { start, end } = this.sel;
        if (start === end) {
            this.flash("Select some text first");
            return;
        }
        const chosen = this.ta.nativeElement.value.slice(start, end);
        this.replace(start, end, open + chosen + close, start + open.length, start + open.length + chosen.length);
    }

    color(hex: string) {
        this.wrap(`<span style="color: ${hex};">`, "</span>");
    }

    clear() {
        const t = this.ta.nativeElement;
        let { start, end } = this.sel;
        if (start === end) {
            start = 0;
            end = t.value.length;
        }
        const seg = t.value.slice(start, end);
        const out = seg.replace(/<\/?(b|i|u|strong|em|span)(\s[^>]*)?>/gi, "");
        if (out !== seg) this.replace(start, end, out, start, start + out.length);
    }
}
