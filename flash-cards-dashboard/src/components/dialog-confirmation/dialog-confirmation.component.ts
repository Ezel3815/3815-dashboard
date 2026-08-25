import { Component, Inject, Input, OnInit } from "@angular/core";
import {
    MatDialog,
    MAT_DIALOG_DATA,
    MatDialogRef,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
    MatDialogModule,
} from "@angular/material/dialog";
import { FormComponent } from "../form/form.component";
import { MatButtonModule } from "@angular/material/button";
import { CommonModule } from "@angular/common";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { FormsModule, NgModel, ReactiveFormsModule } from "@angular/forms";
import { TranslatePipe } from "../../pipes/translate.pipe";

@Component({
    selector: "app-dialog-form",
    standalone: true,
    imports: [
        FormComponent,
        MatDialogModule,
        MatButtonModule,
        CommonModule,
        MatFormFieldModule,
        MatInputModule,
        FormsModule,
        TranslatePipe,
    ],
    templateUrl: "./dialog-confirmation.component.html",
    styleUrl: "./dialog-confirmation.component.scss",
})
export class DialogConfirmationComponent {
    inputText: string = "";

    constructor(
        @Inject(MAT_DIALOG_DATA)
        public data: { description: string; title: string; verifyText: string },
        public dialogRef: MatDialogRef<DialogConfirmationComponent>,
    ) {}

    onNo() {
        this.dialogRef.close(false);
    }

    onOk() {
        this.dialogRef.close(true);
    }
}
