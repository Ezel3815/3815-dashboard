import { Observable } from "rxjs";
import { Field, FieldType } from "./form.model";

export interface SortingOptions {
    active: boolean;
    key: string;
    direction: "asc" | "desc" | "";
}

export interface PaginationOptions {
    pageIndex: number;
}

export type FilteringOptions = any;

export type TableRequestReturnType = { count: number; data: any[] };

export type TableDataRequestFunction = (
    filtersOptions?: FilteringOptions,
    paginationOptions?: PaginationOptions,
    sortOptions?: SortingOptions,
) => Observable<TableRequestReturnType>;

export enum ColumnType {
    STRING = "STRING",
    BOOLEAN = "BOOLEAN",
    TRANSLATED = "TRANSLATED",
    DATE = "DATE",
}

export type TableColumn = {
    title: string;
    key: string;
    factory?: (row: any) => string;
    sortable?: boolean;
    type: ColumnType;
};
