// Chạy 1 lần rồi thoát (Railway cron gọi theo lịch):
// chọn công ty → Claude viết bài + prompt ảnh → Nano Banana tạo ảnh → lưu BẢN NHÁP vào Postiz.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from './config.js';
import { fetchJobs, pickJob } from './jobs.js';
import { writePost } from './writer.js';
import { generateImage } from './image.js';
import { uploadImage, createDraft } from './postiz.js';

async function main() {
  const cfg = loadConfig();
  const jobs = await fetchJobs(cfg.jobsSourceUrl);
  const job = pickJob(jobs, { jobId: cfg.jobId, skipJobIds: cfg.skipJobIds, timeZone: cfg.timeZone });
  console.log(`[autopost] Công ty hôm nay: #${job.id} ${job.ten_cong_ty} (${jobs.length} công ty đang tuyển)`);

  const post = await writePost(job, cfg);
  console.log('[autopost] Đã viết bài:\n' + post.post_text);

  const image = await generateImage(post.image_prompt, post.image_headline, cfg);
  console.log(`[autopost] Đã tạo ảnh (${Math.round(image.buffer.length / 1024)} KB)`);

  if (cfg.dryRun) {
    await mkdir(cfg.outDir, { recursive: true });
    const ext = image.mimeType.includes('png') ? 'png' : 'jpg';
    await writeFile(path.join(cfg.outDir, 'post.txt'), post.post_text + '\n\n---\nPrompt ảnh: ' + post.image_prompt + '\n');
    await writeFile(path.join(cfg.outDir, `image.${ext}`), image.buffer);
    console.log(`[autopost] DRY_RUN: đã lưu vào ${cfg.outDir}, không gửi Postiz`);
    return;
  }

  const media = await uploadImage(cfg, image.buffer, image.mimeType);
  const result = await createDraft(cfg, post.post_text, media);
  console.log('[autopost] Đã lưu BẢN NHÁP vào Postiz, chờ duyệt:', JSON.stringify(result));
}

main().catch((err) => {
  console.error('[autopost] LỖI:', err.message);
  process.exitCode = 1;
});
