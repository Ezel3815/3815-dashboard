import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable, map } from "rxjs";
import { ObjectToHttpParams } from "../../utils/http.utils";

@Injectable({ providedIn: "root" })
export class DecksService {
    URL = `${ENV.BASE_URL}/decks`;

    constructor(private _httpClient: HttpClient) {}

    read(page: number, filterObject?: any): Observable<any> {
        const title = String(filterObject?.title ?? "").trim();
        return this._httpClient
            .get<any>(`${this.URL}`, {
                params: ObjectToHttpParams({
                    skip: page * 15,
                    limit: 15,
                    filter: {
                        by_admin: true, // only decks created by admin accounts
                        ...(title ? { title: { contains: title } } : {}), // search by name
                    },
                }),
            })
            .pipe(
                // safety net: never show a deck the server flags as user-made
                map((res) => ({
                    ...res,
                    data: (res?.data ?? []).filter((d: any) => d.by_admin !== false),
                })),
            );
    }

    create(data: any): Observable<any> {
        return this._httpClient.post(`${this.URL}/`, data);
    }

    update(id: number, data: any): Observable<any> {
        return this._httpClient.put(`${this.URL}/${id}`, data);
    }

    delete(id: number): Observable<any> {
        return this._httpClient.delete(`${this.URL}/${id}`);
    }
}
