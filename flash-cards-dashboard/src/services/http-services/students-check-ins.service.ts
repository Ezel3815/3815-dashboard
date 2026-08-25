import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable } from "rxjs";

@Injectable({ providedIn: "root" })
export class StudentsCheckInsService {
    URL = `${ENV.BASE_URL}/student-checkIn`;

    constructor(private _httpClient: HttpClient) {}

    read(page: number): Observable<any> {
        return this._httpClient.get(`${this.URL}?page=${page}`);
    }

    create(data: any): Observable<any> {
        return this._httpClient.post(`${this.URL}/create`, data);
    }

    update(id: number, data: any): Observable<any> {
        return this._httpClient.put(`${this.URL}/update/${id}`, data);
    }

    groupCheckIns(
        semesterId: number,
        studentIds: number[],
        date: Date,
    ): Observable<any> {
        return this._httpClient.post(`${this.URL}/group-checkIn`, {
            semester_id: semesterId,
            is_exist: 1,
            students_id: studentIds,
            date,
        });
    }

    delete(id: number): Observable<any> {
        return this._httpClient.delete(`${this.URL}/delete/${id}`);
    }
}
