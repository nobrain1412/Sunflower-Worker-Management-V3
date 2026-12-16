// Quick Access KTX trên điện thoại: tìm công nhân (tên / CCCD / SĐT) rồi
// xếp vào, trả phòng hoặc chuyển phòng bằng vài chạm.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTimNhanh, useGiuongTrong, useXepNhanh, useTraNhanh, useChuyenNhanh } from '../../hooks/useKtx';

function homNayVN() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}
const fmtNgay = (v) => { if (!v) return ''; const [y, m, d] = String(v).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const fmtTien = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
const TT = { dang_lam: 'Đang làm', moi_vao: 'Mới vào', nghi_phep: 'Nghỉ phép', nghi_viec: 'Đã nghỉ việc', doi_viec: 'Đợi việc', cho_duyet: 'Chờ duyệt' };

function ChonGiuong({ value, onChange }) {
  const { data, isLoading } = useGiuongTrong(null);
  const ds = data?.data ?? [];
  if (isLoading) return <div style={S.note}>Đang tải giường trống...</div>;
  if (!ds.length) return <div style={{ ...S.note, color: 'var(--amber)' }}>Không còn giường trống nào.</div>;
  return (
    <select className="form-input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— Chọn giường trống —</option>
      {ds.map((g) => (
        <option key={g.giuong_id} value={g.giuong_id}>
          {g.ktx_ten} · P.{g.ten_phong} · giường {g.so_thu_tu} (còn {g.suc_chua - g.so_dang_o})
        </option>
      ))}
    </select>
  );
}

function ThaoTac({ cn, onXong }) {
  const [che, setChe] = useState(null); // 'xep' | 'tra' | 'chuyen'
  const [giuong, setGiuong] = useState('');
  const [ngay, setNgay] = useState(homNayVN());
  const [err, setErr] = useState('');
  const xep = useXepNhanh();
  const tra = useTraNhanh();
  const chuyen = useChuyenNhanh();
  const dangO = !!cn.thue_phong_id;
  const coTheXep = !dangO && !cn.phong_tro_ten && cn.trang_thai !== 'nghi_viec';
  const dangChay = xep.isPending || tra.isPending || chuyen.isPending;

  async function xacNhan() {
    setErr('');
    try {
      if (che === 'xep') {
        if (!giuong) { setErr('Chọn giường trước'); return; }
        const r = await xep.mutateAsync({ giuongId: Number(giuong), cong_nhan_id: cn.id, ngay_vao: ngay });
        const nhac = r?.data?.nhac_dua_don;
        onXong(`Đã xếp ${cn.ho_ten} vào giường.${nhac ? ` Đã thêm vào danh sách đưa đi phỏng vấn ngày ${fmtNgay(nhac.ngay)}.` : ''}`);
      } else if (che === 'tra') {
        const r = await tra.mutateAsync({ thuephongId: cn.thue_phong_id, ngay_ra: ngay });
        const ct = r?.data?.chot_tien;
        onXong(`Đã trả phòng cho ${cn.ho_ten}.${ct ? ` Tiền KTX tháng ${ct.thang}: ${fmtTien(ct.tong)}${ct.thieu_hoa_don ? ' (chưa gồm điện nước vì chưa nhập hoá đơn)' : ''}.` : ''}`);
      } else if (che === 'chuyen') {
        if (!giuong) { setErr('Chọn giường mới trước'); return; }
        await chuyen.mutateAsync({ congNhanId: cn.id, giuong_id: Number(giuong), ngay_chuyen: ngay });
        onXong(`Đã chuyển ${cn.ho_ten} sang giường mới.`);
      }
      setChe(null);
    } catch (e) { setErr(e?.message ?? 'Lỗi'); }
  }

  return (
    <div>
      {!che && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {coTheXep && <button className="btn-primary" onClick={() => setChe('xep')}>Xếp vào KTX</button>}
          {dangO && <button className="btn-ghost" onClick={() => setChe('chuyen')}>Chuyển phòng</button>}
          {dangO && <button className="btn-ghost" onClick={() => setChe('tra')}>Trả phòng</button>}
        </div>
      )}
      {che && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(che === 'xep' || che === 'chuyen') && <ChonGiuong value={giuong} onChange={setGiuong} />}
          <label className="form-label">
            {che === 'xep' ? 'Ngày vào' : che === 'tra' ? 'Ngày ra' : 'Ngày chuyển'}
            <input className="form-input" type="date" value={ngay} onChange={(e) => setNgay(e.target.value)} />
          </label>
          {che === 'tra' && <div style={S.note}>Tiền phòng và điện nước tháng này sẽ được chốt tới ngày ra.</div>}
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn-primary" onClick={xacNhan} disabled={dangChay}>{dangChay ? 'Đang lưu...' : 'Xác nhận'}</button>
            <button className="btn-ghost" onClick={() => { setChe(null); setErr(''); }}>Huỷ</button>
          </div>
        </div>
      )}
      {err && <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

export default function KtxNhanh() {
  const [q, setQ] = useState('');
  const [thongBao, setThongBao] = useState('');
  const { data, isFetching } = useTimNhanh(q);
  const ds = data?.data ?? [];

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>KTX nhanh</h2>
        <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
          <Link to="/dua-don">Đưa đón</Link>
          <Link to="/ktx/chot-tien">Chốt tiền</Link>
          <Link to="/ktx">Sơ đồ phòng</Link>
        </div>
      </div>
      <input className="form-input" autoFocus inputMode="search" placeholder="Tìm tên, CCCD hoặc số điện thoại"
        value={q} onChange={(e) => { setQ(e.target.value); setThongBao(''); }} style={{ fontSize: 16 }} />
      {thongBao && <div style={{ ...S.card, borderColor: 'var(--green)', marginTop: 10 }}>{thongBao}</div>}
      {q.trim().length < 2 && <div style={{ ...S.note, marginTop: 10 }}>Gõ ít nhất 2 ký tự để tìm.</div>}
      {isFetching && <div style={{ ...S.note, marginTop: 10 }}>Đang tìm...</div>}
      {!isFetching && q.trim().length >= 2 && ds.length === 0 && <div style={{ ...S.note, marginTop: 10 }}>Không tìm thấy ai.</div>}
      <div style={{ marginTop: 10 }}>
        {ds.map((cn) => (
          <div key={cn.id} style={S.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <b>{cn.ho_ten}</b>
              <span style={{ fontSize: 12, color: cn.trang_thai === 'nghi_viec' ? 'var(--red)' : 'var(--text2)' }}>{TT[cn.trang_thai] ?? cn.trang_thai}</span>
            </div>
            <div style={S.note}>
              {cn.so_dien_thoai && <a href={`tel:${cn.so_dien_thoai}`}>{cn.so_dien_thoai}</a>}
              {cn.ten_cong_ty ? ` · ${cn.ten_cong_ty}` : ''}
            </div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              {cn.thue_phong_id
                ? `Đang ở ${cn.ktx_ten} · P.${cn.ten_phong} · giường ${cn.so_giuong} từ ${fmtNgay(cn.ngay_vao)}`
                : cn.phong_tro_ten ? `Đang ở phòng trọ ${cn.phong_tro_ten}` : 'Chưa ở KTX'}
            </div>
            <ThaoTac cn={cn} onXong={(m) => setThongBao(m)} />
          </div>
        ))}
      </div>
    </div>
  );
}

const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 10 },
  note: { fontSize: 12, color: 'var(--text2)' },
};
