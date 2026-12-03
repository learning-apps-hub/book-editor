// Security headers on every Book Editor response (audit F7). The app loads only its own files: no outside scripts, fonts
// or calls. 'wasm-unsafe-eval' is for the PDF font subsetter (vendor/hb-subset.wasm); 'unsafe-inline' styles are for
// the style="--c:…" colour attributes (no inline scripts anywhere). blob:/data: are pictures and files made on the device.
// QA reads CSP from this file (working files/qa/csp_qa.py) and runs the whole app under it.
export const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self' blob: data:", "media-src 'self' blob:",
  "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
export const HEADERS = {
  'content-security-policy': CSP,
  'strict-transport-security': 'max-age=31536000',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), geolocation=(), microphone=(self), payment=(), usb=()',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
};
