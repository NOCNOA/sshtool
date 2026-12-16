#!/usr/bin/env node
/**
 * LiteTerm MCP Stdio-to-HTTP Bridge
 * Allows stdio-based MCP clients (Claude Desktop, Cursor, Antigravity, etc.)
 * to connect seamlessly to the running LiteTerm local MCP server.
 *
 * Env vars:
 *   LITETERM_MCP_URL   - Default: http://127.0.0.1:38472/mcp
 *   LITETERM_MCP_TOKEN - Optional Bearer token if authentication is enabled
 */

const http = require('http');
const https = require('https');
const readline = require('readline');

const targetUrl = new URL(process.env.LITETERM_MCP_URL || 'http://127.0.0.1:38472/mcp');
const token = process.env.LITETERM_MCP_TOKEN || '';

function postJsonRpc(rawLine) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(rawLine, 'utf-8');
    const isHttps = targetUrl.protocol === 'https:';
    const transport = isHttps ? https : http;

    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': payload.length,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const req = transport.request(
      {
        hostname: targetUrl.hostname,
        port: targetUrl.port || (isHttps ? 443 : 80),
        path: targetUrl.pathname + targetUrl.search,
        method: 'POST',
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 200,
            body: Buffer.concat(chunks).toString('utf-8'),
          });
        });
      }
    );

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

const rl = readline.createInterface({
  input: process.stdin,
  terminal: false,
});

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsedId = null;
  let isNotification = false;
  try {
    const obj = JSON.parse(trimmed);
    if (obj && typeof obj === 'object') {
      if (obj.id === undefined) isNotification = true;
      else parsedId = obj.id;
    }
  } catch {
    // let server return parse error
  }

  try {
    const { statusCode, body } = await postJsonRpc(trimmed);
    if (statusCode === 202 || !body.trim()) {
      return;
    }
    process.stdout.write(`${body.trim()}\n`);
  } catch (err) {
    if (isNotification) return;
    const errPayload = {
      jsonrpc: '2.0',
      id: parsedId,
      error: {
        code: -32000,
        message: `无法连接到 LiteTerm MCP 服务 (${targetUrl.href})，请确认 LiteTerm 已启动并开启 MCP 服务。原始错误: ${
          err && err.message ? err.message : String(err)
        }`,
      },
    };
    process.stdout.write(`${JSON.stringify(errPayload)}\n`);
  }
});
