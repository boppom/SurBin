import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { PythonFileItem } from '../types/screener';

interface CodeViewerProps {
  files: PythonFileItem[];
}

export const CodeViewer: React.FC<CodeViewerProps> = ({ files }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const activeFile = files[activeIndex] ?? files[0];

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSingle = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* File Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3 sm:px-4 py-3 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {files.map((file, idx) => (
            <button
              key={file.filename}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                idx === activeIndex
                  ? 'bg-slate-900 text-white font-medium'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
              }`}
            >
              {file.filename}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy File'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSingle}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
        </div>
      </div>

      {/* File Context Bar */}
      <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-slate-100 bg-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileCode2 className="w-4 h-4 text-slate-500 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 truncate">{activeFile.title}</p>
            <p className="text-xs text-slate-500 truncate">{activeFile.description}</p>
          </div>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
          {activeFile.content.split('\n').length} lines
        </span>
      </div>

      {/* Code Area */}
      <div className="bg-slate-950 text-slate-100 p-3 sm:p-5 overflow-x-auto max-h-[600px] overflow-y-auto">
        <pre className="text-xs leading-relaxed font-mono">
          <code>{activeFile.content}</code>
        </pre>
      </div>
    </div>
  );
};
