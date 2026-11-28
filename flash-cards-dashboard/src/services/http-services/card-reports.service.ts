import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { Observable } from "rxjs";
import { ENV } from "../../environments/environment";
import { ObjectToHttpParams } from "../../utils/http.utils";

@Injectable({ providedIn: "root" })
export class CardReportsService {
    URL = `${ENV.BASE_URL}/card-reports`;

    constructor(private _httpClient: HttpClient) {}

    /** `status` = "OPEN" | "DONE" | "" (all). */
    read(page: number, status?: string): Observable<any> {
        return this._httpClient.get(this.URL, {
            params: ObjectToHttpParams({
                skip: page * 15,
                limit: 15,
                filter: status ? { status } : {},
            }),
        });
    }

    setStatus(id: number, status: "OPEN" | "DONE"): Observable<any> {
        return this._httpClient.put(`${this.URL}/${id}`, { status });
    }

    delete(id: number): Observable<any> {
        return this._httpClient.delete(`${this.URL}/${id}`);
    }
}
