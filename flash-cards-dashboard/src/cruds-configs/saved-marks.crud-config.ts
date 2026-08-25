import { Validators } from "@angular/forms";
import { MatDialog } from "@angular/material/dialog";
import { BaseCrudConfig } from "./base-crud-config.model";
import { SchoolClassesService } from "../services/http-services/school-classes.service";
import { FieldType, Form } from "../models/form.model";
import { ControlButtonConfig } from "../models/control-button-config.model";
import { DialogFormComponent } from "../components/dialog-form/dialog-form.component";
import { DialogConfirmationComponent } from "../components/dialog-confirmation/dialog-confirmation.component";
import {
    FilteringOptions,
    PaginationOptions,
    SortingOptions,
    TableColumn,
    TableDataRequestFunction,
} from "../models/table-request.model";
import { TeachersService } from "../services/http-services/teachers.service";
import { EducationalLevelsCrudConfig } from "./educational-levels.crud-config";
import { Injectable } from "@angular/core";
import { SemestersService } from "../services/http-services/semesters.service";
import { TimeTypesService } from "../services/http-services/time-types.service";
import { SavedMarkesService } from "../services/http-services/saved-marks.service";

@Injectable({ providedIn: "root" })
export class SavedMarksCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private savedMarksService: SavedMarkesService,
    ) {}

    title = "SAVED_MARKS";
    columns: TableColumn[] = [
        { title: "ID", key: "id", type: "string" },
        // TODO: fix typo discretion => description
        { title: "DESCRIPTION", key: "discretion", type: "string" },
        { title: "TYPE", key: "type", type: "string" },
        { title: "MAX_MARK", key: "max_mark", type: "string" },
    ];

    filters: Form = {
        // TODO: fix typo discretion => description
        discretion: { title: "DESCRIPTION", type: FieldType.STRING },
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
        // TODO: fix typo discretion => description
        discretion: { title: "DESCRIPTION", type: FieldType.STRING },
        type: {
            title: "type",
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

    updateForm = this.createForm;

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.savedMarksService.read(paginationOptions?.pageIndex ?? 0);
    };

    onCreate() {
        const dialogRef = this.dialog.open(DialogFormComponent, {
            data: {
                form: this.createForm,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data)
                this.savedMarksService
                    .create(data)
                    .subscribe((response: any) => {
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
                this.savedMarksService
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
                this.savedMarksService.delete(id).subscribe((response: any) => {
                    window.location.reload();
                });
        });
    }
}
