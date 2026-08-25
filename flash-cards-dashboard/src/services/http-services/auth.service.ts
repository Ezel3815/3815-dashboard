import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable, tap } from "rxjs";
import { ENV } from "../../environments/environment";

@Injectable({ providedIn: "root" })
export class AuthService {
    private tokenKey = "auth_token";
    constructor(private httpClient: HttpClient) {}

    login(email: string, password: string): Observable<any> {
        return this.httpClient
            .post<any>(`${ENV.BASE_URL}/auth/login`, { email, password })
            .pipe(
                tap((response) => {
                    if (response && response.token) {
                        this.setToken(response.token);
                    }
                }),
            );
    }

    setToken(token: string): void {
        localStorage.setItem(this.tokenKey, token);
    }

    getToken(): string | null {
        return localStorage.getItem(this.tokenKey);
    }

    isLoggedIn(): boolean {
        return !!localStorage.getItem(this.tokenKey);
    }
}
