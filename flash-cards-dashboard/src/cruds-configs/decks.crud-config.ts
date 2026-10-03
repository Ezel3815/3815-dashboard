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
import { DecksService } from "../services/http-services/decks.service";

@Injectable({ providedIn: "root" })
export class DecksCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private decksService: DecksService,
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
}
