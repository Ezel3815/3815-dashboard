import { bootstrapApplication } from "@angular/platform-browser";
import { AppComponent } from "./app/app.component";
import { appConfig } from "./app/app.config";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { AuthInterceptor } from "./interceptors/auth.interceptor";

const updatedConfig = {
    ...appConfig,
    providers: [
        ...appConfig.providers,
        provideHttpClient(withInterceptors([AuthInterceptor])),
    ],
};

bootstrapApplication(AppComponent, updatedConfig).catch((err) =>
    console.error(err),
);
