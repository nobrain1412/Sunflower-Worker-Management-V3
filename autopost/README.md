# Sunflower Autopost

Mỗi sáng 8:00 (giờ Việt Nam), service này tự làm 4 việc rồi dừng:

1. Lấy danh sách công ty đang tuyển từ `vieclamsunflower.vn/api/tuyen-dung` và chọn 1 công ty (xoay vòng mỗi ngày một công ty).
2. **Claude** viết bài đăng tiếng Việt theo kiểu bài tuyển dụng của Sunflower, kèm prompt ảnh.
3. **Nano Banana** (Gemini) tạo ảnh từ prompt đó.
4. Đưa ảnh lên **Postiz** và lưu bài thành **BẢN NHÁP** ở fanpage "Tuyển Dụng Sunflower".

Service **không bao giờ tự đăng hay tự lên lịch**. Bạn mở Postiz, xem bản nháp, sửa nếu cần, rồi tự bấm lên lịch hoặc đăng.

## An toàn nội dung

- Claude chỉ được dùng thông tin có trong dữ liệu công ty, không bịa phúc lợi.
- Số lương nhập sai trên web (vd `5,6đ`, `60.000.000đ`) sẽ bị bỏ, bài ghi "liên hệ để biết chi tiết".
- Bài có cụm từ hay khiến Meta từ chối (vd "không cần giấy tờ", "thưởng nóng", "nhận lương ngay", "đặt cọc") sẽ bị viết lại; vẫn còn thì dừng, không lưu nháp. Danh sách ở `src/safety.js`.
- Ảnh không có logo công ty thật, chỉ có tiêu đề ngắn kiểu "TUYỂN CÔNG NHÂN". Nano Banana đôi khi viết sai dấu tiếng Việt, nên hãy nhìn kỹ chữ trên ảnh trước khi đăng.

## Cài đặt trên Railway (khoảng 10 phút)

Service này chạy riêng, **không đụng tới web WorkerOS đang chạy**.

1. Trong project Railway hiện có: **+ New → GitHub Repo →** chọn repo này.
2. Mở service mới → **Settings**:
   - **Root Directory**: `/autopost`
   - **Config File Path**: `/autopost/railway.json` (Railway không tự tìm file này theo Root Directory)
   - Kiểm tra **Cron Schedule** hiện `0 1 * * *` (= 8:00 sáng giờ Việt Nam; Railway tính giờ theo UTC). Nếu trống, gõ vào tay.
   - Đổi tên service thành `autopost` cho dễ nhận.
3. **Variables** của service `autopost` (không phải service web):

   | Biến | Lấy ở đâu |
   |---|---|
   | `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com) → Get API key. Cần bật thanh toán (billing) thì mới tạo ảnh được. |
   | `ANTHROPIC_API_KEY` | [Claude Console](https://console.anthropic.com) → API Keys (tính phí riêng, không dùng chung gói Claude Pro/Max). |
   | `POSTIZ_API_KEY` | Postiz → Settings → Public API |
   | `POSTIZ_INTEGRATION_ID` | `cmtt9clzm04jtlm0y7l3x7wo7` (fanpage Tuyển Dụng Sunflower) |
   | `CONTACT_PHONE` | Số điện thoại muốn in cuối bài |

   Key chỉ dán vào Railway Variables. Đừng gửi key qua chat hay commit vào git.
4. Chạy thử ngay, không cần chờ 8:00: thêm biến `DRY_RUN=1`, rồi vào **Deployments → Deploy** (hoặc nút chạy cron ngay nếu Railway hiện). Xem **Logs**: sẽ thấy tên công ty, nội dung bài và dòng "Đã tạo ảnh".
5. Xoá `DRY_RUN`, chạy lại. Mở Postiz: bài nằm ở dạng **Draft**, có ảnh. Duyệt rồi tự đăng.

## Chạy thử trên máy

```bash
cd autopost
npm install
cp .env.example .env      # rồi điền key vào .env
npm run dry-run           # bài + ảnh lưu vào thư mục out/
npm test                  # kiểm tra code, không gọi dịch vụ thật
```

## Chi phí ước tính

Mỗi lần chạy gọi Claude 1 lần (~0,03 USD với `claude-opus-5-5`) và Nano Banana 1 lần (vài xu USD một ảnh 1K). Mỗi ngày 1 bài, tổng khoảng 1–3 USD/tháng. Postiz Public API giới hạn 30 lần gọi/giờ; mỗi bài dùng 2 lần.

## Tuỳ chỉnh

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `JOB_ID` | | Ép đăng 1 công ty cụ thể |
| `SKIP_JOB_IDS` | | Bỏ qua các công ty (id cách nhau bởi dấu phẩy) |
| `POSTIZ_MADE_WITH_AI` | `false` | Gắn nhãn "Tạo bằng AI" trên Facebook |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Model viết bài |
| `GEMINI_IMAGE_MODEL` | `gemini-nano-banana-2.1` | Model tạo ảnh (vd `gemini-3-pro-image` cho ảnh đẹp hơn, đắt hơn) |
| `IMAGE_ASPECT_RATIO` | `4:5` | Tỉ lệ ảnh (4:5 hợp bảng tin Facebook) |
| `GEMINI_ENDPOINT` | `interactions` | Đổi thành `generateContent` nếu Google báo lỗi endpoint |

Đổi giờ chạy: sửa `cronSchedule` trong `railway.json` (giờ UTC, giờ Việt Nam trừ 7).
