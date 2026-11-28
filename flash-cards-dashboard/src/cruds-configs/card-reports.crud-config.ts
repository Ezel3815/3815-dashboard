import { Injectable } from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import { Router } from "@angular/router";
import { BaseCrudConfig } from "./base-crud-config.model";
import { FieldType, Form } from "../models/form.model";
import { ControlButtonConfig } from "../models/control-button-config.model";
import { DialogConfirmationComponent } from "../components/dialog-confirmation/dialog-confirmation.component";
import {
    ColumnType,
    FilteringOptions,
    PaginationOptions,
    SortingOptions,
    TableColumn,
    TableDataRequestFunction,
} from "../models/table-request.model";
import { CardReportsService } from "../services/http-services/card-reports.service";

/**
 * Notes students send from the app's "report this card" button.
 * Open one, fix the card (AI Card Edit / AI Fix a Card), then mark it done.
 */
@Injectable({ providedIn: "root" })
export class CardReportsCrudConfig implements BaseCrudConfig {
    constructor(
        private dialog: MatDialog,
        private service: CardReportsService,
        private router: Router,
    ) {}

    title = "Card reports";
    hideCreate = true; // reports only come from the app

    columns: TableColumn[] = [
        { title: "ID", key: "id", type: ColumnType.STRING },
        { title: "Status", key: "status", type: ColumnType.STRING },
        { title: "Note", key: "note", type: ColumnType.STRING },
        { title: "Deck", key: "deck_title", type: ColumnType.STRING },
        { title: "Card ID", key: "card_id", type: ColumnType.STRING },
        {
            title: "Card (front)",
            key: "card_front",
            type: ColumnType.STRING,
            factory: (row: any) =>
                (row.card_exists ? "" : "[deleted] ") + (row.card_front ?? ""),
        },
        {
            title: "Student",
            key: "user_name",
            type: ColumnType.STRING,
            factory: (row: any) =>
                [row.user_name, row.user_email].filter(Boolean).join(" · "),
        },
        { title: "Sent", key: "created_at", type: ColumnType.DATE },
    ];

    filters: Form = {
        status: {
            title: "Status",
            type: FieldType.SELECT,
            options: [
                { title: "Open", value: "OPEN" },
                { title: "Done", value: "DONE" },
            ],
        },
    };

    createForm: Form = {};
    updateForm: Form = {};
    extraButtons: ControlButtonConfig[] = [];

    tableControls: ControlButtonConfig[] = [
        {
            icon: "edit_note",
            title: "Open AI Card Edit",
            action: () => this.router.navigate(["/ai-cards-edit"]),
        },
        {
            icon: "task_alt",
            title: "Mark as done",
            disabled: (row: any) => row.status === "DONE",
            action: (row: any) => this.setStatus(row, "DONE"),
        },
        {
            icon: "undo",
            title: "Re-open",
            disabled: (row: any) => row.status !== "DONE",
            action: (row: any) => this.setStatus(row, "OPEN"),
        },
        { icon: "delete", action: (row: any) => this.onDelete(row) },
    ];

    requestFunction: TableDataRequestFunction = (
        filtersOptions?: FilteringOptions,
        paginationOptions?: PaginationOptions,
        _sortOptions?: SortingOptions,
    ) => {
        return this.service.read(
            paginationOptions?.pageIndex ?? 0,
            filtersOptions?.status,
        );
    };

    onCreate() {}

    private setStatus(row: any, status: "OPEN" | "DONE") {
        this.service.setStatus(row.id, status).subscribe(() => {
            window.location.reload();
        });
    }

    onDelete(row: any) {
        const dialogRef = this.dialog.open(DialogConfirmationComponent, {
            data: {
                title: "DELETE_ENTITY",
                description: "DELETE_VIRIFICATION_MESSAGE",
            },
        });
        dialogRef.afterClosed().subscribe((confirmation: boolean) => {
            if (confirmation)
                this.service.delete(row.id).subscribe(() => {
                    window.location.reload();
                });
        });
    }
}
