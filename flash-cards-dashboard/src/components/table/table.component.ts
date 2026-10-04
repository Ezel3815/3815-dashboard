import { HttpClient, HttpClientModule } from "@angular/common/http";
import {
    Component,
    ViewChild,
    AfterViewInit,
    Input,
    ChangeDetectorRef,
    OnInit,
    Output,
    EventEmitter,
    Inject,
} from "@angular/core";
import { MatPaginator, MatPaginatorModule } from "@angular/material/paginator";
import { MatSort, MatSortModule, SortDirection } from "@angular/material/sort";
import {
    BehaviorSubject,
    merge,
    Observable,
    of as observableOf,
    Subject,
} from "rxjs";
import {
    catchError,
    debounceTime,
    filter,
    map,
    startWith,
    switchMap,
} from "rxjs/operators";
import { MatTableModule } from "@angular/material/table";
import {
    MatProgressSpinnerModule,
    MatSpinner,
} from "@angular/material/progress-spinner";
import { CommonModule, DatePipe, NgFor } from "@angular/common";
import { MatIconModule } from "@angular/material/icon";
import { MatButtonModule } from "@angular/material/button";
import {
    FormBuilder,
    FormControl,
    FormGroup,
    FormsModule,
    ReactiveFormsModule,
} from "@angular/forms";
import { FormFieldComponent } from "../form-field/form-field.component";
import { ControlButtonConfig } from "../../models/control-button-config.model";
import {
    TableColumn,
    TableDataRequestFunction,
    TableRequestReturnType,
} from "../../models/table-request.model";
import { Field, Form, GetFormControl } from "../../models/form.model";
import { MatCardModule } from "@angular/material/card";
import { MatCheckboxModule } from "@angular/material/checkbox";
import { TranslatePipe } from "../../pipes/translate.pipe";

@Component({
    selector: "app-table",
    standalone: true,
    imports: [
        MatTableModule,
        MatPaginator,
        MatSort,
        MatSpinner,
        MatIconModule,
        MatButtonModule,
        DatePipe,
        HttpClientModule,
        CommonModule,
        FormFieldComponent,
        ReactiveFormsModule,
        MatCardModule,
        MatCheckboxModule,
        TranslatePipe,
        DatePipe,
    ],
    templateUrl: "./table.component.html",
    styleUrl: "./table.component.scss",
})
export class TableComponent implements AfterViewInit, OnInit {
    @Input()
    controls: ControlButtonConfig[] | null = null;

    @Input()
    columns!: TableColumn[];

    @Input()
    filters!: Form;

    @Input()
    requestFunction!: TableDataRequestFunction;

    @Input()
    pageSize = 30;

    @Input()
    select: boolean = false;

    @Input()
    multiple: boolean = false;

    // Tick-box column for bulk actions (used by the Decks page)
    @Input()
    bulk: boolean = false;

    @Output()
    bulkChange: EventEmitter<any[]> = new EventEmitter();

    bulkRows = new Map<any, any>();

    @Output()
    submit: EventEmitter<any> = new EventEmitter();

    @Output()
    cancel: EventEmitter<void> = new EventEmitter();

    @Input()
    keyExtractor: Function = (row: any) => row.id;

    isLoadingResults = true;

    data: any[] = [];

    resultsLength!: number;

    filterFormGroup!: FormGroup;

    @Input()
    selected: any[] | any = [];

    @ViewChild(MatPaginator) paginator!: MatPaginator;
    @ViewChild(MatSort, { static: false }) sort!: MatSort;

    constructor(
        private _httpClient: HttpClient,
        private cdref: ChangeDetectorRef,
        private formBuilder: FormBuilder,
    ) {}

    ngOnInit() {
        this.filterFormGroup = GetFormControl(this.filters);
    }

    getFiltersKeys() {
        return Object.keys(this.filters);
    }

