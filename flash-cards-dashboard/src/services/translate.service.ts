import { Injectable } from "@angular/core";
import { Language } from "../assets/i18n/en";

@Injectable({ providedIn: "root" })
export class TranslateService {
    data = {};
    constructor() {}

    translate(key: string, ...args: any[]): string {
        return typeof Language[key] === "function"
            ? (Language[key] as Function)(...args)
            : Language[key];
    }
}
