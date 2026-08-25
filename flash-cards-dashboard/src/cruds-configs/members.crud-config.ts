import { Validators } from "@angular/forms";
import { Injectable } from "@angular/core";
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
import { MembersService } from "../services/http-services/member.service";

@Injectable({ providedIn: "root" })
export class MembersCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private membersService: MembersService,
    ) {}

    title = "MEMBERS";

    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        { title: "FIRST_NAME", key: "first_name", type: ColumnType.STRING },
        { title: "LAST_NAME", key: "last_name", type: ColumnType.STRING },
        { title: "BIRTH_DATE", key: "birth_date", type: ColumnType.DATE },
    ];

    filters: Form = {
        name: {
            title: "NAME",
            type: FieldType.STRING,
        },
        age: {
            title: "AGE",
            type: FieldType.NUMBER,
        },
        type: {
            title: "TYPE",
            type: FieldType.SELECT,
            options: [
                { value: "student", title: "STUDENT" },
                { value: "teacher", title: "TEACHER" },
            ],
        },
        dob: {
            title: "DOB",
            type: FieldType.DATETIME,
        },
    };

    tableControls: ControlButtonConfig[] = [
        { icon: "edit_square", action: (row: any) => this.onUpdate(row) },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    createForm: Form = {
        first_name: {
            type: FieldType.STRING,
            title: "FIRST_NAME",
            validators: [Validators.required],
        },
        last_name: {
            type: FieldType.STRING,
            title: "LAST_NAME",
            validators: [Validators.required],
        },
        birth_date: {
            type: FieldType.DATETIME,
            title: "BIRTH_DATE",
            validators: [Validators.required],
        },
    };

    updateForm = this.createForm;

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.membersService.read(paginationOptions?.pageIndex ?? 0);
    };

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.membersService.create(data).subscribe((response) => {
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
                this.membersService.update(id, data).subscribe((response) => {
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
                this.membersService.delete(id).subscribe((response) => {
                    window.location.reload();
                });
        });
    }
}
