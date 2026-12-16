-- 037: Hai cách tính tiền phòng KTX + bảng chốt tiền khi công nhân nghỉ.
--
-- phong.cach_tinh_tien:
--   'theo_phong'     (mặc định, giữ cho mọi phòng đang có): tiền phòng là giá CẢ PHÒNG
--                    mỗi tháng. Mỗi ngày, tiền phòng của ngày đó chia đều cho số người
--                    đang ở hôm đó.
--   'theo_dau_nguoi' : tiền phòng là giá MỖI NGƯỜI mỗi tháng, tính theo số ngày ở.
-- Cột phong.tien_phong và hoa_don_ktx.tien_phong giữ nguyên, chỉ đổi ý nghĩa theo cách tính.
BEGIN;

ALTER TABLE phong
  ADD COLUMN IF NOT EXISTS cach_tinh_tien VARCHAR(20) NOT NULL DEFAULT 'theo_phong';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_phong_cach_tinh_tien') THEN
    ALTER TABLE phong ADD CONSTRAINT chk_phong_cach_tinh_tien
      CHECK (cach_tinh_tien IN ('theo_phong', 'theo_dau_nguoi'));
  END IF;
END $$;

-- Chốt tiền KTX của công nhân trong tháng họ nghỉ (từ đầu tháng tới ngày trả phòng).
-- chi_tiet: mảng từng lượt ở (phòng, từ ngày, đến ngày, số ngày, các khoản tiền).
-- thieu_hoa_don = TRUE khi có phòng chưa nhập hoá đơn điện nước tháng đó: tiền điện
-- nước tạm là 0 và được tính lại khi nhập hoá đơn.
CREATE TABLE IF NOT EXISTS chot_tien_ktx (
  id             SERIAL PRIMARY KEY,
  cong_nhan_id   INT NOT NULL REFERENCES cong_nhan(id) ON DELETE CASCADE,
  thang          SMALLINT NOT NULL,
  nam            SMALLINT NOT NULL,
  ngay_ra        DATE NOT NULL,
  so_ngay        INT NOT NULL DEFAULT 0,
  tien_phong     NUMERIC(14,2) NOT NULL DEFAULT 0,
  tien_dien      NUMERIC(14,2) NOT NULL DEFAULT 0,
  tien_nuoc      NUMERIC(14,2) NOT NULL DEFAULT 0,
  tong           NUMERIC(14,2) NOT NULL DEFAULT 0,
  thieu_hoa_don  BOOLEAN NOT NULL DEFAULT FALSE,
  chi_tiet       JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cong_nhan_id, thang, nam)
);
CREATE INDEX IF NOT EXISTS idx_chot_tien_ktx_thang ON chot_tien_ktx(nam, thang);

DROP TRIGGER IF EXISTS trg_chot_tien_ktx_updated_at ON chot_tien_ktx;
CREATE TRIGGER trg_chot_tien_ktx_updated_at BEFORE UPDATE ON chot_tien_ktx
  FOR EACH ROW EXECUTE FUNCTION fn_update_updated_at();

COMMIT;
