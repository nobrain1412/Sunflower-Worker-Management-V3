import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { findBannedPhrases, sanePay } from '../src/safety.js';
import { pickJob } from '../src/jobs.js';
import { toPostizHtml, buildDraftBody } from '../src/postiz.js';
import { extractImage } from '../src/image.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('bắt cụm từ bị cấm, kể cả không dấu/viết hoa', () => {
  assert.deepEqual(findBannedPhrases('KHÔNG CẦN GIẤY TỜ, đi làm ngay'), ['khong can giay to']);
  assert.deepEqual(findBannedPhrases('Lương cơ bản 6.000.000đ'), []);
});

test('bỏ số lương nhập sai', () => {
  assert.deepEqual(sanePay({ luong_co_ban: '6240000' }), { luong_co_ban: '6.240.000đ/tháng' });
  assert.deepEqual(sanePay({ luong_co_ban: '5.6' }), {});
  assert.deepEqual(sanePay({ luong_co_ban: '60000000' }), {});
});

test('xoay vòng công ty theo ngày', () => {
  const rows = [{ id: 3 }, { id: 1 }, { id: 2 }];
  const d1 = pickJob(rows, { date: new Date('2026-12-11T03:00:00Z') });
  const d2 = pickJob(rows, { date: new Date('2026-12-12T03:00:00Z') });
  assert.notEqual(d1.id, d2.id);
  assert.equal(pickJob(rows, { jobId: '2' }).id, 2);
  assert.equal(pickJob(rows, { skipJobIds: ['1', '2'] }).id, 3);
});

test('Postiz luôn là bản nháp, nội dung dạng <p>', () => {
  assert.equal(toPostizHtml('A <b>\n\nB'), '<p>A &lt;b&gt;</p><p>B</p>');
  const body = buildDraftBody({ postizIntegrationId: 'fb1', postizProvider: 'facebook', madeWithAi: false }, 'X', { id: 'm', path: 'https://u/x.jpg' });
  assert.equal(body.type, 'draft');
  assert.deepEqual(body.posts[0].settings, { __type: 'facebook', post_type: 'post' });
  assert.deepEqual(body.posts[0].value[0].image, [{ id: 'm', path: 'https://u/x.jpg' }]);
});

test('đọc ảnh từ cả 2 kiểu kết quả Gemini', () => {
  assert.equal(extractImage({ steps: [{ type: 'model_output', content: [{ type: 'image', data: 'QQ==', mime_type: 'image/jpeg' }] }] }).data, 'QQ==');
  assert.equal(extractImage({ candidates: [{ content: { parts: [{ inlineData: { data: 'Qg==', mimeType: 'image/png' } }] } }] }).data, 'Qg==');
  assert.equal(extractImage({}), null);
});

// Chạy trọn quy trình với các API giả lập trên máy (không gọi dịch vụ thật).
test('chạy trọn quy trình với API giả lập', async () => {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    calls.push({ method: req.method, url: req.url, headers: req.headers, raw });
    res.setHeader('content-type', 'application/json');
    if (req.url === '/jobs') {
      return res.end(JSON.stringify({ success: true, data: [{ id: 7, ten_cong_ty: 'Công ty A', dia_chi: 'KCN Đồng Văn 3, Hà Nam', luong_co_ban: '6000000' }] }));
    }
    if (req.url.startsWith('/anthropic/v1/messages')) {
      const out = { post_text: '🌻 TUYỂN CÔNG NHÂN\n✅ Lương cơ bản 6.000.000đ/tháng', image_prompt: 'Vietnamese factory workers', image_headline: 'TUYỂN CÔNG NHÂN' };
      return res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }], usage: { input_tokens: 1, output_tokens: 1 } }));
    }
    if (req.url === '/gemini/interactions') {
      return res.end(JSON.stringify({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'image', data: Buffer.from('jpegbytes').toString('base64'), mime_type: 'image/jpeg' }] }] }));
    }
    if (req.url === '/postiz/upload') return res.end(JSON.stringify({ id: 'media1', path: 'https://uploads.postiz.com/x.jpg' }));
    if (req.url === '/postiz/posts') return res.end(JSON.stringify([{ postId: 'p1', integration: 'fb1' }]));
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, '../src/index.js')], {
      env: {
        PATH: process.env.PATH,
        ANTHROPIC_API_KEY: 'test-anthropic', ANTHROPIC_BASE_URL: `${base}/anthropic`,
        GEMINI_API_KEY: 'test-gemini', GEMINI_API_BASE: `${base}/gemini`,
        POSTIZ_API_KEY: 'test-postiz', POSTIZ_API_URL: `${base}/postiz`, POSTIZ_INTEGRATION_ID: 'fb1',
        JOBS_SOURCE_URL: `${base}/jobs`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', () => {});
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('exit', resolve);
  });
  server.close();

  assert.equal(code, 0);
  const claude = calls.find((c) => c.url.startsWith('/anthropic/v1/messages'));
  const sent = JSON.parse(claude.raw);
  assert.equal(sent.model, 'claude-opus-5-5');
  assert.equal(sent.fallbacks, 'default');
  assert.equal(sent.output_config.format.type, 'json_schema');
  assert.match(claude.raw, /6\.000\.000đ\/tháng/);

  const gem = calls.find((c) => c.url === '/gemini/interactions');
  assert.equal(gem.headers['x-goog-api-key'], 'test-gemini');
  assert.equal(JSON.parse(gem.raw).model, 'gemini-nano-banana-2.1');

  const up = calls.find((c) => c.url === '/postiz/upload');
  assert.equal(up.headers.authorization, 'test-postiz');
  assert.match(up.headers['content-type'], /multipart\/form-data/);

  const post = JSON.parse(calls.find((c) => c.url === '/postiz/posts').raw);
  assert.equal(post.type, 'draft');
  assert.equal(post.posts[0].integration.id, 'fb1');
  assert.equal(post.posts[0].value[0].image[0].path, 'https://uploads.postiz.com/x.jpg');
});
