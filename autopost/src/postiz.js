// Đưa ảnh lên Postiz và tạo BẢN NHÁP. Service này không bao giờ lên lịch hay đăng ngay:
// người duyệt mở Postiz, xem bài, rồi tự bấm lên lịch/đăng.

const POST_TYPE = 'draft'; // cố định, không đọc từ biến môi trường

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Postiz nhận nội dung dạng HTML, mỗi dòng một thẻ <p>.
export function toPostizHtml(text) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('');
}

async function postizFetch(cfg, path, init) {
  const res = await fetch(`${cfg.postizApiUrl}${path}`, {
    ...init,
    headers: { Authorization: cfg.postizApiKey, ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Postiz ${path} lỗi ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

export async function uploadImage(cfg, buffer, mimeType) {
  const ext = mimeType.includes('png') ? 'png' : 'jpg';
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), `sunflower-${Date.now()}.${ext}`);
  const media = await postizFetch(cfg, '/upload', { method: 'POST', body: form });
  if (!media?.path) throw new Error('Postiz không trả về đường dẫn ảnh');
  return media; // { id, path, ... }
}

export function buildDraftBody(cfg, postText, media, now = new Date()) {
  const settings = { __type: cfg.postizProvider };
  if (cfg.postizProvider === 'facebook') {
    settings.post_type = 'post';
    if (cfg.madeWithAi) settings.made_with_ai = true;
  }
  return {
    type: POST_TYPE,
    date: now.toISOString(),
    shortLink: false,
    tags: [],
    posts: [{
      integration: { id: cfg.postizIntegrationId },
      value: [{
        content: toPostizHtml(postText),
        image: media ? [{ id: media.id, path: media.path }] : [],
      }],
      settings,
    }],
  };
}

export async function createDraft(cfg, postText, media) {
  const body = buildDraftBody(cfg, postText, media);
  if (body.type !== 'draft') throw new Error('Chỉ được tạo bản nháp');
  return postizFetch(cfg, '/posts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
