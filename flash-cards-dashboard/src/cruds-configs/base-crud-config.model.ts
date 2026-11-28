import { Injectable } from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import {
    TableColumn,
    TableDataRequestFunction,
} from "../models/table-request.model";
import { Form } from "../models/form.model";
import { ControlButtonConfig } from "../models/control-button-config.model";

export type BulkAction = {
    title: string;
    icon: string;
    danger?: boolean;
    action: (rows: any[]) => void | Promise<void>;
};

export abstract class BaseCrudConfig {
    abstract columns: TableColumn[];
    abstract filters: Form;
    abstract createForm: Form;
    abstract updateForm: Form;
    abstract requestFunction: TableDataRequestFunction;
    abstract title: string;
    abstract tableControls: ControlButtonConfig[];
    abstract onCreate: () => void;
    abstract extraButtons?: ControlButtonConfig[];
    bulkActions?: BulkAction[];
    /** Hide the "Create" button (for lists that are filled elsewhere, e.g. the app). */
    hideCreate?: boolean;
}
