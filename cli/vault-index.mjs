import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../src/core/knowledge-export.js';

const LATIN_TOKEN_RE = /[a-z0-9_+#.-]+/g;
const CJK_RUN_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g;

export function tokenizeText(text) {
  const s = String(text || '').toLowerCase();
  const tokens = [];

  for (const m of s.matchAll(LATIN_TOKEN_RE)) {
    const raw = m[0].replace(/^[._+-]+|[._+-]+$/g, '');
    if (raw.length >= 2) tokens.push(raw);
    if (/[-_./]/.test(raw)) {
      raw.split(/[-_./]+/).forEach((part) => {
        if (part.length >= 2 && part !== raw) tokens.push(part);
      });
    }
  }

  for (const m of s.matchAll(CJK_RUN_RE)) {
    const run = m[0];
    if (run.length === 1) {
      tokens.push(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        tokens.push(run.slice(i, i + 2));
      }
    }
  }

  return tokens;
}

export function extractDateFromDoc(exportedAt, filename, fallbackMtimeIso = '') {
  if (typeof exportedAt === 'string' && exportedAt.trim()) {
    const prefix = exportedAt.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (prefix) return prefix[1];
    const d = new Date(exportedAt);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const fnMatch = String(filename || '').match(/^(\d{4}-\d{2}-\d{2})_/);
  if (fnMatch) return fnMatch[1];
  if (fallbackMtimeIso) return String(fallbackMtimeIso).slice(0, 10);
  return '';
}

export function buildSnippet(body, query, qTokens = [], maxLen = 180) {
  const plain = String(body || '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-z0-9_+-]*\n?/gi, ' ').replace(/```/g, ' '))
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  if (plain.length <= maxLen && !query) return plain;

  const lower = plain.toLowerCase();
  const qLower = String(query || '').trim().toLowerCase();
  let hitPos = qLower ? lower.indexOf(qLower) : -1;
  if (hitPos < 0 && qTokens.length) {
    for (const tok of qTokens) {
      const idx = lower.indexOf(tok);
      if (idx >= 0) {
        hitPos = idx;
        break;
      }
    }
  }

  if (hitPos < 0) {
    return plain.length > maxLen ? `${plain.slice(0, maxLen).trimEnd()}…` : plain;
  }

  const half = Math.floor(maxLen / 2);
  const start = Math.max(0, hitPos - half);
  const end = Math.min(plain.length, start + maxLen);
  const slice = plain.slice(start, end).trim();
  return `${start > 0 ? '…' : ''}${slice}${end < plain.length ? '…' : ''}`;
}

function deriveFallbackTitle(body, filename) {
  const heading = String(body || '').match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (heading) return heading;
  return String(filename || 'Untitled').replace(/\.md$/i, '');
}

function deriveFallbackTurns(body) {
  const matches = String(body || '').match(/^##+\s+(?:🙋‍♂️|🤖|💬|You|ChatGPT|DeepSeek|Gemini|Claude|\*\*)/gm);
  if (matches && matches.length) return matches.length;
  return String(body || '').trim() ? 1 : 0;
}

export function createVaultIndex(rawDocs = []) {
  const docs = rawDocs.map((d, idx) => {
    const relPath = String(d.path || d.filename || `note-${idx + 1}.md`).replace(/\\/g, '/');
    const filename = path.posix.basename(relPath);
    const title = String(d.title || deriveFallbackTitle(d.body, filename)).trim();
    const source = String(d.source || 'unknown').trim().toLowerCase();
    const model = String(d.model || '').trim();
    const conversationId = String(d.conversation_id ?? d.conversationId ?? '').trim();
    const url = String(d.url || '').trim();
    const exportedAt = String(d.exported_at ?? d.exportedAt ?? '').trim();
    const date = String(d.date || extractDateFromDoc(exportedAt, filename, d.mtimeIso)).trim();
    const turns = Number.isFinite(Number(d.turns)) ? Number(d.turns) : deriveFallbackTurns(d.body);
    const tags = Array.isArray(d.tags) ? d.tags.map((t) => String(t).trim()).filter(Boolean) : [];
    const body = String(d.body || '');
    const raw = String(d.raw || '');
    const id = conversationId || relPath;

    return {
      id,
      path: relPath,
      filename,
      title,
      source,
      model,
      conversation_id: conversationId,
      url,
      exported_at: exportedAt || (date ? `${date}T00:00:00.000Z` : ''),
      date,
      turns,
      tags,
      body,
      raw,
    };
  });

  // Inverted index: Map<token, Map<docIdx, { titleHits, tagHits, bodyHits }>>
  const inverted = new Map();
  const addFieldTokens = (text, docIdx, field) => {
    const toks = tokenizeText(text);
    for (const tok of toks) {
      let postings = inverted.get(tok);
      if (!postings) {
        postings = new Map();
        inverted.set(tok, postings);
      }
      let entry = postings.get(docIdx);
      if (!entry) {
        entry = { titleHits: 0, tagHits: 0, bodyHits: 0 };
        postings.set(docIdx, entry);
      }
      entry[field]++;
    }
  };

  docs.forEach((doc, idx) => {
    addFieldTokens(doc.title, idx, 'titleHits');
    addFieldTokens(doc.tags.join(' '), idx, 'tagHits');
    addFieldTokens(doc.body, idx, 'bodyHits');
  });

  function matchesFilters(doc, opts) {
    if (opts.source) {
      if (doc.source !== String(opts.source).trim().toLowerCase()) return false;
    }
    if (opts.model) {
      if (!doc.model.toLowerCase().includes(String(opts.model).trim().toLowerCase())) return false;
    }
    if (opts.tag) {
      const targetTag = String(opts.tag).trim().replace(/^#+/, '').toLowerCase();
      if (!doc.tags.some((t) => t.toLowerCase() === targetTag)) return false;
    }
    if (opts.from) {
      if (!doc.date || doc.date < String(opts.from).trim()) return false;
    }
    if (opts.to) {
      if (!doc.date || doc.date > String(opts.to).trim()) return false;
    }
    return true;
  }

  function toSummary(doc, score, query, qTokens) {
    return {
      id: doc.id,
      path: doc.path,
      title: doc.title,
      source: doc.source,
      model: doc.model,
      conversation_id: doc.conversation_id,
      url: doc.url,
      exported_at: doc.exported_at,
      date: doc.date,
      turns: doc.turns,
      tags: [...doc.tags],
      score: Math.round(score * 1000) / 1000,
      snippet: buildSnippet(doc.body, query, qTokens),
    };
  }

  function search(opts = {}) {
    const query = String(opts.query || '').trim();
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 20));

    if (!query) {
      const filtered = docs
        .filter((d) => matchesFilters(d, opts))
        .sort((a, b) => (b.exported_at || b.date).localeCompare(a.exported_at || a.date));
      return {
        total: filtered.length,
        results: filtered.slice(0, limit).map((d) => toSummary(d, 1, '', [])),
      };
    }

    const qTokens = [...new Set(tokenizeText(query))];
    const qLower = query.toLowerCase();
    const totalDocs = Math.max(1, docs.length);
    const minCoverage = qTokens.length <= 6 ? qTokens.length : Math.ceil(qTokens.length * 0.7);
    const candidates = new Map();

    qTokens.forEach((tok) => {
      const postings = inverted.get(tok);
      if (!postings) return;
      const idf = Math.log(1 + totalDocs / (1 + postings.size));
      postings.forEach((counts, docIdx) => {
        const tf = counts.titleHits * 4 + counts.tagHits * 3 + counts.bodyHits;
        const prev = candidates.get(docIdx) || { score: 0, matchedTokens: 0 };
        prev.score += tf * idf;
        prev.matchedTokens++;
        candidates.set(docIdx, prev);
      });
    });

    const scored = [];
    candidates.forEach((info, docIdx) => {
      const doc = docs[docIdx];
      if (!matchesFilters(doc, opts)) return;
      const titleHitDirect = doc.title.toLowerCase().includes(qLower);
      const bodyHitDirect = doc.body.toLowerCase().includes(qLower);
      if (info.matchedTokens < minCoverage && !titleHitDirect && !bodyHitDirect) return;

      let finalScore = info.score;
      if (titleHitDirect) finalScore += 6;
      if (bodyHitDirect) finalScore += 3;
      scored.push({ doc, score: finalScore });
    });

    // Fallback substring scan for short single-token or punctuation-heavy queries
    if (!qTokens.length && qLower) {
      docs.forEach((doc) => {
        if (!matchesFilters(doc, opts)) return;
        const inTitle = doc.title.toLowerCase().includes(qLower);
        const inBody = doc.body.toLowerCase().includes(qLower);
        if (inTitle || inBody) {
          scored.push({ doc, score: (inTitle ? 6 : 0) + (inBody ? 3 : 0) });
        }
      });
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.doc.exported_at || b.doc.date).localeCompare(a.doc.exported_at || a.doc.date);
    });

    return {
      total: scored.length,
      results: scored.slice(0, limit).map((item) => toSummary(item.doc, item.score, query, qTokens)),
    };
  }

  function getConversation(idOrPath) {
    const target = String(idOrPath || '').trim();
    if (!target) return null;
    const normTarget = target.replace(/\\/g, '/');
    return (
      docs.find(
        (d) =>
          (d.conversation_id && d.conversation_id === target) ||
          d.id === target ||
          d.path === normTarget ||
          d.filename === normTarget
      ) || null
    );
  }

  function getStats() {
    const sources = {};
    const models = {};
    const tags = {};
    let totalTurns = 0;
    let earliest = '';
    let latest = '';

    docs.forEach((d) => {
      totalTurns += d.turns || 0;
      const src = d.source || 'unknown';
      sources[src] = (sources[src] || 0) + 1;
      if (d.model) models[d.model] = (models[d.model] || 0) + 1;
      d.tags.forEach((t) => {
        tags[t] = (tags[t] || 0) + 1;
      });
      if (d.date) {
        if (!earliest || d.date < earliest) earliest = d.date;
        if (!latest || d.date > latest) latest = d.date;
      }
    });

    return {
      total_conversations: docs.length,
      total_turns: totalTurns,
      sources,
      models,
      tags,
      date_range: {
        earliest: earliest || null,
        latest: latest || null,
      },
    };
  }

  return {
    docs,
    search,
    getConversation,
    getStats,
  };
}

export function loadVaultFromDirectory(vaultDir) {
  const rootDir = path.resolve(vaultDir || process.cwd());
  if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
    throw new Error(`Local Vault directory does not exist: ${rootDir}`);
  }

  const rawDocs = [];
  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
      const raw = fs.readFileSync(fullPath, 'utf8');
      const stat = fs.statSync(fullPath);
      const parsed = parseFrontmatter(raw);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');

      rawDocs.push({
        path: relPath,
        filename: entry.name,
        title: parsed.hasFrontmatter ? parsed.data.title : '',
        source: parsed.hasFrontmatter ? parsed.data.source : 'unknown',
        model: parsed.hasFrontmatter ? parsed.data.model : '',
        conversation_id: parsed.hasFrontmatter ? parsed.data.conversation_id : '',
        url: parsed.hasFrontmatter ? parsed.data.url : '',
        exported_at: parsed.hasFrontmatter ? parsed.data.exported_at : '',
        turns: parsed.hasFrontmatter ? parsed.data.turns : undefined,
        tags: parsed.hasFrontmatter ? (parsed.data.tags || []) : [],
        body: parsed.body,
        raw,
        mtimeIso: stat.mtime.toISOString(),
      });
    }
  };

  walk(rootDir);
  return createVaultIndex(rawDocs);
}
