import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyStrikeButtonProps {
  copyText: string;
  label?: string;
  size?: 'xs' | 'sm';
  variant?: 'dark' | 'subtle';
}

export const CopyStrikeButton: React.FC<CopyStrikeButtonProps> = ({
  copyText,
  label,
  size = 'xs',
  variant = 'subtle',
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const baseClass =
    variant === 'dark'
      ? 'bg-slate-900 text-white hover:bg-slate-800 border-slate-900'
      : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-300';

  const padClass =
    size === 'sm' ? 'px-2.5 py-1 text-xs gap-1.5' : 'px-1.5 py-0.5 text-[11px] gap-1';

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy "${copyText}" for broker search`}
      className={`inline-flex items-center font-mono font-semibold border rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${baseClass} ${padClass}`}
    >
      {copied ? (
        <Check className={`w-3 h-3 ${variant === 'dark' ? 'text-emerald-400' : 'text-emerald-600'}`} />
      ) : (
        <Copy className="w-3 h-3" />
      )}
      <span>{copied ? 'Copied!' : label ?? 'Copy'}</span>
    </button>
  );
};
