import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { COPY, Lang } from './lib/i18n';
import {
  auditWorkerSafety,
  generateHexSecret,
  generateRandomKey,
  obfuscateWorkerCode,
  xorBase64Decode,
  xorBase64Encode,
} from './lib/obfuscator';
import { DEFAULT_WORKER_CONFIG, generateMagnusWorkerCode, WorkerConfig } from './lib/workerGenerator';
import { generateNodeBridgeScript, generatePythonBridgeScript } from './lib/bridgeScripts';
import { QrCodeBox } from './components/QrCodeBox';

type BridgeTab = 'node' | 'python' | 'ws';
type CodeMode = 'obfuscated' | 'clean';

export default function App() {
  const [lang, setLang] = useState<Lang>('fa');
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [config, setConfig] = useState<WorkerConfig>(() => ({
    ...DEFAULT_WORKER_CONFIG,
    proxySecret: generateHexSecret(16),
  }));
  const [workerHost, setWorkerHost] = useState<string>('magnus-proxy.username.workers.dev');

  // Obfuscator controls
  const [codeMode, setCodeMode] = useState<CodeMode>('obfuscated');
  const [xorKey, setXorKey] = useState<string>('MagnusXOR#2026');
  const [renameIdentifiers, setRenameIdentifiers] = useState<boolean>(true);
  const [stripComments, setStripComments] = useState<boolean>(true);

  // Interactive XOR tester
  const [labInput, setLabInput] = useState<string>('wss://venus.web.telegram.org/apiws');

  // Bridge & Copy states
  const [bridgeTab, setBridgeTab] = useState<BridgeTab>('node');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const t = COPY[lang];

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'fa' ? 'rtl' : 'ltr';
    if (darkMode) {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [lang, darkMode]);

  const cleanWorkerCode = useMemo(() => generateMagnusWorkerCode(config), [config]);

  const obfuscationResult = useMemo(
    () =>
      obfuscateWorkerCode(cleanWorkerCode, xorKey, {
        renameIdentifiers,
        stripComments,
      }),
    [cleanWorkerCode, xorKey, renameIdentifiers, stripComments]
  );

  const activeWorkerCode = codeMode === 'obfuscated' ? obfuscationResult.code : cleanWorkerCode;

  const safetyAudit = useMemo(() => auditWorkerSafety(activeWorkerCode), [activeWorkerCode]);
  const allChecksPassed = safetyAudit.every((item) => item.passed);

  const labEncoded = useMemo(() => xorBase64Encode(labInput || '', xorKey), [labInput, xorKey]);
  const labDecoded = useMemo(() => {
    try {
      return xorBase64Decode(labEncoded, xorKey);
    } catch {
      return '';
    }
  }, [labEncoded, xorKey]);

  const sanitizedHost = (workerHost || 'magnus-proxy.username.workers.dev')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');

  const nodeBridgeCode = useMemo(
    () =>
      generateNodeBridgeScript({
        workerHost: sanitizedHost,
        localPort: config.localBridgePort,
        proxySecret: config.proxySecret,
        supportUrl: config.supportHandle,
      }),
    [sanitizedHost, config.localBridgePort, config.proxySecret, config.supportHandle]
  );

  const pythonBridgeCode = useMemo(
    () =>
      generatePythonBridgeScript({
        workerHost: sanitizedHost,
        localPort: config.localBridgePort,
        proxySecret: config.proxySecret,
        supportUrl: config.supportHandle,
      }),
    [sanitizedHost, config.localBridgePort, config.proxySecret, config.supportHandle]
  );

  const socksLink = `tg://socks?server=127.0.0.1&port=${Number(config.localBridgePort) || 1080}`;

  const mtprotoLink = useMemo(() => {
    const origin = config.customOriginHost.trim();
    if (!origin) return '';
    const sniHex = Array.from(new TextEncoder().encode(config.fakeTlsDomain || 'cloudflare.com'))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const clean32 = config.proxySecret.replace(/[^a-fA-F0-9]/g, '').padEnd(32, 'a').slice(0, 32);
    return `tg://proxy?server=${encodeURIComponent(origin)}&port=${Number(config.customOriginPort) || 443}&secret=ee${clean32}${sniHex}`;
  }, [config.customOriginHost, config.customOriginPort, config.fakeTlsDomain, config.proxySecret]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    }
  };

  const handleDownloadFile = (filename: string, content: string, mime = 'text/javascript;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Top Bar Contract: Zone 1 (Single-line Brand) — Zone 2 (4 nav links) — Zone 3 (1 primary CTA) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 h-16">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#builder"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.builder}
            </a>
            <a
              href="#obfuscator"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.obfuscator}
            </a>
            <a
              href="#bridge"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.bridge}
            </a>
            <a
              href="#guide"
              className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.guide}
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => handleDownloadFile('magnus-worker.js', activeWorkerCode)}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
            >
              <Download className="w-4 h-4" />
              <span>{t.ctaDownload}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl px-4 sm:px-6 py-8 sm:py-12 space-y-12">
        {/* Hero & Workspace Controls */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.heroKicker}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href="https://t.me/KhodePICKO"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {t.supportLabel}: t.me/KhodePICKO
                </span>
              </a>

              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>

              <button
                type="button"
                onClick={() => setLang((prev) => (prev === 'fa' ? 'en' : 'fa'))}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.switchLang}
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{darkMode ? t.themeLight : t.themeDark}</span>
              </button>
            </div>
          </div>

          <div className="max-w-4xl space-y-4">
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight [text-wrap:balance]">
              {t.heroTitle}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
              {t.heroSubtitle}
            </p>
          </div>
        </section>

        {/* Root-Cause Breakdown */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {t.rootCauseTitle}
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {t.causes.map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4"
              >
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <div className="space-y-3 text-sm leading-relaxed">
                  <p className="text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-rose-600 dark:text-rose-400">
                      {lang === 'fa' ? 'علت خطا: ' : 'Cause: '}
                    </span>
                    {item.problem}
                  </p>
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                    <p className="text-slate-700 dark:text-slate-200">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {lang === 'fa' ? 'رفع مشکل در ماگنوس: ' : 'Magnus Fix: '}
                      </span>
                      {item.fix}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Worker Builder & XOR/Base64 Obfuscator Workbench */}
        <section id="builder" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Configuration & Safety Panel */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {t.configTitle}
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    {t.fields.workerHost}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={workerHost}
                    onChange={(e) => setWorkerHost(e.target.value)}
                    placeholder={t.fields.workerHostPlaceholder}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t.fields.proxySecret}
                    </label>
                    <button
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, proxySecret: generateHexSecret(16) }))}
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{t.fields.regenSecret}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={config.proxySecret}
                    onChange={(e) => setConfig((c) => ({ ...c, proxySecret: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      {t.fields.localBridgePort}
                    </label>
                    <input
                      type="number"
                      dir="ltr"
                      min={1024}
                      max={65535}
                      value={config.localBridgePort}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, localBridgePort: Number(e.target.value) || 1080 }))
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      {t.fields.fakeTlsDomain}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={config.fakeTlsDomain}
                      onChange={(e) => setConfig((c) => ({ ...c, fakeTlsDomain: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      {t.fields.customOriginHost}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={config.customOriginHost}
                      onChange={(e) => setConfig((c) => ({ ...c, customOriginHost: e.target.value }))}
                      placeholder={t.fields.customOriginHostPlaceholder}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      {t.fields.customOriginPort}
                    </label>
                    <input
                      type="number"
                      dir="ltr"
                      value={config.customOriginPort}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, customOriginPort: Number(e.target.value) || 443 }))
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.enableDirectTcp}
                      onChange={(e) => setConfig((c) => ({ ...c, enableDirectTcp: e.target.checked }))}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span>{t.fields.enableDirectTcp}</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.enablePortalPage}
                      onChange={(e) => setConfig((c) => ({ ...c, enablePortalPage: e.target.checked }))}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span>{t.fields.enablePortalPage}</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Automated Error 1101 & Loop Audit */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t.auditTitle}
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    allChecksPassed
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {allChecksPassed ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                  <span>
                    {allChecksPassed
                      ? lang === 'fa'
                        ? 'تاییدشده'
                        : 'All Passed'
                      : lang === 'fa'
                        ? 'نیاز به بررسی'
                        : 'Check Warning'}
                  </span>
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {safetyAudit.map((rule) => (
                  <div key={rule.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-sm font-medium">
                      <span className="text-slate-800 dark:text-slate-100">
                        {lang === 'fa' ? rule.labelFa : rule.labelEn}
                      </span>
                      <span
                        className={`text-xs font-mono shrink-0 ${
                          rule.passed
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {rule.passed ? 'PASS' : 'WARN'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'fa' ? rule.detailFa : rule.detailEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Obfuscator Output & Code Viewport */}
          <div id="obfuscator" className="lg:col-span-7 space-y-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t.obfTitle}
                </h2>

                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] p-1 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCodeMode('obfuscated')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      codeMode === 'obfuscated'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.obfControls.modeObf}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeMode('clean')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      codeMode === 'clean'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.obfControls.modeClean}
                  </button>
                </div>
              </div>

              {/* Obfuscation Parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                <div className="sm:col-span-6">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{t.obfControls.xorKey}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setXorKey(generateRandomKey(16))}
                      className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {t.obfControls.regenKey}
                    </button>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={xorKey}
                    onChange={(e) => setXorKey(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-6 flex flex-wrap items-center gap-4 pb-2">
                  <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={renameIdentifiers}
                      onChange={(e) => setRenameIdentifiers(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span>{t.obfControls.renameSymbols}</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stripComments}
                      onChange={(e) => setStripComments(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <span>{t.obfControls.stripComments}</span>
                  </label>
                </div>
              </div>

              {/* Unboxed Metadata Bar (Zero-Pill Discipline) */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums border-y border-slate-100 dark:border-slate-800 py-2.5">
                <span>
                  {t.statsLabels.original}: {obfuscationResult.stats.originalBytes.toLocaleString()} B
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.statsLabels.output}:{' '}
                  {new TextEncoder().encode(activeWorkerCode).length.toLocaleString()} B
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.statsLabels.strings}: {obfuscationResult.stats.stringsEncoded}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.statsLabels.symbols}: {obfuscationResult.stats.identifiersRenamed}
                </span>
              </div>

              {/* Code Viewport */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100">
                <pre
                  dir="ltr"
                  className="magnus-scroll max-h-[380px] overflow-auto p-4 text-xs leading-relaxed font-mono text-left"
                >
                  <code>{activeWorkerCode}</code>
                </pre>
              </div>

              {/* Worker Actions */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleCopy('worker-code', activeWorkerCode)}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedId === 'worker-code' ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>
                    {copiedId === 'worker-code' ? t.obfControls.copied : t.obfControls.copyWorker}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadFile('magnus-worker.js', activeWorkerCode)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{t.obfControls.downloadWorker}</span>
                </button>

                <a
                  href="https://jasaz.pages.dev"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t.obfControls.openJasaz}</span>
                </a>
              </div>
            </div>

            {/* Interactive XOR / Base64 Verification Lab */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t.xorLabTitle}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    {t.xorLabInput}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={labInput}
                    onChange={(e) => setLabInput(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    {t.xorLabEncoded}
                  </label>
                  <div
                    dir="ltr"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2 text-xs font-mono text-sky-700 dark:text-sky-300 truncate"
                    title={labEncoded}
                  >
                    {labEncoded || '—'}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    {t.xorLabDecoded}
                  </label>
                  <div
                    dir="ltr"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] px-3 py-2 text-xs font-mono text-emerald-700 dark:text-emerald-400 truncate"
                    title={labDecoded}
                  >
                    {labDecoded || '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Telegram Connection Center & Local Bridge Scripts */}
        <section
          id="bridge"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-2 max-w-3xl">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.bridgeTitle}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.bridgeSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-2 border-t border-slate-100 dark:border-slate-800">
            {/* Telegram Deep Link + QR Code */}
            <div className="lg:col-span-5 space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.socksLinkLabel}
                </div>
                <div
                  dir="ltr"
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] px-3.5 py-2.5 text-xs font-mono text-slate-800 dark:text-slate-200 break-all"
                >
                  {socksLink}
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href={socksLink}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t.openInTelegram}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopy('socks-link', socksLink)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedId === 'socks-link' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'socks-link' ? t.obfControls.copied : t.copyLink}</span>
                  </button>
                </div>
              </div>

              {mtprotoLink ? (
                <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t.mtprotoLinkLabel}
                  </div>
                  <div
                    dir="ltr"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] px-3.5 py-2.5 text-xs font-mono text-slate-800 dark:text-slate-200 break-all"
                  >
                    {mtprotoLink}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <a
                      href={mtprotoLink}
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{t.openInTelegram}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopy('mtproto-link', mtprotoLink)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedId === 'mtproto-link' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedId === 'mtproto-link' ? t.obfControls.copied : t.copyLink}
                      </span>
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="pt-2">
                <QrCodeBox
                  value={mtprotoLink || socksLink}
                  size={140}
                  label={lang === 'fa' ? 'اسکن با دوربین تلگرام' : 'Scan in Telegram'}
                />
              </div>
            </div>

            {/* Bridge Script Tabs */}
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] p-1 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setBridgeTab('node')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    bridgeTab === 'node'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.tabNode}
                </button>
                <button
                  type="button"
                  onClick={() => setBridgeTab('python')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    bridgeTab === 'python'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.tabPython}
                </button>
                <button
                  type="button"
                  onClick={() => setBridgeTab('ws')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    bridgeTab === 'ws'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.tabWs}
                </button>
              </div>

              {bridgeTab === 'ws' ? (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
                  {[
                    { dc: 'DC1 · Pluto', url: `wss://${sanitizedHost}/dc1` },
                    { dc: 'DC2 · Venus', url: `wss://${sanitizedHost}/dc2` },
                    { dc: 'DC3 · Aurora', url: `wss://${sanitizedHost}/dc3` },
                    { dc: 'DC4 · Vesta', url: `wss://${sanitizedHost}/dc4` },
                    { dc: 'DC5 · Flora', url: `wss://${sanitizedHost}/dc5` },
                    {
                      dc: 'TCP Tunnel',
                      url: `wss://${sanitizedHost}/tcp?host=149.154.167.51&port=443&token=${config.proxySecret}`,
                    },
                  ].map((row) => (
                    <div
                      key={row.dc}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {row.dc}
                      </span>
                      <div className="flex items-center gap-3 min-w-0">
                        <span dir="ltr" className="text-slate-500 dark:text-slate-400 truncate max-w-md">
                          {row.url}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(row.dc, row.url)}
                          className="text-sky-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
                        >
                          {copiedId === row.dc ? t.obfControls.copied : t.copyLink}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100">
                    <pre
                      dir="ltr"
                      className="magnus-scroll max-h-[280px] overflow-auto p-4 text-xs leading-relaxed font-mono text-left"
                    >
                      <code>{bridgeTab === 'node' ? nodeBridgeCode : pythonBridgeCode}</code>
                    </pre>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'bridge-script',
                          bridgeTab === 'node' ? nodeBridgeCode : pythonBridgeCode
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedId === 'bridge-script' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedId === 'bridge-script' ? t.obfControls.copied : t.copyBridge}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleDownloadFile(
                          bridgeTab === 'node' ? 'magnus-bridge.mjs' : 'magnus_bridge.py',
                          bridgeTab === 'node' ? nodeBridgeCode : pythonBridgeCode,
                          'text/plain;charset=utf-8'
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.downloadBridge}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Step-by-Step Setup & Deployment Guide */}
        <section id="guide" className="space-y-6">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.guideTitle}</h2>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {lang === 'fa'
                  ? 'لینک مستقیم فایل ورکر مبهم‌شده (XOR + Base64) برای دیپلوی در jasaz.pages.dev'
                  : 'Direct Raw Obfuscated Worker URL for jasaz.pages.dev'}
              </div>
              <div
                dir="ltr"
                className="text-xs font-mono text-sky-700 dark:text-sky-300 break-all"
              >
                https://raw.githubusercontent.com/eror-wgd/MagnusProxy/main/worker/magnus-worker.obfuscated.js
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  'raw-worker-url',
                  'https://raw.githubusercontent.com/eror-wgd/MagnusProxy/main/worker/magnus-worker.obfuscated.js'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === 'raw-worker-url' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedId === 'raw-worker-url' ? t.obfControls.copied : t.copyLink}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {t.steps.map((step) => (
              <div
                key={step.num}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-2.5"
              >
                <div className="text-xs font-mono font-semibold text-sky-600 dark:text-sky-400">
                  {step.num}. {step.title}
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 mt-12">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 py-6 text-xs text-slate-500 dark:text-slate-400">
          <span>{t.footerText}</span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://github.com/eror-wgd/MagnusProxy"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-slate-700 dark:text-slate-300 hover:underline"
            >
              GitHub: eror-wgd/MagnusProxy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://t.me/KhodePICKO"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-sky-600 dark:text-sky-400 hover:underline"
            >
              {t.supportLabel}: https://t.me/KhodePICKO
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
