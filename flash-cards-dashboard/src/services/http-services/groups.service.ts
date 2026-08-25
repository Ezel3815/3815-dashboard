import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable } from "rxjs";

@Injectable({ providedIn: "root" })
export class GroupsService {
    URL = `${ENV.BASE_URL}/group`;

    constructor(private _httpClient: HttpClient) {}

    read(page: number): Observable<any> {
        return this._httpClient.get(`${this.URL}/all?page=${page}`);
    }

    create(data: any): Observable<any> {
        return this._httpClient.post(`${this.URL}/create`, data);
    }

    update(id: number, data: any): Observable<any> {
        return this._httpClient.put(`${this.URL}/update/${id}`, data);
    }

    delete(id: number): Observable<any> {
        return this._httpClient.delete(`${this.URL}/delete/${id}`);
    }

    reward(id: number, date: Date, markId: number): Observable<any> {
        return this._httpClient.post(`${this.URL}/give-group-reward/${id}`, {
            date,
            mark_id: markId,
        });
    }
}
