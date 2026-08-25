import {
    Component,
    EventEmitter,
    Input,
    OnInit,
    Output,
    forwardRef,
} from "@angular/core";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatInputModule } from "@angular/material/input";
import { MatSelectModule } from "@angular/material/select";
import { MatDatepickerModule } from "@angular/material/datepicker";
import { MatCheckboxModule } from "@angular/material/checkbox";
import {
    AbstractControl,
    FormArray,
    FormControl,
    FormGroup,
    ReactiveFormsModule,
} from "@angular/forms";
import { CommonModule } from "@angular/common";
import { provideNativeDateAdapter } from "@angular/material/core";
import { MatButtonModule } from "@angular/material/button";
import {
    ArrayField,
    AsyncSelectField,
    Field,
    FieldType,
    GetFieldControl,
    GroupField,
} from "../../models/form.model";
import { FormComponent } from "../form/form.component";
import { MatIcon, MatIconModule } from "@angular/material/icon";
import { MatCardModule } from "@angular/material/card";
import { MatDialog } from "@angular/material/dialog";
import { AsyncSelectFieldComponent } from "../async-select-field/async-select-field.component";
import { TranslatePipe } from "../../pipes/translate.pipe";

@Component({
    selector: "app-form-field",
    standalone: true,
    imports: [
        MatFormFieldModule,
        MatInputModule,
        MatSelectModule,
        MatCheckboxModule,
        MatDatepickerModule,
        MatButtonModule,
        ReactiveFormsModule,
        CommonModule,
        FormFieldComponent,
        MatIconModule,
        MatCardModule,
        forwardRef(() => FormComponent),
        AsyncSelectFieldComponent,
        TranslatePipe,
    ],
    providers: [provideNativeDateAdapter()],
    templateUrl: "./form-field.component.html",
    styleUrl: "./form-field.component.scss",
})
export class FormFieldComponent implements OnInit {
    @Input()
    field!: Field;

    @Input()
    control!: FormControl;

    textfileId!: string;
    textFileName: string | null = null;

    ngOnInit(): void {
        if (this.field.type == FieldType.TEXT_FILE)
            this.textfileId = Math.random().toString();
    }

    constructor(public dialog: MatDialog) {}

    getFieldForm(field: Field) {
        return (field as GroupField).form;
    }

    getArrayControls(control: AbstractControl) {
        return (control as FormArray).controls as FormControl[];
    }

    getGroupControl(control: AbstractControl) {
        return control as FormGroup;
    }

    addToArray() {
        (this.control as AbstractControl as FormArray).push(
            GetFieldControl((this.field as ArrayField).field),
        );
    }

    removeFromArray(index: number) {
        (this.control as AbstractControl as FormArray).removeAt(index);
    }

    onAsyncSelectClick() {
        const dialogRef = this.dialog.open(AsyncSelectFieldComponent, {
            data: {
                columns: (this.field as AsyncSelectField).columns,
                requestFunction: (this.field as AsyncSelectField)
                    .requestFunction,
                filters: (this.field as AsyncSelectField).filters,
                multiple:
                    (this.field as AsyncSelectField).type ==
                    FieldType.ASYNC_MULTI_SELECT,
                keyExtractor: (this.field as AsyncSelectField).keyExtractor,
                data: this.control.value,
            },
        });

        dialogRef.afterClosed().subscribe((data) => {
            if (data) this.control.setValue(data);
        });
    }

    getSelectionText() {
        if ((this.field as AsyncSelectField).textExtractor)
            return (this.field as any)?.textExtractor(this.control.value);

        if (this.field.type == FieldType.ASYNC_SELECT)
            return this.control.value;
        else return `${this.control.value?.length ?? 0} selected`;
    }

    onChangeFile(event: any) {
        var reader = new FileReader();
        reader.readAsText(event.target.files[0], "UTF-8");
        reader.onload = (evt) => {
            this.control.setValue(
                (this.field as any).transformer(evt.target?.result),
            );
            this.textFileName = event.target.files[0].name;
        };
    }

    onDropFile(event: any) {
        // Prevent default behavior (Prevent file from being opened)
        event.preventDefault();

        if (event.dataTransfer.items) {
            // Use DataTransferItemList interface to access the file(s)
            [...event.dataTransfer.items].forEach((item, i) => {
                // If dropped items aren't files, reject them
                if (item.kind === "file") {
                    const file = item.getAsFile();
                    var reader = new FileReader();
                    reader.readAsText(file, "UTF-8");
                    reader.onload = (evt) => {
                        this.control.setValue(
                            (this.field as any).transformer(evt.target?.result),
                        );
                        this.textFileName = file.name;
                    };
                }
            });
        } else {
            // Use DataTransfer interface to access the file(s)
            [...event.dataTransfer.files].forEach((file, i) => {
                console.log(`… file[${i}].name = ${file.name}`);
            });
        }
    }

    dragOverFileHandler(event: any) {
        event.preventDefault();
    }
}
