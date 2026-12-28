import React, { useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Link2,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

export interface FyersSessionStatus {
  loading: boolean;
  connected: boolean;
  configured: boolean;
  proxyConfigured: boolean;
  proxyHost: string | null;
  appIdMasked: string;
  redirectUriConfigured: boolean;
  redirectUri?: string | null;
  expiresAtIst: string | null;
  missingEnv: string[];
  notice?: { type: 'success' | 'error'; text: string } | null;
}

export interface FyersOrderDraft {
  symbol: string;
  displayName: string;
  qty: number;
  side: 1 | -1;
  estPrice: number;
  scannerTag?: string;
}

interface FyersConnectionCardProps {
  status: FyersSessionStatus;
  onRefreshStatus: () => void;
  onLogout: () => Promise<void>;
  orderDraft?: FyersOrderDraft;
  orderBlockedReason?: string;
  compact?: boolean;
}

function isInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export const FyersConnectionCard: React.FC<FyersConnectionCardProps> = ({
  status,
  onRefreshStatus,
  onLogout,
  orderDraft,
  orderBlockedReason,
  compact = false,
}) => {
  const [testingIp, setTestingIp] = useState(false);
  const [ipResult, setIpResult] = useState<{
    ok: boolean;
    ip?: string;
    proxyHost?: string;
    checkedAtIst?: string;
    error?: string;
  } | null>(null);
  const [loggingInPopup, setLoggingInPopup] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const [showOrderConfirm, setShowOrderConfirm] = useState(false);
  const [orderType, setOrderType] = useState<2 | 1>(2); // 2 = Market, 1 = Limit
  const [limitPriceInput, setLimitPriceInput] = useState<string>('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderResult, setOrderResult] = useState<{
    ok: boolean;
    orderId?: string | null;
    message?: string;
    error?: string;
  } | null>(null);

  const handleLoginClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    setLoginError(null);
    // On Vercel / top-level browser tab, follow the native href="/api/fyers/login" redirect directly.
    if (!isInIframe()) return;

    // Inside the AI Studio preview iframe, providers block framing, so open provider URL in a popup.
    e.preventDefault();
    setLoggingInPopup(true);
    try {
      const res = await fetch('/api/fyers/login?mode=popup', { credentials: 'include' });
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !data.ok || !data.url) {
        setLoginError(data.error || 'Unable to start Fyers login.');
        setLoggingInPopup(false);
        return;
      }
      const popup = window.open(data.url, 'fyers_oauth_popup', 'width=560,height=720');
      if (!popup) {
        setLoginError('Popup blocked. Please allow popups for this site and try again.');
        setLoggingInPopup(false);
        return;
      }
      const timer = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(timer);
          setLoggingInPopup(false);
          onRefreshStatus();
        }
      }, 600);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Network error starting Fyers login.');
      setLoggingInPopup(false);
    }
  };

  const handleTestIp = async () => {
    setTestingIp(true);
    setIpResult(null);
    try {
      const res = await fetch('/api/fyers/check-ip', { credentials: 'include' });
      const data = (await res.json()) as {
        ok?: boolean;
        ip?: string;
        proxyHost?: string;
        checkedAtIst?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setIpResult({
          ok: false,
          error: data.error || `Static IP test failed (HTTP ${res.status}).`,
        });
      } else {
        setIpResult({
          ok: true,
          ip: data.ip,
          proxyHost: data.proxyHost,
          checkedAtIst: data.checkedAtIst,
        });
      }
    } catch (err) {
      setIpResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach /api/fyers/check-ip.',
      });
    } finally {
      setTestingIp(false);
    }
  };

  const handleDisconnect = async () => {
    setLoggingOut(true);
    setOrderResult(null);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleConfirmPlaceOrder = async () => {
    if (!orderDraft || orderBlockedReason) return;
    setPlacingOrder(true);
    setOrderResult(null);
    try {
      const parsedLimit = orderType === 1 ? Number(limitPriceInput || orderDraft.estPrice) : 0;
      const res = await fetch('/api/fyers/order', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: orderDraft.symbol,
          qty: orderDraft.qty,
          type: orderType,
          side: orderDraft.side,
          productType: 'INTRADAY',
          limitPrice: orderType === 1 ? parsedLimit : 0,
          stopPrice: 0,
          validity: 'DAY',
          disclosedQty: 0,
          offlineOrder: false,
          stopLoss: 0,
          takeProfit: 0,
          orderTag: orderDraft.scannerTag ?? 'RSIWMA1H',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        orderId?: string | null;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setOrderResult({
          ok: false,
          error: data.error || `Order failed (HTTP ${res.status}).`,
        });
        if (res.status === 401) {
          onRefreshStatus();
        }
      } else {
        setOrderResult({
          ok: true,
          orderId: data.orderId,
          message: data.message || 'Order sent via TrueIP static proxy.',
        });
        setShowOrderConfirm(false);
      }
    } catch (err) {
      setOrderResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Network error sending Fyers order.',
      });
    } finally {
      setPlacingOrder(false);
    }
  };

  return (
    <section
      className={`bg-white border border-slate-200 rounded-xl ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      } space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0" />
          <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
            Fyers API v3 · TrueIP Static Proxy
          </h3>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border whitespace-nowrap ${
              status.connected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {status.connected ? (
              <>
                <CheckCircle2 className="w-3 h-3" />
                <span>Connected</span>
              </>
            ) : (
              <>
                <XCircle className="w-3 h-3" />
                <span>Disconnected</span>
              </>
            )}
          </span>
          {status.connected && status.expiresAtIst && (
            <span className="text-[11px] font-mono text-slate-500">
              Expires {status.expiresAtIst}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/fyers/login"
            onClick={handleLoginClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>
              {loggingInPopup
                ? 'Opening Fyers...'
                : status.connected
                  ? 'Re-login with Fyers'
                  : 'Login with Fyers'}
            </span>
          </a>

          <button
            type="button"
            onClick={handleTestIp}
            disabled={testingIp}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {testingIp ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Globe className="w-3.5 h-3.5" />
            )}
            <span>{testingIp ? 'Checking IP...' : 'Test Static IP'}</span>
          </button>

          {orderDraft && (
            <button
              type="button"
              onClick={() => {
                if (orderBlockedReason) return;
                setOrderResult(null);
                setLimitPriceInput(orderDraft.estPrice.toFixed(2));
                setShowOrderConfirm((prev) => !prev);
              }}
              disabled={!status.connected || Boolean(orderBlockedReason)}
              title={
                !status.connected
                  ? 'Login with Fyers first to enable live order execution'
                  : orderBlockedReason
                    ? orderBlockedReason
                    : 'Review & manually confirm a Fyers v3 order via TrueIP static proxy'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{orderBlockedReason ? 'Awaiting Alert' : 'Place Fyers Order'}</span>
            </button>
          )}

          {status.connected && (
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={loggingOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 border border-slate-200 hover:border-red-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              title="Clear Fyers session cookie"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </div>
      </div>

      {/* Meta & Missing Env Notice */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-500">
        <span>
          App ID: <strong className="text-slate-700">{status.appIdMasked || 'Not set'}</strong>
        </span>
        <span>
          Proxy:{' '}
          <strong className={status.proxyConfigured ? 'text-emerald-700' : 'text-amber-700'}>
            {status.proxyHost || 'Not configured'}
          </strong>
        </span>
        {status.redirectUri && (
          <span className="break-all">
            Redirect: <strong className="text-slate-700">{status.redirectUri}</strong>
          </span>
        )}
        <span>Execution: Alert-gated · Manual confirm (no auto-trading)</span>
        <span>Routing: Orders &amp; IP check only</span>
      </div>

      {orderDraft && orderBlockedReason && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          {orderBlockedReason}
        </div>
      )}

      {status.missingEnv.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Set server env var{status.missingEnv.length > 1 ? 's' : ''} in Vercel / Secrets:{' '}
          <span className="font-mono font-semibold">{status.missingEnv.join(', ')}</span>
        </div>
      )}

      {(status.notice || loginError) && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-medium ${
            loginError || status.notice?.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {loginError || status.notice?.text}
        </div>
      )}

      {ipResult && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-mono ${
            ipResult.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {ipResult.ok ? (
            <span>
              Exit IP: <strong className="text-sm">{ipResult.ip}</strong>
              {ipResult.proxyHost ? ` · via ${ipResult.proxyHost}` : ''}
              {ipResult.checkedAtIst ? ` · ${ipResult.checkedAtIst}` : ''}
            </span>
          ) : (
            <span>{ipResult.error}</span>
          )}
        </div>
      )}

      {/* Manual Order Confirmation Panel for RSI(4)/WMA(21) 1h Scanner */}
      {showOrderConfirm && orderDraft && !orderBlockedReason && (
        <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">
              Confirm Live Fyers Order (Routed via TrueIP Proxy)
            </p>
            <span className="font-mono text-slate-600">
              {orderDraft.side === 1 ? 'BUY' : 'SELL'} · {orderDraft.qty} Qty · INTRADAY · DAY
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-slate-800">
            <span className="font-semibold text-blue-700">{orderDraft.symbol}</span>
            <span className="text-slate-500">({orderDraft.displayName})</span>
            <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-md">
              <button
                type="button"
                onClick={() => setOrderType(2)}
                className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  orderType === 2 ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                Market
              </button>
              <button
                type="button"
                onClick={() => setOrderType(1)}
                className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  orderType === 1 ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                Limit
              </button>
            </div>
            {orderType === 1 && (
              <input
                type="number"
                step="0.05"
                min="0.05"
                value={limitPriceInput}
                onChange={(e) => setLimitPriceInput(e.target.value)}
                className="w-24 px-2 py-1 bg-white border border-slate-300 rounded font-mono text-xs"
                aria-label="Limit price"
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmPlaceOrder}
              disabled={placingOrder}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{placingOrder ? 'Submitting...' : 'Confirm & Send Order'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowOrderConfirm(false)}
              disabled={placingOrder}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {orderResult && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs font-mono ${
            orderResult.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {orderResult.ok ? (
            <span>
              Order Placed{orderResult.orderId ? ` · ID: ${orderResult.orderId}` : ''} —{' '}
              {orderResult.message}
            </span>
          ) : (
            <span>{orderResult.error}</span>
          )}
        </div>
      )}
    </section>
  );
};
