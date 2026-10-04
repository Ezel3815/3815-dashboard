import { Component, EventEmitter, Input, Output } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { CardTextEditorComponent } from "./card-text-editor.component";
import { reviseCardWithAi } from "../../utils/ai-card-revise";

// Edit area for one proposed card: front + back editors, and "ask the AI to revise this card".
@Component({
    selector: "app-card-editor",
    standalone: true,
    imports: [CommonModule, FormsModule, MatProgressSpinnerModule, CardTextEditorComponent],
    template: `
        <app-card-text-editor
            label="Front"
            [value]="question"
            [disabled]="disabled || revising"
            [mainColor]="mainColor"
            [hiColor]="hiColor"
            (valueChange)="questionChange.emit($event)"
        ></app-card-text-editor>
        <app-card-text-editor
            label="Back"
            [value]="answer"
            [disabled]="disabled || revising"
            [mainColor]="mainColor"
            [hiColor]="hiColor"
            (valueChange)="answerChange.emit($event)"
        ></app-card-text-editor>

        <div class="ai">
            <input
                [(ngModel)]="instruction"
                [disabled]="disabled || revising"
                placeholder="Ask the AI to change this card… (e.g. make it shorter)"
                dir="auto"
                (keydown.enter)="revise()"
            />
            <button type="button" class="go" (click)="revise()" [disabled]="disabled || revising || !instruction.trim() || !apiKey">
                @if (revising) { <mat-spinner diameter="16"></mat-spinner> Revising… } @else { Revise with AI }
            </button>
            @if (undo && !revising) {
                <button type="button" (click)="undoRevise()">Undo AI change</button>
            }
        </div>
        @if (!apiKey) { <div class="hint">Add your Gemini API key at the top to use this.</div> }
        @if (error) { <div class="err">{{ error }}</div> }
    `,
    styles: [
        `
            :host { display: block; }
            .ai { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; }
            .ai input { flex: 1; min-width: 200px; }
            .go { display: inline-flex; align-items: center; gap: 6px; background: var(--mk-accent); color: #fff; border: 0; border-radius: 8px; padding: 7px 12px; cursor: pointer; }
            .go:disabled { opacity: 0.5; cursor: not-allowed; }
            .hint { font-size: 12px; color: var(--mk-text-soft); margin-top: 4px; }
            .err { font-size: 12px; color: #b91c1c; margin-top: 4px; }
        `,
    ],
})
export class CardEditorComponent {
    @Input() question = "";
    @Input() answer = "";
    @Input() apiKey = "";
    @Input() model = "";
    @Input() disabled = false;
    @Input() mainColor = "#009688";
    @Input() hiColor = "#673ab7";
    @Output() questionChange = new EventEmitter<string>();
    @Output() answerChange = new EventEmitter<string>();

    instruction = "";
    revising = false;
    error = "";
    undo: { q: string; a: string } | null = null;

    async revise() {
        const instruction = this.instruction.trim();
        if (!instruction || !this.apiKey || this.revising) return;
        this.revising = true;
        this.error = "";
        const before = { q: this.question, a: this.answer };
        try {
            const r = await reviseCardWithAi({
                apiKey: this.apiKey,
                model: this.model,
                question: this.question,
                answer: this.answer,
                instruction,
                mainColor: this.mainColor,
                hiColor: this.hiColor,
            });
            this.undo = before;
            this.questionChange.emit(r.question);
            this.answerChange.emit(r.answer);
            this.instruction = "";
        } catch (e: any) {
            this.error = "AI revise failed: " + String(e?.message || e);
        } finally {
            this.revising = false;
        }
    }

    undoRevise() {
        if (!this.undo) return;
        this.questionChange.emit(this.undo.q);
        this.answerChange.emit(this.undo.a);
        this.undo = null;
    }
}
