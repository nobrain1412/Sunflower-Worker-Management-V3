// Ra vào cổng: log mở khoá vân tay (Tuya), việc cần kiểm tra, gán vân tay, cài đặt.
// Chạy được cả khi chưa có khoá Tuya: chỉ là chưa có dữ liệu mới.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useKhoaCongTrangThai, useDongBoKhoaCong } from '../../hooks/useKhoaCong';
import NhatKy from './NhatKy';
import CanhBao from './CanhBao';
import GanVanTay from './GanVanTay';
import CaiDatKhoa from './CaiDatKhoa';
import CaiDatGioLam from './CaiDatGioLam';
import { fmtNgayGio, S } from './chung';

const TABS = [
  ['nhat-ky', 'Nhật ký ra vào'],
  ['canh-bao', 'Cần kiểm tra'],
  ['gan', 'Gán vân tay'],
  ['khoa', 'Khoá'],
  ['gio-lam', 'Giờ làm'],
];

function TrangThai() {
  const { isAdmin } = useAuth();
  const { data } = useKhoaCongTrangThai();
  const dongBo = useDongBoKhoaCong();
  const [msg, setMsg] = useState('');
  const tt = data?.data;
  if (!tt) return null;
  const khoaNoi = tt.khoa.filter((k) => k.dang_hoat_dong && (k.tuya_device_id || tt.mock));
  const lanCuoi = khoaNoi.map((k) => k.lan_dong_bo_luc).filter(Boolean).sort().at(-1);
  const coLoi = khoaNoi.filter((k) => k.ket_qua_dong_bo === 'loi');

  async function chay() {
    setMsg('');
    try { const r = await dongBo.mutateAsync(); setMsg(r?.message ?? 'Đã đồng bộ'); }
    catch (e) { setMsg(e?.message ?? 'Không đồng bộ được'); }
  }

  return (
    <div style={S.card}>
      {!tt.bat && (
        <div style={{ ...S.note, color: 'var(--amber)' }}>
          Chưa nối Tuya (thiếu {tt.thieu.join(', ')}). Bạn vẫn thêm khoá, gán vân tay và cài giờ làm được;
          log sẽ về khi điền khoá Tuya vào biến môi trường.
        </div>
      )}
      {tt.mock && <div style={{ ...S.note, color: 'var(--amber)' }}>Đang chạy dữ liệu GIẢ (TUYA_MOCK) để thử. Không dùng trên máy chủ thật.</div>}
      {tt.bat && (
        <div style={S.note}>
          Tự đồng bộ lúc {tt.lich_dong_bo.length ? tt.lich_dong_bo.join(', ') : '(đang tắt)'} ·
          {' '}lần cuối {lanCuoi ? fmtNgayGio(lanCuoi) : 'chưa có'} ·
          {' '}đã gọi Tuya {tt.so_lan_goi_thang}{tt.han_muc_thang ? `/${tt.han_muc_thang}` : ''} lần tháng này
        </div>
      )}
      {tt.bat && !khoaNoi.length && <div style={S.note}>Chưa có khoá nào có Device ID. Thêm ở tab “Khoá”.</div>}
      {coLoi.map((k) => <div key={k.id} style={S.loi}>{k.ten}: {k.loi_dong_bo}</div>)}
      {tt.bat && isAdmin && (
        <div style={{ ...S.row, marginTop: 8 }}>
          <button className="btn-ghost" onClick={chay} disabled={dongBo.isPending}>
            {dongBo.isPending ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}
          </button>
          {msg && <span style={S.note}>{msg}</span>}
        </div>
      )}
    </div>
  );
}

export default function KhoaCong() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'nhat-ky';
  const doiTab = (k) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', k); return n; }, { replace: true });

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: 12 }}>
      <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700 }}>Ra vào cổng</h2>
      <TrangThai />
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 10 }}>
        {TABS.map(([k, ten]) => (
          <button key={k} className={tab === k ? 'btn-primary' : 'btn-ghost'} onClick={() => doiTab(k)} style={{ whiteSpace: 'nowrap' }}>
            {ten}
          </button>
        ))}
      </div>
      {tab === 'nhat-ky' && <NhatKy />}
      {tab === 'canh-bao' && <CanhBao />}
      {tab === 'gan' && <GanVanTay />}
      {tab === 'khoa' && <CaiDatKhoa />}
      {tab === 'gio-lam' && <CaiDatGioLam />}
    </div>
  );
}
