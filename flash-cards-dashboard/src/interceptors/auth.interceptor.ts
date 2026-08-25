import {
    HttpInterceptorFn,
    HttpErrorResponse,
    HttpEvent,
    HttpResponse,
} from "@angular/common/http";
import { inject } from "@angular/core";
import { AuthService } from "../services/http-services/auth.service";
import { MatSnackBar } from "@angular/material/snack-bar";
import { catchError, filter, map, tap } from "rxjs/operators";
import { throwError } from "rxjs";
import { TranslateService } from "../services/translate.service";
import { LoadingService } from "../services/loading.service";

export const AuthInterceptor: HttpInterceptorFn = (req, next) => {
    const authService = inject(AuthService);
    const snackBar = inject(MatSnackBar);
    const translateService = inject(TranslateService);
    const loadingService = inject(LoadingService);
    const token = authService.getToken();

    if (token) {
        req = req.clone({
            setHeaders: {
                Authorization: `${token}`,
            },
        });
    }

    let stillLoading = true;
    setTimeout(() => {
        if (stillLoading) loadingService.setLoading(true, req.url);
    }, 200);

    return next(req)
        .pipe(
            catchError((error: HttpErrorResponse) => {
                let errorMsg =
                    error.error?.message ||
                    translateService.translate("UNKNOWN_ERROR");

                stillLoading = false;
                loadingService.setLoading(false, req.url);

                snackBar.open(errorMsg, "Close", {
                    duration: 5000000,
                    horizontalPosition: "right",
                    verticalPosition: "top",
                    panelClass: ["error-snack-bar"],
                });

                return throwError(() => error);
            }),
        )
        .pipe(
            map<HttpEvent<any>, any>((evt: HttpEvent<any>) => {
                if (evt instanceof HttpResponse) {
                    stillLoading = false;
                    loadingService.setLoading(false, req.url);
                    if (
                        req.method == "POST" ||
                        req.method == "PUT" ||
                        req.method == "DELETE"
                    ) {
                        snackBar.open(
                            translateService.translate("OPERATION_SUCCESS"),
                            "Close",
                            {
                                duration: 5000,
                                horizontalPosition: "right",
                                verticalPosition: "top",
                                panelClass: ["success-snack-bar"],
                            },
                        );
                    }
                    console.log(evt);
                }
                return evt;
            }),
        );
};
