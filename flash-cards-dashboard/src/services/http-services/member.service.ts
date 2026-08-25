import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable } from "rxjs";

@Injectable({ providedIn: "root" })
export class MembersService {
    constructor(private _httpClient: HttpClient) {}

    read(page: number): Observable<any> {
        return this._httpClient.get(`${ENV.BASE_URL}/member?page=${page}`);
    }

    create(data: any): Observable<any> {
        return this._httpClient.post(`${ENV.BASE_URL}/member/create`, data);
    }

    update(id: number, data: any): Observable<any> {
        return this._httpClient.put(
            `${ENV.BASE_URL}/member/update/${id}`,
            data,
        );
    }

    delete(id: number): Observable<any> {
        return this._httpClient.delete(`${ENV.BASE_URL}/member/delete/${id}`);
    }

    getDummyData() {
        return [
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
            { name: "aaa", age: "1", dob: new Date(), type: "teacher" },
        ];
    }
}
