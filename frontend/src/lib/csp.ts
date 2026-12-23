/**
 * Content Security Policy with a per-request nonce. Only scripts and styles carrying the nonce run,
 * so script an attacker manages to inject into a page is blocked by the browser.
 */
export function buildCsp(nonce: string, isDevelopment: boolean, options: { allowStyleElements?: boolean } = {}): string {
  const directives = [
    `default-src 'self'`,
    // 'strict-dynamic' lets nonce-approved scripts load their own chunks; dev needs eval for React's stack traces.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    // Development only: Next's developer badge injects styles without a nonce. Production stays strict.
    `style-src 'self' ${isDevelopment ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    `img-src 'self' blob: data:`,
    // Inline style="..." attributes come from Next's own components (images, the route announcer) and cannot carry a
    // nonce. They cannot run code, so they are allowed; scripts stay locked to the nonce above.
    `style-src-attr 'unsafe-inline'`,
    // The chart library adds a <style> element for its TradingView logo, and cannot carry a nonce either. Only the chart page allows it.
    ...(options.allowStyleElements ? [`style-src-elem 'self' 'unsafe-inline'`] : []),
    `font-src 'self'`,
    // Dev server hot reload uses a websocket.
    `connect-src 'self'${isDevelopment ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ];
  if (!isDevelopment) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export function generateNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}
