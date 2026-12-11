// Claude viết nội dung bài đăng + prompt ảnh cho Nano Banana.
import Anthropic from '@anthropic-ai/sdk';
import { findBannedPhrases, sanePay } from './safety.js';

const SYSTEM = `Bạn viết bài đăng tuyển dụng công nhân nhà máy cho fanpage "{BRAND}" (Hà Nam, Ninh Bình).

Giọng văn: gần gũi, rõ ràng, dễ đọc trên điện thoại, như các bài tuyển dụng công nhân ở Việt Nam.
Bố cục bài:
- Dòng tiêu đề viết HOA, có 1-2 emoji (vd 🌻 🏭).
- Vài dòng ngắn bắt đầu bằng ✅ cho các ý chính: công việc, mức lương, địa điểm.
- Một dòng 📍 địa chỉ, một dòng 📞 liên hệ.
- 2-4 hashtag cuối bài (vd #vieclamhanam #tuyendungcongnhan).
- Tổng cộng khoảng 60-120 từ.

Quy tắc bắt buộc:
- CHỈ dùng thông tin có trong dữ liệu được đưa. Không bịa phúc lợi, phụ cấp, xe đưa đón, ký túc xá, thưởng hay giờ làm nếu dữ liệu không có.
- Không có mức lương trong dữ liệu thì không ghi số tiền; viết "Lương thưởng hấp dẫn, liên hệ để biết chi tiết".
- Không dùng các cụm từ hay bị Meta coi là tuyển dụng lừa đảo: "không cần giấy tờ/hồ sơ/CCCD", "giữ giấy tờ", "đặt cọc", "phí", "thưởng nóng", "thưởng ký hợp đồng", "nhận tiền/lương ngay", "cam kết thu nhập", "bao đậu", "100%", "việc nhẹ lương cao", "xuất khẩu lao động".
- Không phân biệt tuổi, giới tính, vùng miền. Không hứa hẹn chắc chắn.
- Không viết hoa cả bài, chỉ tiêu đề.

Prompt ảnh (image_prompt, viết bằng tiếng Anh) cho mô hình tạo ảnh:
- Ảnh quảng cáo tuyển dụng sạch sẽ, chuyên nghiệp: công nhân Việt Nam mặc đồng phục gọn gàng làm việc trong nhà máy hiện đại, sáng sủa, an toàn; tông màu vàng hoa hướng dương làm điểm nhấn.
- Người trong ảnh là người minh hoạ chung, không giống người thật nào; không có logo, tên hay nhãn hiệu của công ty thật.
- Nếu có chữ trên ảnh thì chỉ đúng nguyên văn tiêu đề ngắn trong image_headline (tiếng Việt có dấu), không thêm chữ, số, số điện thoại hay giá tiền nào khác.

image_headline: tối đa 4 từ tiếng Việt viết HOA, vd "TUYỂN CÔNG NHÂN".`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    post_text: { type: 'string', description: 'Nội dung bài đăng, xuống dòng bằng \\n' },
    image_prompt: { type: 'string' },
    image_headline: { type: 'string' },
  },
  required: ['post_text', 'image_prompt', 'image_headline'],
  additionalProperties: false,
};

export function buildJobFacts(job, cfg) {
  const pay = sanePay(job);
  return {
    cong_ty: job.ten_cong_ty,
    dia_chi: job.dia_chi || null,
    ...pay,
    mo_ta_cong_viec: job.mo_ta_cong_viec || null,
    lien_he_dien_thoai: cfg.contactPhone || null,
    website: cfg.contactLink || null,
  };
}

export async function writePost(job, cfg, client = new Anthropic()) {
  const facts = buildJobFacts(job, cfg);
  const system = SYSTEM.replace('{BRAND}', cfg.brandName);
  const messages = [{
    role: 'user',
    content: `Dữ liệu công ty đang tuyển (JSON):\n${JSON.stringify(facts, null, 2)}\n\nViết bài đăng Facebook và prompt ảnh theo đúng quy tắc.`,
  }];

  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await client.beta.messages.create({
      model: cfg.anthropicModel,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: cfg.claudeEffort,
        format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
      },
      system,
      messages,
    });

    if (response.stop_reason === 'refusal') {
      throw new Error(`Claude từ chối viết bài (${response.stop_details?.category ?? 'không rõ'})`);
    }
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let out;
    try {
      out = JSON.parse(text);
    } catch {
      throw new Error('Claude trả về JSON không hợp lệ');
    }

    const banned = findBannedPhrases(out.post_text);
    if (!banned.length) return { ...out, facts };

    // Có cụm từ cấm: yêu cầu viết lại 1 lần.
    messages.push({ role: 'assistant', content: text });
    messages.push({
      role: 'user',
      content: `Bài có cụm từ không được dùng: ${banned.join(', ')}. Viết lại toàn bộ, bỏ hẳn các ý đó.`,
    });
  }
  throw new Error('Bài viết vẫn còn cụm từ bị cấm sau khi viết lại, dừng để không lưu nháp sai');
}
