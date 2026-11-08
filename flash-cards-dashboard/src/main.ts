import { bootstrapApplication } from "@angular/platform-browser";
import { AppComponent } from "./app/app.component";
import { appConfig } from "./app/app.config";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { AuthInterceptor } from "./interceptors/auth.interceptor";
import { selectServer } from "./environments/environment";

const updatedConfig = {
    ...appConfig,
    providers: [
        ...appConfig.providers,
        provideHttpClient(withInterceptors([AuthInterceptor])),
    ],
};

// choose a working backend first, then start the app
selectServer()
    .catch(() => {})
    .then(() => bootstrapApplication(AppComponent, updatedConfig))
    .catch((err) => console.error(err));
