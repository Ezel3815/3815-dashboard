import { Component, Inject } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormGroup, ReactiveFormsModule } from "@angular/forms";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatCardModule } from "@angular/material/card";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import { Form, GetFormControl } from "../../models/form.model";
import { FormComponent } from "../form/form.component";
import { CodesService } from "../../services/http-services/codes.service";

export type CreatedCode = { code: string; decks: string; created_at: string };

/**
 * One window to create codes. Each "Generate" adds to a list of the codes
 * created in THIS window, and "Download" saves only that list (never every
 * code ever created). Works before, between and after generating.
 */
@Component({
    selector: "app-dialog-generate-codes",
    standalone: true,
    imports: [
        CommonModule,
        ReactiveFormsModule,
        MatButtonModule,
        MatIconModule,
        MatCardModule,
        FormComponent,
    ],
    templateUrl: "./dialog-generate-codes.component.html",
    styleUrl: "./dialog-generate-codes.component.scss",
})
export class DialogGenerateCodesComponent {
    formGroup: FormGroup;
    created: CreatedCode[] = [];
    busy = false;
    error = "";
    /** true once at least one batch was generated, so the page refreshes on close */
    changed = false;

    constructor(
        @Inject(MAT_DIALOG_DATA) public data: { form: Form },
        public dialogRef: MatDialogRef<DialogGenerateCodesComponent>,
        private codesService: CodesService,
    ) {
        this.formGroup = GetFormControl(data.form);
        // closing by backdrop click / Esc must also refresh the table
        this.dialogRef.disableClose = false;
        this.dialogRef.backdropClick().subscribe(() => this.close());
    }

    async generate() {
        if (this.busy || !this.formGroup.valid) return;
        this.busy = true;
        this.error = "";
        try {
            const batch = await this.codesService.generateAndCollect(
                this.formGroup.value,
            );
            // newest batch first so it is visible without scrolling
            this.created = [...batch, ...this.created];
            this.changed = true;
            if (!batch.length) {
                this.error =
                    "Codes were created, but I could not read them back to list them here. Close this window and look in the table.";
            }
        } catch (e: any) {
            this.error = e?.error?.detail
                ? typeof e.error.detail === "string"
                    ? e.error.detail
                    : JSON.stringify(e.error.detail)
                : "Generating failed. Please try again.";
        } finally {
            this.busy = false;
        }
    }

    download() {
        if (!this.created.length) return;
        // oldest first in the file, so it reads in creation order
        const rows = [...this.created].reverse();
        const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        const csv =
            "﻿" +
            ["code,decks,created_at"]
                .concat(rows.map((r) => [r.code, r.decks, r.created_at].map(esc).join(",")))
                .join("\r\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `codes-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    close() {
        this.dialogRef.close(this.changed);
    }
}
