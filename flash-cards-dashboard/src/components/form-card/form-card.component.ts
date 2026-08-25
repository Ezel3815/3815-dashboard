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
import { FormComponent } from "../form/form.component";
import { TranslatePipe } from "../../pipes/translate.pipe";

@Component({
    selector: "app-form-card",
    standalone: true,
    imports: [
        CommonModule,
        MatCardModule,
        MatButtonModule,
        ReactiveFormsModule,
        FormComponent,
        forwardRef(() => FormFieldComponent),
        TranslatePipe,
    ],
    templateUrl: "./form-card.component.html",
    styleUrl: "./form-card.component.scss",
})
export class FormCardComponent implements OnInit {
    @Input()
    form!: Form;

    @Input()
    data: any;

    @Input()
    showActions: boolean = true;

    @Input()
    description: string | null = null;

    @Input()
    title: string | null = null;

    @Input()
    submitText: string | null = null;

    @Input()
    cancelText: string | null = null;

    @Input()
    cancelable: boolean = true;

    @Output()
    submit: EventEmitter<{ data: any }> = new EventEmitter();

    @Output()
    cancel: EventEmitter<void> = new EventEmitter();

    constructor(private formBuilder: FormBuilder) { }

    formGroup!: FormGroup;

    ngOnInit(): void {
        console.log(this.data);
        this.formGroup = this.data
            ? GetFilledFormControl(this.form, this.data)
            : GetFormControl(this.form);
    }

    onSubmit() {
        if (this.formGroup.valid) this.submit.emit(this.formGroup.value);
    }

    onCancel() {
        this.cancel.emit();
    }
}