    ngAfterViewInit() {
        // If the user changes the sort order or filters value, reset back to the first page.
        this.sort.sortChange.subscribe(() => (this.paginator.pageIndex = 0));
        this.filterFormGroup.valueChanges.subscribe(
            () => (this.paginator.pageIndex = 0),
        );

        merge(
            this.sort.sortChange,
            this.paginator.page,
            this.filterFormGroup.valueChanges,
        )
            .pipe(
                debounceTime(400),
                startWith({}),
                filter(() => this.filterFormGroup.valid),
                switchMap(() => {
                    console.log("Changing");
                    this.isLoadingResults = true;
                    return this.requestFunction(
                        this.filterFormGroup.value,
                        { pageIndex: this.paginator.pageIndex },
                        {
                            direction: this.sort.direction,
                            active: !!this.sort.active,
                            key: this.sort.active,
                        },
                    ).pipe(catchError(() => observableOf(null)));
                }),
                map((data) => {
                    // Flip flag to show that loading has finished.
                    this.isLoadingResults = false;

                    if (data === null) {
                        return [];
                    }

                    // Only refresh the result length if there is new data. In case of rate
                    // limit errors, we do not want to reset the paginator to zero, as that
                    // would prevent users from re-triggering requests.

                    this.resultsLength = data.count;
                    return data;
                }),
            )
            .subscribe((data) => {
                this.data = (data as TableRequestReturnType).data;
                this.cdref.detectChanges();
            });
    }

    get columnsTitles() {
        return [
            ...(this.bulk ? ["bulkselect"] : []),
            ...this.columns.map((column) => column.key),
            ...(this.controls ? ["controlbuttons"] : []),
        ];
    }

    getFormControl(key: string): FormControl {
        return this.filterFormGroup.controls[key] as FormControl;
    }

    refresh() {
        return this.requestFunction(
            this.filterFormGroup.value,
            { pageIndex: this.paginator.pageIndex },
            {
                direction: this.sort.direction,
                active: !!this.sort.active,
                key: this.sort.active,
            },
        )
            .pipe(
                catchError(() => observableOf(null)),

                map((data) => {
                    // Flip flag to show that loading has finished.
                    this.isLoadingResults = false;

                    if (data === null) {
                        return [];
                    }

                    // Only refresh the result length if there is new data. In case of rate
                    // limit errors, we do not want to reset the paginator to zero, as that
                    // would prevent users from re-triggering requests.

                    this.resultsLength = data.count;
                    return data;
                }),
            )
            .subscribe((data) => {
                this.data = (data as TableRequestReturnType).data;
                this.cdref.detectChanges();
            });
    }

    getColumnValue(
        row: any,
        columnKey: string,
        columnFactory?: (row: any) => string,
    ) {
        let result = row;
        if (columnFactory) return columnFactory(row);
        for (let key of columnKey.split(".")) {
            result = result[key];
        }

        return result;
    }

    onClickRow(row: any) {
        if (!this.select) return;

        if (!this.multiple) return this.submit.emit(this.keyExtractor(row));

        if (this.checkSelection(row)) {
            console.log("SELECTED: ", this.selected, this.keyExtractor(row));
            this.selected = this.selected.filter(
                (selected: any[]) => this.keyExtractor(row) != selected,
            );
        } else this.selected.push(this.keyExtractor(row));
    }

    checkSelection(row: any) {
        if (this.multiple)
            return this.selected.some(
                (selected: any[]) => this.keyExtractor(row) == selected,
            );
        else return this.selected == this.keyExtractor(row);
    }

    isBulkSelected(row: any) {
        return this.bulkRows.has(this.keyExtractor(row));
    }

    toggleBulk(row: any) {
        const key = this.keyExtractor(row);
        if (this.bulkRows.has(key)) this.bulkRows.delete(key);
        else this.bulkRows.set(key, row);
        this.bulkChange.emit([...this.bulkRows.values()]);
    }

    allOnPageSelected() {
        return this.data.length > 0 && this.data.every((r) => this.isBulkSelected(r));
    }

    someOnPageSelected() {
        return this.data.some((r) => this.isBulkSelected(r)) && !this.allOnPageSelected();
    }

    toggleAllOnPage() {
        const all = this.allOnPageSelected();
        for (const row of this.data) {
            const key = this.keyExtractor(row);
            if (all) this.bulkRows.delete(key);
            else this.bulkRows.set(key, row);
        }
        this.bulkChange.emit([...this.bulkRows.values()]);
    }

    onSubmit() {
        this.submit.emit(this.selected);
    }

    onCancel() {
        this.cancel.emit();
    }
}
