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
import { DialogBarcodeComponent } from "../components/dialog-barcode/dialog-barcode.component";
import { TranslateService } from "../services/translate.service";
import { map } from "rxjs";
import { UsersService } from "../services/http-services/users.service";

@Injectable({ providedIn: "root" })
export class UsersCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private usersService: UsersService,
    ) {}

    title = "Users";
    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        {
            title: "Name",
            key: "name",
            type: ColumnType.STRING,
        },
        {
            title: "Email",
            key: "email",
            type: ColumnType.STRING,
        },
        {
            title: "Role",
            key: "role",
            type: ColumnType.STRING,
        },
        {
            title: "Status",
            key: "status",
            type: ColumnType.STRING,
        },
    ];

    filters: Form = {
        email: { title: "Search by email", type: FieldType.STRING },
        name: { title: "Search by name", type: FieldType.STRING },
    };

    extraButtons: ControlButtonConfig[] = [
        {
            title: "Delete all users",
            icon: "delete_forever",
            danger: true,
            action: () => this.onDeleteAll(),
        },
    ];

    tableControls: ControlButtonConfig[] = [
        { icon: "edit_square", action: (row: any) => this.onUpdate(row) },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    createForm: Form = {
        name: {
            type: FieldType.STRING,
            title: "Name",
            validators: [Validators.required],
        },
        email: {
            type: FieldType.STRING,
            title: "Email",
            validators: [Validators.required],
        },
        role: {
            type: FieldType.SELECT,
            title: "Role",
            validators: [Validators.required],
            options: [
                { title: "Admin", value: "ADMIN" },
                { title: "User", value: "USER" },
            ],
        },
        
        password: {
            type: FieldType.PASSWORD,
            title: "Password",
            validators: [Validators.required],
        },
    };

    updateForm: Form = {
        name: {
            type: FieldType.STRING,
            title: "Name",
            validators: [Validators.required],
        },
        email: {
            type: FieldType.STRING,
            title: "Email",
            validators: [Validators.required],
        },
        role: {
            type: FieldType.SELECT,
            title: "Role",
            validators: [Validators.required],
            options: [
                { title: "Admin", value: "ADMIN" },
                { title: "User", value: "USER" },
            ],
        },
        status: {
            type: FieldType.SELECT,
            title: "Status",
            validators: [Validators.required],
            options: [
                { title: "Active", value: "ACTIVE" },
                { title: "Inactive", value: "INACTIVE" },
            ],
        },
    };

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.usersService.read(
            paginationOptions?.pageIndex ?? 0,
            filtersOptions,
        );
    };

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            console.log(data);
            if (data)
                this.usersService.create(data).subscribe(() => {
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
                this.usersService
                    .update(id, data)
                    .subscribe((response: any) => {
                        window.location.reload();
                    });
        });
    }

    // Deletes every non-admin user and all their data. Admin accounts are kept.
    // The person must type the phrase exactly before the Confirm button unlocks.
    onDeleteAll() {
        const phrase = "DELETE ALL USERS";
        const dialogRef = this.dialog.open(DialogConfirmationComponent, {
            data: {
                title: "Delete ALL users",
                description:
                    "This permanently deletes every non-admin user and all of " +
                    "their data: study progress, friends, achievements and " +
                    "mosaic paintings. Admin accounts are kept. This cannot be " +
                    `undone. To continue, type ${phrase} below.`,
                verifyText: phrase,
            },
        });

        dialogRef.afterClosed().subscribe((confirmation: boolean) => {
            if (!confirmation) return;
            this.usersService.deleteAll(phrase).subscribe({
                next: (res) => {
                    alert(`Deleted ${res.deleted} user(s).`);
                    window.location.reload();
                },
                error: (e) => {
                    const m = e?.error?.message ?? e?.message ?? "Unknown error";
                    alert(
                        "Could not delete the users: " +
                            (Array.isArray(m) ? m.join(", ") : m),
                    );
                },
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
                this.usersService.delete(id).subscribe((response) => {
                    window.location.reload();
                });
        });
    }
}
