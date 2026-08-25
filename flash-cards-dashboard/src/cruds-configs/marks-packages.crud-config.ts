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
import { MarksPackagesService } from "../services/http-services/marks-packages.service";

@Injectable({ providedIn: "root" })
export class MarksPackagesCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private marksPackagesService: MarksPackagesService,
    ) {}

    title = "MARKS";

    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        // TODO: fix typo discretion => description
        { title: "NAME", key: "name", type: ColumnType.STRING },
    ];

    filters: Form = {};

    tableControls: ControlButtonConfig[] = [];

    createForm: Form = {};

    updateForm = this.createForm;

    extraButtons = [];

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        sortOptions?: SortingOptions,
    ) => {
        return this.marksPackagesService.read(
            paginationOptions?.pageIndex ?? 0,
        );
    };

    onCreate() {}

    onUpdate(data: any) {}

    onDelete(data: any) {}
}
