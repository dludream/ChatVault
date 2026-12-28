#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadVaultFromDirectory } from './vault-index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_PATH = path.resolve(__dirname, '../package.json');

function readPackageVersion() {
  try {
    return JSON.parse(fs.readFileSync(PKG_PATH, 'utf8')).version || '0.1.0';
  } catch (_) {
    return '0.1.0';
  }
}

export const MCP_TOOLS = [
  {
    name: 'search_conversations',
    description: 'Search exported AI chat notes in the read-only Local Vault using English tokens, CJK 2-grams, and metadata filters.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword or phrase to search in titles, tags, and conversation bodies.' },
        source: { type: 'string', description: 'Filter by source platform (e.g. chatgpt, deepseek, claude, gemini).' },
        model: { type: 'string', description: 'Filter by model name substring.' },
        tag: { type: 'string', description: 'Filter by tag name.' },
        from: { type: 'string', description: 'Inclusive start date (YYYY-MM-DD).' },
        to: { type: 'string', description: 'Inclusive end date (YYYY-MM-DD).' },
        limit: { type: 'number', description: 'Maximum results to return (default 20, max 200).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_conversation',
    description: 'Retrieve the full metadata and Markdown content of a single conversation note by conversation_id or relative file path.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Conversation ID (conversation_id), relative path, or filename.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_vault_stats',
    description: 'List summary statistics for the Local Vault (total conversations, turns, sources, models, tags, and date range).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

export async function handleMcpMessage(msg, vaultDir, version = readPackageVersion()) {
  if (!msg || typeof msg !== 'object') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  const method = msg.method;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: hasId ? msg.id : null,
      result: {
        protocolVersion: (msg.params && msg.params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'chat-vault', version },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id: hasId ? msg.id : null, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id: hasId ? msg.id : null,
      result: { tools: MCP_TOOLS },
    };
  }

  if (method === 'tools/call') {
    const params = msg.params || {};
    const toolName = params.name;
    const args = params.arguments || {};

    try {
      const index = loadVaultFromDirectory(vaultDir);
      let payload;
      let isError = false;

      if (toolName === 'search_conversations') {
        payload = index.search({
          query: args.query || '',
          source: args.source || '',
          model: args.model || '',
          tag: args.tag || '',
          from: args.from || '',
          to: args.to || '',
          limit: args.limit || 20,
        });
      } else if (toolName === 'get_conversation') {
        const conv = index.getConversation(args.id);
        if (!conv) {
          payload = { error: `Conversation not found: ${args.id}` };
          isError = true;
        } else {
          payload = conv;
        }
      } else if (toolName === 'list_vault_stats') {
        payload = index.getStats();
      } else {
        return {
          jsonrpc: '2.0',
          id: hasId ? msg.id : null,
          error: { code: -32601, message: `Unknown tool: ${toolName}` },
        };
      }

      return {
        jsonrpc: '2.0',
        id: hasId ? msg.id : null,
        result: {
          content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
          isError,
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id: hasId ? msg.id : null,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ error: err.message }) }],
          isError: true,
        },
      };
    }
  }

  if (!hasId) return null;
  return {
    jsonrpc: '2.0',
    id: msg.id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

function startMcpStdioServer(vaultDir, version) {
  let buffer = Buffer.alloc(0);

  const sendReply = (reply, useContentLength) => {
    if (!reply) return;
    const json = JSON.stringify(reply);
    if (useContentLength) {
      const byteLen = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  };

  let chain = Promise.resolve();
  const enqueue = (rawJson, useContentLength) => {
    chain = chain.then(async () => {
      let msg;
      try {
        msg = JSON.parse(rawJson);
      } catch (_) {
        sendReply(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
          useContentLength
        );
        return;
      }
      const reply = await handleMcpMessage(msg, vaultDir, version);
      sendReply(reply, useContentLength);
    });
  };

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length > 0) {
      const headPreview = buffer.subarray(0, Math.min(buffer.length, 64)).toString('utf8');
      if (/^Content-Length\s*:/i.test(headPreview)) {
        const sepIdx = buffer.indexOf('\r\n\r\n');
        const altSepIdx = sepIdx >= 0 ? sepIdx : buffer.indexOf('\n\n');
        const sepLen = sepIdx >= 0 ? 4 : 2;
        if (altSepIdx < 0) break;
        const headerStr = buffer.subarray(0, altSepIdx).toString('utf8');
        const lenMatch = headerStr.match(/Content-Length\s*:\s*(\d+)/i);
        if (!lenMatch) {
          buffer = buffer.subarray(altSepIdx + sepLen);
          continue;
        }
        const bodyLen = parseInt(lenMatch[1], 10);
        const totalNeed = altSepIdx + sepLen + bodyLen;
        if (buffer.length < totalNeed) break;
        const bodyStr = buffer.subarray(altSepIdx + sepLen, totalNeed).toString('utf8');
        buffer = buffer.subarray(totalNeed);
        enqueue(bodyStr, true);
      } else {
        const nlIdx = buffer.indexOf('\n');
        if (nlIdx < 0) break;
        const line = buffer.subarray(0, nlIdx).toString('utf8').trim();
        buffer = buffer.subarray(nlIdx + 1);
        if (!line) continue;
        enqueue(line, false);
      }
    }
  });

  process.stdin.resume();
}

