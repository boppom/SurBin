import crypto from 'node:crypto';
import { ProxyAgent, fetch as undiciFetch } from 'undici';

export const FYERS_TOKEN_COOKIE = 'fyers_access_token';
export const FYERS_STATE_COOKIE = 'fyers_oauth_state';
export const FYERS_POPUP_COOKIE = 'fyers_oauth_popup';

const FYERS_AUTH_URL = 'https://api-t1.fyers.in/api/v3/generate-authcode';
const FYERS_VALIDATE_URL = 'https://api-t1.fyers.in/api/v3/validate-authcode';
const FYERS_ORDER_URL = 'https://api-t1.fyers.in/api/v3/orders/sync';
const IFCONFIG_IP_URL = 'https://ifconfig.co/ip';

export interface HttpReqLike {
  method?: string;
  url?: string;
  query?: Record<string, unknown>;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

export interface HttpResLike {
  setHeader: (name: string, value: string | string[]) => unknown;
  getHeader?: (name: string) => string | string[] | number | undefined;
  status: (code: number) => {
    json: (body: unknown) => unknown;
    send?: (body: string) => unknown;
    end?: (body?: string) => unknown;
  };
  writeHead?: (code: number, headers?: Record<string, string | string[]>) => unknown;
  end?: (body?: string) => unknown;
  redirect?: (status: number, url: string) => unknown;
}

export interface FyersEnvConfig {
  appId: string;
  secretKey: string;
  redirectUri: string;
  proxyUrl: string;
  isConfigured: boolean;
  isProxyConfigured: boolean;
}

function getHeader(req: HttpReqLike, name: string): string {
  const lower = name.toLowerCase();
  const raw = req.headers[lower] ?? req.headers[name];
  if (Array.isArray(raw)) return raw[0] ?? '';
  return typeof raw === 'string' ? raw : '';
}

function getQueryParam(req: HttpReqLike, key: string): string {
  if (req.query && key in req.query) {
    const val = req.query[key];
    if (Array.isArray(val)) return typeof val[0] === 'string' ? val[0] : '';
    return typeof val === 'string' ? val : '';
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return parsed.searchParams.get(key) ?? '';
    } catch {
      return '';
    }
  }
  return '';
}

