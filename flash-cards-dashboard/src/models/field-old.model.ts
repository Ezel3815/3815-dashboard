import {
    AbstractControl,
    FormArray,
    FormBuilder,
    FormControl,
    FormGroup,
    ValidatorFn,
    Validators,
} from "@angular/forms";
import { Observable, config } from "rxjs";

export enum FieldType {
    STRING = "STRING",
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
}

export type SelectFieldOption = { value: any; title: string };

export type BaseFieldConfig = {
    title: string;
    validators?: ValidatorFn[];
    placeholder?: string;
};

export type NormalFieldConfig = BaseFieldConfig & {
    type:
        | FieldType.STRING
        | FieldType.NUMBER
        | FieldType.DATETIME
        | FieldType.CHECKBOX
        | FieldType.DATERANGE;
};

export type ArrayFieldConfig = BaseFieldConfig & {
    type: FieldType.ARRAY;
    field: Field;
};

export type GroupFieldConfig = BaseFieldConfig & {
    type: FieldType.GROUP;
    fields: Field[];
};

export type SelectFieldConfig = BaseFieldConfig & {
    type: FieldType.SELECT | FieldType.MULTI_SELECT;
    options: SelectFieldOption[];
};

export type AsyncSelectFieldConfig = BaseFieldConfig & {
    type: FieldType.ASYNC_SELECT | FieldType.ASYNC_MULTI_SELECT;
    optionsFunctions: (fullObject: any) => Observable<SelectFieldOption[]>;
};

export type FieldConfig =
    | ArrayFieldConfig
    | SelectFieldConfig
    | NormalFieldConfig
    | GroupFieldConfig
    | AsyncSelectFieldConfig;

export class Field {
    constructor(
        public key: string,
        public config: FieldConfig,
        public value?: any,
    ) {}

    get control(): AbstractControl {
        if (this.config.type == FieldType.ARRAY)
            return new FormArray([this.config.field.control]);
        if (this.config.type == FieldType.GROUP)
            return new FormGroup(
                this.config.fields.reduce(
                    (all, curr) => ({ ...all, [curr.key]: curr.control }),
                    {},
                ),
            );
        return new FormControl(this.value, {
            validators: this.config.validators,
        });
    }

    fill(data: any) {
        const newField = this.copy();
        // TODO: Fix this snippet for array
        if (this.config.type == FieldType.ARRAY)
            return data.map((item: any) => {
                const field = (this.config as ArrayFieldConfig).field.fill(
                    item,
                );
            });
        else if (this.config.type == FieldType.GROUP) {
            (newField.config as GroupFieldConfig).fields =
                this.config.fields.map((field: Field) =>
                    field.fill(data[field.key]),
                );
        } else {
            newField.value = data;
        }
        return newField;
    }

    copy() {
        return new Field(this.key, this.config, this.value);
    }
}

export class Form extends Field {
    constructor(fields: Field[]) {
        super("", { type: FieldType.GROUP, fields: fields, title: "" });
    }

    get group(): FormGroup {
        const result = new FormGroup(
            (this.config as GroupFieldConfig).fields.reduce(
                (all, curr) => ({ ...all, [curr.key]: curr.control }),
                {},
            ),
        );
        console.log(result);
        return result;
    }

    override fill(data: any) {
        (this.config as GroupFieldConfig).fields = (
            this.config as GroupFieldConfig
        ).fields.map((field: Field) => field.fill(data[field.key]));

        return this;
    }
}