export function parseCliArgs(argv) {
  const opts = {
    vault: process.env.CHATVAULT_DIR || process.cwd(),
    source: '',
    model: '',
    tag: '',
    from: '',
    to: '',
    limit: 20,
    json: false,
    mcp: false,
    help: false,
    version: false,
    positional: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--version') opts.version = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--mcp') opts.mcp = true;
    else if (arg === '--vault' || arg === '-v') opts.vault = argv[++i] || opts.vault;
    else if (arg.startsWith('--vault=')) opts.vault = arg.slice(8);
    else if (arg === '--source') opts.source = argv[++i] || '';
    else if (arg.startsWith('--source=')) opts.source = arg.slice(9);
    else if (arg === '--model') opts.model = argv[++i] || '';
    else if (arg.startsWith('--model=')) opts.model = arg.slice(8);
    else if (arg === '--tag') opts.tag = argv[++i] || '';
    else if (arg.startsWith('--tag=')) opts.tag = arg.slice(6);
    else if (arg === '--from') opts.from = argv[++i] || '';
    else if (arg.startsWith('--from=')) opts.from = arg.slice(7);
    else if (arg === '--to') opts.to = argv[++i] || '';
    else if (arg.startsWith('--to=')) opts.to = arg.slice(5);
    else if (arg === '--limit') opts.limit = Number(argv[++i]) || 20;
    else if (arg.startsWith('--limit=')) opts.limit = Number(arg.slice(8)) || 20;
    else opts.positional.push(arg);
  }

  return opts;
}

function printHelp() {
  console.log(`ChatVault CLI — Read-only Local Vault Search & MCP Server

Usage:
  chat-vault search [query...] [--vault <dir>] [--source <src>] [--model <m>] [--tag <t>] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--limit N] [--json]
  chat-vault stats [--vault <dir>] [--json]
  chat-vault show <conversation_id_or_path> [--vault <dir>] [--json]
  chat-vault --mcp [--vault <dir>]

Environment:
  CHATVAULT_DIR   Default Local Vault directory when --vault is omitted (defaults to cwd)`);
}

async function runCli() {
  const version = readPackageVersion();
  const opts = parseCliArgs(process.argv.slice(2));

  if (opts.version) {
    console.log(version);
    return;
  }
  if (opts.mcp) {
    startMcpStdioServer(opts.vault, version);
    return;
  }
  if (opts.help || !opts.positional.length) {
    printHelp();
    return;
  }

  const [cmd, ...rest] = opts.positional;
  const index = loadVaultFromDirectory(opts.vault);

  if (cmd === 'stats') {
    const stats = index.getStats();
    if (opts.json) {
      console.log(JSON.stringify(stats, null, 2));
      return;
    }
    console.log(`Conversations: ${stats.total_conversations}`);
    console.log(`Total turns:   ${stats.total_turns}`);
    console.log(`Date range:    ${stats.date_range.earliest || '-'} .. ${stats.date_range.latest || '-'}`);
    console.log(`Sources:       ${JSON.stringify(stats.sources)}`);
    console.log(`Models:        ${JSON.stringify(stats.models)}`);
    console.log(`Tags:          ${JSON.stringify(stats.tags)}`);
    return;
  }

  if (cmd === 'show') {
    const target = rest.join(' ');
    const conv = index.getConversation(target);
    if (!conv) {
      console.error(`Conversation not found: ${target}`);
      process.exit(1);
    }
    if (opts.json) {
      console.log(JSON.stringify(conv, null, 2));
    } else {
      console.log(conv.raw || conv.body);
    }
    return;
  }

  if (cmd === 'search') {
    const query = rest.join(' ');
    const res = index.search({
      query,
      source: opts.source,
      model: opts.model,
      tag: opts.tag,
      from: opts.from,
      to: opts.to,
      limit: opts.limit,
    });
    if (opts.json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (!res.results.length) {
      console.log('No matching conversations found.');
      return;
    }
    console.log(`Found ${res.total} conversation(s) (showing ${res.results.length}):\n`);
    res.results.forEach((item, idx) => {
      const tagsStr = item.tags.length ? ` [${item.tags.join(', ')}]` : '';
      console.log(`${idx + 1}. ${item.title} (${item.source}${item.model ? ` / ${item.model}` : ''}, ${item.date || '-'}, ${item.turns} turns)${tagsStr}`);
      console.log(`   id: ${item.id} | path: ${item.path}`);
      if (item.snippet) console.log(`   ${item.snippet}`);
      console.log('');
    });
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
