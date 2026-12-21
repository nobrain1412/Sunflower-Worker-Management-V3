// Hộp thư thông báo của tài khoản đang đăng nhập + nút bật thông báo đẩy.
// Thông báo đẩy trên điện thoại chỉ hiện vài dòng; danh sách đầy đủ công nhân nằm ở đây.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import BatThongBao from '../../components/BatThongBao';
import { useThongBaoList, useDanhDauDaDoc, useDocHet } from '../../hooks/useThongBao';

const LOAI = {
  nghi_viec:     ['Nghỉ việc', 'var(--red)'],
  bang_van_tay:  ['Bảng vân tay', 'var(--accent, #4f7cff)'],
  tra_dong_phuc: ['Đồng phục', 'var(--amber)'],
};

const fmtNgay = (iso) => { if (!iso) return ''; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const fmtLuc = (ts) => new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

function DanhSachCn({ tieuDe, ds }) {
  if (!ds || ds.length === 0) return null;
  return (
    <div style={{ marginTop: 8 }}>
      {tieuDe && <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{tieuDe} ({ds.length})</div>}
      {ds.map((cn) => (
        <Link key={cn.id} to={`/cong-nhan/${cn.id}`} style={S.cnRow}>
          <span>{cn.ho_ten}</span>
          <span style={S.sub}>
            {[cn.cong_ty, cn.ma_van_tay ? `mã ${cn.ma_van_tay}` : null, cn.ngay_nghi_viec ? `nghỉ ${fmtNgay(cn.ngay_nghi_viec)}` : null]
              .filter(Boolean).join(' · ')}
          </span>
        </Link>
      ))}
    </div>
  );
}

function ChiTiet({ tb }) {
  const d = tb.du_lieu || {};
  if (tb.loai === 'tra_dong_phuc') {
    return (
      <>
        <DanhSachCn tieuDe="Vừa trả đồng phục" ds={d.moi_tra} />
        <DanhSachCn tieuDe={`Đã nghỉ (trong ${d.so_ngay_chua_tra ?? 120} ngày) nhưng chưa trả`} ds={d.chua_tra} />
      </>
    );
  }
  return <DanhSachCn ds={d.cong_nhan} />;
}

export default function ThongBao() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const idMo = Number(params.get('id')) || null;
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useThongBaoList(page);
  const daDoc = useDanhDauDaDoc();
  const docHet = useDocHet();
  const [mo, setMo] = useState(idMo);
  const ds = data?.data ?? [];
  const meta = data?.meta ?? {};

  // Mở từ thông báo đẩy (?id=) → đánh dấu đã đọc luôn
  useEffect(() => {
    if (!idMo) return;
    setMo(idMo);
    const tb = ds.find((x) => x.id === idMo);
    if (tb && !tb.da_doc_at) daDoc.mutate(idMo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idMo, ds.length]);

  function bam(tb) {
    setMo(mo === tb.id ? null : tb.id);
    if (!tb.da_doc_at) daDoc.mutate(tb.id);
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <BatThongBao />

      {user?.vai_tro === 'admin' && (
        <div style={{ ...S.card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={S.sub}>Cập nhật danh sách trả đồng phục để báo vendor và quản lý.</span>
          <Link to="/dong-phuc" className="btn-ghost">Trả đồng phục →</Link>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 2px 8px' }}>
        <b>Thông báo {meta.chua_doc > 0 ? `(${meta.chua_doc} chưa đọc)` : ''}</b>
        {meta.chua_doc > 0 && (
          <button className="btn-ghost" onClick={() => docHet.mutate()} disabled={docHet.isPending}>Đánh dấu đã đọc hết</button>
        )}
      </div>

      {isLoading && <div style={S.sub}>Đang tải...</div>}
      {error && <div style={{ ...S.sub, color: 'var(--red)' }}>{error.message || 'Không tải được thông báo'}</div>}
      {!isLoading && ds.length === 0 && <div style={{ ...S.card, ...S.sub }}>Chưa có thông báo nào.</div>}

      {ds.map((tb) => {
        const [nhan, mau] = LOAI[tb.loai] ?? [tb.loai, 'var(--text2)'];
        const dangMo = mo === tb.id;
        return (
          <div key={tb.id} style={{ ...S.card, borderLeft: `3px solid ${tb.da_doc_at ? 'var(--border)' : mau}` }}>
            <button onClick={() => bam(tb)} style={S.head}>
              <span style={{ ...S.tag, color: mau }}>{nhan}</span>
              <span style={{ flex: 1, fontWeight: tb.da_doc_at ? 500 : 700 }}>{tb.tieu_de}</span>
              <span style={S.sub}>{fmtLuc(tb.created_at)}</span>
            </button>
            <div style={{ fontSize: 13, color: 'var(--text1)', marginTop: 4 }}>{tb.noi_dung}</div>
            {dangMo && <ChiTiet tb={tb} />}
            {!dangMo && <button style={S.more} onClick={() => bam(tb)}>Xem danh sách</button>}
          </div>
        );
      })}

      {(meta.total ?? 0) > page * (meta.limit ?? 30) && (
        <button className="btn-ghost" onClick={() => setPage(page + 1)}>Xem cũ hơn</button>
      )}
      {page > 1 && <button className="btn-ghost" style={{ marginLeft: 8 }} onClick={() => setPage(page - 1)}>Mới hơn</button>}
    </div>
  );
}

const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 10 },
  sub: { fontSize: 12, color: 'var(--text2)' },
  head: {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', background: 'none', border: 'none',
    padding: 0, color: 'var(--text1)', cursor: 'pointer', textAlign: 'left', fontSize: 14,
  },
  tag: { fontSize: 11, fontWeight: 700, textTransform: 'uppercase', whiteSpace: 'nowrap' },
  more: { background: 'none', border: 'none', padding: 0, marginTop: 6, color: 'var(--text2)', fontSize: 12, cursor: 'pointer', textDecoration: 'underline' },
  cnRow: {
    display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 10px', marginTop: 4,
    background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text1)',
    textDecoration: 'none', fontSize: 13,
  },
};
