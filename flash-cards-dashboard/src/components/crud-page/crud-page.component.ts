import { Component } from "@angular/core";
import { TableComponent } from "../table/table.component";
import { TranslatePipe } from "../../pipes/translate.pipe";
import { FormComponent } from "../form/form.component";
import { MatToolbarModule } from "@angular/material/toolbar";
import { MatButtonModule } from "@angular/material/button";
import { BaseCrudConfig } from "../../cruds-configs/base-crud-config.model";
import { NgFor, NgIf } from "@angular/common";
import { MatIconModule } from "@angular/material/icon";

@Component({
    selector: "app-crud-page",
    standalone: true,
    imports: [
        NgIf,
        MatIconModule,
        NgFor,
        TableComponent,
        TranslatePipe,
        FormComponent,
        MatToolbarModule,
        MatButtonModule,
    ],
    templateUrl: "./crud-page.component.html",
    styleUrl: "./crud-page.component.scss",
})
export class CrudPageComponent {
    constructor(public config: BaseCrudConfig) {}
}
