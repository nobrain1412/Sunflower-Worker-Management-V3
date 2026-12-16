# Khoá cổng vân tay Tuya → nhật ký ra vào công nhân

Phần này là **khung**: chạy được khi chưa có khoá, nhưng các đường dẫn API, tên trường
và mã sự kiện của Tuya **chưa được thử với khoá thật**. Chỗ nào chưa kiểm chứng đều ghi
`[CHƯA KIỂM CHỨNG]` trong code. Khi có Access ID/Secret, thử bằng API Explorer rồi sửa
theo mục "Cần kiểm chứng" bên dưới.

## Chức năng

- Đồng bộ log mở khoá vài lần mỗi ngày (mặc định 07:00, 12:00, 18:00, 22:00 giờ VN), có nút
  "Đồng bộ ngay" cho admin. Không trùng lượt (khoá theo khoá + mã sự kiện).
- Nhiều khoá, mỗi khoá có tên, địa chỉ, Device ID, chiều vào/ra, gắn KTX nếu có.
- Gán số vân tay (hoặc thẻ, mật khẩu, khuôn mặt) của từng khoá cho công nhân. Gán sau vẫn
  nhận lại các lượt cũ từ ngày bắt đầu.
- Ghi cả lần **không nhận diện được** (sai vân tay, sai mật khẩu, sai thẻ) dưới dạng sự kiện
  không có người; báo "cần kiểm tra" khi sai N lần trong M phút trên cùng khoá.
- Phân tích: công nhân đang làm mà mở cổng **trong giờ làm** (ca của công nhân → ca của công
  ty → ca mặc định; trừ ngày nghỉ, bỏ qua vài phút đầu/cuối ca) thì tạo cảnh báo
  "cần kiểm tra" và gửi thông báo đẩy cho admin và người có quyền KTX. Cảnh báo **không phải
  kết luận**: người xem đánh dấu "Có lý do" hoặc "Xác nhận không đi làm".
- Màn hình: menu "Ra vào cổng" (nhật ký, cảnh báo, gán số, khoá, giờ làm) và thẻ "Ra vào cổng"
  trên hồ sơ công nhân.

## Dữ liệu lưu

Chỉ lưu **thời điểm, khoá, loại mở khoá và số thứ tự vân tay/thẻ** trên khoá. Không lưu ảnh
hay mẫu vân tay; mẫu vân tay nằm trong khoá, Tuya cũng không trả về.

## Cài đặt (làm 1 lần)

1. Đăng ký <https://platform.tuya.com>, tạo Cloud project (Smart Home, gói IoT Core Trial).
   Chọn **data center** trùng với tài khoản app Smart Life / Tuya đang quản lý khoá.
2. Trong project: Devices → Link App Account → quét QR bằng app để kéo khoá vào project.
3. Service API: bật **IoT Core** và **Smart Lock** (tên có thể khác tuỳ thời điểm).
4. Copy Access ID, Access Secret vào biến môi trường (xem `backend/.env.example`):
   `TUYA_ACCESS_ID`, `TUYA_ACCESS_SECRET`, `TUYA_REGION` (cn, us, us-e, eu, eu-w, in).
5. Vào app → "Ra vào cổng" → tab "Khoá": thêm khoá, dán Device ID, ghi địa chỉ.
6. Bấm "Đồng bộ ngay". Các số vân tay chưa gán hiện ở tab "Gán số vân tay".

Thiếu Access ID hoặc Secret thì tính năng tự tắt, app vẫn chạy bình thường, màn hình báo
thiếu biến nào.

## Hạn mức gọi API

Gói Trial giới hạn số lần gọi mỗi tháng. App đếm từng lần gọi (`khoa_cong_goi_api`) và dừng
đồng bộ khi chạm `TUYA_GIOI_HAN_GOI_THANG` (mặc định 3000). Mỗi lần đồng bộ một khoá tốn
khoảng 2 lần gọi lấy log (mở khoá + cảnh báo) cộng số trang, và lấy token khi hết hạn.
4 lần/ngày × vài khoá vẫn thấp hơn nhiều so với hạn mức.

## Cần kiểm chứng với khoá thật

| Mục | Ở đâu trong code |
| --- | --- |
| Cách ký HMAC-SHA256 (chuỗi ký, header) | `services/tuya/tuyaClient.js` → `kyYeuCau` |
| Lấy và làm mới token (`/v1.0/token?grant_type=1`, `/v1.0/token/{refresh}`) | `tuyaClient.js` |
| Mã lỗi token hết hạn (1010, 1011, 1012) | `tuyaClient.js` |
| Đường dẫn log mở khoá `/v1.0/devices/{device_id}/door-lock/open-logs` | `docLogKhoa.js`, biến `TUYA_PATH_LOG_MO_KHOA` |
| Đường dẫn log cảnh báo `.../door-lock/alarm-logs` | `docLogKhoa.js`, biến `TUYA_PATH_LOG_CANH_BAO` |
| Tham số trang và thời gian (`page_no`, `page_size`, `start_time`, `end_time` theo ms) | `docLogKhoa.js` |
| Tên trường kết quả (`logs`/`list`, `has_more`, `update_time`, `status`) | `docLogKhoa.js` → `bocDanhSach`, `chuanHoaBanGhi` |
| Mã DP (`unlock_fingerprint`, `unlock_card`, `alarm_lock` = `wrong_finger`…) | `docLogKhoa.js` → `MA_MO_KHOA` |
| Khoá có ghi lần sai vân tay lên cloud không | tuỳ đời khoá; không có thì tab cảnh báo sai nhiều lần luôn trống |
| URL từng data center | `cauHinhTuya.js` → `VUNG` |

Cách thử: trong Tuya Developer → Cloud → API Explorer, gọi API log của khoá với Device ID
thật, so với các mục trên. Đường dẫn có thể đổi bằng biến môi trường, không cần sửa code.

## Thử khi chưa có khoá

Đặt `TUYA_MOCK=1` trên máy local (không bật trên production): app sinh dữ liệu giả có quy
luật (vân tay số 1–4 sáng và chiều, số 3 lúc 10:12, 3 lần sai vân tay lúc 15:01–15:03).

```
node backend/scripts/test-khoa-cong.js      # không cần DB
node backend/scripts/test-khoa-cong-db.js   # cần DATABASE_URL, dùng dữ liệu giả
```
