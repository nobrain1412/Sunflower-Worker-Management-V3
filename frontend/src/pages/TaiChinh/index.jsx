import { useState, useMemo, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { useGiaoDichList, useTongThang, useTaoGiaoDich, useXoaGiaoDich, useDanhMuc, useTaoDanhMuc, useCapNhatDanhMuc, useCapNhatHoanTien, useGiamSatChi } from '../../hooks/useTaiChinh';
import { useTongTheoThang } from '../../hooks/useDashboard';
import { useAuth } from '../../context/AuthContext';
import { useAssignableUsers } from '../../hooks/useUsers';
import useIsMobile from '../../hooks/useIsMobile';
import { homNayVN } from '../../utils/ngayVN';

// Mới: chỉ còn 3 nhóm chính. Phân loại nhỏ chuyển sang `danh_muc_id`.
const LOAI_MAIN = ['thu', 'chi', 'tieu'];
const LOAI_ALL  = LOAI_MAIN; // chỉ filter theo 3 nhóm này

const LOAI_LABEL = {
  thu:  { label: 'Thu',  type: 'thu', color: 'var(--green)' },
  chi:  { label: 'Chi',  type: 'chi', color: 'var(--red)'   },
  tieu: { label: 'Tiêu', type: 'tieu',color: 'var(--accent)'},
  // Tương thích ngược (dữ liệu cũ)
  luong:          { label: 'Lương',         type: 'thu', color: 'var(--green)'  },
  thuong:         { label: 'Thưởng',         type: 'thu', color: 'var(--green)'  },
  phu_cap:        { label: 'Phụ cấp',       type: 'thu', color: 'var(--teal)'   },
  hoan_ung:       { label: 'Hoàn ứng',      type: 'thu', color: 'var(--teal)'   },
  khau_tru:       { label: 'Khấu trừ',      type: 'chi', color: 'var(--red)'    },
  tam_ung:        { label: 'Tạm ứng',       type: 'chi', color: 'var(--amber)'  },
  tien_phong_ktx: { label: 'Tiền phòng KTX',type: 'chi', color: 'var(--amber)'  },
  bao_hiem:       { label: 'Bảo hiểm',      type: 'chi', color: 'var(--red)'    },
  dong_phuc:      { label: 'Đồng phục',     type: 'chi', color: 'var(--amber)'  },
  phat_nghi:      { label: 'Phạt nghỉ',     type: 'chi', color: 'var(--red)'    },
  khac:           { label: 'Khác',           type: 'chi', color: 'var(--text2)'  },
};

function fmt(n) { return Number(n || 0).toLocaleString('vi-VN') + 'đ'; }

// Text tiến độ hoàn: "12.000đ/50.000đ"
function hoanText(g) {
  return `${fmt(g.so_tien_da_hoan)}/${fmt(g.so_tien)}`;
}

function MobileGiaoDichCard({ g, isVender, onDelete, onOpenHoan }) {
  const loai = LOAI_LABEL[g.loai];
  const isThu = loai?.type === 'thu';
  // Khoản tiêu không có khái niệm hoàn tiền → ẩn toàn bộ phần hoàn
  const isTieu = loai?.type === 'tieu';
  const daHoan = Number(g.so_tien_da_hoan ?? 0);
  // Khoản thu mirror (được gán từ khoản chi của user khác) → hiện tiến độ hoàn read-only
  const isMirror = isThu && g.lien_ket_id != null;

  return (
    <div style={mobile.card}>
      <div style={mobile.head}>
        <span className="pill" style={{ background: (loai?.color ?? 'var(--text3)') + '1a', color: loai?.color }}>
          {loai?.label ?? g.loai}
        </span>
        <span style={{ ...mobile.amount, color: isThu ? 'var(--green)' : 'var(--red)' }}>
          {isThu ? '+' : '-'}{fmt(g.so_tien)}
        </span>
      </div>
      <div style={mobile.metaGrid}>
        <div style={mobile.metaItem}><span style={mobile.metaLabel}>Danh mục</span><span style={mobile.metaVal}>{g.danh_muc_ten ?? '—'}</span></div>
        <div style={mobile.metaItem}><span style={mobile.metaLabel}>Ngày</span><span style={mobile.metaVal}>{g.ngay ? new Date(g.ngay).toLocaleDateString('vi-VN') : '—'}</span></div>
        <div style={{ ...mobile.metaItem, gridColumn: 'span 2' }}><span style={mobile.metaLabel}>Ghi chú</span><span style={mobile.metaVal}>{g.ghi_chu ?? '—'}</span></div>
        {(g.nguoi_nhan_ten || g.nguoi_gui_ten) && (
          <div style={{ ...mobile.metaItem, gridColumn: 'span 2' }}>
            <span style={mobile.metaLabel}>{g.nguoi_nhan_ten ? 'Gán cho' : 'Nhận từ'}</span>
            <span style={mobile.metaVal}>{g.nguoi_nhan_ten ?? g.nguoi_gui_ten}</span>
          </div>
        )}
        {((!isThu && !isTieu) || isMirror) && (
          <div style={{ ...mobile.metaItem, gridColumn: 'span 2' }}>
            <span style={mobile.metaLabel}>Đã hoàn</span>
            <span style={mobile.metaVal}>
              {g.da_hoan_tien
                ? `✓ Hoàn đủ ${g.ngay_hoan ? new Date(g.ngay_hoan).toLocaleDateString('vi-VN') : ''}`
                : daHoan > 0 ? hoanText(g) : 'Chưa hoàn'}
            </span>
          </div>
        )}
      </div>
      {!isVender && (
        <div style={mobile.actions}>
          {!isThu && !isTieu && (
            <button
              onClick={() => onOpenHoan(g)}
              style={{
                ...mobile.deleteBtn,
                color: g.da_hoan_tien ? 'var(--green)' : 'var(--accent)',
                borderColor: g.da_hoan_tien ? 'var(--green)' : 'var(--accent)',
              }}
            >
              {g.da_hoan_tien ? '✓ Đã hoàn đủ' : '↩ Hoàn tiền'}
            </button>
          )}
          <button onClick={() => onDelete(g)} style={mobile.deleteBtn}>🗑 Xoá</button>
        </div>
      )}
    </div>
  );
}

// ─── Modal thêm giao dịch ─────────────────────────────────
function AddGiaoDichModal({ onClose, isVender }) {
  const { user } = useAuth();
  const tao = useTaoGiaoDich();
  const { data: dmRes } = useDanhMuc();
  const dmList = dmRes?.data ?? [];
  // Chỉ admin/quan_ly được gán khoản chi cho user khác
  const canGan = user?.vai_tro === 'admin' || user?.vai_tro === 'quan_ly';
  const { data: userList } = useAssignableUsers(canGan);
  const ganOptions = (userList ?? []).filter((u) => u.id !== user?.id);
  const now = new Date();
  const [form, setForm] = useState({
    loai: isVender ? 'tam_ung' : 'thu', so_tien: '', ngay: homNayVN(),
    ghi_chu: '', danh_muc_id: '', nguoi_nhan_id: '',
  });
  const [err, setErr] = useState('');

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((f) => {
      const next = { ...f, [name]: value };
      // Đổi loại chính → reset danh mục + người nhận để tránh lệch
      if (name === 'loai') { next.danh_muc_id = ''; next.nguoi_nhan_id = ''; }
      return next;
    });
  }

  async function handle() {
    setErr('');
    if (!form.so_tien || parseFloat(form.so_tien) <= 0) { setErr('Vui lòng nhập số tiền hợp lệ'); return; }
    try {
      await tao.mutateAsync({
        loai: form.loai,
        so_tien: parseFloat(form.so_tien),
        ngay: form.ngay,
        ghi_chu: form.ghi_chu || undefined,
        danh_muc_id: form.danh_muc_id ? parseInt(form.danh_muc_id, 10) : undefined,
        nguoi_nhan_id: form.loai === 'chi' && form.nguoi_nhan_id
          ? parseInt(form.nguoi_nhan_id, 10) : undefined,
      });
      onClose();
    } catch (e) { setErr(e?.message ?? 'Lỗi không xác định'); }
  }

  // Hiển thị danh mục đúng theo loại chính đã chọn (thu/chi/tieu)
  const dmFiltered = dmList.filter((d) => d.loai === form.loai);

  return (
    <div style={M.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={M.modal}>
        <div style={M.title}>Thêm giao dịch</div>
        <div className="tc-modal-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label className="form-label">Loại *</label>
            <select className="form-input" name="loai" value={form.loai} onChange={handleChange} disabled={isVender}>
              {isVender ? (
                <option value="tam_ung">↓ Tạm ứng</option>
              ) : (
                <>
                  <option value="thu">↑ Thu</option>
                  <option value="chi">↓ Chi</option>
                  <option value="tieu">· Tiêu</option>
                </>
              )}
            </select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label className="form-label">Danh mục</label>
            <select className="form-input" name="danh_muc_id" value={form.danh_muc_id} onChange={handleChange}>
              <option value="">— Không chọn —</option>
              {dmFiltered.map((d) => <option key={d.id} value={d.id}>{d.ten}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label className="form-label">Số tiền *</label>
            <input className="form-input" type="number" name="so_tien" value={form.so_tien} onChange={handleChange} placeholder="0" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label className="form-label">Ngày</label>
            <input className="form-input" type="date" name="ngay" value={form.ngay} onChange={handleChange} />
          </div>
          {canGan && form.loai === 'chi' && (
            <div style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label className="form-label">Gán cho user khác (tuỳ chọn)</label>
              <select className="form-input" name="nguoi_nhan_id" value={form.nguoi_nhan_id} onChange={handleChange}>
                <option value="">— Không gán —</option>
                {ganOptions.map((u) => <option key={u.id} value={u.id}>{u.ho_ten}</option>)}
              </select>
              {form.nguoi_nhan_id && (
                <span style={{ fontSize: 11, color: 'var(--text3)' }}>
                  User được gán sẽ thấy 1 khoản thu tương ứng trong phần tài chính của họ
                </span>
              )}
            </div>
          )}
          <div style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label className="form-label">Ghi chú</label>
            <input className="form-input" name="ghi_chu" value={form.ghi_chu} onChange={handleChange} placeholder="Nội dung..." />
          </div>
        </div>
        {err && <div style={M.err}>{err}</div>}
        <div style={M.actions}>
          <button className="btn-ghost" onClick={onClose}>Hủy</button>
          <button className="btn-primary" onClick={handle} disabled={tao.isPending}>{tao.isPending ? 'Đang lưu...' : 'Thêm giao dịch'}</button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal quản lý danh mục ───────────────────────────────
function DanhMucModal({ onClose }) {
  const { data: dmRes } = useDanhMuc();
  const dmList = dmRes?.data ?? [];
  const tao = useTaoDanhMuc();
  const capNhat = useCapNhatDanhMuc();
  const [form, setForm] = useState({ ten: '', loai: 'chi', mo_ta: '' });
  const [err, setErr] = useState('');

  async function handleAdd() {
    setErr('');
    if (!form.ten.trim()) { setErr('Vui lòng nhập tên danh mục'); return; }
    try { await tao.mutateAsync(form); setForm({ ten: '', loai: 'chi', mo_ta: '' }); }
    catch (e) { setErr(e?.message ?? 'Lỗi'); }
  }

  async function handleToggleActive(dm) {
    await capNhat.mutateAsync({ id: dm.id, active: !dm.active });
  }

  return (
    <div style={M.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ ...M.modal, maxWidth: 520 }}>
        <div style={M.title}>Quản lý danh mục</div>
        {/* Thêm mới */}
        <div className="tc-category-modal-grid" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8, marginBottom: 10 }}>
          <input className="form-input" placeholder="Tên danh mục..." value={form.ten} onChange={(e) => setForm((f) => ({ ...f, ten: e.target.value }))} />
          <select className="form-input" value={form.loai} onChange={(e) => setForm((f) => ({ ...f, loai: e.target.value }))}>
            <option value="thu">Thu</option>
            <option value="chi">Chi</option>
            <option value="tieu">Tiêu</option>
          </select>
        </div>
        {err && <div style={M.err}>{err}</div>}
        <button className="btn-primary" style={{ marginBottom: 16, fontSize: 12, padding: '6px 14px' }} onClick={handleAdd} disabled={tao.isPending}>+ Thêm danh mục</button>
        {/* Danh sách */}
        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {['thu','chi','tieu'].map((loai) => {
            const items = dmList.filter((d) => d.loai === loai);
            if (!items.length) return null;
            return (
              <div key={loai} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
                  {loai === 'thu' ? '↑ Thu' : loai === 'chi' ? '↓ Chi' : '· Tiêu'}
                </div>
                {items.map((dm) => (
                  <div key={dm.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 13, color: dm.active ? 'var(--text1)' : 'var(--text3)', textDecoration: dm.active ? 'none' : 'line-through' }}>{dm.ten}</span>
                    <button style={{ fontSize: 11, color: dm.active ? 'var(--red)' : 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px' }} onClick={() => handleToggleActive(dm)}>
                      {dm.active ? 'Ẩn' : 'Kích hoạt'}
                    </button>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn-ghost" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}

const VAI_TRO_LABEL = {
  quan_ly: 'Quản lý', ke_toan: 'Kế toán', vender: 'Vender',
  cong_tac_vien: 'CTV', xem: 'Xem',
};

// Admin — bảng giám sát khoản chi của kế toán & nhân viên (không gồm 'tieu').
function GiamSatChiPanel({ list, loading, thang, nam }) {
  const tong = list.reduce((sum, g) => sum + Number(g.so_tien || 0), 0);

  if (loading) return <div style={{ padding: 24, textAlign: 'center', color: 'var(--text2)', fontSize: 13 }}>Đang tải...</div>;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: 'var(--text2)', flexWrap: 'wrap' }}>
        <span>Khoản chi của nhân viên tháng {thang}/{nam} (không gồm khoản tiêu cá nhân)</span>
        <span style={{ marginLeft: 'auto' }}>Tổng: <b style={{ color: 'var(--red)' }}>{fmt(tong)}</b> · {list.length} khoản</span>
      </div>
      {list.length === 0 ? (
        <div style={{ padding: 32, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>
          Không có khoản chi nào phù hợp bộ lọc
        </div>
      ) : (
        <div className="table-scroll" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr>
                {['Ngày', 'Nhân viên', 'Loại', 'Danh mục', 'Công nhân', 'Số tiền', 'Ghi chú'].map((h) => (
                  <th key={h} style={{ textAlign: h === 'Số tiền' ? 'right' : 'left', padding: '8px 10px', color: 'var(--text3)', fontWeight: 600, fontSize: 11, borderBottom: '1px solid var(--border2)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((g) => {
                const loai = LOAI_LABEL[g.loai];
                return (
                  <tr key={g.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', fontFamily: "'JetBrains Mono', monospace", color: 'var(--text2)' }}>
                      {g.ngay ? new Date(g.ngay).toLocaleDateString('vi-VN') : '—'}
                    </td>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                      <span style={{ color: 'var(--text1)', fontWeight: 600 }}>{g.created_by_ten ?? '—'}</span>
                      {g.created_by_vai_tro && (
                        <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--text3)' }}>
                          {VAI_TRO_LABEL[g.created_by_vai_tro] ?? g.created_by_vai_tro}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                      <span className="pill" style={{ background: (loai?.color ?? 'var(--text3)') + '1a', color: loai?.color }}>
                        {loai?.label ?? g.loai}
                      </span>
                    </td>
                    <td style={{ padding: '8px 10px', color: 'var(--text2)' }}>{g.danh_muc_ten ?? '—'}</td>
                    <td style={{ padding: '8px 10px', color: 'var(--text2)' }}>{g.cong_nhan_ten ?? '—'}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, color: 'var(--red)', whiteSpace: 'nowrap' }}>
                      {fmt(g.so_tien)}
                    </td>
                    <td style={{ padding: '8px 10px', color: 'var(--text3)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.ghi_chu ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function TaiChinh() {
  const { user, isAdmin } = useAuth();
  // CTV cũng chỉ ghi tạm ứng như vender
  const isVender = user?.vai_tro === 'vender' || user?.vai_tro === 'cong_tac_vien';
  const now = new Date();
  const [tab,           setTab]           = useState('giao-dich');
  // Bộ lọc cho tab "Chi nhân viên" (admin giám sát khoản chi của kế toán & nhân viên)
  const [gsUserId,      setGsUserId]      = useState('');
  const [gsLoai,        setGsLoai]        = useState('');
  const [gsThang,       setGsThang]       = useState(now.getMonth() + 1);
  const [gsNam,         setGsNam]         = useState(now.getFullYear());
  const [addModal,      setAddModal]      = useState(false);
  const [danhMucModal,  setDanhMucModal]  = useState(false);
  const [detailGd,      setDetailGd]      = useState(null);
  const [hoanGd,        setHoanGd]        = useState(null);
  // Bộ lọc bảng giao dịch — mặc định "" = tất cả (gom mọi tháng vào 1 bảng)
  const [filterThang,   setFilterThang]   = useState('');
  const [filterNam,     setFilterNam]     = useState('');
  const [filterLoai,    setFilterLoai]    = useState('');
  const [filterNguoiNhan, setFilterNguoiNhan] = useState('');
  const [page,          setPage]          = useState(1);

  const LIMIT = 20;

  // Đổi bất kỳ bộ lọc nào của bảng giao dịch → về trang 1
  function resetTrang() { setPage(1); }

  // Tìm kiếm theo ?q= từ thanh search Topbar — lọc theo mô tả (danh mục) / ghi chú
  const [urlParams, setUrlParams] = useSearchParams();
  const q = (urlParams.get('q') ?? '').trim().toLowerCase();

  const { data: gdRes }      = useGiaoDichList({
    page, limit: LIMIT,
    thang: filterThang || undefined,
    nam:   filterNam   || undefined,
    loai:  filterLoai  || undefined,
  });
  // KPI luôn tính cho tháng hiện tại, không phụ thuộc bộ lọc bảng
  const { data: tongRes }    = useTongThang(now.getMonth() + 1, now.getFullYear());

  // Admin — giám sát khoản chi của nhân viên (không gồm 'tieu')
  const { data: gsRes, isLoading: gsLoading } = useGiamSatChi(
    { thang: gsThang, nam: gsNam, loai: gsLoai || undefined, user_id: gsUserId || undefined },
    { enabled: isAdmin && tab === 'giam-sat' },
  );
  const gsList = gsRes?.data ?? [];
  const gsUsers = useAssignableUsers(isAdmin).data ?? [];
  const gsStaff = gsUsers.filter((u) => u.vai_tro && u.vai_tro !== 'admin');

  const { data: monthlyRes } = useTongTheoThang(5);
  const xoaGd                = useXoaGiaoDich();

  // Chia cho 1 triệu để hiển thị đơn vị "tr"
  const MONTHLY = (monthlyRes?.data ?? []).map((m) => ({
    thang: `T${m.thang}`,
    thu:   Math.round(Number(m.thu  || 0) / 1_000_000),
    chi:   Math.round(Number(m.chi  || 0) / 1_000_000),
    tieu:  Math.round(Number(m.tieu || 0) / 1_000_000),
  }));

  const gdList   = gdRes?.data ?? [];
  const meta     = gdRes?.meta ?? { total: 0, total_pages: 1 };
  const tongData = tongRes?.data ?? {};
  const tongThu  = Number(tongData.tong_thu ?? 0);
  const tongChi  = Number(tongData.tong_chi ?? 0) + Number(tongData.da_hoan ?? 0);
  const tongTieu = Number(tongData.tong_tieu ?? 0);
  const isMobile = useIsMobile();

  // Danh sách người nhận (chỉ user — lấy từ nguoi_nhan_id; không gồm công nhân)
  const nguoiNhanOptions = useMemo(() => {
    const map = new Map();
    gdList.forEach((g) => {
      if (g.nguoi_nhan_id && !map.has(g.nguoi_nhan_id)) {
        map.set(g.nguoi_nhan_id, g.nguoi_nhan_ten ?? `User #${g.nguoi_nhan_id}`);
      }
    });
    return [...map.entries()].map(([id, ten]) => ({ id, ten }));
  }, [gdList]);

  // Lọc client-side: theo từ khoá (mô tả/ghi chú) + theo người nhận tiền (user)
  const filteredList = useMemo(() => gdList.filter((g) => {
    if (q) {
      const hay = `${g.ghi_chu ?? ''} ${g.danh_muc_ten ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterNguoiNhan && String(g.nguoi_nhan_id ?? '') !== filterNguoiNhan) return false;
    return true;
  }), [gdList, q, filterNguoiNhan]);

  // Về trang hợp lệ khi số trang thay đổi (đổi bộ lọc, xoá giao dịch...)
  useEffect(() => {
    const soTrang = Math.max(1, meta.total_pages);
    if (page > soTrang) setPage(soTrang);
  }, [meta.total_pages, page]);

  const hasFilter = !!q || !!filterNguoiNhan || !!filterLoai || !!filterThang || !!filterNam;
  const emptyMsg = hasFilter
    ? 'Không tìm thấy giao dịch phù hợp với bộ lọc'
    : 'Chưa có giao dịch nào';

  async function handleXoa(gd) {
    if (!window.confirm(`Bạn chắc muốn xoá giao dịch ${fmt(gd.so_tien)} này?`)) return;
    await xoaGd.mutateAsync(gd.id);
  }

  return (
    <div style={s.root}>
      {/* KPI row */}
      <div className="tc-kpi-row" style={s.kpiRow}>
        {[
          { label: 'Tổng thu tháng này',   value: fmt(tongThu), color: 'var(--green)' },
          { label: 'Tổng chi tháng này',   value: fmt(tongChi), color: 'var(--red)' },
          { label: 'Tổng tiêu tháng này',  value: fmt(tongTieu), color: 'var(--accent)' },
        ].map((k) => (
          <div key={k.label} className="tc-kpi-card" style={s.kpi}>
            <div style={s.kpiLabel}>{k.label}</div>
            <div style={{ ...s.kpiValue, color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Chart + tabs */}
      <div className="tai-chinh-main">
        {/* Chart */}
        <div style={{ ...s.card, width: 280, flexShrink: 0 }} className="tai-chinh-chart">
          <div style={s.cardTitle}>Thu / Chi / Tiêu 5 tháng</div>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={MONTHLY} margin={{ left: -24, right: 4 }}>
              <XAxis dataKey="thang" tick={{ fill: 'var(--text3)', fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'var(--text3)', fontSize: 10 }} axisLine={false} tickLine={false} unit="tr" />
              <Tooltip formatter={(v) => [v + ' triệu', '']} contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border2)', borderRadius: 8, fontSize: 12 }} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              <Bar dataKey="thu"  fill="#22c986" radius={[4,4,0,0]} maxBarSize={16} />
              <Bar dataKey="chi"  fill="#ff5f72" radius={[4,4,0,0]} maxBarSize={16} />
              <Bar dataKey="tieu" fill="#4f7cff" radius={[4,4,0,0]} maxBarSize={16} />
            </BarChart>
          </ResponsiveContainer>
          <div style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: 11 }}>
            <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: '#22c986', marginRight: 4 }} />Thu</span>
            <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: '#ff5f72', marginRight: 4 }} />Chi</span>
            <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: '#4f7cff', marginRight: 4 }} />Tiêu</span>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ ...s.card, flex: 1, minWidth: 0 }}>
          <div className="tc-tabs" style={s.tabs}>
            {[
              ['giao-dich','Giao dịch'],
              ...(!isVender ? [['danh-muc','Danh mục']] : []),
              ...(isAdmin ? [['giam-sat','Chi nhân viên']] : []),
            ].map(([v, label]) => (
              <button key={v} style={{ ...s.tab, ...(tab === v ? s.tabActive : {}) }} onClick={() => setTab(v)}>{label}</button>
            ))}
            <div className="tc-filter-group" style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
              {tab === 'giam-sat' && (
                <>
                  <select style={s.filterSelect} value={gsThang} onChange={(e) => setGsThang(Number(e.target.value))}>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>T{m}</option>)}
                  </select>
                  <select style={s.filterSelect} value={gsNam} onChange={(e) => setGsNam(Number(e.target.value))}>
                    {[2024,2025,2026,2027].map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <select style={s.filterSelect} value={gsUserId} onChange={(e) => setGsUserId(e.target.value)}>
                    <option value="">Tất cả nhân viên</option>
                    {gsStaff.map((u) => <option key={u.id} value={u.id}>{u.ho_ten}</option>)}
                  </select>
                  <select style={s.filterSelect} value={gsLoai} onChange={(e) => setGsLoai(e.target.value)}>
                    <option value="">Tất cả loại chi</option>
                    <option value="chi">Chi</option>
                    <option value="tam_ung">Tạm ứng</option>
                    <option value="khau_tru">Khấu trừ</option>
                    <option value="tien_phong_ktx">Tiền phòng KTX</option>
                    <option value="bao_hiem">Bảo hiểm</option>
                    <option value="phat_nghi">Phạt nghỉ</option>
                    <option value="khac">Khác</option>
                  </select>
                </>
              )}
              {tab === 'giao-dich' && !isMobile && (
                <>
                  {/* Bộ lọc tháng/năm — mặc định "Tất cả": gom mọi tháng vào 1 bảng */}
                  <select style={s.filterSelect} value={filterThang} onChange={(e) => { setFilterThang(e.target.value); resetTrang(); }}>
                    <option value="">Tất cả tháng</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>T{m}</option>)}
                  </select>
                  <select style={s.filterSelect} value={filterNam} onChange={(e) => { setFilterNam(e.target.value); resetTrang(); }}>
                    <option value="">Tất cả năm</option>
                    {[2024,2025,2026,2027].map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <select style={s.filterSelect} value={filterLoai} onChange={(e) => { setFilterLoai(e.target.value); resetTrang(); }}>
                    <option value="">Tất cả loại</option>
                    <option value="thu">Thu</option>
                    <option value="chi">Chi</option>
                    <option value="tieu">Tiêu</option>
                    <option value="tam_ung">Tạm ứng</option>
                  </select>
                  {nguoiNhanOptions.length > 0 && (
                    <select style={s.filterSelect} value={filterNguoiNhan} onChange={(e) => setFilterNguoiNhan(e.target.value)}>
                      <option value="">Tất cả người nhận</option>
                      {nguoiNhanOptions.map((o) => <option key={o.id} value={o.id}>{o.ten}</option>)}
                    </select>
                  )}
                </>
              )}
              {tab !== 'giam-sat' && !isVender && (
                <Link to="/tai-chinh/nhanh" className="btn-ghost" style={{ padding: '6px 12px', fontSize: 12, textDecoration: 'none' }}>⚡ Ghi nhanh</Link>
              )}
              {tab !== 'giam-sat' && (
                <button className="btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setAddModal(true)}>+ Thêm</button>
              )}
            </div>
          </div>

          {tab === 'giao-dich' && q && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text2)', marginBottom: 12 }}>
              Đang tìm: <b style={{ color: 'var(--text1)' }}>{urlParams.get('q')}</b>
              <button className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px' }}
                onClick={() => { urlParams.delete('q'); setUrlParams(urlParams, { replace: true }); }}>
                ✕ Xoá tìm
              </button>
            </div>
          )}

          {tab === 'giao-dich' && isMobile && (
            <div style={mobile.filterPanel}>
              <div style={mobile.filterRow}>
                <select style={s.filterSelect} value={filterThang} onChange={(e) => { setFilterThang(e.target.value); resetTrang(); }}>
                  <option value="">Tất cả tháng</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>T{m}</option>)}
                </select>
                <select style={s.filterSelect} value={filterNam} onChange={(e) => { setFilterNam(e.target.value); resetTrang(); }}>
                  <option value="">Tất cả năm</option>
                  {[2024,2025,2026,2027].map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <select style={s.filterSelect} value={filterLoai} onChange={(e) => { setFilterLoai(e.target.value); resetTrang(); }}>
                <option value="">Tất cả loại</option>
                <option value="thu">Thu</option>
                <option value="chi">Chi</option>
                <option value="tieu">Tiêu</option>
                <option value="tam_ung">Tạm ứng</option>
              </select>
              {nguoiNhanOptions.length > 0 && (
                <select style={s.filterSelect} value={filterNguoiNhan} onChange={(e) => setFilterNguoiNhan(e.target.value)}>
                  <option value="">Tất cả người nhận</option>
                  {nguoiNhanOptions.map((o) => <option key={o.id} value={o.id}>{o.ten}</option>)}
                </select>
              )}
            </div>
          )}

          {tab === 'giao-dich' && isMobile && (
            <div>
              {filteredList.length === 0 ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text3)' }}>{emptyMsg}</div>
              ) : (
                <div style={mobile.list}>
                  {filteredList.map((g) => (
                    <MobileGiaoDichCard
                      key={g.id}
                      g={g}
                      isVender={isVender}
                      onDelete={handleXoa}
                      onOpenHoan={setHoanGd}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'giao-dich' && !isMobile && (
            <div className="table-scroll">
              {filteredList.length === 0 ? (
                <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--text3)' }}>{emptyMsg}</div>
              ) : (
                <table style={s.table}>
                  <thead><tr>
                    {['Loại','Danh mục','Số tiền','Ngày','Ghi chú','Hoàn',''].map((h, i) => <th key={i} style={s.th}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {filteredList.map((g) => {
                      const loai  = LOAI_LABEL[g.loai];
                      const isThu = loai?.type === 'thu';
                      const isTieu = loai?.type === 'tieu';
                      const daHoan = Number(g.so_tien_da_hoan ?? 0);
                      const isMirror = isThu && g.lien_ket_id != null;
                      return (
                        <tr key={g.id} style={{ ...s.tr, cursor: 'pointer' }}
                          onClick={() => setDetailGd(g)}>
                          <td style={s.td}><span className="pill" style={{ background: (loai?.color ?? 'var(--text3)') + '1a', color: loai?.color }}>{loai?.label}</span></td>
                          <td style={s.td}><span style={{ fontSize: 11, color: 'var(--text3)' }}>{g.danh_muc_ten ?? '—'}</span></td>
                          <td style={s.td}>
                            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, fontWeight: 700, color: isThu ? 'var(--green)' : 'var(--red)' }}>
                              {isThu ? '+' : '-'}{fmt(g.so_tien)}
                            </span>
                          </td>
                          <td style={s.td}><span style={{ fontSize: 12, color: 'var(--text2)' }}>{g.ngay ? new Date(g.ngay).toLocaleDateString('vi-VN') : '—'}</span></td>
                          <td style={s.td}><span style={{ fontSize: 12, color: 'var(--text2)' }}>{g.ghi_chu ?? '—'}</span></td>
                          <td style={s.td} onClick={(e) => e.stopPropagation()}>
                            {isTieu ? (
                              <span style={{ fontSize: 11, color: 'var(--text3)' }}>—</span>
                            ) : isThu ? (
                              isMirror ? (
                                <span style={{ fontSize: 11, color: g.da_hoan_tien ? 'var(--green)' : 'var(--text2)', fontFamily: "'JetBrains Mono', monospace" }}
                                  title="Tiến độ hoàn do người chi tiền cập nhật">
                                  {g.da_hoan_tien ? '✓ Hoàn đủ' : daHoan > 0 ? hoanText(g) : 'Chưa hoàn'}
                                </span>
                              ) : (
                                <span style={{ fontSize: 11, color: 'var(--text3)' }}>—</span>
                              )
                            ) : !isVender ? (
                              <button
                                onClick={() => setHoanGd(g)}
                                title={g.da_hoan_tien
                                  ? `Đã hoàn đủ ${g.ngay_hoan ? new Date(g.ngay_hoan).toLocaleDateString('vi-VN') : ''} — bấm để sửa`
                                  : 'Bấm để cập nhật số tiền đã hoàn'}
                                style={{
                                  background: g.da_hoan_tien ? 'rgba(34,201,134,0.12)' : 'transparent',
                                  border: `1px solid ${g.da_hoan_tien ? 'var(--green)' : daHoan > 0 ? 'var(--amber)' : 'var(--border2)'}`,
                                  borderRadius: 6, padding: '3px 8px', fontSize: 11,
                                  color: g.da_hoan_tien ? 'var(--green)' : daHoan > 0 ? 'var(--amber)' : 'var(--text2)',
                                  cursor: 'pointer', fontFamily: "'Be Vietnam Pro', sans-serif",
                                }}
                              >
                                {g.da_hoan_tien
                                  ? `✓ Hoàn đủ`
                                  : daHoan > 0 ? `↩ ${hoanText(g)}` : '↩ Hoàn tiền'}
                              </button>
                            ) : (
                              <span style={{ fontSize: 11, color: g.da_hoan_tien ? 'var(--green)' : 'var(--text3)' }}>
                                {g.da_hoan_tien ? '✓' : daHoan > 0 ? hoanText(g) : '—'}
                              </span>
                            )}
                          </td>
                          <td style={s.td} onClick={(e) => e.stopPropagation()}>
                            {!isVender && (
                              <button
                                onClick={() => handleXoa(g)}
                                title="Xoá giao dịch"
                                style={{
                                  background: 'transparent',
                                  border: '1px solid var(--border)',
                                  borderRadius: 6, padding: '3px 8px', fontSize: 11,
                                  color: 'var(--red)', cursor: 'pointer',
                                  fontFamily: "'Be Vietnam Pro', sans-serif",
                                }}
                              >🗑 Xoá</button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Phân trang — dùng cho cả desktop & mobile, gom mọi giao dịch */}
          {tab === 'giao-dich' && meta.total > 0 && (
            <div style={s.pageBar}>
              <span style={s.pageInfo}>
                <b style={{ color: 'var(--text1)', fontFamily: "'JetBrains Mono', monospace" }}>{meta.total}</b> giao dịch
              </span>
              {meta.total_pages > 1 && (
                <div style={s.pagination}>
                  <button className="btn-ghost" style={{ padding: '6px 12px', fontSize: 12 }}
                    disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>← Trước</button>
                  <span style={s.pageInfo}>
                    Trang <b style={{ fontFamily: "'JetBrains Mono', monospace" }}>{page}</b> / {meta.total_pages}
                  </span>
                  <button className="btn-ghost" style={{ padding: '6px 12px', fontSize: 12 }}
                    disabled={page >= meta.total_pages} onClick={() => setPage((p) => p + 1)}>Sau →</button>
                </div>
              )}
            </div>
          )}

          {tab === 'danh-muc' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                <button className="btn-ghost" style={{ fontSize: 12 }} onClick={() => setDanhMucModal(true)}>⚙ Quản lý danh mục</button>
              </div>
              <DanhMucInline />
            </div>
          )}

          {tab === 'giam-sat' && isAdmin && (
            <GiamSatChiPanel list={gsList} loading={gsLoading} thang={gsThang} nam={gsNam} />
          )}
        </div>
      </div>

      {addModal     && <AddGiaoDichModal isVender={isVender} onClose={() => setAddModal(false)} />}
      {danhMucModal && <DanhMucModal onClose={() => setDanhMucModal(false)} />}
      {detailGd     && <GiaoDichDetailModal gd={detailGd} onClose={() => setDetailGd(null)} />}
      {hoanGd       && <HoanTienModal gd={hoanGd} onClose={() => setHoanGd(null)} />}
    </div>
  );
}

// ─── Modal cập nhật hoàn tiền (cho phép hoàn 1 phần) ────────
function HoanTienModal({ gd, onClose }) {
  const capNhat = useCapNhatHoanTien();
  const soTien  = Number(gd.so_tien ?? 0);
  const daHoan  = Number(gd.so_tien_da_hoan ?? 0);
  const conLai  = Math.max(0, soTien - daHoan);
  const [them, setThem] = useState('');
  const [err, setErr]   = useState('');

  async function submit(tongMoi) {
    setErr('');
    try {
      await capNhat.mutateAsync({ id: gd.id, so_tien_da_hoan: tongMoi });
      onClose();
    } catch (e) {
      setErr(e?.message ?? 'Không thể cập nhật hoàn tiền');
    }
  }

  function handleHoanThem() {
    const v = parseFloat(them);
    if (!v || v <= 0) { setErr('Vui lòng nhập số tiền hoàn hợp lệ'); return; }
    if (v > conLai)   { setErr(`Số tiền hoàn thêm vượt quá phần còn lại (${fmt(conLai)})`); return; }
    submit(daHoan + v);
  }

  return (
    <div style={M.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ ...M.modal, maxWidth: 400 }}>
        <div style={M.title}>Cập nhật hoàn tiền</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 14 }}>
          {[['Khoản chi', fmt(soTien), 'var(--red)'],
            ['Đã hoàn',   fmt(daHoan), 'var(--green)'],
            ['Còn lại',   fmt(conLai), 'var(--amber)']].map(([label, value, color]) => (
            <div key={label} style={{ background: 'var(--bg3)', borderRadius: 8, padding: '8px 10px' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 4 }}>{label}</div>
              <div style={{ fontSize: 13, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color }}>{value}</div>
            </div>
          ))}
        </div>
        {conLai > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
            <label className="form-label">Hoàn thêm (đ)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="form-input" type="number" min="0" max={conLai} value={them}
                onChange={(e) => setThem(e.target.value)} placeholder={`Tối đa ${fmt(conLai)}`} style={{ flex: 1 }} />
              <button className="btn-primary" onClick={handleHoanThem} disabled={capNhat.isPending}>
                {capNhat.isPending ? '...' : '+ Hoàn'}
              </button>
            </div>
          </div>
        )}
        {err && <div style={M.err}>{err}</div>}
        <div style={{ ...M.actions, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {conLai > 0 && (
              <button className="btn-ghost" style={{ color: 'var(--green)' }} disabled={capNhat.isPending}
                onClick={() => submit(soTien)}>✓ Hoàn đủ</button>
            )}
            {daHoan > 0 && (
              <button className="btn-ghost" style={{ color: 'var(--red)' }} disabled={capNhat.isPending}
                onClick={() => submit(0)}>↶ Bỏ hoàn</button>
            )}
          </div>
          <button className="btn-ghost" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}

// ─── Chi tiết giao dịch (read-only) ─────────────────────────
function GiaoDichDetailModal({ gd, onClose }) {
  const loai = LOAI_LABEL[gd.loai];
  const isThu = loai?.type === 'thu';
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString('vi-VN') : '—';
  const fmtDT   = (d) => d ? new Date(d).toLocaleString('vi-VN')   : '—';
  return (
    <div style={MD.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={MD.modal}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text1)' }}>Chi tiết giao dịch</div>
          <button onClick={onClose}
            style={{ background: 'transparent', border: 'none', fontSize: 22, color: 'var(--text2)', cursor: 'pointer' }}>×</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px' }}>
          <DetailField label="Loại">
            <span className="pill" style={{ background: (loai?.color ?? 'var(--text3)') + '1a', color: loai?.color }}>{loai?.label ?? gd.loai}</span>
          </DetailField>
          <DetailField label="Số tiền">
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 18, fontWeight: 700, color: isThu ? 'var(--green)' : 'var(--red)' }}>
              {isThu ? '+' : '-'}{fmt(gd.so_tien)}
            </span>
          </DetailField>
          <DetailField label="Danh mục" value={gd.danh_muc_ten ?? '—'} />
          <DetailField label="Ngày giao dịch" value={fmtDate(gd.ngay)} />
          <DetailField label="Công nhân" value={gd.cong_nhan_ten ?? '—'} />
          <DetailField label="Người tạo (xuất/nhận)" value={gd.created_by_ten ?? '—'} />
          {gd.nguoi_nhan_ten && <DetailField label="Gán cho" value={gd.nguoi_nhan_ten} />}
          {gd.nguoi_gui_ten  && <DetailField label="Nhận từ" value={gd.nguoi_gui_ten} />}
          <DetailField label="Tạo lúc" value={fmtDT(gd.created_at)} />
          <DetailField label="Cập nhật lúc" value={fmtDT(gd.updated_at)} />
          {(loai?.type === 'chi' || gd.lien_ket_id != null) && (
            <>
              <DetailField label="Đã hoàn">
                <span style={{ color: gd.da_hoan_tien ? 'var(--green)' : 'var(--amber)', fontWeight: 600 }}>
                  {gd.da_hoan_tien
                    ? '✓ Hoàn đủ'
                    : Number(gd.so_tien_da_hoan ?? 0) > 0 ? hoanText(gd) : 'Chưa hoàn'}
                </span>
              </DetailField>
              <DetailField label="Ngày hoàn gần nhất" value={fmtDate(gd.ngay_hoan)} />
            </>
          )}
          <div style={{ gridColumn: 'span 2' }}>
            <DetailField label="Ghi chú" value={gd.ghi_chu ?? '—'} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn-primary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}

function DetailField({ label, value, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
      <span style={{ fontSize: 13, color: 'var(--text1)' }}>{children ?? value ?? '—'}</span>
    </div>
  );
}

const MD = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
    fontFamily: "'Be Vietnam Pro', sans-serif",
  },
  modal: {
    background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12,
    padding: 20, width: 'min(560px, 92vw)', maxHeight: '85vh', overflow: 'auto',
  },
};

// Hiển thị danh mục trực tiếp trong tab (không phải modal)
function DanhMucInline() {
  const { data: dmRes } = useDanhMuc();
  const dmList = dmRes?.data ?? [];

  return (
    <div>
      {['thu','chi','tieu'].map((loai) => {
        const items = dmList.filter((d) => d.loai === loai);
        return (
          <div key={loai} style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
              {loai === 'thu' ? '↑ Thu nhập' : loai === 'chi' ? '↓ Chi tiêu' : '· Tiêu khác'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {items.map((dm) => (
                <span key={dm.id} className="pill" style={{ background: 'var(--bg3)', color: dm.active ? 'var(--text1)' : 'var(--text3)', opacity: dm.active ? 1 : 0.5, fontSize: 12 }}>
                  {dm.ten}
                </span>
              ))}
              {items.length === 0 && <span style={{ fontSize: 12, color: 'var(--text3)', fontStyle: 'italic' }}>Chưa có danh mục</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const s = {
  root:    { display: 'flex', flexDirection: 'column', gap: 14 },
  kpiRow:  { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 },
  kpi:     { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 14, padding: '16px 20px' },
  kpiLabel:{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 },
  kpiValue:{ fontSize: 18, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" },
  card:    { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 14, padding: '18px 20px' },
  cardTitle:{ fontSize: 13, fontWeight: 700, color: 'var(--text1)', marginBottom: 14 },
  tabs:    { display: 'flex', gap: 4, marginBottom: 16, alignItems: 'center' },
  tab:     { background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--text3)', padding: '6px 12px', borderRadius: 8, fontFamily: "'Be Vietnam Pro', sans-serif" },
  tabActive: { background: 'var(--bg3)', color: 'var(--text1)' },
  filterSelect: { background: 'var(--bg3)', border: '1px solid var(--border2)', borderRadius: 7, padding: '5px 8px', fontSize: 12, color: 'var(--text1)', cursor: 'pointer', outline: 'none', fontFamily: "'Be Vietnam Pro', sans-serif" },
  table:   { width: '100%', borderCollapse: 'collapse' },
  th:      { fontSize: 10, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 12px 10px 0', borderBottom: '1px solid var(--border)', textAlign: 'left' },
  tr:      { borderBottom: '1px solid var(--border)' },
  td:      { padding: '10px 12px 10px 0', verticalAlign: 'middle' },
  pageBar:    { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 14, flexWrap: 'wrap' },
  pagination: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 },
  pageInfo:   { fontSize: 12, color: 'var(--text2)' },
};

const M = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 200 },
  modal:   { background: 'var(--bg1)', border: '1px solid var(--border2)', borderRadius: 16, padding: '24px 28px', width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto' },
  title:   { fontSize: 15, fontWeight: 700, color: 'var(--text1)', marginBottom: 16 },
  err:     { color: 'var(--red)', fontSize: 12, marginBottom: 8 },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
};

const mobile = {
  filterPanel: { display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 },
  filterRow: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 },
  list: { display: 'flex', flexDirection: 'column', gap: 10 },
  card: {
    background: 'var(--bg2)',
    border: '1px solid var(--border)',
    borderRadius: 12,
    padding: 12,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  amount: { fontFamily: "'JetBrains Mono', monospace", fontSize: 14, fontWeight: 700 },
  metaGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 },
  metaItem: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
  metaLabel: { fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.05em' },
  metaVal: { fontSize: 12, color: 'var(--text2)', overflowWrap: 'anywhere' },
  actions: { display: 'flex', justifyContent: 'flex-end' },
  deleteBtn: {
    background: 'transparent',
    border: '1px solid var(--border)',
    borderRadius: 8,
    padding: '4px 10px',
    fontSize: 11,
    color: 'var(--red)',
    cursor: 'pointer',
    fontFamily: "'Be Vietnam Pro', sans-serif",
  },
};
