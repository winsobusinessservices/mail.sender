export function renderTemplate(
  template: string,
  variables: Record<string, string | undefined | null>
): string {
  // Normalize keys to lowercase trimmed for forgiving CSV header matching
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(variables)) {
    normalized[k.trim().toLowerCase()] = v == null ? "" : String(v);
  }

  return template.replace(/\{\{\s*([a-zA-Z0-9_.\- ]+?)(?:\|([^}]*))?\s*\}\}/g, (_, rawKey, fallback) => {
    const key = String(rawKey).trim().toLowerCase();
    const val = normalized[key];
    if (val !== undefined && val !== "") {
      return val;
    }
    return fallback !== undefined ? String(fallback) : "";
  });
}

export function extractTemplateVariables(template: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_.\- ]+?)(?:\|[^}]*)?\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(template)) !== null) {
    found.add(match[1].trim());
  }
  return Array.from(found);
}

export function textToSimpleHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px 0;line-height:1.5;">${p.replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function splitEmails(raw: string): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[,;\s]+/)
        .map((e) => e.trim())
        .filter((e) => e.includes("@") && e.includes("."))
    )
  );
}
