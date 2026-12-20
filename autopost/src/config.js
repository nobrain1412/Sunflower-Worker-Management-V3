// Đọc cấu hình từ biến môi trường. Không có giá trị bí mật nào nằm trong code.
// Các key (GEMINI_API_KEY, ANTHROPIC_API_KEY, POSTIZ_API_KEY) đặt trong
// Railway → service autopost → Variables.

function env(name, fallback = '') {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

export function loadConfig() {
  const dryRun = ['1', 'true', 'yes'].includes(env('DRY_RUN').toLowerCase());

  const cfg = {
    dryRun,
    timeZone: env('TIME_ZONE', 'Asia/Ho_Chi_Minh'),

    // Nguồn danh sách công ty đang tuyển (API công khai của web Sunflower)
    jobsSourceUrl: env('JOBS_SOURCE_URL', 'https://vieclamsunflower.vn/api/tuyen-dung'),
    jobId: env('JOB_ID'), // ép chọn 1 công ty theo id (để thử)
    skipJobIds: env('SKIP_JOB_IDS').split(',').map((s) => s.trim()).filter(Boolean),

    // Thông tin liên hệ in cuối bài
    contactPhone: env('CONTACT_PHONE'),
    contactLink: env('CONTACT_LINK', 'vieclamsunflower.vn'),
    brandName: env('BRAND_NAME', 'Việc Làm Sunflower'),

    // Claude viết bài + prompt ảnh
    anthropicModel: env('CLAUDE_MODEL', 'claude-opus-5-5'),
    claudeEffort: env('CLAUDE_EFFORT', 'medium'),

    // Nano Banana (Gemini) tạo ảnh
    geminiApiKey: env('GEMINI_API_KEY'),
    geminiApiBase: env('GEMINI_API_BASE', 'https://generativelanguage.googleapis.com/v1beta'),
    geminiImageModel: env('GEMINI_IMAGE_MODEL', 'gemini-nano-banana-2.1'),
    geminiEndpoint: env('GEMINI_ENDPOINT', 'interactions'), // interactions | generateContent
    imageAspectRatio: env('IMAGE_ASPECT_RATIO', '4:5'),
    imageSize: env('IMAGE_SIZE', '1K'),

    // Postiz: chỉ lưu BẢN NHÁP, không bao giờ tự đăng
    postizApiUrl: env('POSTIZ_API_URL', 'https://api.postiz.com/public/v1').replace(/\/+$/, ''),
    postizApiKey: env('POSTIZ_API_KEY'),
    postizIntegrationId: env('POSTIZ_INTEGRATION_ID'),
    postizProvider: env('POSTIZ_PROVIDER', 'facebook'),
    madeWithAi: ['1', 'true', 'yes'].includes(env('POSTIZ_MADE_WITH_AI').toLowerCase()),

    outDir: env('OUT_DIR', './out'),
  };

  const missing = [];
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) missing.push('ANTHROPIC_API_KEY');
  if (!cfg.geminiApiKey) missing.push('GEMINI_API_KEY');
  if (!dryRun) {
    if (!cfg.postizApiKey) missing.push('POSTIZ_API_KEY');
    if (!cfg.postizIntegrationId) missing.push('POSTIZ_INTEGRATION_ID');
  }
  if (missing.length) {
    throw new Error(`Thiếu biến môi trường: ${missing.join(', ')}`);
  }
  return cfg;
}
