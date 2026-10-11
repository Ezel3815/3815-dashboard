import { HttpClient } from "@angular/common/http";
import { Injectable } from "@angular/core";
import { TableColumn } from "../../models/table-request.model";
import { MatDialog } from "@angular/material/dialog";
import { ENV } from "../../environments/environment";
import { Observable, firstValueFrom, from, map } from "rxjs";
import { ObjectToHttpParams } from "../../utils/http.utils";

@Injectable({ providedIn: "root" })
export class DecksService {
    URL = `${ENV.BASE_URL}/decks`;

    constructor(private _httpClient: HttpClient) {}

    read(page: number, filterObject?: any): Observable<any> {
        const title = String(filterObject?.title ?? "").trim();
        const insideId = Number(filterObject?.parent_id) || 0;
        if (insideId) return from(this.readInside(insideId, title, page));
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

    private _allCache?: { at: number; rows: any[] };

    // Everything INSIDE a deck, at every level (its sub-decks, their sub-decks...).
    private async readInside(deckId: number, title: string, page: number) {
        if (!this._allCache || Date.now() - this._allCache.at > 15000) {
            this._allCache = { at: Date.now(), rows: await this.readAll() };
        }
        const roots = await this.hierarchy();
        const find = (nodes: any[]): any => {
            for (const n of nodes ?? []) {
                if (n.id === deckId) return n;
                const hit = find(n.children);
                if (hit) return hit;
            }
        };
        const ids = new Set<number>();
        const collect = (n: any) => {
            for (const c of n?.children ?? []) {
                ids.add(c.id);
                collect(c);
            }
        };
        collect(find(roots));
        let rows = this._allCache.rows.filter((d) => ids.has(d.id));
        if (title) {
            const q = title.toLowerCase();
            rows = rows.filter((d) => String(d.title ?? "").toLowerCase().includes(q));
        }
        return { count: rows.length, data: rows.slice(page * 15, page * 15 + 15) };
    }

    // Copies a deck with its sub-decks, cards and media into another Decks Package
    // (parentId null = top level). Done on the server.
    copy(id: number, parentId: number | null): Observable<any> {
        return this._httpClient.post<any>(`${this.URL}/${id}/copy`, {
            parent_id: parentId,
        });
    }

    // every admin deck, across all pages
    async readAll(): Promise<any[]> {
        const all: any[] = [];
        for (let page = 0; page < 500; page++) {
            const res = await firstValueFrom(this.read(page));
            all.push(...(res?.data ?? []));
            if ((page + 1) * 15 >= (res?.count ?? 0)) break;
        }
        return all;
    }

    // the whole deck tree (admins get every deck, including hidden ones)
    hierarchy(): Promise<any[]> {
        return firstValueFrom(
            this._httpClient.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`),
        );
    }

    // id -> type (CARDS_DECK | PACKAGE_DECK) for every deck, from the hierarchy
    async deckTypes(): Promise<Map<number, string>> {
        const roots = await firstValueFrom(
            this._httpClient.get<any[]>(`${ENV.BASE_URL}/decks/hierarchy`),
        );
        const types = new Map<number, string>();
        const walk = (nodes: any[]) => {
            for (const n of nodes ?? []) {
                types.set(n.id, n.type);
                walk(n.children);
            }
        };
        walk(roots ?? []);
        return types;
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
