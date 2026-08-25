import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable } from "rxjs";
import { ObjectToHttpParams } from "../../utils/http.utils";

@Injectable({ providedIn: "root" })
export class CodesService {
    URL = `${ENV.BASE_URL}/codes`;

    constructor(private _httpClient: HttpClient) {}

    read(page: number): Observable<any> {
        return this._httpClient.get(`${this.URL}`, {
            params: ObjectToHttpParams({
                skip: page * 15,
                limit: 15,
            }),
        });
    }

    create(data: any): Observable<any> {
        return this._httpClient.post(`${this.URL}/`, data);
    }

    generate(data: any): Observable<any> {
        return this._httpClient.post(`${this.URL}/create-multi-code`, data);
    }

   
    downloadCsv(): void {
        this._httpClient.get(`${this.URL}/export-csv`, { responseType: 'blob' }).subscribe({
          next: (data: Blob) => {
            const blob = new Blob([data], { type: 'text/csv;charset=utf-8;' });
            const downloadURL = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = downloadURL;
            link.download = 'codes.csv';
            link.click();
            window.URL.revokeObjectURL(downloadURL);
          },
          error: (err) => {
            console.error('Download failed', err);
          }
        });
      }

    update(id: number, data: any): Observable<any> {
        return this._httpClient.put(`${this.URL}/${id}`, data);
    }

    delete(id: number): Observable<any> {
        return this._httpClient.delete(`${this.URL}/${id}`);
    }
}
