import { Validators } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { BaseCrudConfig } from "./base-crud-config.model";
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
import { CodesService } from "../services/http-services/codes.service";
import { DecksCrudConfig } from "./decks.crud-config";
import { DialogGenerateCodesComponent } from "../components/dialog-generate-codes/dialog-generate-codes.component";

@Injectable({ providedIn: "root" })
export class CodesCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private codesService: CodesService,
        private decksCrudConfig: DecksCrudConfig,
    ) {}

    title = "Codes";
    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        { title: "Code", key: "code", type: ColumnType.STRING },
        { title: "Created At", key: "created_at", type: ColumnType.DATE },
        {
            title: "Uses",
            key: "uses",
            // shows e.g. "37 / 1000" once the backend reports usage; blank for normal codes
            factory: (row: any) => {
                if (row?.max_uses == null) return "";
                const used = row.used_count ?? row.uses_count ?? row.uses ?? 0;
                return `${used} / ${row.max_uses}`;
            },
            type: ColumnType.STRING,
        },
        {
            title: "Decks",
            key: "decks_ids",
            factory: (row: any) => {
                return row.decks
                    .map((deckCode: any) => deckCode.deck.title)
                    .join(", ");
            },
            type: ColumnType.STRING,
        },
    ];

    filters: Form = {};

    // Downloading now lives inside the Generate window (only the codes created there).
    extraButtons: ControlButtonConfig[] = [
        {
            title: "VIP code",
            icon: "workspace_premium",
            action: () => this.onCreateVip(),
        },
    ];

    tableControls: ControlButtonConfig[] = [
        { icon: "edit_square", action: (row: any) => this.onUpdate(row) },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.codesService.read(paginationOptions?.pageIndex ?? 0);
    };

    createForm: Form = {
        code: { title: "Code", type: FieldType.STRING },
        decks_ids: {
            title: "Parent",
            type: FieldType.ASYNC_MULTI_SELECT,
            columns: this.decksCrudConfig.columns,
            transoform: (data) => data,
            requestFunction: this.decksCrudConfig.requestFunction,
            keyExtractor: (row) => row.id,
            filters: this.decksCrudConfig.filters,
        },
    };
    generateForm: Form = {
        length: { title: "Length (1-32)", type: FieldType.NUMBER, default: 8 },
        count: { title: "Count", type: FieldType.NUMBER, default: 1 },

        decks_ids: {
            title: "Parent",
            type: FieldType.ASYNC_MULTI_SELECT,
            columns: this.decksCrudConfig.columns,
            transoform: (data) => data,
            requestFunction: this.decksCrudConfig.requestFunction,
            keyExtractor: (row) => row.id,
            filters: this.decksCrudConfig.filters,
        },
    };

    updateForm: Form = {
        code: { title: "Code", type: FieldType.STRING },
        decks_ids: {
            title: "Parent",
            type: FieldType.ASYNC_MULTI_SELECT,
            columns: this.decksCrudConfig.columns,
            transoform: (data) => data,
            requestFunction: this.decksCrudConfig.requestFunction,
            keyExtractor: (row) => row.id,
            filters: this.decksCrudConfig.filters,
        },
    };

    onCreate() {
        // One window for creating codes: length + count + deck(s)
        this.onGenerate();
    }

    // One VIP code: opens every deck that exists today (not future ones), max N students.
    onCreateVip() {
        const form: Form = {
            code: {
                title: "Code (you choose it, 6-20 characters)",
                type: FieldType.STRING,
                validators: [
                    Validators.required,
                    Validators.minLength(6),
                    Validators.maxLength(20),
                    Validators.pattern(/^\S+$/), // no spaces
                ],
            },
            max_uses: {
                title: "Number of students who can use it",
                type: FieldType.NUMBER,
                default: 1000,
                validators: [Validators.required, Validators.min(1)],
            },
        };
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                title: "Create VIP code",
                description:
                    "One code that opens ALL decks that exist right now. Decks you create later are not included. " +
                    "After the chosen number of students, the code stops working.",
                form,
            },
        });
        dialogRef.afterClosed().subscribe(async (data) => {
            if (!data) return;
            const max = Math.floor(Number(data.max_uses) || 1000);
            try {
                const r = await this.codesService.createVip(data.code ?? "", max);
                const ref = this.dialog.open(DialogConfirmationComponent, {
                    data: {
                        title: "VIP code created",
                        description: `Code: ${r.code}  |  ${r.decks} decks  |  max ${max} students. Copy it now (already copied to your clipboard).`,
                    },
                });
                try { await navigator.clipboard.writeText(r.code); } catch {}
                ref.afterClosed().subscribe(() => window.location.reload());
            } catch (e: any) {
                const msg =
                    e?.error?.details ??
                    e?.error?.detail ??
                    e?.error?.message ??
                    e?.message ??
                    "Failed";
                this.dialog.open(DialogConfirmationComponent, {
                    data: {
                        title: "Could not create the VIP code",
                        description: Array.isArray(msg)
                            ? msg.join(" | ")
                            : typeof msg === "string"
                              ? msg
                              : JSON.stringify(msg),
                    },
                });
            }
        });
    }

    onCreateSingle() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.codesService.create(data).subscribe((response: any) => {
                    window.location.reload();
                });
        });
    }

    onGenerate() {
        const dialogRef = this.dialog.open(DialogGenerateCodesComponent, {
            data: { form: this.generateForm },
            maxWidth: "95vw",
        });

        dialogRef.afterClosed().subscribe((changed) => {
            if (changed) window.location.reload();
        });
    }


    onDownloadCSV() {
        
    
        this.codesService.downloadCsv();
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
                this.codesService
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
                this.codesService.delete(id).subscribe((response: any) => {
                    window.location.reload();
                });
        });
    }
}
