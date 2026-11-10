import { Injectable } from "@angular/core";
import {
    ActivatedRouteSnapshot,
    DetachedRouteHandle,
    RouteReuseStrategy,
} from "@angular/router";

/**
 * Pages in this list are NOT destroyed when you navigate away. They are kept
 * alive in the background, so anything they were doing (importing cards,
 * searching pictures, saving…) keeps running, and when you come back the page
 * is exactly as you left it.
 *
 * To keep another page alive, add its route path here.
 */
const KEEP_ALIVE_PATHS = new Set(["auto-import", "auto-polish", "ai-cards", "ai-cards-edit", "ai-cards-fix", "restore-images"]);

@Injectable({ providedIn: "root" })
export class KeepAliveRouteReuseStrategy implements RouteReuseStrategy {
    private handles = new Map<string, DetachedRouteHandle>();

    private path(route: ActivatedRouteSnapshot): string {
        return route.routeConfig?.path ?? "";
    }
    private keep(route: ActivatedRouteSnapshot): boolean {
        return KEEP_ALIVE_PATHS.has(this.path(route));
    }

    shouldDetach(route: ActivatedRouteSnapshot): boolean {
        return this.keep(route);
    }
    store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null): void {
        if (handle) this.handles.set(this.path(route), handle);
        else this.handles.delete(this.path(route));
    }
    shouldAttach(route: ActivatedRouteSnapshot): boolean {
        return this.keep(route) && this.handles.has(this.path(route));
    }
    retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
        return this.handles.get(this.path(route)) ?? null;
    }
    shouldReuseRoute(future: ActivatedRouteSnapshot, curr: ActivatedRouteSnapshot): boolean {
        return future.routeConfig === curr.routeConfig;
    }

    /** Destroy every kept-alive page (call on logout so nothing leaks to the next login). */
    clear(): void {
        for (const h of this.handles.values()) (h as any)?.componentRef?.destroy?.();
        this.handles.clear();
    }
}
