import {
    Component,
    EventEmitter,
    Inject,
    Input,
    Output,
    forwardRef,
} from "@angular/core";
import { ControlButtonConfig } from "../../models/control-button-config.model";
import {
    TableColumn,
    TableDataRequestFunction,
} from "../../models/table-request.model";
import { Form } from "../../models/form.model";
import { MatCardModule } from "@angular/material/card";
import { TableComponent } from "../table/table.component";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import { DialogFormComponent } from "../dialog-form/dialog-form.component";

@Component({
    selector: "app-async-select-field",
    standalone: true,
    imports: [MatCardModule, forwardRef(() => TableComponent)],
    templateUrl: "./async-select-field.component.html",
    styleUrl: "./async-select-field.component.scss",
})
export class AsyncSelectFieldComponent {
    constructor(
        @Inject(MAT_DIALOG_DATA)
        public data: {
            columns: TableColumn[];
            filters: Form;
            requestFunction: TableDataRequestFunction;
            pageSize: number;
            keyExtractor: (row: any) => any;
            multiple: boolean;
            data: any;
        },
        public dialogRef: MatDialogRef<AsyncSelectFieldComponent>,
    ) {}

    onSubmit(data: any) {
        this.dialogRef.close(data);
    }

    onCancel() {
        this.dialogRef.close();
    }
}
