import { Component, Inject } from "@angular/core";
import { CommonModule } from "@angular/common";
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from "@angular/material/dialog";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatProgressBarModule } from "@angular/material/progress-bar";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";

export type BulkItemStatus = "pending" | "running" | "done" | "failed";

export interface BulkProgressItem {
    label: string;
    status: BulkItemStatus;
    error?: string;
}

// Shared, mutable state: the code doing the work updates it, the dialog shows it live.
export interface BulkProgressState {
    title: string;
    items: BulkProgressItem[];
    finished: boolean;
}

@Component({
    selector: "app-dialog-bulk-progress",
    standalone: true,
    imports: [
        CommonModule,
        MatDialogModule,
        MatButtonModule,
        MatIconModule,
        MatProgressBarModule,
        MatProgressSpinnerModule,
    ],
    template: `
        <h2 mat-dialog-title>{{ state.title }}</h2>
        <mat-dialog-content>
            <div class="summary">
                @if (state.finished) {
                    <b [class.bad]="failedCount">
                        {{ failedCount ? "Finished with errors" : "All done" }}
                    </b>
                } @else {
                    <b>In progress… please keep this window open</b>
                }
                <span class="count">
                    {{ finishedCount }} / {{ state.items.length }}
                    @if (failedCount) { · <span class="bad">{{ failedCount }} failed</span> }
                </span>
            </div>
            <mat-progress-bar
                mode="determinate"
                [value]="percent"
                [class.has-errors]="failedCount > 0"
            ></mat-progress-bar>

            <ul class="list">
                @for (it of state.items; track $index) {
                    <li [class]="it.status">
                        <span class="icon">
                            @switch (it.status) {
                                @case ("running") {
                                    <mat-spinner diameter="20"></mat-spinner>
                                }
                                @case ("done") {
                                    <mat-icon class="material-symbols-outlined ok" fontIcon="check_circle">check_circle</mat-icon>
                                }
                                @case ("failed") {
                                    <mat-icon class="material-symbols-outlined bad" fontIcon="error">error</mat-icon>
                                }
                                @default {
                                    <mat-icon class="material-symbols-outlined wait" fontIcon="schedule">schedule</mat-icon>
                                }
                            }
                        </span>
                        <span class="label" dir="auto">{{ it.label }}</span>
                        <span class="status">{{ statusText(it) }}</span>
                        @if (it.error) {
                            <div class="err">{{ it.error }}</div>
                        }
                    </li>
                }
            </ul>
        </mat-dialog-content>
        <mat-dialog-actions align="end">
            <button mat-flat-button color="primary" [disabled]="!state.finished" (click)="close()">
                {{ state.finished ? "Close" : "Working…" }}
            </button>
        </mat-dialog-actions>
    `,
    styles: [
        `
            mat-dialog-content { min-width: min(480px, 80vw); }
            .summary { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 8px; font-size: 14px; }
            .count { color: var(--mk-text-soft); }
            .bad { color: #b91c1c; }
            .ok { color: #15803d; }
            .wait { color: #8b92a5; }
            mat-progress-bar { border-radius: 4px; margin-bottom: 12px; }
            mat-progress-bar.has-errors { --mdc-linear-progress-active-indicator-color: #b91c1c; }
            .list { list-style: none; margin: 0; padding: 0; max-height: 45vh; overflow: auto; }
            li { display: grid; grid-template-columns: 28px 1fr auto; align-items: center; gap: 8px; padding: 8px 4px; border-bottom: 1px solid var(--mk-border); font-size: 14px; }
            li.running { background: var(--mk-accent-soft); }
            .icon { display: flex; align-items: center; justify-content: center; }
            .status { font-size: 12px; color: var(--mk-text-soft); }
            li.failed .status { color: #b91c1c; font-weight: 600; }
            li.done .status { color: #15803d; }
            .err { grid-column: 2 / 4; font-size: 12px; color: #b91c1c; }
        `,
    ],
})
export class DialogBulkProgressComponent {
    constructor(
        @Inject(MAT_DIALOG_DATA) public state: BulkProgressState,
        private ref: MatDialogRef<DialogBulkProgressComponent>,
    ) {}

    get finishedCount() {
        return this.state.items.filter((i) => i.status === "done" || i.status === "failed").length;
    }
    get failedCount() {
        return this.state.items.filter((i) => i.status === "failed").length;
    }
    get percent() {
        const n = this.state.items.length;
        return n ? (this.finishedCount / n) * 100 : 100;
    }

    statusText(it: BulkProgressItem) {
        return { pending: "Waiting", running: "In progress", done: "Done", failed: "Failed" }[it.status];
    }

    close() {
        if (this.state.finished) this.ref.close(true);
    }
}
