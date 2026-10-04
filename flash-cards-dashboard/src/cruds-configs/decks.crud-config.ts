import { Validators } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { BaseCrudConfig, BulkAction } from "./base-crud-config.model";
import { MatSnackBar } from "@angular/material/snack-bar";
import { firstValueFrom } from "rxjs";
import { SchoolClassesService } from "../services/http-services/school-classes.service";
import { FieldType, Form } from "../models/form.model";
import { ControlButtonConfig } from "../models/control-button-config.model";
import { DialogFormComponent } from "../components/dialog-form/dialog-form.component";
import { DialogConfirmationComponent } from "../components/dialog-confirmation/dialog-confirmation.component";
import {
    ColumnType,
    FilteringOptions,
    PaginationOptions,
    SortingOptions,
    TableColumn,
    TableDataRequestFunction,
} from "../models/table-request.model";
import { TeachersService } from "../services/http-services/teachers.service";
import { EducationalLevelsCrudConfig } from "./educational-levels.crud-config";
import { Injectable } from "@angular/core";
import { StudentsCheckInsService } from "../services/http-services/students-check-ins.service";
import { MarksCrudConfig } from "./marks.crud-config";
import { DecksService } from "../services/http-services/decks.service";

@Injectable({ providedIn: "root" })
export class DecksCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private decksService: DecksService,
        private snackBar: MatSnackBar,
    ) {}

    title = "Decks";
    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        { title: "Title", key: "title", type: ColumnType.STRING },
        { title: "By Admin", key: "by_admin", type: ColumnType.BOOLEAN },
        { title: "Order", key: "order", type: ColumnType.STRING },
        {
            title: "Type",
            key: "type",
            type: ColumnType.STRING,
        },
        {
            title: "Created At",
            key: "created_at",
            type: ColumnType.DATE,
        },
        {
            title: "Locked",
            key: "public",
            type: ColumnType.BOOLEAN,
        },
        {
            title: "Parent",
            key: "parent.title",
            factory: (row) => row?.parent?.title ?? "NONE",
            type: ColumnType.STRING,
        },
    ];

    filters: Form = {
        title: { title: "Search by name", type: FieldType.STRING },
    };

    tableControls: ControlButtonConfig[] = [
        { icon: "edit_square", action: (row: any) => this.onUpdate(row) },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    // In the backend, public = true means the deck is LOCKED (private): regular
    // users can only open it after linking it with a code. The table column
    // "Locked" shows this flag. So: public deck = flag false, private = flag true.
    bulkActions: BulkAction[] = [
        {
            title: "Make public",
            icon: "lock_open",
            action: (rows) => this.bulkSetPrivate(rows, false),
        },
        {
            title: "Make private",
            icon: "lock",
            action: (rows) => this.bulkSetPrivate(rows, true),
        },
        {
            title: "Delete",
            icon: "delete",
            danger: true,
            action: (rows) => this.bulkDelete(rows),
        },
    ];

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.decksService.read(
            paginationOptions?.pageIndex ?? 0,
            filtersOptions,
        );
    };

    createForm: Form = {
        title: { title: "Title", type: FieldType.STRING },
        parent_id: {
            title: "Parent",
            type: FieldType.ASYNC_SELECT,
            columns: this.columns,
            transoform: (data) => data,
            requestFunction: this.requestFunction,
            keyExtractor: (row) => row.id,
            filters: this.filters,
        },
        type: {
            title: "Type",
            type: FieldType.SELECT,
            options: [
                { title: "Cards Deck", value: "CARDS_DECK" },
                { title: "Decks Package", value: "PACKAGE_DECK" },
            ],
        },
        order: {
            title: "Order",
            type: FieldType.NUMBER,
        },
        public: {
            title: "Public",
            type: FieldType.CHECKBOX,
        },
    };

    updateForm: Form = {
        title: { title: "Title", type: FieldType.STRING },
        parent_id: {
            title: "Parent",
            type: FieldType.ASYNC_SELECT,
            columns: this.columns,
            transoform: (data) => data,
            requestFunction: this.requestFunction,
            keyExtractor: (row) => row.id,
            filters: this.filters,
        },
        order: {
            title: "Order",
            type: FieldType.NUMBER,
        },
        public: {
            title: "Public",
            type: FieldType.CHECKBOX,
        },
    };

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.decksService.create(data).subscribe((response: any) => {
                    window.location.reload();
                });
        });
    }

    onUpdate(data: any) {
        const id = data.id;
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.updateForm,
                data: data,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.decksService
                    .update(id, data)
                    .subscribe((response: any) => {
                        window.location.reload();
                    });
        });
    }

    onDelete(data: any) {
        const id = data.id;
        const dialogRef = this.dialog.open(DialogConfirmationComponent, {
            data: {
                title: "DELETE_ENTITY",
                description: "DELETE_VIRIFICATION_MESSAGE",
            },
        });

        dialogRef.afterClosed().subscribe((confirmation: boolean) => {
            if (confirmation)
                this.decksService.delete(id).subscribe((response: any) => {
                    window.location.reload();
                });
        });
    }

    private titles(rows: any[]) {
        const names = rows.slice(0, 5).map((r) => r.title ?? r.id);
        return names.join("، ") + (rows.length > 5 ? " …" : "");
    }

    private async confirm(title: string, description: string, verifyText?: string) {
        const ref = this.dialog.open(DialogConfirmationComponent, {
            data: { title, description, verifyText },
        });
        return !!(await firstValueFrom(ref.afterClosed()));
    }

    private async runBulkWork(rows: any[], verb: string, work: (row: any) => Promise<any>) {
        let ok = 0;
        const failed: string[] = [];
        for (const row of rows) {
            try {
                await work(row);
                ok++;
            } catch {
                failed.push(String(row.title ?? row.id));
            }
        }
        const msg = failed.length
            ? `${verb}: ${ok} done, ${failed.length} failed (${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""})`
            : `${verb}: ${ok} deck${ok == 1 ? "" : "s"} done`;
        this.snackBar.open(msg, "Close", {
            duration: 6000,
            panelClass: [failed.length ? "error-snack-bar" : "success-snack-bar"],
        });
        setTimeout(() => window.location.reload(), failed.length ? 3500 : 1200);
    }

    async bulkSetPrivate(rows: any[], makePrivate: boolean) {
        const word = makePrivate ? "private (locked, needs a code)" : "public (open to everyone)";
        const ok = await this.confirm(
            makePrivate ? "Make private" : "Make public",
            `Make ${rows.length} deck${rows.length == 1 ? "" : "s"} ${word}? ${this.titles(rows)}`,
        );
        if (!ok) return;
        await this.runBulkWork(rows, makePrivate ? "Made private" : "Made public", (row) =>
            firstValueFrom(this.decksService.update(row.id, { public: makePrivate })),
        );
    }

    async bulkDelete(rows: any[]) {
        const ok = await this.confirm(
            "Delete decks",
            `This permanently deletes ${rows.length} deck${rows.length == 1 ? "" : "s"} and ALL their cards. It cannot be undone. (${this.titles(rows)}) Type DELETE to confirm.`,
            "DELETE",
        );
        if (!ok) return;

        // delete sub-decks before the packages that contain them
        const remaining = [...rows];
        const ordered: any[] = [];
        while (remaining.length) {
            const leaves = remaining.filter(
                (r) => !remaining.some((o) => (o.parent_id ?? o.parent?.id) === r.id),
            );
            const next = leaves.length ? leaves : [...remaining];
            ordered.push(...next);
            for (const n of next) remaining.splice(remaining.indexOf(n), 1);
        }
        await this.runBulkWork(ordered, "Deleted", (row) =>
            firstValueFrom(this.decksService.delete(row.id)),
        );
    }
}
