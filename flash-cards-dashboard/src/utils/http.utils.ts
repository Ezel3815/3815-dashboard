import { HttpParams } from "@angular/common/http";

export function ObjectToHttpParams(data: any) {
    const params = {};
    BuildHttpParams(data, params);

    const httpParams = new HttpParams({
        fromObject: params,
    });

    return httpParams;
}

export function BuildHttpParams(
    data: any,
    params: any = {},
    currentPath: string = "",
    level: number = 0,
) {
    Object.keys(data).forEach((key) => {
        if (data[key] instanceof Object) {
            BuildHttpParams(
                data[key],
                params,
                level > 0 ? `${currentPath}[${key}]` : `${currentPath}${key}`,
                level + 1,
            );
        } else {
            if (data[key]) params[`${currentPath}[${key}]`] = data[key];
        }
    });
}
