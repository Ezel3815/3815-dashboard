import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable } from "rxjs";
import { BuildHttpParams, ObjectToHttpParams } from "../../utils/http.utils";

@Injectable({ providedIn: "root" })
export class UsersService {
    constructor(private _httpClient: HttpClient) {}

    readOne(id: number): Observable<any> {
        return this._httpClient.get(`${ENV.BASE_URL}/users/${id}`);
    }

    read(page: number, filterObject: any): Observable<any> {
        // partial text is enough: "gmail", "ahmad@", "@hotmail.com"...
        const email = String(filterObject?.email ?? "").trim().toLowerCase();
        const name = String(filterObject?.name ?? "").trim();
        return this._httpClient.get(`${ENV.BASE_URL}/users`, {
            params: ObjectToHttpParams({
                skip: page * 15,
                limit: 15,
                filter: {
                    ...(email ? { email: { contains: email } } : {}),
                    ...(name ? { name: { contains: name } } : {}),
                },
            }),
        });
    }

    create(data: any): Observable<any> {
        return this._httpClient.post(`${ENV.BASE_URL}/users`, data);
    }

    update(id: number, data: any): Observable<any> {
        return this._httpClient.put(`${ENV.BASE_URL}/users/${id}`, data);
    }

    delete(id: number): Observable<any> {
        return this._httpClient.delete(`${ENV.BASE_URL}/users/${id}`);
    }

    // Admin: a user lost their password. Leave `password` out to get a random one back.
    setPassword(email: string, password?: string): Observable<{ id: number; email: string; name: string; password: string }> {
        return this._httpClient.post<{ id: number; email: string; name: string; password: string }>(
            `${ENV.BASE_URL}/users/admin/set-password`,
            password ? { email, password } : { email },
        );
    }

    // Deletes every non-admin user. The backend re-checks the phrase.
    deleteAll(confirm: string): Observable<{ deleted: number }> {
        return this._httpClient.post<{ deleted: number }>(
            `${ENV.BASE_URL}/users/delete-all`,
            { confirm },
        );
    }
}
