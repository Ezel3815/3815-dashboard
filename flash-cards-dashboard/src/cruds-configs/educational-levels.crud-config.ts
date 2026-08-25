import { Validators } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { Injectable } from "@angular/core";
import { EducationalLevelService } from "../services/http-services/educational-levels.service";
import {
    ColumnType,
    FilteringOptions,
    PaginationOptions,
    SortingOptions,
    TableColumn,
} from "../models/table-request.model";
import { FieldType, Form } from "../models/form.model";
import { ControlButtonConfig } from "../models/control-button-config.model";
import { DialogFormComponent } from "../components/dialog-form/dialog-form.component";
import { DialogConfirmationComponent } from "../components/dialog-confirmation/dialog-confirmation.component";
import { BaseCrudConfig } from "./base-crud-config.model";

@Injectable({ providedIn: "root" })
export class EducationalLevelsCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private educationalLevelService: EducationalLevelService,
    ) {}

    title = "EDUCATIONAL_LEVELS";

    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        { title: "NAME", key: "name", type: ColumnType.STRING },
    ];

    filters: Form = {
        name: { title: "NAME", type: FieldType.STRING },
    };

    createForm: Form = {
        name: {
            type: FieldType.STRING,
            title: "NAME",
            validators: [Validators.required],
        },
    };

    updateForm: Form = {
        name: {
            type: FieldType.STRING,
            title: "NAME",
            validators: [Validators.required],
        },
    };

    requestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.educationalLevelService.read(
            paginationOptions?.pageIndex ?? 0,
        );
    };

    tableControls: ControlButtonConfig[] = [
        { icon: "edit_square", action: (row: any) => this.onUpdate(row) },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.educationalLevelService
                    .create(data)
                    .subscribe((response) => {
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
                this.educationalLevelService
                    .update(id, data)
                    .subscribe((response) => {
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
                this.educationalLevelService
                    .delete(id)
                    .subscribe((response) => {
                        window.location.reload();
                    });
        });
    }
}
