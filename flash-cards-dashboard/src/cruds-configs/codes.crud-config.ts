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

    extraButtons = [
        {
            icon: "create",
            action: () => this.onGenerate(),
            title: "GENERATE CODES",
        },
        {
            icon: "download",
            action: () => this.onDownloadCSV(),
            title: "Download CODES",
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
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.generateForm,
                title: "Generate Codes",
                description: "Fill the number of codes to generate and their length",
            },
        });
    
        dialogRef.afterClosed().subscribe((formData) => {
            if (formData) {
                // Call your backend service to generate codes
                // Assuming your CodesService has a generate method:
                this.codesService.generate(formData).subscribe(() => {
                    window.location.reload();
                });
            }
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
