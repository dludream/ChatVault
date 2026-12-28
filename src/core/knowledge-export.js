import { OBSIDIAN_URI_MAX_BYTES, OBSIDIAN_URI_MAX_CHARS } from './config.js';

const MANAGED_FRONTMATTER_KEYS = new Set([
  'title',
  'source',
  'model',
  'conversation_id',
  'url',
  'exported_at',
  'turns',
  'tags',
]);

export function utf8ByteLength(str) {
  const s = String(str || '');
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(s).length;
  }
  return unescape(encodeURIComponent(s)).length;
}

export function fnv1aShortHash(text) {
  let hash = 0x811c9dc5;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function slugifyTitle(title, maxLen = 48) {
  const cleaned = String(title || '')
    .trim()
    .replace(/[\\/:*?"<>|#%^{}[\]~`]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slice = cleaned.slice(0, maxLen).replace(/-+$/g, '');
  return slice || 'chat';
}

export function formatDatePrefix(dateOrIso) {
  const d = dateOrIso ? new Date(dateOrIso) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const y = valid.getFullYear();
  const m = String(valid.getMonth() + 1).padStart(2, '0');
  const day = String(valid.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildDeterministicFilename({
  title = '',
  source = 'chatvault',
  conversationId = '',
  firstTurnText = '',
  exportedAt = '',
} = {}) {
  const datePart = formatDatePrefix(exportedAt);
  const sourcePart = String(source || 'chatvault')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'chatvault';
  const titleSlug = slugifyTitle(title, 48);
  const cleanId = String(conversationId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const shortId = cleanId.length >= 4
    ? cleanId.slice(0, 8)
    : fnv1aShortHash(firstTurnText || title || sourcePart);
  return `${datePart}_${sourcePart}_${titleSlug}_${shortId}.md`;
}

export function parseTagInput(raw) {
  const items = Array.isArray(raw)
    ? raw
    : String(raw || '').split(/[,，\n]+/);
  const seen = new Set();
  const out = [];
  items.forEach((item) => {
    const clean = String(item || '').trim().replace(/^#+/, '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  });
  return out;
}

function formatYamlScalar(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  const str = String(val ?? '');
  if (!str) return '""';
  if (/[:#[\]{}&*!|>'"%@`\n\r]|^\s|\s$|^[-?]|^(?:true|false|null|yes|no)$/i.test(str)) {
    return JSON.stringify(str);
  }
  return str;
}

function unquoteYamlScalar(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

export function serializeFrontmatter(meta = {}, customEntries = []) {
  const tags = parseTagInput(meta.tags);
  const lines = [
    '---',
    `title: ${formatYamlScalar(meta.title || 'Untitled')}`,
    `source: ${formatYamlScalar(meta.source || 'generic')}`,
    `model: ${formatYamlScalar(meta.model || '')}`,
    `conversation_id: ${formatYamlScalar(meta.conversationId ?? meta.conversation_id ?? '')}`,
    `url: ${formatYamlScalar(meta.url || '')}`,
    `exported_at: ${formatYamlScalar(meta.exportedAt ?? meta.exported_at ?? new Date().toISOString())}`,
    `turns: ${Number.isFinite(Number(meta.turns)) ? Number(meta.turns) : 0}`,
  ];

  if (!tags.length) {
    lines.push('tags: []');
  } else {
    lines.push('tags:');
    tags.forEach((tag) => lines.push(`  - ${formatYamlScalar(tag)}`));
  }

  (customEntries || []).forEach((block) => {
    if (typeof block === 'string' && block.trim()) {
      lines.push(block.replace(/\r\n/g, '\n').trimEnd());
    }
  });

  lines.push('---');
  return lines.join('\n');
}

export function parseFrontmatter(markdownText) {
  const text = String(markdownText || '').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) {
    return { hasFrontmatter: false, data: {}, customEntries: [], body: text };
  }

  const rawYaml = m[1];
  const body = m[2];
  const lines = rawYaml.split('\n');
  const blocks = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const topMatch = line.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
    if (topMatch) {
      blocks.push({ key: topMatch[1], rest: topMatch[2], lines: [line] });
    } else if (blocks.length) {
      blocks[blocks.length - 1].lines.push(line);
    }
  }

  const data = {};
  const customEntries = [];

  blocks.forEach((blk) => {
    if (!MANAGED_FRONTMATTER_KEYS.has(blk.key)) {
      customEntries.push(blk.lines.join('\n'));
      return;
    }

    if (blk.key === 'tags') {
      const restTrim = blk.rest.trim();
      if (restTrim.startsWith('[') && restTrim.endsWith(']')) {
        const inner = restTrim.slice(1, -1).trim();
        data.tags = inner
          ? parseTagInput(inner.split(',').map((part) => unquoteYamlScalar(part)))
          : [];
      } else if (blk.lines.length > 1) {
        const listTags = blk.lines
          .slice(1)
          .map((l) => l.match(/^\s*-\s*(.+)$/)?.[1])
          .filter(Boolean)
          .map(unquoteYamlScalar);
        data.tags = parseTagInput(listTags);
      } else {
        data.tags = parseTagInput(unquoteYamlScalar(restTrim));
      }
      return;
    }

    if (blk.key === 'turns') {
      const n = parseInt(unquoteYamlScalar(blk.rest), 10);
      data.turns = Number.isNaN(n) ? 0 : n;
      return;
    }

    data[blk.key] = unquoteYamlScalar(blk.rest);
  });

  return { hasFrontmatter: true, data, customEntries, body };
}

export function mergeProtectiveFrontmatter(existingNote, newNote) {
  const existing = parseFrontmatter(existingNote);
  const incoming = parseFrontmatter(newNote);
  if (!existing.hasFrontmatter) return newNote;

  const mergedTags = parseTagInput([
    ...(existing.data.tags || []),
    ...(incoming.data.tags || []),
  ]);

  const mergedMeta = {
    title: incoming.data.title || existing.data.title || 'Untitled',
    source: incoming.data.source || existing.data.source || 'generic',
    model: incoming.data.model || existing.data.model || '',
    conversation_id: incoming.data.conversation_id || existing.data.conversation_id || '',
    url: incoming.data.url || existing.data.url || '',
    exported_at: incoming.data.exported_at || new Date().toISOString(),
    turns: Number.isFinite(incoming.data.turns) ? incoming.data.turns : (existing.data.turns || 0),
    tags: mergedTags,
  };

  const frontmatter = serializeFrontmatter(mergedMeta, existing.customEntries);
  const cleanBody = incoming.body.replace(/^\n+/, '');
  return cleanBody ? `${frontmatter}\n\n${cleanBody}` : `${frontmatter}\n`;
}

export function formatThinkingBlock(thinkingText, opts = {}) {
  const inner = String(thinkingText || '').trim();
  if (!inner) return '';
  const mode = opts.reasoningMode || 'collapsed';
  if (mode === 'omit') return '';
  const preset = opts.preset || 'standard';
  const label = opts.label || 'Thinking';
  const quotedLines = inner.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n');

  if (preset === 'obsidian') {
    const marker = mode === 'collapsed' ? '[!note]-' : '[!note]';
    return `\n\n> ${marker} ${label}\n${quotedLines}\n\n`;
  }

  if (preset === 'logseq') {
    const childLines = inner
      .split('\n')
      .map((line) => `  ${line ? `- ${line}` : ''}`)
      .join('\n');
    return mode === 'collapsed'
      ? `\n\n- ${label}\n  collapsed:: true\n${childLines}\n\n`
      : `\n\n- ${label}\n${childLines}\n\n`;
  }

  if (mode === 'collapsed') {
    return `\n\n<details>\n<summary>${label}</summary>\n\n${inner}\n\n</details>\n\n`;
  }
  return `\n\n> **${label}**\n>\n${quotedLines}\n\n`;
}

function indentForLogseq(bodyMd) {
  return String(bodyMd || '')
    .trim()
    .split('\n')
    .map((line) => (line ? `  ${line}` : ''))
    .join('\n');
}

export function formatConversationMarkdown(turns, meta = {}, opts = {}) {
  const preset = opts.preset || 'standard';
  const title = (meta.title || opts.siteName || 'Untitled').trim();
  const exportedAt = meta.exportedAt || new Date().toISOString();
  const mergedMeta = {
    ...meta,
    title,
    exportedAt,
    turns: turns.length,
    tags: parseTagInput(meta.tags),
  };

  const frontmatter = serializeFrontmatter(mergedMeta);

  if (preset === 'logseq') {
    const propLines = [`source:: ${mergedMeta.source || 'generic'}`];
    if (mergedMeta.model) propLines.push(`model:: ${mergedMeta.model}`);
    if (mergedMeta.conversationId) propLines.push(`conversation-id:: ${mergedMeta.conversationId}`);
    if (mergedMeta.url) propLines.push(`url:: ${mergedMeta.url}`);
    if (mergedMeta.tags.length) propLines.push(`tags:: ${mergedMeta.tags.map((t) => `#[[${t}]]`).join(', ')}`);

    const turnBlocks = turns
      .filter((t) => t.bodyMd && t.bodyMd.trim())
      .map((t) => `- **${t.roleLabel}** (#${t.idx})\n${indentForLogseq(t.bodyMd)}`);

    const sections = [frontmatter, '', `# ${title}`, '', propLines.join('\n')];
    if (turnBlocks.length) sections.push('', turnBlocks.join('\n\n'));
    return sections.join('\n').trim() + '\n';
  }

  if (preset === 'obsidian') {
    const lines = [frontmatter, '', `# ${title}`];
    if (opts.showHeader !== false) {
      const displayTime = opts.displayTime || new Date(exportedAt).toLocaleString();
      lines.push(`> ${opts.showUrl && mergedMeta.url ? `${displayTime} · ${mergedMeta.url}` : displayTime}`);
    }
    lines.push('');
    const blocks = turns
      .filter((t) => t.bodyMd && t.bodyMd.trim())
      .map((t) => {
        if (t.role === 'user') {
          const quoted = t.bodyMd.trim().split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
          return `> [!question] ${t.roleLabel} (#${t.idx})\n${quoted}`;
        }
        return `## ${t.role === 'assistant' ? '🤖 ' : ''}${t.roleLabel} (#${t.idx})\n\n${t.bodyMd.trim()}`;
      });
    lines.push(blocks.join('\n\n---\n\n'));
    return lines.join('\n').trim() + '\n';
  }

  if (preset === 'notion') {
    const lines = [frontmatter, '', `# ${title}`];
    const metaParts = [mergedMeta.source || 'generic'];
    if (mergedMeta.model) metaParts.push(mergedMeta.model);
    metaParts.push(opts.displayTime || new Date(exportedAt).toLocaleString());
    if (opts.showUrl && mergedMeta.url) metaParts.push(mergedMeta.url);
    lines.push(`> ${metaParts.join(' · ')}`, '');

    const blocks = turns
      .filter((t) => t.bodyMd && t.bodyMd.trim())
      .map((t) => `### ${t.roleLabel} (#${t.idx})\n\n${t.bodyMd.trim()}`);
    lines.push(blocks.join('\n\n---\n\n'));
    return lines.join('\n').trim() + '\n';
  }

  // Standard Markdown preset
  const lines = [frontmatter, '', `# ${title}`];
  if (opts.showHeader !== false) {
    const displayTime = opts.displayTime || new Date(exportedAt).toLocaleString();
    const metaText = opts.showUrl && mergedMeta.url ? `${displayTime} · ${mergedMeta.url}` : displayTime;
    lines.push(`> ${metaText}`);
  }
  lines.push('');

  const blocks = turns
    .filter((t) => t.bodyMd && t.bodyMd.trim())
    .map((t) => {
      const icon = t.role === 'user' ? '🙋‍♂️' : t.role === 'assistant' ? '🤖' : '💬';
      return `## ${icon} ${t.roleLabel} (#${t.idx})\n\n${t.bodyMd.trim()}`;
    });

  lines.push(blocks.join('\n\n---\n\n'));
  return lines.join('\n').trim() + '\n';
}

export function escapeXmlAttr(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildContextPacket(turns, meta = {}) {
  const attrs = [
    `source="${escapeXmlAttr(meta.source || 'generic')}"`,
    `title="${escapeXmlAttr(meta.title || 'Untitled')}"`,
  ];
  if (meta.model) attrs.push(`model="${escapeXmlAttr(meta.model)}"`);

  const turnXml = turns
    .filter((t) => {
      const body = (t.contextMd !== undefined ? t.contextMd : t.bodyMd) || '';
      return body.trim().length > 0;
    })
    .map((t) => {
      const role = t.role === 'user' || t.role === 'assistant' ? t.role : 'other';
      const body = ((t.contextMd !== undefined ? t.contextMd : t.bodyMd) || '').trim();
      return `  <turn role="${role}">\n${body}\n  </turn>`;
    });

  return `<conversation ${attrs.join(' ')}>\n${turnXml.join('\n')}\n</conversation>\n`;
}

export async function saveNoteToLocalVault(dirHandle, filename, content, conversationId = '') {
  if (!dirHandle || typeof dirHandle.getFileHandle !== 'function') {
    throw new Error('Invalid Local Vault directory handle');
  }

  let targetName = filename;
  let existingText = '';

  if (conversationId && typeof dirHandle.values === 'function') {
    try {
      for await (const entry of dirHandle.values()) {
        if (!entry || entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
        const file = await entry.getFile();
        const text = await file.text();
        const parsed = parseFrontmatter(text);
        if (parsed.hasFrontmatter && parsed.data.conversation_id === conversationId) {
          targetName = entry.name;
          existingText = text;
          break;
        }
      }
    } catch (_) {}
  }

  if (!existingText) {
    try {
      const existingHandle = await dirHandle.getFileHandle(targetName, { create: false });
      const existingFile = await existingHandle.getFile();
      existingText = await existingFile.text();
    } catch (_) {}
  }

  let finalContent = content;
  let merged = false;
  if (existingText) {
    const existingParsed = parseFrontmatter(existingText);
    const sameId =
      !conversationId ||
      !existingParsed.data.conversation_id ||
      existingParsed.data.conversation_id === conversationId;
    if (existingParsed.hasFrontmatter && sameId) {
      finalContent = mergeProtectiveFrontmatter(existingText, content);
      merged = true;
    }
  }

  const fileHandle = await dirHandle.getFileHandle(targetName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(finalContent);
  await writable.close();

  return {
    filename: targetName,
    merged,
    bytes: utf8ByteLength(finalContent),
  };
}

export function buildObsidianNewUri(filename, content = '', opts = {}) {
  const cleanName = String(filename || 'chat-note.md').replace(/\.md$/i, '');
  if (opts.useClipboard) {
    return `obsidian://new?name=${encodeURIComponent(cleanName)}&clipboard=true`;
  }
  if (opts.omitContent) {
    return `obsidian://new?name=${encodeURIComponent(cleanName)}`;
  }
  return `obsidian://new?name=${encodeURIComponent(cleanName)}&content=${encodeURIComponent(String(content || ''))}`;
}

export async function openInObsidianWithGuard(filename, content, handlers = {}) {
  const maxBytes = Number.isFinite(handlers.maxBytes) ? handlers.maxBytes : OBSIDIAN_URI_MAX_BYTES;
  const maxUriChars = Number.isFinite(handlers.maxUriChars) ? handlers.maxUriChars : OBSIDIAN_URI_MAX_CHARS;
  const bytes = utf8ByteLength(content);
  const fullUri = buildObsidianNewUri(filename, content);

  if (bytes <= maxBytes && fullUri.length <= maxUriChars) {
    if (typeof handlers.openUri === 'function') handlers.openUri(fullUri);
    return { mode: 'uri', uri: fullUri, bytes, copied: false };
  }

  let copied = false;
  if (typeof handlers.copyToClipboard === 'function') {
    copied = !!(await handlers.copyToClipboard(content));
  }
  const uri = buildObsidianNewUri(filename, '', {
    useClipboard: copied,
    omitContent: !copied,
  });
  if (copied && typeof handlers.openUri === 'function') {
    handlers.openUri(uri);
  }
  return { mode: 'clipboard-fallback', uri, bytes, copied };
}