export function getFyersEnvConfig(): FyersEnvConfig {
  const appId = (process.env['FYERS_APP_ID'] ?? '').trim();
  const secretKey = (process.env['FYERS_SECRET_KEY'] ?? '').trim();
  const rawRedirect = (process.env['FYERS_REDIRECT_URI'] ?? '').trim();
  const appUrl = (process.env['APP_URL'] ?? '').trim().replace(/\/+$/, '');
  const redirectUri = rawRedirect || (appUrl ? `${appUrl}/api/fyers/callback` : '');
  const proxyUrl = (process.env['TRUEIP_PROXY_URL'] ?? '').trim();

  return {
    appId,
    secretKey,
    redirectUri,
    proxyUrl,
    isConfigured: Boolean(appId && secretKey && redirectUri),
    isProxyConfigured: Boolean(proxyUrl),
  };
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function getPrimaryHost(req: HttpReqLike): string {
  const raw = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  return raw.split(',')[0]?.trim() ?? '';
}

function getCookieSecurityMode(req: HttpReqLike): { secure: boolean; sameSite: 'Lax' | 'None' } {
  const host = getPrimaryHost(req).toLowerCase();
  const proto = getHeader(req, 'x-forwarded-proto').split(',')[0]?.trim().toLowerCase() ?? '';
  const appUrl = (process.env['APP_URL'] ?? '').toLowerCase();
  const isLocalPlainHttp =
    (host.startsWith('localhost') || host.startsWith('127.0.0.1')) && proto !== 'https';
  if (isLocalPlainHttp) {
    return { secure: false, sameSite: 'Lax' };
  }
  // In AI Studio's cross-origin preview iframe (*.run.app), SameSite=None; Secure is required
  // so cookies persist inside the iframe. On Vercel/production custom domains, strictly use SameSite=Lax.
  const isVercel = Boolean(process.env['VERCEL']);
  const isAiStudioPreview = !isVercel && (host.includes('.run.app') || appUrl.includes('.run.app'));
  return {
    secure: true,
    sameSite: isAiStudioPreview ? 'None' : 'Lax',
  };
}

export function buildCookie(
  req: HttpReqLike,
  name: string,
  value: string,
  maxAgeSeconds: number,
  expiresDate?: Date
): string {
  const { secure, sameSite } = getCookieSecurityMode(req);
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (expiresDate) {
    parts.push(`Expires=${expiresDate.toUTCString()}`);
  }
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function appendCookie(res: HttpResLike, cookieStr: string): void {
  const existing = res.getHeader?.('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
    return;
  }
  if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
    return;
  }
  res.setHeader('Set-Cookie', [String(existing), cookieStr]);
}

export function getNext630IstExpiry(): { maxAgeSeconds: number; expiresAt: Date; labelIst: string } {
  // IST is fixed UTC+05:30 (330 minutes ahead of UTC).
  const offsetMs = 5.5 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const istNow = new Date(nowMs + offsetMs);

  const targetIst = new Date(istNow.getTime());
  targetIst.setUTCHours(6, 30, 0, 0);
  if (targetIst.getTime() <= istNow.getTime()) {
    targetIst.setUTCDate(targetIst.getUTCDate() + 1);
  }

  const expiresAt = new Date(targetIst.getTime() - offsetMs);
  const maxAgeSeconds = Math.max(60, Math.min(86400, Math.floor((expiresAt.getTime() - nowMs) / 1000)));

  const labelIst = `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(expiresAt)} IST`;

  return { maxAgeSeconds, expiresAt, labelIst };
}

export function computeFyersAppIdHash(appId: string, secretKey: string): string {
  return crypto.createHash('sha256').update(`${appId}:${secretKey}`, 'utf8').digest('hex').toLowerCase();
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAllowedMutationOrigin(req: HttpReqLike): boolean {
  const originHeader = getHeader(req, 'origin').trim();
  // Non-browser curl/server calls without an Origin header are allowed;
  // browser requests always attach Origin on cross-site POSTs.
  if (!originHeader) return true;

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }

  const allowedOrigins = new Set<string>();
  const host = getPrimaryHost(req);
  if (host) {
    allowedOrigins.add(`https://${host}`);
    allowedOrigins.add(`http://${host}`);
  }
  const appUrl = (process.env['APP_URL'] ?? '').trim();
  if (appUrl) {
    try {
      allowedOrigins.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  const redirectUri = (process.env['FYERS_REDIRECT_URI'] ?? '').trim();
  if (redirectUri) {
    try {
      allowedOrigins.add(new URL(redirectUri).origin);
    } catch {
      // ignore invalid FYERS_REDIRECT_URI
    }
  }
  return allowedOrigins.has(originUrl.origin);
}

export function maskAppId(appId: string): string {
  if (!appId) return '';
  if (appId.length <= 6) return '***';
  return `${appId.slice(0, 3)}***${appId.slice(-4)}`;
}

export function getProxyMeta(proxyUrl: string): {
  valid: boolean;
  safeHostPort: string;
  error?: string;
} {
  if (!proxyUrl) {
    return { valid: false, safeHostPort: '', error: 'TRUEIP_PROXY_URL is not configured.' };
  }
  try {
    const parsed = new URL(proxyUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        safeHostPort: '',
        error: 'TRUEIP_PROXY_URL must start with http:// or https://',
      };
    }
    if (!parsed.hostname) {
      return { valid: false, safeHostPort: '', error: 'TRUEIP_PROXY_URL is missing a host.' };
    }
    const safeHostPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    return { valid: true, safeHostPort };
  } catch {
    return {
      valid: false,
      safeHostPort: '',
      error: 'TRUEIP_PROXY_URL is malformed. Expected http://USER:PASS@HOST:PORT',
    };
  }
}

export function sanitizeProxyError(raw: unknown, proxyUrl: string): string {
  let msg = raw instanceof Error ? raw.message : String(raw ?? 'Unknown error');
  const cause = (raw as { cause?: { message?: string; code?: string; statusCode?: number } })?.cause;
  if (cause?.message && !msg.includes(cause.message)) {
    msg = `${msg} (${cause.message})`;
  }
  if (cause?.code && !msg.includes(cause.code)) {
    msg = `${msg} [${cause.code}]`;
  }
  if (proxyUrl) {
    msg = msg.split(proxyUrl).join('[TRUEIP_PROXY]');
    try {
      const parsed = new URL(proxyUrl);
      if (parsed.password) {
        msg = msg.split(parsed.password).join('***');
        msg = msg.split(decodeURIComponent(parsed.password)).join('***');
      }
      if (parsed.username) {
        msg = msg.split(parsed.username).join('***');
      }
    } catch {
      // ignore
    }
  }
  return msg;
}

function isProxyAuthError(err: unknown, status?: number): boolean {
  if (status === 407) return true;
  const text = `${err instanceof Error ? err.message : String(err ?? '')} ${
    (err as { cause?: { message?: string; statusCode?: number } })?.cause?.message ?? ''
  } ${(err as { cause?: { statusCode?: number } })?.cause?.statusCode ?? ''}`;
  return /\b407\b|proxy auth/i.test(text);
}

async function fetchViaTrueIpProxy(
  targetUrl: string,
  options: {
    method: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  },
  proxyUrl: string
): Promise<{ status: number; ok: boolean; text: string }> {
  const dispatcher = new ProxyAgent(proxyUrl);
  try {
    const response = await undiciFetch(targetUrl, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      dispatcher,
      signal: AbortSignal.timeout(options.timeoutMs ?? 12000),
    });
    const text = await response.text();
    return {
      status: response.status,
      ok: response.ok,
      text,
    };
  } finally {
    await dispatcher.close().catch(() => undefined);
  }
}

function sendRedirect(res: HttpResLike, location: string): void {
  res.setHeader('Cache-Control', 'no-store');
  if (typeof res.redirect === 'function') {
    res.redirect(302, location);
    return;
  }
  res.setHeader('Location', location);
  if (typeof res.writeHead === 'function') {
    res.writeHead(302, { Location: location });
    res.end?.();
    return;
  }
  const s = res.status(302);
  if (typeof s.end === 'function') s.end();
  else s.json({ redirect: location });
}

function sendHtml(res: HttpResLike, statusCode: number, html: string): void {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  const s = res.status(statusCode);
  if (typeof s.send === 'function') {
    s.send(html);
    return;
  }
  if (typeof s.end === 'function') {
    s.end(html);
    return;
  }
  s.json({ html });
}

function renderPopupHtml(success: boolean, message?: string): string {
  const payload = success
    ? { type: 'FYERS_OAUTH_RESULT', success: true }
    : { type: 'FYERS_OAUTH_RESULT', success: false, error: message || 'Fyers login failed.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeText = success
    ? 'Fyers connected. Closing window...'
    : 'Fyers authentication failed. You may close this window.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Fyers OAuth</title></head>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = msg.success
            ? '/?fyers=connected'
            : '/?fyers=error&fyers_msg=' + encodeURIComponent(msg.error || 'Authentication failed');
        }
      })();
    </script>
    <p>${safeText}</p>
  </body>
