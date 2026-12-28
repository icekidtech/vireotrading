/**
 * What actually went wrong underneath an unexpected error. A database library wraps the real problem ("Failed query: select...")
 * and the useful part, such as a certificate that is not trusted, a host that cannot be found, or a table that does not exist,
 * is inside. This finds it for the server's own log. Only the code, and the message when it is the kind that never holds
 * anyone's data (connections, certificates, missing tables and columns), are written: a constraint error's detail can hold values.
 */
export function describeCause(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current instanceof Error; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0 && code.length <= 40) {
      // PostgreSQL's own codes are five characters; classes 08 (connection), 28 (login), 3D and 42 (names and syntax), 53 and 57 (resources, shutdown) are safe to explain.
      const postgres = /^[0-9A-Z]{5}$/.test(code) && /^\d/.test(code);
      const safe = postgres ? /^(08|28|3D|3F|42|53|57)/.test(code) : true;
      const message = safe ? current.message.replace(/\s+/g, ' ').slice(0, 160) : '';
      return message ? `${code}: ${message}` : code;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}
