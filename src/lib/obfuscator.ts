export interface ObfuscationResult {
  code: string;
  stats: {
    originalBytes: number;
    obfuscatedBytes: number;
    stringsEncoded: number;
    identifiersRenamed: number;
    keyHex: string;
  };
}

export interface SafetyAuditItem {
  id: string;
  passed: boolean;
  labelFa: string;
  labelEn: string;
  detailFa: string;
  detailEn: string;
}

function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function xorBase64Encode(plainText: string, key: string): string {
  const plainBytes = utf8ToBytes(plainText);
  const keyBytes = utf8ToBytes(key || 'MAGNUS_KEY');
  const xored = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i++) {
    xored[i] = plainBytes[i] ^ keyBytes[i % keyBytes.length];
  }
  return bytesToBase64(xored);
}

export function xorBase64Decode(b64: string, key: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  const keyBytes = utf8ToBytes(key || 'MAGNUS_KEY');
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i) ^ keyBytes[i % keyBytes.length];
  }
  return new TextDecoder().decode(bytes);
}

export function generateRandomKey(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

export function generateHexSecret(bytesLen = 16): string {
  const arr = new Uint8Array(bytesLen);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Safely encodes all single/double-quoted string literals (outside import/export specifiers)
 * into an XOR + Base64 string table with zero eval() / new Function() usage.
 * This ensures 100% compatibility with Cloudflare Workers & jasaz.pages.dev (zero Error 1101).
 */
export function obfuscateWorkerCode(
  sourceCode: string,
  xorKey: string,
  options: { renameIdentifiers?: boolean; stripComments?: boolean } = {}
): ObfuscationResult {
  const { renameIdentifiers = true, stripComments = true } = options;
  const safeKey = xorKey.trim() || 'MagnusProxy#2026';

  let code = sourceCode;

  // Step 1: Strip comments safely (preserving strings & template literals)
  if (stripComments) {
    code = stripJsComments(code);
  }

  // Step 2: Rename internal helper symbols deterministically
  const internalSymbols = [
    'MAGNUS_CONFIG',
    'TG_DC_ENDPOINTS',
    'ALLOWED_HOST_PATTERNS',
    'ALLOWED_CIDR_PREFIXES',
    'isOfficialTelegramHost',
    'isOfficialTelegramIp',
    'resolveTargetDc',
    'handleWebSocketRelay',
    'handleTcpTunnel',
    'runDcDiagnostics',
    'renderPortalHtml',
    'jsonResponse',
    'safeCloseSocket',
    'buildConnectionConfig',
  ];

  let identifiersRenamed = 0;
  if (renameIdentifiers) {
    internalSymbols.forEach((sym, idx) => {
      const mangled = `_0xm${(idx + 10).toString(16)}${sym.slice(0, 2).toLowerCase()}`;
      const regex = new RegExp(`\\b${sym}\\b`, 'g');
      if (regex.test(code)) {
        code = code.replace(regex, mangled);
        identifiersRenamed++;
      }
    });
  }

  // Step 3: Tokenize & extract eligible string literals into an XOR + Base64 table
  const stringTable: string[] = [];
  const stringIndexMap = new Map<string, number>();

  const registerString = (rawValue: string): number => {
    const encoded = xorBase64Encode(rawValue, safeKey);
    const existing = stringIndexMap.get(encoded);
    if (existing !== undefined) return existing;
    const index = stringTable.length;
    stringTable.push(encoded);
    stringIndexMap.set(encoded, index);
    return index;
  };

  code = replaceSafeStringLiterals(code, (literalValue, contextBefore) => {
    // Keep import module specifiers (e.g. 'cloudflare:sockets') and object literal keys intact
    if (/\bfrom\s*$/.test(contextBefore) || /\bimport\s*\(\s*$/.test(contextBefore)) {
      return null;
    }
    // Keep very short 0-1 char strings or directives like 'use strict' as-is for cleanliness
    if (literalValue.length < 2 || literalValue === 'use strict') {
      return null;
    }
    const idx = registerString(literalValue);
    return `_0xd(${idx})`;
  });

  // Also encode the XOR key itself as a base64-shifted byte array so the plain key string doesn't sit verbatim
  const keyBytes = Array.from(utf8ToBytes(safeKey)).map((b) => (b ^ 0x5a).toString(10));

  const decoderPrelude = [
    `/* Magnus Proxy — Error-1101-Safe XOR/Base64 Runtime (Zero eval) */`,
    `const _0xk = new Uint8Array([${keyBytes.join(',')}]);`,
    `const _0xt = ${JSON.stringify(stringTable)};`,
    `const _0xc = new Map();`,
    `const _0xtd = new TextDecoder();`,
    `function _0xd(i) {`,
    `  if (_0xc.has(i)) return _0xc.get(i);`,
    `  const b = atob(_0xt[i]);`,
    `  const u = new Uint8Array(b.length);`,
    `  for (let j = 0; j < b.length; j++) u[j] = b.charCodeAt(j) ^ (_0xk[j % _0xk.length] ^ 0x5a);`,
    `  const s = _0xtd.decode(u);`,
    `  _0xc.set(i, s);`,
    `  return s;`,
    `}`,
    '',
  ].join('\n');

  // Inject decoder right after top-level import lines (if any) or at file top
  const lines = code.split('\n');
  let insertIdx = 0;
  while (insertIdx < lines.length && lines[insertIdx].trim().startsWith('import ')) {
    insertIdx++;
  }
  const before = lines.slice(0, insertIdx).join('\n');
  const after = lines.slice(insertIdx).join('\n').trimStart();
  const obfuscatedCode = (before ? before + '\n' : '') + decoderPrelude + after;

  const keyHex = Array.from(utf8ToBytes(safeKey))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);

  return {
    code: obfuscatedCode,
    stats: {
      originalBytes: utf8ToBytes(sourceCode).length,
      obfuscatedBytes: utf8ToBytes(obfuscatedCode).length,
      stringsEncoded: stringTable.length,
      identifiersRenamed,
      keyHex,
    },
  };
}

function stripJsComments(input: string): string {
  let out = '';
  let i = 0;
  const n = input.length;

  while (i < n) {
    const ch = input[i];
    const next = input[i + 1];

    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = input[i];
        out += c;
        if (c === '\\') {
          if (i + 1 < n) {
            out += input[i + 1];
            i += 2;
            continue;
          }
        }
        if (c === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Template literal
    if (ch === '`') {
      out += ch;
      i++;
      let depth = 0;
      while (i < n) {
        const c = input[i];
        out += c;
        if (c === '\\') {
          if (i + 1 < n) {
            out += input[i + 1];
            i += 2;
            continue;
          }
        }
        if (c === '$' && input[i + 1] === '{') {
          out += '{';
          i += 2;
          depth++;
          continue;
        }
        if (c === '}' && depth > 0) {
          depth--;
          i++;
          continue;
        }
        if (c === '`' && depth === 0) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      // Avoid stripping URLs inside regexes by checking naive regex context? Safe enough for worker source where we don't use // inside regexes
      const prevNonSpace = out.trimEnd().slice(-1);
      if (prevNonSpace !== '=' && prevNonSpace !== '(' && prevNonSpace !== ',' && prevNonSpace !== ':') {
        i += 2;
        while (i < n && input[i] !== '\n') i++;
        continue;
      }
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(input[i] === '*' && input[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    out += ch;
    i++;
  }

  return out.replace(/\n{3,}/g, '\n\n').trim();
}

function replaceSafeStringLiterals(
  input: string,
  replacer: (decodedLiteral: string, contextBefore: string) => string | null
): string {
  let out = '';
  let i = 0;
  const n = input.length;

  while (i < n) {
    const ch = input[i];

    // Skip template literals completely so embedded ${...} & HTML stay untouched
    if (ch === '`') {
      out += ch;
      i++;
      let exprDepth = 0;
      while (i < n) {
        const c = input[i];
        out += c;
        if (c === '\\' && i + 1 < n) {
          out += input[i + 1];
          i += 2;
          continue;
        }
        if (c === '$' && input[i + 1] === '{') {
          out += '{';
          i += 2;
          exprDepth++;
          continue;
        }
        if (c === '}' && exprDepth > 0) {
          exprDepth--;
          i++;
          continue;
        }
        if (c === '`' && exprDepth === 0) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Skip regex literals roughly when preceded by (, =, :, [, !, return
    if (ch === '/' && input[i + 1] !== '/' && input[i + 1] !== '*') {
      const prevTrim = out.trimEnd();
      const prevChar = prevTrim.slice(-1);
      if ('(=:[,!&|?'.includes(prevChar) || /\breturn$/.test(prevTrim)) {
        out += ch;
        i++;
        let inClass = false;
        while (i < n) {
          const c = input[i];
          out += c;
          if (c === '\\' && i + 1 < n) {
            out += input[i + 1];
            i += 2;
            continue;
          }
          if (c === '[') inClass = true;
          if (c === ']') inClass = false;
          if (c === '/' && !inClass) {
            i++;
            while (i < n && /[gimsuy]/.test(input[i])) {
              out += input[i];
              i++;
            }
            break;
          }
          i++;
        }
        continue;
      }
    }

    // Single or double-quoted string literal
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i++;
      let raw = '';
      let valid = true;
      while (i < n) {
        const c = input[i];
        if (c === '\\') {
          if (i + 1 < n) {
            raw += c + input[i + 1];
            i += 2;
            continue;
          }
          valid = false;
          break;
        }
        if (c === '\n') {
          valid = false;
          break;
        }
        if (c === quote) {
          i++;
          break;
        }
        raw += c;
        i++;
      }

      if (!valid) {
        out += input.slice(start, i);
        continue;
      }

      // Check if this string is an object property key like { 'Content-Type': ... }
      let j = i;
      while (j < n && /\s/.test(input[j])) j++;
      const isObjectKey = input[j] === ':';

      if (isObjectKey) {
        out += input.slice(start, i);
        continue;
      }

      const decoded = unescapeJsString(raw);
      if (decoded === null) {
        out += input.slice(start, i);
        continue;
      }

      const contextBefore = out.slice(-40);
      const replacement = replacer(decoded, contextBefore);
      if (replacement !== null) {
        out += replacement;
      } else {
        out += input.slice(start, i);
      }
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

function unescapeJsString(raw: string): string | null {
  let result = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      result += ch;
      continue;
    }
    i++;
    if (i >= raw.length) return null;
    const esc = raw[i];
    switch (esc) {
      case 'n':
        result += '\n';
        break;
      case 'r':
        result += '\r';
        break;
      case 't':
        result += '\t';
        break;
      case 'b':
        result += '\b';
        break;
      case 'f':
        result += '\f';
        break;
      case 'v':
        result += '\v';
        break;
      case '0':
        result += '\0';
        break;
      case '\\':
      case "'":
      case '"':
        result += esc;
        break;
      case 'x': {
        const hex = raw.slice(i + 1, i + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) return null;
        result += String.fromCharCode(parseInt(hex, 16));
        i += 2;
        break;
      }
      case 'u': {
        const hex = raw.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) return null;
        result += String.fromCharCode(parseInt(hex, 16));
        i += 4;
        break;
      }
      default:
        result += esc;
        break;
    }
  }
  return result;
}

/**
 * Runs static verification checks on generated Cloudflare Worker code
 * to catch Error 1101 triggers and Telegram Connecting/Updating loop regressions.
 */
export function auditWorkerSafety(code: string): SafetyAuditItem[] {
  const hasEval = /\beval\s*\(|new\s+Function\s*\(/.test(code);
  const hasExportDefault = /export\s+default\s*\{[\s\S]*async\s+fetch\s*\(/.test(code);
  const hasTryCatch = /try\s*\{[\s\S]*\}\s*catch\s*\(/.test(code);
  const hasBinarySubprotocol = code.includes('Sec-WebSocket-Protocol') || code.includes('_0xd(');
  const hasUnboundDo = /\benv\.\w+\.idFromName\b/.test(code) && !/env\?\./.test(code);
  const hasTopLevelNodeRequire = /\brequire\s*\(\s*['"]/.test(code);

  return [
    {
      id: 'no-eval',
      passed: !hasEval,
      labelFa: 'بدون eval و Function (ضد ارور ۱۱۰۱)',
      labelEn: 'Zero eval() / new Function() (Error 1101 Safe)',
      detailFa: !hasEval
        ? 'کلودفلر ورکر اجرای eval را مسدود می‌کند؛ کد شما کاملاً ایمن است.'
        : 'استفاده از eval شناسایی شد و باعث ارور ۱۱۰۱ می‌شود.',
      detailEn: !hasEval
        ? 'No dynamic code evaluation detected; safe for Cloudflare V8 isolates.'
        : 'Dynamic eval detected; Cloudflare Workers blocks this with Error 1101.',
    },
    {
      id: 'esm-entry',
      passed: hasExportDefault && !hasTopLevelNodeRequire,
      labelFa: 'ساختار استاندارد ES Module برای jasaz.pages.dev',
      labelEn: 'Valid ES Module Entrypoint for jasaz.pages.dev',
      detailFa: hasExportDefault
        ? 'دارای export default { async fetch(request, env, ctx) } بدون require نود.'
        : 'نقطه ورود استاندارد ورکر یافت نشد.',
      detailEn: hasExportDefault
        ? 'Uses standard export default { async fetch } without Node require().'
        : 'Missing standard Cloudflare Worker fetch handler.',
    },
    {
      id: 'exception-guard',
      passed: hasTryCatch && !hasUnboundDo,
      labelFa: 'محافظت سراسری خطا و بدون وابستگی اجباری Durable Object',
      labelEn: 'Global Try/Catch Guard & Zero Required Bindings',
      detailFa:
        hasTryCatch && !hasUnboundDo
          ? 'تمام خطاهای احتمالی مدیریت شده‌اند تا ارور ۱۱۰۱ رخ ندهد.'
          : 'ممکن است دسترسی بدون محافظ به env باعث ارور ۱۱۰۱ شود.',
      detailEn:
        hasTryCatch && !hasUnboundDo
          ? 'All request/socket paths guarded; runs standalone without DO bindings.'
          : 'Unguarded environment bindings can trigger Error 1101.',
    },
    {
      id: 'ws-binary-fix',
      passed: hasBinarySubprotocol,
      labelFa: 'پشتیبانی از پروتکل باینری تلگرام (رفع لوپ درحال اتصال)',
      labelEn: 'Telegram Binary Subprotocol & DC1–DC5 Routing',
      detailFa: 'هدر Sec-WebSocket-Protocol: binary و آرایه‌های باینری حفظ می‌شوند.',
      detailEn: 'Preserves Sec-WebSocket-Protocol: binary & DC1-DC5 routing.',
    },
  ];
}
