// Camera cổng (Imou): sự kiện chuyển động, cảnh báo người lạ, đăng ký khuôn mặt có đồng ý, danh sách camera.
// Chỉ admin. Chạy được khi chưa nối Imou: chỉ là chưa có sự kiện.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCameraTrangThai, useDongBoCamera } from '../../hooks/useCamera';
import { fmtNgayGio, S } from '../KhoaCong/chung';
import SuKien from './SuKien';
import CanhBao from './CanhBao';
import DangKyMat from './DangKyMat';
import DanhSachCamera from './DanhSachCamera';

const TABS = [['canh-bao', 'Người lạ'], ['su-kien', 'Sự kiện'], ['dang-ky', 'Đăng ký mặt'], ['camera', 'Camera']];
const CHE_DO = { tat: 'đang tắt', gia: 'bộ GIẢ để thử', http: 'dịch vụ riêng' };

function TrangThai({ tt }) {
  const dongBo = useDongBoCamera();
  const [msg, setMsg] = useState('');
  const camNoi = tt.camera.filter((c) => c.dang_hoat_dong && (c.imou_device_id || tt.mock));
  const lanCuoi = camNoi.map((c) => c.lan_dong_bo_luc).filter(Boolean).sort().at(-1);
  async function chay() {
    setMsg('');
    try { const r = await dongBo.mutateAsync(); setMsg(r?.message ?? 'Đã đồng bộ'); } catch (e) { setMsg(e?.message ?? 'Không đồng bộ được'); }
  }
  return (
    <div style={S.card}>
      {!tt.bat && <div style={{ ...S.note, color: 'var(--amber)' }}>Chưa nối Imou (thiếu {tt.thieu.join(', ')}). Vẫn thêm camera và đăng ký mặt được.</div>}
      {tt.mock && <div style={{ ...S.note, color: 'var(--amber)' }}>Đang chạy dữ liệu GIẢ (IMOU_MOCK) để thử. Không dùng trên máy chủ thật.</div>}
      <div style={S.note}>
        Nhận diện khuôn mặt: {CHE_DO[tt.nhan_dien.che_do] ?? tt.nhan_dien.che_do}
        {tt.nhan_dien.che_do === 'tat' && ' (chưa so khớp mặt và chưa báo người lạ)'}
        {' '}· ảnh camera giữ {tt.giu_anh_ngay} ngày
      </div>
      {tt.nhan_dien.canh_bao.map((c) => <div key={c} style={S.loi}>{c}</div>)}
      {tt.bat && (
        <div style={S.note}>
          {tt.chu_ky_phut ? `Tự đồng bộ mỗi ${tt.chu_ky_phut} phút` : 'Tự đồng bộ đang tắt'} · lần cuối {lanCuoi ? fmtNgayGio(lanCuoi) : 'chưa có'} ·
          {' '}đã gọi Imou {tt.so_lan_goi_thang}{tt.han_muc_thang ? `/${tt.han_muc_thang}` : ''} lần tháng này
        </div>
      )}
      {camNoi.filter((c) => c.ket_qua_dong_bo === 'loi').map((c) => <div key={c.id} style={S.loi}>{c.ten}: {c.loi_dong_bo}</div>)}
      {tt.bat && (
        <div style={{ ...S.row, marginTop: 8 }}>
          <button className="btn-ghost" onClick={chay} disabled={dongBo.isPending}>{dongBo.isPending ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}</button>
          {msg && <span style={S.note}>{msg}</span>}
        </div>
      )}
    </div>
  );
}

export default function Camera() {
  const [params, setParams] = useSearchParams();
  const { data } = useCameraTrangThai();
  const tt = data?.data;
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'canh-bao';
  const doiTab = (k) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', k); return n; }, { replace: true });
  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: 12 }}>
      <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700 }}>Camera cổng</h2>
      {tt && <TrangThai tt={tt} />}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 10 }}>
        {TABS.map(([k, ten]) => (
          <button key={k} className={tab === k ? 'btn-primary' : 'btn-ghost'} onClick={() => doiTab(k)} style={{ whiteSpace: 'nowrap' }}>{ten}</button>
        ))}
      </div>
      {tab === 'canh-bao' && <CanhBao />}
      {tab === 'su-kien' && <SuKien />}
      {tab === 'dang-ky' && <DangKyMat nhanDien={tt?.nhan_dien} />}
      {tab === 'camera' && <DanhSachCamera />}
    </div>
  );
}
