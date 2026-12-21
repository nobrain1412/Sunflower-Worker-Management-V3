// Khung bật / tắt thông báo đẩy trên thiết bị đang dùng (mọi tài khoản).
// Trình duyệt chỉ cho xin quyền khi người dùng bấm nút → quyền luôn xin từ nút "Bật thông báo".
import { useEffect, useState } from 'react';
import { usePushTrangThaiChung, useGuiThuChung } from '../hooks/useThongBao';
import { hoTroThongBao, laIphoneChuaCaiApp, dangKyHienTai, batThongBao, tatThongBao } from '../utils/webPush';

export default function BatThongBao() {
  const { data: ttRes, refetch } = usePushTrangThaiChung();
  const tt = ttRes?.data;
  const guiThu = useGuiThuChung();
  const [daBat, setDaBat] = useState(false);
  const [dangXuLy, setDangXuLy] = useState(false);
  const [msg, setMsg] = useState('');
  const iphoneChuaCai = hoTroThongBao() ? laIphoneChuaCaiApp() : /iPhone|iPad|iPod/.test(navigator.userAgent || '');
  const biChan = typeof Notification !== 'undefined' && Notification.permission === 'denied';

  useEffect(() => { dangKyHienTai().then((s) => setDaBat(!!s)).catch(() => {}); }, []);

  async function bat() {
    setMsg(''); setDangXuLy(true);
    try { await batThongBao(tt?.vapid_public_key); setDaBat(true); refetch(); setMsg('Đã bật thông báo trên máy này.'); }
    catch (e) { setMsg(e?.message ?? 'Không bật được thông báo'); }
    finally { setDangXuLy(false); }
  }
  async function tat() {
    setMsg(''); setDangXuLy(true);
    try { await tatThongBao(); setDaBat(false); refetch(); setMsg('Đã tắt thông báo trên máy này.'); }
    catch (e) { setMsg(e?.message ?? 'Không tắt được thông báo'); }
    finally { setDangXuLy(false); }
  }
  async function thu() {
    setMsg('');
    try { const r = await guiThu.mutateAsync(); setMsg(r?.message ?? 'Đã gửi'); }
    catch (e) { setMsg(e?.message ?? 'Không gửi được'); }
  }

  return (
    <div style={S.card}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>Nhận thông báo trên điện thoại / máy tính</div>
      <div style={S.note}>
        Báo khi công nhân của bạn nghỉ việc, khi có bảng vân tay mới và khi cập nhật danh sách trả đồng phục.
      </div>
      {tt && !tt.bat && (
        <div style={{ ...S.note, marginTop: 6 }}>Máy chủ chưa bật thông báo đẩy. Thông báo vẫn có trong danh sách bên dưới.</div>
      )}
      {tt?.bat && (
        <div style={{ ...S.note, marginTop: 6 }}>
          {daBat ? 'Máy này đang nhận thông báo.' : 'Máy này chưa nhận thông báo.'} Tài khoản của bạn có {tt.so_thiet_bi} thiết bị đã bật.
        </div>
      )}
      {iphoneChuaCai && (
        <div style={{ ...S.note, marginTop: 6 }}>
          Trên iPhone (iOS 16.4 trở lên): bấm nút Chia sẻ → “Thêm vào MH chính”, mở app từ biểu tượng trên màn hình chính rồi bấm “Bật thông báo”.
        </div>
      )}
      {!iphoneChuaCai && !hoTroThongBao() && (
        <div style={{ ...S.note, marginTop: 6 }}>Trình duyệt này không nhận được thông báo đẩy. Hãy dùng Chrome trên Android hoặc máy tính.</div>
      )}
      {biChan && !daBat && (
        <div style={{ ...S.note, marginTop: 6 }}>Bạn đã chặn thông báo cho trang này. Hãy mở cài đặt trang web của trình duyệt và cho phép thông báo.</div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        {tt?.bat && hoTroThongBao() && !iphoneChuaCai && (daBat
          ? <button className="btn-ghost" onClick={tat} disabled={dangXuLy}>Tắt trên máy này</button>
          : <button className="btn-primary" onClick={bat} disabled={dangXuLy}>{dangXuLy ? 'Đang bật...' : 'Bật thông báo'}</button>)}
        {tt?.bat && daBat && <button className="btn-ghost" onClick={thu} disabled={guiThu.isPending}>Gửi thử</button>}
      </div>
      {msg && <div style={{ ...S.note, marginTop: 8, color: 'var(--text1)' }}>{msg}</div>}
    </div>
  );
}

const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 14, marginBottom: 12 },
  note: { fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 },
};
