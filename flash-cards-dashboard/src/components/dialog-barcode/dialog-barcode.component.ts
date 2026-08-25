import { Component, Inject, OnInit } from "@angular/core";
import {
    MAT_DIALOG_DATA,
    MatDialogModule,
    MatDialogRef,
} from "@angular/material/dialog";
import { DialogConfirmationComponent } from "../dialog-confirmation/dialog-confirmation.component";
import JsBarcode from "jsbarcode";
import { MatCardModule } from "@angular/material/card";
import { TranslatePipe } from "../../pipes/translate.pipe";
import { MatButtonModule } from "@angular/material/button";
import { NgIf } from "@angular/common";

@Component({
    selector: "app-dialog-barcode",
    standalone: true,
    imports: [MatCardModule, TranslatePipe, MatButtonModule, NgIf],
    templateUrl: "./dialog-barcode.component.html",
    styleUrl: "./dialog-barcode.component.scss",
})
export class DialogBarcodeComponent implements OnInit {
    printing: boolean = false;

    constructor(
        @Inject(MAT_DIALOG_DATA)
        public data: {
            value: string;
            name: string;
            className: string;
            semesterName: string;
            groupSerialNumber: string;
        },
        public dialogRef: MatDialogRef<DialogConfirmationComponent>,
    ) {}

    ngOnInit(): void {
        this.generateBarcode();
    }

    generateBarcode() {
        JsBarcode("#barcode", this.data.value, {
            format: "CODE39",
            lineColor: "black",
            width: 1.5,
            height: 25,
            displayValue: true,
            fontSize: 15,
        });
    }

    onPrint() {
        this.printing = true;
        const printableElem = document.getElementById("printable");
        (printableElem as any).style.width = "100vw";
        (printableElem as any).style.height = "100vh";
        print();
        (printableElem as any).style.width = "initial";
        (printableElem as any).style.height = "initial";
        // let printContents, popupWin;
        // popupWin = window.open
        //     "",
        //     "_blank",
        //     "top=0,left=0,height=100%,width=auto",
        // );
        // popupWin!.document.open();
        // popupWin!.document.write(`
        //   <html>
        //     <head>
        //       <title>Print tab</title>
        //       <style>
        //       </style>
        //     </head>
        //     <body onload="window.print();window.close()">${printContents}</body>
        //   </html>`);
        // popupWin!.document.close();
    }
}
