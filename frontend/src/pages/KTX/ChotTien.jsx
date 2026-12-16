// Danh sách tiền KTX đã chốt cho người nghỉ / trả phòng trong tháng.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useChotTienThang, useTinhLaiChotTien } from '../../hooks/useKtx';

const fmtTien = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
const fmtNgay = (v) => { if (!v) return ''; const [y, m, d] = String(v).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const CACH = { theo_phong: 'chia theo phòng', theo_dau_nguoi: 'theo đầu người' };

export default function ChotTienKtx() {
  const now = new Date();
  const [thang, setThang] = useState(now.getMonth() + 1);
  const [nam, setNam] = useState(now.getFullYear());
  const { data, isLoading } = useChotTienThang(thang, nam);
  const tinhLai = useTinhLaiChotTien();
  const [err, setErr] = useState('');
  const ds = data?.data ?? [];
  const tong = ds.reduce((s, r) => s + Number(r.tong || 0), 0);

  function doiThang(n) {
    let t = thang + n, y = nam;
    if (t < 1) { t = 12; y -= 1; } if (t > 12) { t = 1; y += 1; }
    setThang(t); setNam(y);
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Chốt tiền KTX khi nghỉ</h2>
        <Link to="/ktx" style={{ fontSize: 13 }}>← KTX</Link>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <button className="btn-ghost" onClick={() => doiThang(-1)}>‹</button>
        <b>Tháng {thang}/{nam}</b>
        <button className="btn-ghost" onClick={() => doiThang(1)}>›</button>
        <span style={{ marginLeft: 'auto', fontSize: 13 }}>Tổng: <b>{fmtTien(tong)}</b></span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
        Tính từ đầu tháng tới ngày ra, theo số ngày ở. Điện nước chỉ có khi phòng đã nhập hoá đơn tháng đó, và tự cập nhật khi nhập.
      </div>
      {isLoading && <div>Đang tải...</div>}
      {!isLoading && ds.length === 0 && <div style={{ fontSize: 13, color: 'var(--text2)' }}>Tháng này chưa có ai nghỉ hoặc trả phòng KTX.</div>}
      {err && <div style={{ color: 'var(--red)', fontSize: 12 }}>{err}</div>}
      {ds.map((r) => (
        <div key={r.id} style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <b>{r.ho_ten}</b>
            <b>{fmtTien(r.tong)}</b>
          </div>
          <div style={S.note}>
            Ra ngày {fmtNgay(r.ngay_ra)} · {r.so_ngay} ngày
            {r.so_dien_thoai && <> · <a href={`tel:${r.so_dien_thoai}`}>{r.so_dien_thoai}</a></>}
          </div>
          {(r.chi_tiet || []).map((c) => (
            <div key={c.thue_phong_id} style={{ ...S.note, marginTop: 4 }}>
              {c.ktx_ten} · P.{c.ten_phong} ({CACH[c.cach_tinh_tien] ?? c.cach_tinh_tien}): {fmtNgay(c.tu_ngay)} → {fmtNgay(c.den_ngay)},
              phòng {fmtTien(c.tien_phong)}, điện {fmtTien(c.tien_dien)}, nước {fmtTien(c.tien_nuoc)}
            </div>
          ))}
          {r.thieu_hoa_don && <div style={{ ...S.note, color: 'var(--amber)', marginTop: 4 }}>Chưa gồm điện nước: phòng chưa nhập hoá đơn tháng này.</div>}
          <button className="btn-ghost" style={{ marginTop: 6 }} disabled={tinhLai.isPending}
            onClick={async () => { setErr(''); try { await tinhLai.mutateAsync(r.cong_nhan_id); } catch (e) { setErr(e?.message ?? 'Lỗi'); } }}>
            Tính lại
          </button>
        </div>
      ))}
    </div>
  );
}

const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 10 },
  note: { fontSize: 12, color: 'var(--text2)' },
};
