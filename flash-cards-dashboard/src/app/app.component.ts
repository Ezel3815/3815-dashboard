import { Component } from "@angular/core";
import { RouterLink, RouterModule, RouterOutlet } from "@angular/router";
import { MatSidenavModule } from "@angular/material/sidenav";
import { CommonModule, NgFor } from "@angular/common";
import { MatToolbar } from "@angular/material/toolbar";
import { NavComponent } from "../components/nav/nav.component";
import { MatProgressSpinnerModule } from "@angular/material/progress-spinner";
import { LoadingService } from "../services/loading.service";
import { delay } from "rxjs";

@Component({
    selector: "app-root",
    standalone: true,
    imports: [
        RouterModule,
        RouterLink,
        MatSidenavModule,
        NavComponent,
        MatToolbar,
        MatProgressSpinnerModule,
        CommonModule,
    ],
    templateUrl: "./app.component.html",
    styleUrl: "./app.component.scss",
})
export class AppComponent {
    loading: boolean = false;

    constructor(private _loading: LoadingService) {}

    ngOnInit() {
        this.listenToLoading();
    }

    /**
     * Listen to the loadingSub property in the LoadingService class. This drives the
     * display of the loading spinner.
     */
    listenToLoading(): void {
        this._loading.loadingSub
            .pipe(delay(0)) // This prevents a ExpressionChangedAfterItHasBeenCheckedError for subsequent requests
            .subscribe((loading) => {
                console.log("LOADING CHANGED!!!", loading);
                this.loading = loading;
            });
    }
}
