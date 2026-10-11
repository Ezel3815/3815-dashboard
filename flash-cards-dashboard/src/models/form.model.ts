import { defaultEquals } from "@angular/core/primitives/signals";
import {
    AbstractControl,
    FormArray,
    FormControl,
    FormGroup,
    ValidatorFn,
} from "@angular/forms";
import { Observable } from "rxjs";
import { TableColumn, TableDataRequestFunction } from "./table-request.model";
import { GroupsService } from "../services/http-services/groups.service";

export enum FieldType {
    STRING = "STRING",
    LONG_STRING = "LONG_STRING",
    PASSWORD = "PASSWORD",
    NUMBER = "NUMBER",
    DATETIME = "DATE",
    DATERANGE = "DATERANGE",
    CHECKBOX = "CHECKBOX",
    SELECT = "SELECT",
    MULTI_SELECT = "MULTI_SELECT",
    ASYNC_SELECT = "ASYNC_SELECT",
    ASYNC_MULTI_SELECT = "ASYNC_MULTI_SELECT",
    ARRAY = "ARRAY",
    GROUP = "GROUP",
    TEXT_FILE = "TEXT_FILE",
}

export type SelectFieldOption = { value: any; title: string };

export type BaseField = {
    title: string;
    validators?: ValidatorFn[];
    placeholder?: string;
    transform?: (data: any) => any;
    condition?: (obj: any) => any;
    default?: any;
};

export type NormalField = BaseField & {
    type:
        | FieldType.STRING
        | FieldType.LONG_STRING
        | FieldType.PASSWORD
        | FieldType.NUMBER
        | FieldType.DATETIME
        | FieldType.CHECKBOX
        | FieldType.DATERANGE
        | FieldType.TEXT_FILE;
};

export type TextFileField = BaseField & {
    type: FieldType.TEXT_FILE;
    transformer: (data: any) => any;
};

export type ArrayField = BaseField & {
    type: FieldType.ARRAY;
    field: Field;
};

export type GroupField = BaseField & {
    type: FieldType.GROUP;
    form: Form;
    card?: boolean;
    align?: "vertical" | "horizantial";
};

export type SelectField = BaseField & {
    type: FieldType.SELECT | FieldType.MULTI_SELECT;
    options: SelectFieldOption[];
};

export type AsyncSelectField = BaseField & {
    type: FieldType.ASYNC_SELECT | FieldType.ASYNC_MULTI_SELECT;
    columns: TableColumn[];
    requestFunction: TableDataRequestFunction;
    filters: Form;
    keyExtractor: (row: any) => any;
    textExtractor?: (row: any) => any;
    transoform: (data: any) => any;
    clearable?: boolean; // shows an X that empties the selection
};

export type Field =
    | ArrayField
    | SelectField
    | NormalField
    | GroupField
    | AsyncSelectField
    | TextFileField;

export type Form = { [key: string]: Field };

export function GetFormControl(form: Form): FormGroup {
    return new FormGroup(
        Object.keys(form).reduce(
            (all, curr) => ({ ...all, [curr]: GetFieldControl(form[curr]) }),
            {},
        ),
    );
}

export function GetFieldControl(field: Field): AbstractControl {
    switch (field.type) {
        case FieldType.GROUP:
            return GetFormControl(field.form);
        case FieldType.ARRAY:
            return new FormArray([GetFieldControl(field.field)]);
        case FieldType.CHECKBOX:
            return new FormControl(field.default ?? false, {
                validators: field.validators,
            });
        case FieldType.DATERANGE:
            return new FormGroup({
                start: new FormControl(field.default ?? ""),
                end: new FormControl(field.default ?? ""),
            });
        default:
            return new FormControl(field.default ?? null, {
                validators: field.validators,
            });
    }
}

export function GetFilledFormControl(form: Form, data: any): FormGroup {
    return new FormGroup(
        Object.keys(form).reduce(
            (all, curr) => ({
                ...all,
                [curr]: GetFilledFieldControl(form[curr], data[curr]),
            }),
            {},
        ),
    );
}

export function GetFilledFieldControl(
    field: Field,
    data: any,
): AbstractControl {
    switch (field.type) {
        case FieldType.GROUP:
            return GetFilledFormControl(field.form, data);
        case FieldType.ARRAY:
            return new FormArray(
                data.map((d: any) => GetFilledFieldControl(field.field, d)),
            );
        case FieldType.TEXT_FILE:
            return new FormControl("", {
                validators: field.validators,
            });
        case FieldType.DATERANGE:
            return new FormGroup({
                start: new FormControl(data.start),
                end: new FormControl(data.end),
            });
        default:
            return new FormControl(data, {
                validators: field.validators,
            });
    }
}
