import { Component } from "@angular/core";
import { Validators } from "@angular/forms";
import { FieldType, Form } from "../../models/form.model";
import { FormComponent } from "../../components/form/form.component";
import { FormCardComponent } from "../../components/form-card/form-card.component";
import { AuthService } from "../../services/http-services/auth.service";
import { Router } from "@angular/router";

@Component({
    selector: "app-login",
    standalone: true,
    imports: [FormComponent, FormCardComponent],
    templateUrl: "./login.component.html",
    styleUrl: "./login.component.scss",
})
export class LoginComponent {
    form: Form = {
        email: { title: "EMAIL", type: FieldType.STRING },
        password: {
            title: "PASSWORD",
            type: FieldType.PASSWORD,
        },
    };
    constructor(
        private authService: AuthService,
        private router: Router,
    ) {}
    onSubmit(data: any) {
        this.authService.login(data.email, data.password).subscribe({
            next: () => {
                this.router.navigate(["/"]);
            },
            error: (error) => {
                console.error(error);
            },
        });
    }
}
