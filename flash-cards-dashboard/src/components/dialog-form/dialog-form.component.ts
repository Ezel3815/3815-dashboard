import { Component, Inject, OnInit } from "@angular/core";
import {
    MatDialog,
    MAT_DIALOG_DATA,
    MatDialogRef,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
} from "@angular/material/dialog";
import { Field, Form } from "../../models/form.model";
import { FormCardComponent } from "../form-card/form-card.component";

@Component({
    selector: "app-dialog-form",
    standalone: true,
    imports: [FormCardComponent],
    templateUrl: "./dialog-form.component.html",
    styleUrl: "./dialog-form.component.scss",
})
export class DialogFormComponent {
    constructor(
        @Inject(MAT_DIALOG_DATA)
        public data: {
            form: Form;
            description: string;
            title: string;
            data: any;
        },
        public dialogRef: MatDialogRef<DialogFormComponent>,
    ) { }

    onSubmit(data: any) {
        this.dialogRef.close(data);
    }

    onCancel() {
        this.dialogRef.close();
    }
}
