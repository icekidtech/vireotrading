// A small, dependency-free template renderer for the HTML emails.
//
//   {{name}}                    a value, HTML-escaped (always use this for anything user-supplied)
//   {{{name}}}                  trusted HTML, only the layout's `content` slot uses it
//   {{#if name}}A{{/if}}        A only when the value is set
//   {{#if name}}A{{else}}B{{/if}}
//
// A variable the template uses but the caller did not pass is an error, so a typo can never send a
// half-empty email. (Blocks do not nest.)

export type TemplateValues = Record<string, string | undefined>;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char]!);
}

export function renderTemplate(source: string, values: TemplateValues, trusted: TemplateValues = {}): string {
  const withBlocks = source.replace(
    /\{\{#if (\w+)\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g,
    (_match, name: string, whenSet: string, whenUnset = '') => (values[name] ? whenSet : whenUnset),
  );

  const withTrusted = withBlocks.replace(/\{\{\{(\w+)\}\}\}/g, (_match, name: string) => {
    const value = trusted[name];
    if (value === undefined) throw new Error(`Email template needs the trusted value "${name}"`);
    return value;
  });

  return withTrusted.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`Email template needs the value "${name}"`);
    return escapeHtml(value);
  });
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** A plain-text version of an email body, for clients that don't show HTML and for spam filters. */
export function htmlToText(html: string): string {
  return html
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_m, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/g, '').trim();
      const url = href.replace(/^mailto:/, '');
      return text === url || text === '' ? url : `${text} (${url})`;
    })
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/(p|h1|h2|h3|tr)>/g, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
