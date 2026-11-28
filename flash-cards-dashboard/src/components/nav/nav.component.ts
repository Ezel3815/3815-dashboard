import { Component, inject } from "@angular/core";
import { BreakpointObserver, Breakpoints } from "@angular/cdk/layout";
import { AsyncPipe, CommonModule } from "@angular/common";
import { MatToolbarModule } from "@angular/material/toolbar";
import { MatButtonModule } from "@angular/material/button";
import { MatSidenavContent, MatSidenavModule } from "@angular/material/sidenav";
import { MatListModule } from "@angular/material/list";
import { MatIconModule } from "@angular/material/icon";
import { Observable } from "rxjs";
import { map, shareReplay } from "rxjs/operators";
import {
    ActivatedRoute,
    Router,
    RouterModule,
    UrlSegment,
} from "@angular/router";
import { TranslatePipe } from "../../pipes/translate.pipe";
import { KeepAliveRouteReuseStrategy } from "../../app/keep-alive.strategy";

@Component({
    selector: "app-nav",
    templateUrl: "./nav.component.html",
    styleUrl: "./nav.component.scss",
    standalone: true,
    imports: [
        MatToolbarModule,
        MatButtonModule,
        MatSidenavModule,
        MatListModule,
        MatIconModule,
        CommonModule,
        RouterModule,
        AsyncPipe,
        TranslatePipe,
    ],
})
export class NavComponent {
    title: string = "Flash Cards";
    constructor(
        private router: Router,
        private keepAlive: KeepAliveRouteReuseStrategy,
    ) {}
    private breakpointObserver = inject(BreakpointObserver);

    menuItems = [
        { path: "users", title: "Users" },
        { path: "decks", title: "Decks" },
        { path: "subjects", title: "Subjects" },
        { path: "codes", title: "Codes" },
        { path: "card-reports", title: "Card reports (from the app)" },
        { path: "models-library", title: "3D models library" },
        { path: "models-3d", title: "Assign 3D model to a card" },
        { path: "restore-images", title: "Restore images" },
        { path: "mcq-import", title: "MCQ import (zip, on server)" },
        { path: "analytics", title: "Analytics (retention + usage)" },
        { path: "pipeline", title: "Pipeline (cards + polish + pictures, on server)" },
        { path: "auto-import", title: "Auto Import (full automation)" },
        { path: "auto-polish", title: "Auto Polish (review + pictures)" },
        { path: "ai-cards", title: "AI Card Import" },
        { path: "ai-cards-edit", title: "AI Card Edit" },
        { path: "ai-cards-fix", title: "AI Fix a Card (find by year + request)" },
    ];

    isHandset$: Observable<boolean> = this.breakpointObserver
        .observe(Breakpoints.Handset)
        .pipe(
            map((result) => result.matches),
            shareReplay(),
        );

    scrollTo(content: MatSidenavContent, where: "top" | "bottom") {
        const el = content.getElementRef().nativeElement as HTMLElement;
        el.scrollTo({
            top: where === "top" ? 0 : el.scrollHeight,
            behavior: "smooth",
        });
    }

    isAuth() {
        return this.router.url.includes("auth");
    }
    logOut() {
        localStorage.removeItem("auth_token");
        this.keepAlive.clear();
        this.router.navigate(["/auth/login"]);
    }
}
