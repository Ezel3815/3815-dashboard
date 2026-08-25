import {
    AfterViewInit,
    Component,
    EventEmitter,
    Input,
    OnInit,
    Output,
    forwardRef,
} from "@angular/core";
import { MatSelectModule } from "@angular/material/select";
import { MatInputModule } from "@angular/material/input";
import { MatFormFieldModule } from "@angular/material/form-field";
import { MatCardModule } from "@angular/material/card";
import { CommonModule } from "@angular/common";
import { MatButtonModule } from "@angular/material/button";
import {
    FormBuilder,
    FormControl,
    FormGroup,
    ReactiveFormsModule,
} from "@angular/forms";
import { FormFieldComponent } from "../form-field/form-field.component";
import {
    Field,
    Form,
    GetFilledFormControl,
    GetFormControl,
    GroupField,
} from "../../models/form.model";

@Component({
    selector: "app-form",
    standalone: true,
    imports: [
        CommonModule,
        MatCardModule,
        MatButtonModule,
        ReactiveFormsModule,
        forwardRef(() => FormFieldComponent),
    ],
    templateUrl: "./form.component.html",
    styleUrl: "./form.component.scss",
})
export class FormComponent implements OnInit {
    @Input()
    form!: Form;

    @Input()
    formGroup!: FormGroup;

    @Input()
    align: "horizantial" | "vertical" = "vertical";

    constructor(private formBuilder: FormBuilder) {}

    ngOnInit(): void {}

    getFormControl(key: string): FormControl {
        return this.formGroup.controls[key] as FormControl;
    }

    getFromFieldsKeys() {
        return Object.keys(this.form);
    }
}
