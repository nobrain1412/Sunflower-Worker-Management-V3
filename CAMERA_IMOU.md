# Camera cổng Imou + nhận diện khuôn mặt (khung)

Đây là **khung** để nối camera Imou ở cổng vào app. Phần gọi API Imou viết theo tài liệu công khai nhưng **chưa được thử với tài khoản thật** — xem bảng "Chưa kiểm chứng" bên dưới. Khi chưa điền khoá Imou, toàn bộ phần camera tự tắt, app chạy như cũ.

PR này nối tiếp PR khoá cổng Tuya (`KHOA_CONG_TUYA.md`): luật "người lạ" dùng nhật ký mở khoá vân tay của khoá Tuya.

## Làm được gì

- **Danh sách camera**: tên, địa chỉ, `deviceId` + kênh Imou, gắn với một khoá cổng.
- **Đồng bộ báo động chuyển động** (kèm ảnh chụp) từ Imou mỗi `IMOU_SYNC_PHUT` phút, không trùng lặp, có giới hạn số lần gọi mỗi tháng.
- **Đồng ý của công nhân**: phải ghi nhận đồng ý (ngày, người ghi, số văn bản) **trước** khi lưu bất kỳ ảnh mặt nào. Rút đồng ý được bất cứ lúc nào.
- **Đăng ký khuôn mặt**: tải ảnh lên hoặc chọn từ ảnh camera gần đây, cắt khung mặt ngay trên trình duyệt.
- **Nhận diện**: so ảnh chụp ở cổng với mặt đã đăng ký (bộ nhận diện cắm rời, mặc định tắt).
- **Cảnh báo người lạ**: có mặt nhưng không khớp ai, **và** không có lần mở khoá vân tay hợp lệ trong ±`CAMERA_CUA_SO_PHUT` phút → tạo cảnh báo "Có người lạ ở cổng, cần kiểm tra" kèm ảnh, đẩy thông báo lên điện thoại admin. Admin đánh dấu "Là người quen" hoặc "Xác nhận người lạ".
- Chỉ **admin** xem được trang Camera (quản lý KTX không thấy).

## Riêng tư

| Dữ liệu | Lưu thế nào | Khi nào xoá |
|---|---|---|
| Ảnh mặt đăng ký + vector | Chỉ khi công nhân có đồng ý còn hiệu lực | **Xoá hẳn** (không phải xoá mềm) ngay khi rút đồng ý; tự xoá khi công nhân nghỉ việc hoặc bị xoá (kiểm tra mỗi giờ) |
| Ảnh chụp ở cổng khớp với công nhân | **Không giữ ảnh**, chỉ giữ thời gian + tên | — |
| Ảnh chụp không khớp ai / không thấy mặt | Giữ để admin xem cảnh báo | Sau `CAMERA_GIU_ANH_NGAY` ngày (mặc định 7) |
| Ảnh xem trên trình duyệt | Trả về kèm `Cache-Control: no-store` | — |

Không ghi ảnh, vector hay CCCD vào log. Việc thu thập dữ liệu khuôn mặt cần văn bản đồng ý riêng của từng người (Nghị định 13/2023 về bảo vệ dữ liệu cá nhân) — app chỉ lưu **số văn bản**, bản giấy do công ty giữ.

## Cách cài (khi có tài khoản)

1. Đăng ký tài khoản nhà phát triển tại open.imoulife.com, tạo App → lấy **AppId** và **AppSecret**.
2. Gắn camera vào cùng tài khoản Imou đó (hoặc chia quyền cho App), ghi lại **deviceId** (số serial) và kênh (camera đơn thường là `0`).
3. Điền vào biến môi trường Railway:
   ```
   IMOU_APP_ID=...
   IMOU_APP_SECRET=...
   IMOU_REGION=sg        # chọn đúng khu vực tài khoản
   ```
4. Vào **Camera cổng → Camera**, thêm camera, chọn khoá cổng gắn với nó.
5. Bấm **Đồng bộ ngay** ở đầu trang để thử. Kết quả và lỗi (nếu có) hiện ngay trên thẻ camera.
6. Bật nhận diện: dựng dịch vụ nhận diện (mục dưới), rồi đặt `NHAN_DIEN_MAT=http`, `NHAN_DIEN_MAT_URL`, `NHAN_DIEN_MAT_KHOA`. Sau đó bấm **Tính lại** ở tab Đăng ký mặt để tạo vector cho ảnh đã lưu.

## Bộ nhận diện (vì sao không nhúng thư viện)

Thư viện nhận diện mặt chạy được trong Node (face-api.js + tfjs-node, onnxruntime) cần file mô hình 10–100 MB và thư viện native, làm image backend nặng, build trên Railway chậm và dễ lỗi. Vì vậy khung tách phần này ra sau một giao diện (`services/camera/nhanDienMat.js`):

| `NHAN_DIEN_MAT` | Ý nghĩa |
|---|---|
| `tat` (mặc định) | Không nhận diện. Vẫn lưu sự kiện và ảnh, không tạo cảnh báo người lạ. |
| `http` | Gọi dịch vụ riêng (ví dụ Python + InsightFace/face_recognition chạy trên Railway service khác). |
| `gia` | Vector giả để thử. **Tự tắt khi `NODE_ENV=production`.** |

