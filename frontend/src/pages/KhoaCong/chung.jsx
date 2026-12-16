// Phần dùng chung cho các màn hình khoá cổng: định dạng giờ VN, nhãn, chọn công nhân.
import { useState } from 'react';
import { useTimNhanh } from '../../hooks/useKtx';

const TZ = 'Asia/Ho_Chi_Minh';

export function homNayVN(offset = 0) {
  const s = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

export function fmtGio(v) {
  if (!v) return '';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(v));
}
export function fmtNgay(v) {
  if (!v) return '';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(v));
}
export function fmtNgayGio(v) {
  if (!v) return '';
  return `${fmtGio(v)} · ${fmtNgay(v)}`;
}
export function ngayCuaLog(v) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(v));
}

export const LOAI_MO = {
  van_tay: 'Vân tay', the: 'Thẻ', mat_khau: 'Mật khẩu', khuon_mat: 'Khuôn mặt',
  tu_xa: 'Mở từ xa', chia_khoa: 'Chìa khoá', nut_trong: 'Nút bên trong', khac: 'Khác',
};
export const CHIEU = { vao: ['Vào', 'var(--green)'], ra: ['Ra', 'var(--amber)'], khong_ro: ['—', 'var(--text3)'] };
export const TT_CANH_BAO = {
  can_kiem_tra: ['Cần kiểm tra', 'var(--amber)'],
  hop_le: ['Có lý do', 'var(--green)'],
  khong_di_lam: ['Không đi làm', 'var(--red)'],
};
export const CANH_BAO_KHOA = {
  pry: 'Cạy khoá', low_battery: 'Pin yếu', unclosed_time: 'Cửa chưa đóng',
  tongue_bad: 'Lưỡi khoá kẹt', shock: 'Va đập',
};

export function moTaLog(l) {
  if (l.loai_su_kien === 'khong_nhan_dien') return `${LOAI_MO[l.loai_mo_khoa] || 'Vân tay'} không nhận diện được`;
  if (l.loai_su_kien === 'canh_bao_khoa') return `Báo động: ${CANH_BAO_KHOA[l.ma_canh_bao] || l.ma_canh_bao || 'khác'}`;
  const so = l.ma_so ? ` số ${l.ma_so}` : '';
  return `${LOAI_MO[l.loai_mo_khoa] || l.loai_mo_khoa}${so}`;
}

export function Nhan({ mau, children }) {
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, color: mau, border: `1px solid ${mau}`, borderRadius: 6,
      padding: '1px 6px', whiteSpace: 'nowrap',
    }}>{children}</span>
  );
}

// Ô tìm công nhân (tên / CCCD / SĐT) → gọi onChon({ id, ho_ten })
export function ChonCongNhan({ value, onChon, placeholder = 'Tìm công nhân (tên, CCCD, SĐT)' }) {
  const [q, setQ] = useState('');
  const { data, isFetching } = useTimNhanh(q);
  const ds = data?.data ?? [];
  if (value) {
    return (
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <b style={{ fontSize: 13 }}>{value.ho_ten}</b>
        <button type="button" className="btn-ghost" onClick={() => onChon(null)}>Đổi</button>
      </div>
    );
  }
  return (
    <div>
      <input className="form-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {q.trim().length >= 2 && (
        <div style={{ maxHeight: 220, overflowY: 'auto', marginTop: 4 }}>
          {isFetching && !ds.length && <div style={S.note}>Đang tìm...</div>}
          {!isFetching && !ds.length && <div style={S.note}>Không thấy ai.</div>}
          {ds.map((cn) => (
            <button type="button" key={cn.id} style={S.dong} onClick={() => { onChon({ id: cn.id, ho_ten: cn.ho_ten }); setQ(''); }}>
              <span>{cn.ho_ten}</span>
              <span style={S.note}>{cn.ten_phong ? `P.${cn.ten_phong}` : cn.ten_cong_ty || ''}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 10 },
  note: { fontSize: 12, color: 'var(--text2)' },
  title: { fontWeight: 700, fontSize: 13, marginBottom: 8 },
  loi: { color: 'var(--red)', fontSize: 12, marginTop: 4 },
  row: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  dong: {
    display: 'flex', justifyContent: 'space-between', gap: 8, width: '100%', textAlign: 'left',
    background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px',
    marginTop: 4, color: 'var(--text1)', cursor: 'pointer', fontSize: 13,
  },
  mono: { fontFamily: "'JetBrains Mono', monospace" },
};
