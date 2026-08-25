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
import { MarksService } from "../services/http-services/marks.service";
import { MarksPackagesCrudConfig } from "./marks-packages.crud-config";

@Injectable({ providedIn: "root" })
export class MarksCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private marksService: MarksService,
        private marksPackagesCrudConfig: MarksPackagesCrudConfig,
    ) {}

    title = "MARKS";

    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        { title: "DESCRIPTION", key: "description", type: ColumnType.STRING },
        { title: "TYPE", key: "type", type: ColumnType.STRING },
        { title: "MAX_MARK", key: "max_mark", type: ColumnType.STRING },
        { title: "IS_FLIXABLE", key: "is_flexable", type: ColumnType.BOOLEAN },
        { title: "MIN_MARK", key: "min_mark", type: ColumnType.STRING },
        { title: "ONCE_A_DAY", key: "once_a_day", type: ColumnType.BOOLEAN },
        {
            title: "SERIAL_NUMBER",
            key: "serial_number",
            type: ColumnType.STRING,
        },
    ];

    filters: Form = {
        // TODO: fix typo discretion => description
        description: { title: "DESCRIPTION", type: FieldType.STRING },
        type: {
            title: "TYPE",
            type: FieldType.SELECT,
            options: [
                { title: "ATTENDANCE", value: "ATTENDANCE" },
                { title: "FROM_TEACHER", value: "FROM_TEACHER" },
                { title: "FROM_SUPERVISER", value: "FROM_SUPERVISER" },
                { title: "RECITE_5_PAGES", value: "RECITE_5_PAGES" },
                { title: "GOOD_BEHAVIOR", value: "GOOD_BEHAVIOR" },
            ],
        },
        max_mark: { title: "MAX_MARK", type: FieldType.NUMBER },
    };

    tableControls: ControlButtonConfig[] = [
        { icon: "edit_square", action: (row: any) => this.onUpdate(row) },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    createForm: Form = {
        serial_number: { title: "SERIAL_NUMBER", type: FieldType.STRING },
        type: { title: "TYPE", type: FieldType.STRING },
        description: { title: "DESCRIPTION", type: FieldType.STRING },
        max_mark: {
            title: "MAX_MARK",
            type: FieldType.NUMBER,
        },
        is_flexible: {
            title: "IS_FLEXIBLE",
            type: FieldType.CHECKBOX,
            transform: (value: boolean) => (value ? 1 : 0),
        },
        min_mark: {
            title: "MIN_MARK",
            type: FieldType.NUMBER,
            condition: (obj: any) => obj.is_flexible,
        },
        once_a_day: {
            title: "ONCE_A_DAY",
            type: FieldType.CHECKBOX,
            transform: (value: boolean) => (value ? 1 : 0),
        },
        mark_package_id: {
            title: "MARK_PACKAGE",
            type: FieldType.ASYNC_SELECT,
            columns: this.marksPackagesCrudConfig.columns,
            transoform: (data) => data,
            requestFunction: this.marksPackagesCrudConfig.requestFunction,
            keyExtractor: (row) => row.id,
            filters: this.marksPackagesCrudConfig.filters,
        },
    };

    updateForm = this.createForm;

    extraButtons = [
        {
            icon: "upload_file",
            action: () => this.uploadTxtFile(),
            title: "UPLOAD_Marks_FILE",
        },
    ];

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.marksService.read(paginationOptions?.pageIndex ?? 0);
    };

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.marksService
                    .create({ ...data, is_flixable: data.is_flexible ? 1 : 0 })
                    .subscribe((response: any) => {
                        window.location.reload();
                    });
        });
    }

    uploadTxtFile() {
        const form: Form = {
            file: {
                title: "FILE",
                type: FieldType.TEXT_FILE,
                transformer: (data: string) =>
                    data
                        .split("\n")
                        .reduce(
                            (
                                all: { studentId: number; markId?: number }[],
                                curr: string,
                                index: number,
                            ) => {
                                if (index % 2 == 0) {
                                    return [
                                        ...all,
                                        {
                                            markId: 0,
                                            studentId: Number.parseInt(curr),
                                        },
                                    ];
                                } else {
                                    return [
                                        ...all.splice(0, all.length - 1),
                                        {
                                            studentId:
                                                all[all.length - 1].studentId,
                                            markId: Number.parseInt(curr),
                                        },
                                    ];
                                }
                            },
                            [],
                        ),
                validators: [],
            },
        };
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: form,
            },
        });

        dialogRef.afterClosed().subscribe((data: any) => {
            if (data) console.log(data.file);
        });
    }

    onUpdate(data: any) {
        const id = data.id;
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
                data: { ...data, is_flexible: data.is_flixable },
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.marksService
                    .update(id, {
                        ...data,
                        is_flixable: data.is_flexible ? 1 : 0,
                        is_flexible: undefined,
                    })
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
                this.marksService.delete(id).subscribe((response: any) => {
                    window.location.reload();
                });
        });
    }
}