Hợp đồng của dịch vụ `http`:

```
POST {NHAN_DIEN_MAT_URL}
Authorization: Bearer {NHAN_DIEN_MAT_KHOA}
{ "anh_base64": "...", "kieu": "jpeg" | "png" }

→ 200 { "vector": [0.12, -0.03, ...] }        // một mặt rõ nhất
→ 200 { "khong_co_mat": true }                // không thấy mặt
```

App so vector bằng cosine, khớp khi độ giống ≥ `NHAN_DIEN_MAT_NGUONG` (mặc định 0.6, chỉnh theo mô hình). Đổi mô hình thì bấm **Tính lại** vì vector cũ không so được với vector mới.

## Luật người lạ và độ trễ

Nhật ký khoá Tuya được đồng bộ theo lịch (mặc định mỗi vài giờ), nên lúc camera báo, có thể chưa có log mở khoá tương ứng. Vì vậy sự kiện "không khớp" được đặt **chờ xét** cho tới khi khoá gắn với camera đã đồng bộ qua thời điểm sự kiện + cửa sổ. Trong lúc chờ, app gọi đồng bộ khoá sớm tối đa mỗi `CAMERA_GOI_DONG_BO_KHOA_PHUT` phút (mặc định 60, `off` để tắt vì tốn lượt gọi Tuya). Sự kiện được xét luôn nếu camera không gắn khoá, Tuya đang tắt, hoặc đã chờ quá 24 giờ.

Nghĩa là thông báo người lạ có thể đến **muộn tới khoảng 1 giờ**. Muốn nhanh hơn thì giảm số phút, đổi lại tốn lượt gọi Tuya.

Có chuyển động mà không thấy mặt (xe, mèo, người quay lưng) **không** báo, trừ khi bật `CAMERA_NGUOI_LA_KHONG_THAY_MAT=on`.

## Hạn mức gọi API

Mỗi camera, mỗi lần đồng bộ: 1 lần lấy token (dùng lại tới khi hết hạn) + 1 lần mỗi trang báo động (tối đa `IMOU_SO_TRANG_TOI_DA`, mỗi trang 30) + 1 lần tải mỗi ảnh. Ví dụ 2 camera, 10 phút/lần, trung bình 2 lần gọi: 2 × 144 × 30 × 2 ≈ 17.000 lần/tháng. Khi chạm `IMOU_GIOI_HAN_GOI_THANG` app dừng đồng bộ đến đầu tháng sau.

## Chưa kiểm chứng (cần thử với tài khoản thật)

| Phần | Đang giả định | Ở đâu |
|---|---|---|
| Ký request | `sign = MD5("time:{t},nonce:{n},appSecret:{s}")`, body `{system:{ver,appId,sign,time,nonce},id,params}` | `services/imou/imouClient.js` |
| Lấy token | phương thức `accessToken`, trả `accessToken` + `expireTime` (giây) | `imouClient.js` |
| Mã lỗi token hết hạn | `TK1002`, `TK1003`, `TK1004`, `TK1006` | `imouClient.js` (`MA_LOI_TOKEN`) |
| Đọc báo động | `getAlarmMessage`, tham số `deviceId`, `channelId`, `beginTime`/`endTime` dạng `yyyy-MM-dd HH:mm:ss` giờ VN, `count` ≤ 30, `nextAlarmId` | `services/imou/docBaoDong.js` |
| Trường trong báo động | `alarmId`, `time`/`localDate`, `type`, `picurlArray`/`thumbUrl` | `docBaoDong.js` (`chuanHoaBaoDong`) |
| URL theo khu vực | `openapi-sg/fk/or.easy4ip.com`, `openapi.lechange.cn`, `openapi.easy4ip.com` | `services/imou/cauHinhImou.js` |
| Ảnh có mã hoá không | Giả định ảnh tải thẳng được qua https. Nếu camera bật mã hoá ảnh, cần thêm bước giải mã bằng mật khẩu thiết bị. | `docBaoDong.js` (`taiAnh`) |

Lỗi từ Imou được ghi vào thẻ camera (`loi_dong_bo`) để dễ dò khi thử.

## Thử bằng dữ liệu giả

```
IMOU_MOCK=1 TUYA_MOCK=1 NHAN_DIEN_MAT=gia npm run dev
```

Camera giả sinh báo động mỗi ngày lúc 06:45, 06:50, 10:13, 11:20, 14:30, 17:40, 21:40 với các mặt "mat-1", "mat-2", "la-1"… Đăng ký một ảnh mặt chụp từ camera rồi đồng bộ lại để thấy khớp/không khớp. **Không bao giờ bật `IMOU_MOCK` hay `NHAN_DIEN_MAT=gia` trên production.**

Kiểm thử tự động: `node backend/scripts/test-camera.js` (không cần DB) và `node backend/scripts/test-camera-db.js` (cần `DATABASE_URL`).
