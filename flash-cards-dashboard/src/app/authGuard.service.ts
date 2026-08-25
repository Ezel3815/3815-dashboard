import { inject } from "@angular/core";
import { Router } from "@angular/router";
import { AuthService } from "../services/http-services/auth.service";

export const AuthGuard = () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    if (authService.isLoggedIn()) {
        return true;
    } else {
        return router.createUrlTree(["/auth/login"]);
    }
};
export const LoggedInAuthGuard = () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    if (authService.isLoggedIn()) {
        return router.createUrlTree(["/"]);
    }
    return true;
};