</html>`;
}

function sendJson(res: HttpResLike, statusCode: number, body: unknown): void {
  res.setHeader('Cache-Control', 'no-store');
  res.status(statusCode).json(body);
}

function readJsonBody(req: HttpReqLike): Record<string, unknown> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  if (typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  return {};
}

export async function handleFyersLogin(req: HttpReqLike, res: HttpResLike): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET.' });
    return;
  }

  const cfg = getFyersEnvConfig();
  if (!cfg.isConfigured) {
    const missing: string[] = [];
    if (!cfg.appId) missing.push('FYERS_APP_ID');
    if (!cfg.secretKey) missing.push('FYERS_SECRET_KEY');
    if (!cfg.redirectUri) missing.push('FYERS_REDIRECT_URI');
    const mode = getQueryParam(req, 'mode');
    const msg = `Missing Fyers environment variable(s): ${missing.join(', ')}.`;
    if (mode === 'json' || mode === 'popup') {
      sendJson(res, 500, { ok: false, error: msg });
      return;
    }
    sendRedirect(res, `/?fyers=error&fyers_msg=${encodeURIComponent(msg)}`);
    return;
  }

  const state = crypto.randomBytes(32).toString('hex');
  const isPopup = getQueryParam(req, 'mode') === 'popup';
  appendCookie(res, buildCookie(req, FYERS_STATE_COOKIE, state, 600));
  if (isPopup) {
    appendCookie(res, buildCookie(req, FYERS_POPUP_COOKIE, '1', 600));
  } else {
    appendCookie(res, buildCookie(req, FYERS_POPUP_COOKIE, '', 0, new Date(0)));
  }

  const params = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    state,
  });
  const authUrl = `${FYERS_AUTH_URL}?${params.toString()}`;

  if (getQueryParam(req, 'mode') === 'json' || isPopup) {
    sendJson(res, 200, { ok: true, url: authUrl });
    return;
  }

  sendRedirect(res, authUrl);
}

export async function handleFyersCallback(req: HttpReqLike, res: HttpResLike): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET.' });
    return;
  }

  const cookies = parseCookies(getHeader(req, 'cookie'));
  const expectedState = cookies[FYERS_STATE_COOKIE] ?? '';
  const isPopup = cookies[FYERS_POPUP_COOKIE] === '1';

  // Always clear single-use CSRF & popup cookies immediately
  appendCookie(res, buildCookie(req, FYERS_STATE_COOKIE, '', 0, new Date(0)));
  appendCookie(res, buildCookie(req, FYERS_POPUP_COOKIE, '', 0, new Date(0)));

  const finishError = (msg: string, statusCode = 400) => {
    if (isPopup) {
      sendHtml(res, statusCode, renderPopupHtml(false, msg));
      return;
    }
    sendRedirect(res, `/?fyers=error&fyers_msg=${encodeURIComponent(msg.slice(0, 220))}`);
  };

  const incomingState = getQueryParam(req, 'state');
  const fyersStatus = getQueryParam(req, 's');
  const fyersMessage = getQueryParam(req, 'message');
  const authCode = getQueryParam(req, 'auth_code') || getQueryParam(req, 'code');

  if (fyersStatus === 'error') {
    finishError(fyersMessage || 'Fyers authorization was cancelled or rejected.');
    return;
  }

  if (!expectedState || !incomingState || !timingSafeEqualStr(expectedState, incomingState)) {
    finishError('Invalid or expired OAuth state. Please click Login with Fyers again.');
    return;
  }

  if (!authCode) {
    finishError('Missing auth_code in Fyers callback.');
    return;
  }

  const cfg = getFyersEnvConfig();
  if (!cfg.appId || !cfg.secretKey) {
    finishError('Server is missing FYERS_APP_ID or FYERS_SECRET_KEY.', 500);
    return;
  }

  const appIdHash = computeFyersAppIdHash(cfg.appId, cfg.secretKey);

  try {
    // OAuth token exchange runs directly (NOT through the static trading proxy)
    const tokenRes = await fetch(FYERS_VALIDATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        appIdHash,
        code: authCode,
      }),
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await tokenRes.text();
    let parsed: { s?: string; code?: number; message?: string; access_token?: string } = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      finishError(`Fyers token endpoint returned non-JSON response (HTTP ${tokenRes.status}).`, 500);
      return;
    }

    if (!tokenRes.ok || parsed.s !== 'ok' || !parsed.access_token) {
      finishError(parsed.message || `Fyers token exchange failed (HTTP ${tokenRes.status}).`, 400);
      return;
    }

    const { maxAgeSeconds, expiresAt } = getNext630IstExpiry();
    appendCookie(res, buildCookie(req, FYERS_TOKEN_COOKIE, parsed.access_token, maxAgeSeconds, expiresAt));

    if (isPopup) {
      sendHtml(res, 200, renderPopupHtml(true));
      return;
    }
    sendRedirect(res, '/?fyers=connected');
  } catch (err) {
    const msg = sanitizeProxyError(err, cfg.proxyUrl);
    finishError(`Failed to validate Fyers auth code: ${msg}`, 500);
  }
}

export async function handleFyersStatus(req: HttpReqLike, res: HttpResLike): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET.' });
    return;
  }
  const cfg = getFyersEnvConfig();
  const cookies = parseCookies(getHeader(req, 'cookie'));
  const hasToken = Boolean(cookies[FYERS_TOKEN_COOKIE]);
  const proxyMeta = getProxyMeta(cfg.proxyUrl);
  const { labelIst } = getNext630IstExpiry();

  sendJson(res, 200, {
    ok: true,
    connected: hasToken,
    configured: cfg.isConfigured,
    proxyConfigured: proxyMeta.valid,
    proxyHost: proxyMeta.valid ? proxyMeta.safeHostPort : null,
    appIdMasked: maskAppId(cfg.appId),
    redirectUriConfigured: Boolean(cfg.redirectUri),
    redirectUri: cfg.redirectUri || null,
    expiresAtIst: hasToken ? labelIst : null,
    missingEnv: [
      !cfg.appId ? 'FYERS_APP_ID' : null,
      !cfg.secretKey ? 'FYERS_SECRET_KEY' : null,
      !cfg.redirectUri ? 'FYERS_REDIRECT_URI' : null,
      !proxyMeta.valid ? 'TRUEIP_PROXY_URL' : null,
    ].filter(Boolean),
  });
}

export async function handleFyersLogout(req: HttpReqLike, res: HttpResLike): Promise<void> {
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }
  if (!isAllowedMutationOrigin(req)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden origin.' });
    return;
  }
  appendCookie(res, buildCookie(req, FYERS_TOKEN_COOKIE, '', 0, new Date(0)));
  sendJson(res, 200, { ok: true, connected: false });
}

export async function handleFyersCheckIp(req: HttpReqLike, res: HttpResLike): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use GET.' });
    return;
  }

  const cfg = getFyersEnvConfig();
  const proxyMeta = getProxyMeta(cfg.proxyUrl);
  if (!proxyMeta.valid) {
    sendJson(res, 500, {
      ok: false,
      error: proxyMeta.error || 'TRUEIP_PROXY_URL is not properly configured.',
    });
    return;
  }

  try {
    const response = await fetchViaTrueIpProxy(
      IFCONFIG_IP_URL,
      {
        method: 'GET',
        headers: {
          Accept: 'text/plain',
          'User-Agent': 'curl/8.5.0',
        },
        timeoutMs: 12000,
      },
      cfg.proxyUrl
    );

    if (response.status === 407) {
      sendJson(res, 407, {
        ok: false,
        code: 'PROXY_AUTH_REQUIRED',
        error: '407 Proxy Authentication Required. Check username and password in TRUEIP_PROXY_URL.',
      });
      return;
    }

    if (!response.ok) {
      sendJson(res, 502, {
        ok: false,
        error: `IP check failed via TrueIP proxy (HTTP ${response.status}).`,
      });
      return;
    }

    const ip = response.text.trim();
    if (!ip || ip.length > 64) {
      sendJson(res, 502, {
        ok: false,
        error: 'Unexpected IP response received from ifconfig.co through proxy.',
      });
      return;
    }

    const checkedAtIst = `${new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date())} IST`;

    sendJson(res, 200, {
      ok: true,
      ip,
      proxyHost: proxyMeta.safeHostPort,
      checkedAtIst,
    });
  } catch (err) {
    if (isProxyAuthError(err)) {
      sendJson(res, 407, {
        ok: false,
        code: 'PROXY_AUTH_REQUIRED',
        error: '407 Proxy Authentication Required. Check username and password in TRUEIP_PROXY_URL.',
      });
      return;
    }
    const detail = sanitizeProxyError(err, cfg.proxyUrl);
    sendJson(res, 502, {
      ok: false,
      error: `Failed to reach ifconfig.co through TrueIP proxy (${proxyMeta.safeHostPort}): ${detail}`,
    });
  }
}

const VALID_PRODUCT_TYPES = new Set(['INTRADAY', 'MARGIN', 'CNC', 'CO', 'BO']);
const VALID_VALIDITY = new Set(['DAY', 'IOC']);
const SYMBOL_REGEX = /^(NSE|BSE|NFO|MCX|CDS):[A-Z0-9._-]+$/;

export async function handleFyersOrder(req: HttpReqLike, res: HttpResLike): Promise<void> {
  if (req.method && req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  if (!isAllowedMutationOrigin(req)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden origin.' });
    return;
  }

  const cookies = parseCookies(getHeader(req, 'cookie'));
  const accessToken = (cookies[FYERS_TOKEN_COOKIE] ?? '').trim();
  if (!accessToken) {
    sendJson(res, 401, {
      ok: false,
      code: 'FYERS_NOT_AUTHENTICATED',
      error: 'Fyers session missing or expired (daily expiry 6:30 AM IST). Click Login with Fyers first.',
    });
    return;
  }

  const cfg = getFyersEnvConfig();
  if (!cfg.appId) {
    sendJson(res, 500, { ok: false, error: 'FYERS_APP_ID is not configured on the server.' });
    return;
  }

  const proxyMeta = getProxyMeta(cfg.proxyUrl);
  if (!proxyMeta.valid) {
    sendJson(res, 500, {
      ok: false,
      error: proxyMeta.error || 'TRUEIP_PROXY_URL is not configured on the server.',
    });
    return;
  }

  const body = readJsonBody(req);
  const symbol = typeof body.symbol === 'string' ? body.symbol.trim().toUpperCase() : '';
  const qty = Number(body.qty);
  const type = Number(body.type ?? 2); // default 2 = Market
  const side = Number(body.side);
  const productType =
    typeof body.productType === 'string' ? body.productType.trim().toUpperCase() : 'INTRADAY';
  const limitPrice = Number(body.limitPrice ?? 0);
  const stopPrice = Number(body.stopPrice ?? 0);
  const validity =
    typeof body.validity === 'string' ? body.validity.trim().toUpperCase() : 'DAY';
  const disclosedQty = Number(body.disclosedQty ?? 0);
  const offlineOrder = Boolean(body.offlineOrder ?? false);
  const stopLoss = Number(body.stopLoss ?? 0);
  const takeProfit = Number(body.takeProfit ?? 0);
  const rawTag = typeof body.orderTag === 'string' ? body.orderTag.trim() : '';
  const orderTag = rawTag ? rawTag.replace(/[^a-zA-Z0-9]/g, '').slice(0, 20) : undefined;

  if (!SYMBOL_REGEX.test(symbol)) {
    sendJson(res, 400, {
      ok: false,
      error: 'Invalid symbol format. Expected e.g. NSE:NIFTY26DEC25400PE',
    });
    return;
  }
  if (!Number.isInteger(qty) || qty <= 0) {
    sendJson(res, 400, { ok: false, error: 'qty must be a positive integer.' });
    return;
  }
  if (![1, 2, 3, 4].includes(type)) {
    sendJson(res, 400, {
      ok: false,
      error: 'type must be 1 (Limit), 2 (Market), 3 (Stop/SL-M), or 4 (Stop-Limit/SL-L).',
    });
    return;
  }
  if (side !== 1 && side !== -1) {
    sendJson(res, 400, { ok: false, error: 'side must be 1 (BUY) or -1 (SELL).' });
    return;
  }
  if (!VALID_PRODUCT_TYPES.has(productType)) {
    sendJson(res, 400, {
      ok: false,
      error: 'productType must be INTRADAY, MARGIN, CNC, CO, or BO.',
    });
    return;
  }
  if (!VALID_VALIDITY.has(validity)) {
    sendJson(res, 400, { ok: false, error: 'validity must be DAY or IOC.' });
    return;
  }
  if (!Number.isFinite(limitPrice) || limitPrice < 0 || !Number.isFinite(stopPrice) || stopPrice < 0) {
    sendJson(res, 400, { ok: false, error: 'limitPrice and stopPrice must be non-negative numbers.' });
    return;
  }
  if ((type === 1 || type === 4) && limitPrice <= 0) {
    sendJson(res, 400, { ok: false, error: 'limitPrice must be > 0 for Limit / Stop-Limit orders.' });
    return;
  }
  if ((type === 3 || type === 4) && stopPrice <= 0) {
    sendJson(res, 400, { ok: false, error: 'stopPrice must be > 0 for Stop / Stop-Limit orders.' });
    return;
  }
  if (!Number.isInteger(disclosedQty) || disclosedQty < 0) {
    sendJson(res, 400, { ok: false, error: 'disclosedQty must be a non-negative integer.' });
    return;
  }
  if (!Number.isFinite(stopLoss) || stopLoss < 0 || !Number.isFinite(takeProfit) || takeProfit < 0) {
    sendJson(res, 400, { ok: false, error: 'stopLoss and takeProfit must be non-negative numbers.' });
    return;
  }

  const fyersPayload: Record<string, unknown> = {
    symbol,
    qty,
    type,
    side,
    productType,
    limitPrice,
    stopPrice,
    validity,
    disclosedQty,
    offlineOrder,
    stopLoss,
    takeProfit,
  };
  if (orderTag) {
    fyersPayload.orderTag = orderTag;
  }

  try {
    const response = await fetchViaTrueIpProxy(
      FYERS_ORDER_URL,
      {
        method: 'POST',
        headers: {
          Authorization: `${cfg.appId}:${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(fyersPayload),
        timeoutMs: 15000,
      },
      cfg.proxyUrl
    );

    if (response.status === 407) {
      sendJson(res, 407, {
        ok: false,
        code: 'PROXY_AUTH_REQUIRED',
        error: '407 Proxy Authentication Required. Check username and password in TRUEIP_PROXY_URL.',
      });
      return;
    }

    let parsed: { s?: string; code?: number; message?: string; id?: string } = {};
    try {
      parsed = JSON.parse(response.text);
    } catch {
      sendJson(res, response.status >= 400 ? response.status : 502, {
        ok: false,
        error: `Fyers order API returned non-JSON response (HTTP ${response.status}).`,
      });
      return;
    }

    // Never auto-reauthenticate; surface expired/invalid token clearly so user logs in again
    if (
      response.status === 401 ||
      parsed.code === -8 ||
      parsed.code === -15 ||
      parsed.code === -16 ||
      parsed.code === -17
    ) {
      sendJson(res, 401, {
        ok: false,
        code: 'FYERS_TOKEN_INVALID',
        fyersCode: parsed.code,
        error: parsed.message || 'Fyers access token expired or invalid. Please click Login with Fyers again.',
      });
      return;
    }

    if (!response.ok || parsed.s === 'error') {
      sendJson(res, response.status >= 400 ? response.status : 400, {
        ok: false,
        code: 'FYERS_ORDER_REJECTED',
        fyersCode: parsed.code,
        orderId: parsed.id ?? null,
        error: parsed.message || `Fyers rejected the order (HTTP ${response.status}).`,
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      orderId: parsed.id ?? null,
      fyersCode: parsed.code ?? 1101,
      message: parsed.message || 'Order submitted successfully via TrueIP static proxy.',
      proxyHost: proxyMeta.safeHostPort,
    });
  } catch (err) {
    if (isProxyAuthError(err)) {
      sendJson(res, 407, {
        ok: false,
        code: 'PROXY_AUTH_REQUIRED',
        error: '407 Proxy Authentication Required. Check username and password in TRUEIP_PROXY_URL.',
      });
      return;
    }
    const detail = sanitizeProxyError(err, cfg.proxyUrl);
    sendJson(res, 502, {
      ok: false,
      error: `Order request failed via TrueIP proxy (${proxyMeta.safeHostPort}): ${detail}`,
    });
  }
}
