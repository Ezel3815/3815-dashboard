import { Validators } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { BaseCrudConfig, BulkAction } from "./base-crud-config.model";
import { firstValueFrom, tap } from "rxjs";
import { SchoolClassesService } from "../services/http-services/school-classes.service";
import { FieldType, Form } from "../models/form.model";
import { ControlButtonConfig } from "../models/control-button-config.model";
import { DialogFormComponent } from "../components/dialog-form/dialog-form.component";
import { DialogConfirmationComponent } from "../components/dialog-confirmation/dialog-confirmation.component";
import {
    BulkProgressState,
    DialogBulkProgressComponent,
} from "../components/dialog-bulk-progress/dialog-bulk-progress.component";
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
            title: "Visible",
            key: "visible",
            // decks created before this option existed count as visible
            factory: (row) => (row?.visible === false ? "No" : "Yes"),
            type: ColumnType.STRING,
        },
        {
            title: "Parent",
            key: "parent.title",
            factory: (row) => row?.parent?.title ?? "NONE",
            type: ColumnType.STRING,
        },
    ];

    // used by the deck pickers (no "inside deck" filter inside a picker)
    pickerFilters: Form = {
        title: { title: "Search by name", type: FieldType.STRING },
    };

    private titleById = new Map<number, string>();

    tableControls: ControlButtonConfig[] = [
        { icon: "edit_square", action: (row: any) => this.onUpdate(row) },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    // Header buttons: apply to EVERY admin deck, not just the ticked ones
    extraButtons: ControlButtonConfig[] = [
        { title: "Unlock all", icon: "lock_open", action: () => this.setAll(false) },
        { title: "Lock all", icon: "lock", action: () => this.setAll(true) },
    ];

    // In the backend, public = true means the deck is LOCKED (private): regular
    // users can only open it after linking it with a code. The table column
    // "Locked" shows this flag. So: public deck = flag false, private = flag true.
    bulkActions: BulkAction[] = [
        {
            title: "Unlock",
            icon: "lock_open",
            action: (rows) => this.bulkSetPrivate(rows, false),
        },
        {
            title: "Lock",
            icon: "lock",
            action: (rows) => this.bulkSetPrivate(rows, true),
        },
        {
            title: "Show in app",
            icon: "visibility",
            action: (rows) => this.bulkSetVisible(rows, true),
        },
        {
            title: "Hide from app",
            icon: "visibility_off",
            action: (rows) => this.bulkSetVisible(rows, false),
        },
        {
            title: "Copy into…",
            icon: "content_copy",
            action: (rows) => this.bulkCopy(rows),
        },
        {
            title: "Move into…",
            icon: "drive_file_move",
            action: (rows) => this.bulkMove(rows),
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
        return this.decksService
            .read(paginationOptions?.pageIndex ?? 0, filtersOptions)
            .pipe(
                tap((res: any) =>
                    (res?.data ?? []).forEach((d: any) =>
                        this.titleById.set(d.id, d.title),
                    ),
                ),
            );
    };

    // Main table filters: search by name + "Inside deck" (everything under a deck)
    filters: Form = {
        title: { title: "Search by name", type: FieldType.STRING },
        parent_id: {
            title: "Inside deck",
            type: FieldType.ASYNC_SELECT,
            clearable: true,
            columns: this.columns,
            transoform: (data) => data,
            requestFunction: this.requestFunction,
            keyExtractor: (row) => row.id,
            textExtractor: (id) => this.titleById.get(Number(id)) ?? id,
            filters: this.pickerFilters,
        },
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
            filters: this.pickerFilters,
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
        visible: {
            title: "Visible in app (users can see it)",
            type: FieldType.CHECKBOX,
            default: true,
        },
        public: {
            title: "Locked (users need a code to open it)",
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
            filters: this.pickerFilters,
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
        visible: {
            title: "Visible in app (users can see it)",
            type: FieldType.CHECKBOX,
        },
        public: {
            title: "Locked (users need a code to open it)",
            type: FieldType.CHECKBOX,
        },
    };

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe(async (data) => {
            if (!data || !(await this.parentCanHoldDecks(data))) return;
            this.decksService.create(data).subscribe((response: any) => {
                window.location.reload();
            });
        });
    }

    // A sub-deck (مبحث) only shows INSIDE its parent in the app when the parent
    // is a "Decks Package". Stop the save instead of silently creating a deck
    // that the app will show outside / next to it.
    private async parentCanHoldDecks(data: any): Promise<boolean> {
        const parentId = data?.parent_id;
        if (!parentId) return true;
        let type: string | undefined;
        try {
            type = (await this.decksService.deckTypes()).get(parentId);
        } catch {
            return true; // could not check: let the server decide
        }
        if (type !== "CARDS_DECK") return true;
        this.snackBar.open(
            "The parent is a Cards Deck, so the app will not show this inside it. " +
                "Edit the parent and set its Type to Decks Package first.",
            "Close",
            { duration: 9000, panelClass: ["error-snack-bar"] },
        );
        return false;
    }

    onUpdate(data: any) {
        const id = data.id;
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.updateForm,
                // the list returns the parent as an object: show it as selected
                data: { ...data, parent_id: data.parent_id ?? data.parent?.id },
            },
        });

        dialogRef.afterClosed().subscribe(async (data) => {
            if (!data || !(await this.parentCanHoldDecks(data))) return;
            this.decksService.update(id, data).subscribe((response: any) => {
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

    private errorText(e: any): string {
        const m = e?.error?.message ?? e?.message ?? "Unknown error";
        return Array.isArray(m) ? m.join(", ") : String(m);
    }

    // Shows a live progress window: each deck goes Waiting -> In progress -> Done / Failed.
    private async runBulkWork(
        rows: any[],
        title: string,
        work: (row: any) => Promise<any>,
    ) {
        const state: BulkProgressState = {
            title,
            finished: false,
            items: rows.map((r) => ({
                label: String(r.title ?? r.id),
                status: "pending" as const,
            })),
        };
        const ref = this.dialog.open(DialogBulkProgressComponent, {
            data: state,
            disableClose: true,
        });
        for (let i = 0; i < rows.length; i++) {
            state.items[i].status = "running";
            try {
                await work(rows[i]);
                state.items[i].status = "done";
            } catch (e) {
                state.items[i].status = "failed";
                state.items[i].error = this.errorText(e);
            }
        }
        state.finished = true;
        // refresh the table once the person closes the progress window
        await firstValueFrom(ref.afterClosed());
        window.location.reload();
    }

    async setAll(makePrivate: boolean) {
        let all: any[];
        try {
            all = await this.decksService.readAll();
        } catch {
            this.snackBar.open("Could not load the decks. Try again.", "Close", {
                duration: 5000,
                panelClass: ["error-snack-bar"],
            });
            return;
        }
        const todo = all.filter((d) => !!d.public !== makePrivate);
        const state = makePrivate ? "private" : "public";
        if (!todo.length) {
            this.snackBar.open(`All ${all.length} decks are already ${state}.`, "Close", {
                duration: 5000,
            });
            return;
        }
        const word = state.toUpperCase();
        const ok = await this.confirm(
            `Make ALL decks ${state}`,
            `This changes ${todo.length} of ${all.length} decks (every subject, chapter and sub-deck) to ${state}${makePrivate ? " (locked, needs a code)" : " (open to everyone)"}. Type ${word} to confirm.`,
            word,
        );
        if (!ok) return;
        await this.runBulkWork(todo, `Making ALL decks ${state}`, (row) =>
            firstValueFrom(this.decksService.update(row.id, { public: makePrivate })),
        );
    }

    async bulkSetPrivate(rows: any[], makePrivate: boolean) {
        const word = makePrivate ? "locked (users need a code)" : "unlocked (open to everyone)";
        const ok = await this.confirm(
            makePrivate ? "Lock" : "Unlock",
            `Make ${rows.length} deck${rows.length == 1 ? "" : "s"} ${word}? ${this.titles(rows)}`,
        );
        if (!ok) return;
        await this.runBulkWork(rows, makePrivate ? "Locking decks" : "Unlocking decks", (row) =>
            firstValueFrom(this.decksService.update(row.id, { public: makePrivate })),
        );
    }

    async bulkSetVisible(rows: any[], visible: boolean) {
        const ok = await this.confirm(
            visible ? "Show in app" : "Hide from app",
            `${visible ? "Show" : "Hide"} ${rows.length} deck${rows.length == 1 ? "" : "s"} ${visible ? "to" : "from"} users? ${this.titles(rows)}`,
        );
        if (!ok) return;
        await this.runBulkWork(rows, visible ? "Showing decks" : "Hiding decks", (row) =>
            firstValueFrom(this.decksService.update(row.id, { visible })),
        );
    }

    // Moves EXISTING decks under a Decks Package (for example a year).
    // Nothing is created: each deck keeps its cards and only its parent changes.
    async bulkMove(rows: any[]) {
        let tree: any[];
        try {
            tree = await this.decksService.hierarchy();
        } catch {
            this.snackBar.open("Could not load the decks. Try again.", "Close", {
                duration: 5000,
                panelClass: ["error-snack-bar"],
            });
            return;
        }

        // A deck can't go inside itself or inside one of its own sub-decks.
        const selected = new Set<number>(rows.map((r) => r.id));
        const blocked = new Set<number>();
        const mark = (n: any, inside: boolean) => {
            const nowInside = inside || selected.has(n.id);
            if (nowInside) blocked.add(n.id);
            for (const c of n.children ?? []) mark(c, nowInside);
        };
        tree.forEach((n) => mark(n, false));

        // Every Decks Package, shown with its full path, e.g. "Year 1 › Anatomy".
        const options: { title: string; value: number }[] = [];
        const walk = (nodes: any[], path: string[]) => {
            for (const n of nodes ?? []) {
                const here = [...path, n.title];
                if (n.type === "PACKAGE_DECK" && !blocked.has(n.id))
                    options.push({ title: here.join(" › "), value: n.id });
                walk(n.children, here);
            }
        };
        walk(tree, []);

        if (!options.length) {
            this.snackBar.open(
                "There is no Decks Package to move them into. Create the year first and set its Type to Decks Package.",
                "Close",
                { duration: 9000, panelClass: ["error-snack-bar"] },
            );
            return;
        }

        const form: Form = {
            parent_id: {
                title: "Move into",
                type: FieldType.SELECT,
                options,
                validators: [Validators.required],
            },
        };
        const picked = await firstValueFrom(
            this.dialog
                .open(DialogFormComponent, {
                    data: {
                        title: `Move ${rows.length} deck${rows.length == 1 ? "" : "s"}`,
                        description:
                            "They are moved, not copied: no new deck is created. " +
                            "Only Decks Packages are listed.",
                        form,
                    },
                })
                .afterClosed(),
        );
        const targetId = picked?.parent_id;
        if (!targetId) return;

        const todo = rows.filter(
            (r) => (r.parent_id ?? r.parent?.id) !== targetId,
        );
        if (!todo.length) {
            this.snackBar.open("Those decks are already inside it.", "Close", {
                duration: 5000,
            });
            return;
        }
        await this.runBulkWork(todo, "Moving decks", (row) =>
            firstValueFrom(
                this.decksService.update(row.id, { parent_id: targetId }),
            ),
        );
    }

    // Copies decks (with their sub-decks, cards and images) into a Decks Package.
    // The originals stay where they are; students' progress is not copied.
    async bulkCopy(rows: any[]) {
        let tree: any[];
        try {
            tree = await this.decksService.hierarchy();
        } catch {
            this.snackBar.open("Could not load the decks. Try again.", "Close", {
                duration: 5000,
                panelClass: ["error-snack-bar"],
            });
            return;
        }

        // A deck can't be copied into itself or into one of its own sub-decks.
        const selected = new Set<number>(rows.map((r) => r.id));
        const blocked = new Set<number>();
        const mark = (n: any, inside: boolean) => {
            const nowInside = inside || selected.has(n.id);
            if (nowInside) blocked.add(n.id);
            for (const c of n.children ?? []) mark(c, nowInside);
        };
        tree.forEach((n) => mark(n, false));

        const options: { title: string; value: number }[] = [];
        const walk = (nodes: any[], path: string[]) => {
            for (const n of nodes ?? []) {
                const here = [...path, n.title];
                if (n.type === "PACKAGE_DECK" && !blocked.has(n.id))
                    options.push({ title: here.join(" › "), value: n.id });
                walk(n.children, here);
            }
        };
        walk(tree, []);

        if (!options.length) {
            this.snackBar.open(
                "There is no Decks Package to copy them into. Set a deck's Type to Decks Package first.",
                "Close",
                { duration: 9000, panelClass: ["error-snack-bar"] },
            );
            return;
        }

        const form: Form = {
            parent_id: {
                title: "Copy into",
                type: FieldType.SELECT,
                options,
                validators: [Validators.required],
            },
        };
        const picked = await firstValueFrom(
            this.dialog
                .open(DialogFormComponent, {
                    data: {
                        title: `Copy ${rows.length} deck${rows.length == 1 ? "" : "s"}`,
                        description:
                            "Each deck is copied with everything inside it (sub-decks, cards, images and PDFs). " +
                            "The originals stay. Students' progress and codes are not copied. " +
                            "Big decks take a while: wait for the progress window to finish.",
                        form,
                    },
                })
                .afterClosed(),
        );
        const targetId = picked?.parent_id;
        if (!targetId) return;

        await this.runBulkWork(rows, "Copying decks", (row) =>
            firstValueFrom(this.decksService.copy(row.id, targetId)),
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
        await this.runBulkWork(ordered, "Deleting decks", (row) =>
            firstValueFrom(this.decksService.delete(row.id)),
        );
    }
}
