import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable } from "rxjs";
import { ObjectToHttpParams } from "../../utils/http.utils";

@Injectable({ providedIn: "root" })
export class DecksService {
    URL = `${ENV.BASE_URL}/decks`;

    constructor(private _httpClient: HttpClient) {}

    read(page: number): Observable<any> {
        return this._httpClient.get(`${this.URL}`, {
            params: ObjectToHttpParams({
                skip: page * 15,
                limit: 15,
                filter: { by_admin: true },
            }),
        });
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
