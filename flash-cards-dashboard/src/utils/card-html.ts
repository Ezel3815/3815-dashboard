// Cards store simple HTML (<b>, <i>, <u>, <br>, <span style="color:#...">).
// This keeps only those and removes everything else.
const ALLOWED_TAGS = new Set(["B", "I", "U", "STRONG", "EM", "BR", "SPAN", "DIV", "P", "SUB", "SUP", "UL", "OL", "LI"]);
const DROP_TAGS = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "LINK", "META"]);

export function cleanCardHtml(raw: string): string {
    const doc = new DOMParser().parseFromString(`<body>${raw ?? ""}</body>`, "text/html");
    const walk = (node: Element) => {
        for (const child of Array.from(node.childNodes)) {
            if (child.nodeType === 3) continue;
            if (child.nodeType !== 1) { child.remove(); continue; }
            const el = child as Element;
            if (DROP_TAGS.has(el.tagName)) { el.remove(); continue; }
            if (!ALLOWED_TAGS.has(el.tagName)) {
                walk(el);
                el.replaceWith(...Array.from(el.childNodes));
                continue;
            }
            const style = el.getAttribute("style") ?? "";
            for (const at of Array.from(el.attributes)) el.removeAttribute(at.name);
            const safe = style
                .split(";")
                .map((x) => x.trim())
                .filter((x) => /^(color|background-color)\s*:\s*(#[0-9a-f]{3,8}|rgba?\([\d\s,.%]+\)|[a-z]+)$/i.test(x));
            if (safe.length) el.setAttribute("style", safe.join("; ") + ";");
            walk(el);
        }
    };
    walk(doc.body);
    return doc.body.innerHTML;
}

export function clozeCount(t: string): number {
    return (t.match(/\{\{c\d+::/g) || []).length;
}
