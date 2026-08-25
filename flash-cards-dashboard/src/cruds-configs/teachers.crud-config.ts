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

@Injectable({ providedIn: "root" })
export class TeachersCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private teachersService: TeachersService,
        private educationalLevelCrudConfig: EducationalLevelsCrudConfig,
    ) {}

    title = "TEACHERS";

    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        {
            title: "FIRST_NAME",
            key: "member.first_name",
            type: ColumnType.STRING,
        },
        {
            title: "LAST_NAME",
            key: "member.last_name",
            type: ColumnType.STRING,
        },
        {
            title: "BIRTH_DATE",
            key: "member.birth_date",
            type: ColumnType.DATE,
        },
    ];

    filters: Form = {
        name: { title: "NAME", type: FieldType.STRING },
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
        dob: { title: "DOB", type: FieldType.DATETIME },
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
        address: {
            type: FieldType.ARRAY,
            title: "ADDRESSES",
            validators: [],
            field: {
                type: FieldType.GROUP,
                title: "",
                validators: [Validators.required],
                card: true,
                form: {
                    place_name: {
                        type: FieldType.STRING,
                        title: "PLACE_NAME",
                        validators: [Validators.required],
                    },
                    specific_location: {
                        type: FieldType.STRING,
                        title: "SPECIFIC_LOCATION",
                        validators: [Validators.required],
                    },
                },
            },
        },
        callNumbers: {
            type: FieldType.ARRAY,
            title: "CALL_NUMBERS",
            validators: [],
            field: {
                type: FieldType.GROUP,
                title: "",
                validators: [Validators.required],
                card: true,
                form: {
                    phone_number: {
                        type: FieldType.STRING,
                        title: "PHONE_NUMBER",
                        validators: [Validators.required],
                    },
                    owner_name: {
                        type: FieldType.STRING,
                        title: "OWNER_NAME",
                        validators: [Validators.required],
                    },
                    call: {
                        type: FieldType.CHECKBOX,
                        title: "CALL",
                        validators: [],
                    },
                    whatsapp: {
                        type: FieldType.CHECKBOX,
                        title: "WHATSAPP",
                        validators: [],
                    },
                },
            },
        },
    };

    updateForm: Form = {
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
        address: {
            type: FieldType.ARRAY,
            title: "ADDRESSES",
            validators: [],
            field: {
                type: FieldType.GROUP,
                title: "",
                validators: [Validators.required],
                card: true,
                form: {
                    place_name: {
                        type: FieldType.STRING,
                        title: "PLACE_NAME",
                        validators: [Validators.required],
                    },
                    specific_location: {
                        type: FieldType.STRING,
                        title: "SPECIFIC_LOCATION",
                        validators: [Validators.required],
                    },
                },
            },
        },
        callNumbers: {
            type: FieldType.ARRAY,
            title: "CALL_NUMBERS",
            validators: [],
            field: {
                type: FieldType.GROUP,
                title: "",
                validators: [Validators.required],
                card: true,
                form: {
                    phone_number: {
                        type: FieldType.STRING,
                        title: "PHONE_NUMBER",
                        validators: [Validators.required],
                    },
                    owner_name: {
                        type: FieldType.STRING,
                        title: "OWNER_NAME",
                        validators: [Validators.required],
                    },
                    call: {
                        type: FieldType.CHECKBOX,
                        title: "CALL",
                        validators: [],
                    },
                    whatsapp: {
                        type: FieldType.CHECKBOX,
                        title: "WHATSAPP",
                        validators: [],
                    },
                },
            },
        },
    };

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.teachersService.read(paginationOptions?.pageIndex ?? 0);
    };

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.teachersService
                    .create({
                        ...data,
                        teacher: { type: "teacher" },

                        callNumbers: data.callNumbers.map((c: any) => ({
                            ...c,
                            whatsapp: c.whatsapp ? 1 : 0,
                            call: c.call ? 1 : 0,
                        })),
                    })
                    .subscribe(() => {
                        window.location.reload();
                    });
        });
    }

    onUpdate(data: any) {
        const id = data.id;
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.updateForm,
                data: {
                    id: data.id,
                    first_name: data.member.first_name,
                    last_name: data.member.last_name,
                    birth_date: data.member.birth_date,
                    address: data.member.address,
                    callNumbers: data.member.callNumbers,
                },
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.teachersService
                    .update(id, {
                        ...data,
                        callNumbers: data.callNumbers.map((c: any) => ({
                            ...c,
                            whatsapp: c.whatsapp ? 1 : 0,
                            call: c.call ? 1 : 0,
                        })),
                    })
                    .subscribe(() => {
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
                this.teachersService.delete(id).subscribe(() => {
                    window.location.reload();
                });
        });
    }
}
