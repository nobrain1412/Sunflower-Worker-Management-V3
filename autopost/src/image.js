// Nano Banana (Gemini image) tạo ảnh từ prompt. Gọi REST bằng fetch, key ở GEMINI_API_KEY.

function buildPrompt(imagePrompt, headline) {
  const text = headline
    ? `The only text in the image is the Vietnamese headline "${headline}", spelled exactly with correct diacritics. No other words, numbers or logos.`
    : 'No text, numbers or logos in the image.';
  return `${imagePrompt}\n\n${text} Photorealistic, bright, clean, suitable for a Facebook recruitment post.`;
}

// Tìm ảnh base64 trong kết quả, chấp nhận cả kiểu Interactions API lẫn generateContent.
export function extractImage(body) {
  if (body?.output_image?.data) {
    return { data: body.output_image.data, mimeType: body.output_image.mime_type || 'image/jpeg' };
  }
  for (const step of body?.steps || []) {
    for (const block of step?.content || []) {
      if (block?.type === 'image' && block.data) {
        return { data: block.data, mimeType: block.mime_type || 'image/jpeg' };
      }
    }
  }
  for (const cand of body?.candidates || []) {
    for (const part of cand?.content?.parts || []) {
      const inline = part.inlineData || part.inline_data;
      if (inline?.data) return { data: inline.data, mimeType: inline.mimeType || inline.mime_type || 'image/png' };
    }
  }
  return null;
}

async function callInteractions(prompt, cfg) {
  return fetch(`${cfg.geminiApiBase}/interactions`, {
    method: 'POST',
    headers: { 'x-goog-api-key': cfg.geminiApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: cfg.geminiImageModel,
      input: [{ type: 'text', text: prompt }],
      response_format: {
        type: 'image',
        mime_type: 'image/jpeg',
        aspect_ratio: cfg.imageAspectRatio,
        image_size: cfg.imageSize,
      },
    }),
  });
}

async function callGenerateContent(prompt, cfg) {
  return fetch(`${cfg.geminiApiBase}/models/${cfg.geminiImageModel}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': cfg.geminiApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio: cfg.imageAspectRatio, imageSize: cfg.imageSize },
      },
    }),
  });
}

export async function generateImage(imagePrompt, headline, cfg) {
  const prompt = buildPrompt(imagePrompt, headline);
  let res = cfg.geminiEndpoint === 'generateContent'
    ? await callGenerateContent(prompt, cfg)
    : await callInteractions(prompt, cfg);

  // Nếu endpoint Interactions không có cho tài khoản/model này thì thử generateContent.
  if (res.status === 404 && cfg.geminiEndpoint !== 'generateContent') {
    res = await callGenerateContent(prompt, cfg);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || JSON.stringify(body).slice(0, 300);
    throw new Error(`Nano Banana lỗi ${res.status}: ${msg}`);
  }
  const img = extractImage(body);
  if (!img) throw new Error('Nano Banana không trả về ảnh (có thể bị bộ lọc an toàn chặn prompt)');
  return { buffer: Buffer.from(img.data, 'base64'), mimeType: img.mimeType };
}
