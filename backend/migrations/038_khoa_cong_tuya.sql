-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  Migration 038: khoá cổng vân tay (Tuya) — log ra vào + cảnh báo  ║
-- ║  - khoa_cong: danh sách khoá (tên, địa chỉ, device id Tuya)       ║
-- ║  - khoa_cong_van_tay: số vân tay trên từng khoá ↔ công nhân        ║
-- ║  - khoa_cong_log: lần mở khoá (chỉ giờ, khoá, số vân tay)          ║
-- ║  - khoa_cong_ca_lam / _ap_dung_ca / _ngay_nghi: giờ làm để phân tích║
-- ║  - khoa_cong_canh_bao: mở cổng trong giờ làm → cần kiểm tra        ║
-- ║  - khoa_cong_goi_api: đếm số lần gọi API Tuya theo tháng           ║
-- ║  KHÔNG lưu dữ liệu sinh trắc học. Additive — không đụng bảng cũ.  ║
-- ╚══════════════════════════════════════════════════════════════════╝
BEGIN;

CREATE TABLE IF NOT EXISTS khoa_cong (
  id                 SERIAL PRIMARY KEY,
  ten                VARCHAR(100) NOT NULL,
  dia_chi            TEXT,
  -- Device ID của khoá trên Tuya (xem trong Tuya Developer → Devices). NULL = chưa nối.
  tuya_device_id     VARCHAR(64),
  -- Khoá này ghi nhận chiều nào khi mở bằng vân tay
  chieu              VARCHAR(10) NOT NULL DEFAULT 'vao'
                     CHECK (chieu IN ('vao', 'ra', 'khong_ro')),
  ktx_id             INT REFERENCES ky_tuc_xa(id) ON DELETE RESTRICT,
  -- Có dùng khoá này để phân tích "mở cổng trong giờ làm" không
  kiem_tra_gio_lam   BOOLEAN NOT NULL DEFAULT TRUE,
  dang_hoat_dong     BOOLEAN NOT NULL DEFAULT TRUE,
  -- Trạng thái đồng bộ
  dong_bo_den        TIMESTAMPTZ,
  lan_dong_bo_luc    TIMESTAMPTZ,
  ket_qua_dong_bo    VARCHAR(10) CHECK (ket_qua_dong_bo IN ('ok', 'loi')),
  loi_dong_bo        TEXT,
  so_ban_ghi_moi     INT NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at         TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_khoa_cong_device
  ON khoa_cong(tuya_device_id) WHERE deleted_at IS NULL AND tuya_device_id IS NOT NULL;
CREATE TRIGGER trg_khoa_cong_updated_at BEFORE UPDATE ON khoa_cong
  FOR EACH ROW EXECUTE FUNCTION fn_update_updated_at();

CREATE TABLE IF NOT EXISTS khoa_cong_van_tay (
  id             SERIAL PRIMARY KEY,
  khoa_cong_id   INT NOT NULL REFERENCES khoa_cong(id) ON DELETE RESTRICT,
  loai_mo_khoa   VARCHAR(20) NOT NULL DEFAULT 'van_tay'
                 CHECK (loai_mo_khoa IN ('van_tay', 'the', 'mat_khau', 'khuon_mat')),
  -- Số thứ tự vân tay/thẻ do khoá cấp (VD: 5). Không phải ảnh hay mẫu vân tay.
  ma_so          VARCHAR(32) NOT NULL,
  cong_nhan_id   INT NOT NULL REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  tu_ngay        DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
  ghi_chu        TEXT,
  created_by     INT REFERENCES users(id) ON DELETE RESTRICT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_khoa_cong_van_tay_active
  ON khoa_cong_van_tay(khoa_cong_id, loai_mo_khoa, ma_so) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_khoa_cong_van_tay_cn
  ON khoa_cong_van_tay(cong_nhan_id) WHERE deleted_at IS NULL;
CREATE TRIGGER trg_khoa_cong_van_tay_updated_at BEFORE UPDATE ON khoa_cong_van_tay
  FOR EACH ROW EXECUTE FUNCTION fn_update_updated_at();

CREATE TABLE IF NOT EXISTS khoa_cong_log (
  id             SERIAL PRIMARY KEY,
  khoa_cong_id   INT NOT NULL REFERENCES khoa_cong(id) ON DELETE RESTRICT,
  thoi_gian      TIMESTAMPTZ NOT NULL,
  -- mo_khoa: mở thành công; khong_nhan_dien: vân tay/thẻ/mật khẩu sai, khoá không
  -- nhận ra (không có công nhân); canh_bao_khoa: báo động khác (cạy khoá, pin yếu...)
  loai_su_kien   VARCHAR(20) NOT NULL DEFAULT 'mo_khoa'
                 CHECK (loai_su_kien IN ('mo_khoa', 'khong_nhan_dien', 'canh_bao_khoa')),
  -- Mã báo động gốc của khoá (VD: wrong_finger, pry) — chỉ với 2 loại sự kiện sau
  ma_canh_bao    VARCHAR(40),
  loai_mo_khoa   VARCHAR(20) NOT NULL
                 CHECK (loai_mo_khoa IN ('van_tay', 'the', 'mat_khau', 'khuon_mat',
                                         'tu_xa', 'chia_khoa', 'nut_trong', 'khac')),
  ma_so          VARCHAR(32),
  chieu          VARCHAR(10) NOT NULL DEFAULT 'vao' CHECK (chieu IN ('vao', 'ra', 'khong_ro')),
  cong_nhan_id   INT REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  van_tay_id     INT REFERENCES khoa_cong_van_tay(id) ON DELETE RESTRICT,
  -- Băm (khoá + thời gian + mã sự kiện) để đồng bộ lại không bị trùng
  ma_su_kien     VARCHAR(64) NOT NULL,
  nguon          VARCHAR(10) NOT NULL DEFAULT 'tuya' CHECK (nguon IN ('tuya', 'mock')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (khoa_cong_id, ma_su_kien)
);
CREATE INDEX IF NOT EXISTS idx_khoa_cong_log_tg ON khoa_cong_log(thoi_gian DESC);
CREATE INDEX IF NOT EXISTS idx_khoa_cong_log_cn ON khoa_cong_log(cong_nhan_id, thoi_gian DESC);
CREATE INDEX IF NOT EXISTS idx_khoa_cong_log_chua_gan
  ON khoa_cong_log(khoa_cong_id, loai_mo_khoa, ma_so)
  WHERE cong_nhan_id IS NULL AND loai_su_kien = 'mo_khoa';
CREATE INDEX IF NOT EXISTS idx_khoa_cong_log_loai ON khoa_cong_log(loai_su_kien, thoi_gian DESC);

-- Ca làm việc dùng để phân tích. Ca qua đêm: gio_ket_thuc < gio_bat_dau.
CREATE TABLE IF NOT EXISTS khoa_cong_ca_lam (
  id               SERIAL PRIMARY KEY,
  ten              VARCHAR(100) NOT NULL,
  gio_bat_dau      TIME NOT NULL,
  gio_ket_thuc     TIME NOT NULL,
  -- Thứ áp dụng (ISO: 1 = thứ Hai … 7 = Chủ nhật), tính theo ngày bắt đầu ca
  ngay_trong_tuan  SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5,6}',
  -- Bỏ qua N phút đầu và cuối ca (đi muộn / về sớm một chút không tính)
  phut_dem         SMALLINT NOT NULL DEFAULT 15 CHECK (phut_dem BETWEEN 0 AND 180),
  la_mac_dinh      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at       TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_khoa_cong_ca_mac_dinh
  ON khoa_cong_ca_lam(la_mac_dinh) WHERE la_mac_dinh AND deleted_at IS NULL;
CREATE TRIGGER trg_khoa_cong_ca_lam_updated_at BEFORE UPDATE ON khoa_cong_ca_lam
  FOR EACH ROW EXECUTE FUNCTION fn_update_updated_at();

INSERT INTO khoa_cong_ca_lam (ten, gio_bat_dau, gio_ket_thuc, la_mac_dinh)
SELECT 'Ca hành chính', '08:00', '17:00', TRUE
 WHERE NOT EXISTS (SELECT 1 FROM khoa_cong_ca_lam);

-- Gán ca cho 1 công ty hoặc 1 công nhân. ca_lam_id NULL = KHÔNG phân tích.
-- Thứ tự ưu tiên: công nhân → công ty → ca mặc định.
CREATE TABLE IF NOT EXISTS khoa_cong_ap_dung_ca (
  id            SERIAL PRIMARY KEY,
  cong_nhan_id  INT REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  cong_ty_id    INT REFERENCES cong_ty(id) ON DELETE RESTRICT,
  ca_lam_id     INT REFERENCES khoa_cong_ca_lam(id) ON DELETE RESTRICT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((cong_nhan_id IS NULL) <> (cong_ty_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_khoa_cong_ap_dung_cn
  ON khoa_cong_ap_dung_ca(cong_nhan_id) WHERE cong_nhan_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_khoa_cong_ap_dung_ct
  ON khoa_cong_ap_dung_ca(cong_ty_id) WHERE cong_ty_id IS NOT NULL;

-- Ngày nghỉ chung (lễ, Tết, công ty cho nghỉ) → không phân tích ngày đó
CREATE TABLE IF NOT EXISTS khoa_cong_ngay_nghi (
  id          SERIAL PRIMARY KEY,
  ngay        DATE NOT NULL UNIQUE,
  ten         VARCHAR(100),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS khoa_cong_canh_bao (
  id            SERIAL PRIMARY KEY,
  -- gio_lam: công nhân mở cổng trong giờ làm
  -- sai_nhieu_lan: khoá không nhận diện được nhiều lần liên tiếp trong thời gian ngắn
  loai          VARCHAR(20) NOT NULL DEFAULT 'gio_lam'
                CHECK (loai IN ('gio_lam', 'sai_nhieu_lan')),
  -- Log gây ra cảnh báo (với sai_nhieu_lan: lần sai cuối của chuỗi)
  log_id        INT NOT NULL UNIQUE REFERENCES khoa_cong_log(id) ON DELETE RESTRICT,
  cong_nhan_id  INT REFERENCES cong_nhan(id) ON DELETE RESTRICT,
  so_lan        INT NOT NULL DEFAULT 1,
  khoa_cong_id  INT NOT NULL REFERENCES khoa_cong(id) ON DELETE RESTRICT,
  thoi_gian     TIMESTAMPTZ NOT NULL,
  ten_ca        VARCHAR(100),
  CHECK (loai <> 'gio_lam' OR cong_nhan_id IS NOT NULL),
  -- can_kiem_tra: chưa xem; hop_le: có lý do (nghỉ giữa ca, nghỉ phép...);
  -- khong_di_lam: đã xác nhận không đi làm
  trang_thai    VARCHAR(20) NOT NULL DEFAULT 'can_kiem_tra'
                CHECK (trang_thai IN ('can_kiem_tra', 'hop_le', 'khong_di_lam')),
  ghi_chu       TEXT,
  xu_ly_boi     INT REFERENCES users(id) ON DELETE RESTRICT,
  xu_ly_luc     TIMESTAMPTZ,
  da_thong_bao  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_khoa_cong_canh_bao_tt ON khoa_cong_canh_bao(trang_thai, thoi_gian DESC);
CREATE INDEX IF NOT EXISTS idx_khoa_cong_canh_bao_cn ON khoa_cong_canh_bao(cong_nhan_id, thoi_gian DESC);
CREATE TRIGGER trg_khoa_cong_canh_bao_updated_at BEFORE UPDATE ON khoa_cong_canh_bao
  FOR EACH ROW EXECUTE FUNCTION fn_update_updated_at();

CREATE TABLE IF NOT EXISTS khoa_cong_goi_api (
  thang       CHAR(7) PRIMARY KEY,   -- 'YYYY-MM'
  so_lan      INT NOT NULL DEFAULT 0,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMIT;
