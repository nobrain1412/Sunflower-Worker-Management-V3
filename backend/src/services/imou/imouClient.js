/**
 * Client Imou Open Platform (open.imoulife.com).
 *
 * [CHƯA KIỂM CHỨNG] Toàn bộ định dạng dưới đây lấy theo tài liệu công khai của Imou,
 * chưa thử với tài khoản thật. Sửa ở đây nếu API Explorer trả khác:
 *   - Mọi lệnh: POST {baseUrl}/openapi/{ten_lenh}, body JSON:
 *       { system: { ver: '1.0', appId, sign, time, nonce }, id, params }
 *   - sign = MD5("time:{time},nonce:{nonce},appSecret:{appSecret}") dạng hex thường
 *   - Token: lệnh "accessToken", params {} → result.data.accessToken, result.data.expireTime (giây)
 *   - Kết quả: { result: { code: '0', msg, data } }, code khác '0' là lỗi
 *   - Mã lỗi token hết hạn / sai: 'TK1002', 'TK1003' (đoán theo tài liệu, xem MA_LOI_TOKEN)
 */
const crypto = require('crypto');

const MA_LOI_TOKEN = new Set(['TK1002', 'TK1003', 'TK1004', 'TK1006']); // [CHƯA KIỂM CHỨNG]
const DU_TRU_HET_HAN_MS = 5 * 60 * 1000;

class LoiImou extends Error {
  constructor(message, { code = null, status = null } = {}) {
    super(message);
    this.name = 'LoiImou';
    this.code = code;
    this.status = status;
  }
}

/** Chữ ký MD5 của Imou. [CHƯA KIỂM CHỨNG] */
function kyImou({ time, nonce, appSecret }) {
  return crypto.createHash('md5').update(`time:${time},nonce:${nonce},appSecret:${appSecret}`).digest('hex');
}

class ImouClient {
  /**
   * @param {object} o
   * @param {string} o.appId
   * @param {string} o.appSecret
   * @param {string} o.baseUrl     VD https://openapi.easy4ip.com
   * @param {Function} [o.fetchImpl]
   * @param {Function} [o.now]      trả ms, để test
   * @param {Function} [o.onApiCall] gọi mỗi lần gửi request (đếm hạn mức)
   */
  constructor({ appId, appSecret, baseUrl, fetchImpl = globalThis.fetch, now = Date.now, onApiCall = null, timeoutMs = 15000 }) {
    if (!appId || !appSecret || !baseUrl) throw new LoiImou('Thiếu appId, appSecret hoặc baseUrl');
    this.appId = appId;
    this.appSecret = appSecret;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetch = fetchImpl;
    this.now = now;
    this.onApiCall = onApiCall;
    this.timeoutMs = timeoutMs;
    this.token = null;     // { giaTri, hetHanMs }
  }

  taoBody(params) {
    const time = Math.floor(this.now() / 1000);
    const nonce = crypto.randomUUID().replace(/-/g, '');
    return {
      system: { ver: '1.0', appId: this.appId, sign: kyImou({ time, nonce, appSecret: this.appSecret }), time, nonce },
      id: crypto.randomUUID(),
      params,
    };
  }

  async goiTho(lenh, params) {
    if (this.onApiCall) await this.onApiCall(lenh);
    const ctrl = new AbortController();
    const hen = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res;
    try {
      res = await this.fetch(`${this.baseUrl}/openapi/${lenh}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.taoBody(params)),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new LoiImou(e.name === 'AbortError' ? `Imou không trả lời sau ${this.timeoutMs / 1000} giây` : `Không gọi được Imou: ${e.message}`);
    } finally {
      clearTimeout(hen);
    }
    let json;
    try { json = await res.json(); } catch { throw new LoiImou(`Imou trả dữ liệu không đọc được (HTTP ${res.status})`, { status: res.status }); }
    const r = json?.result;
    if (!res.ok || !r) throw new LoiImou(`Imou báo lỗi HTTP ${res.status}`, { status: res.status });
    if (String(r.code) !== '0') throw new LoiImou(`Imou báo lỗi ${r.code}: ${r.msg || 'không rõ'}`, { code: String(r.code) });
    return r.data ?? {};
  }

  async layToken() {
    if (this.token && this.token.hetHanMs - DU_TRU_HET_HAN_MS > this.now()) return this.token.giaTri;
    const d = await this.goiTho('accessToken', {});
    if (!d.accessToken) throw new LoiImou('Imou không trả accessToken');
    const giay = Number(d.expireTime) > 0 ? Number(d.expireTime) : 3 * 24 * 3600;
    this.token = { giaTri: d.accessToken, hetHanMs: this.now() + giay * 1000 };
    return this.token.giaTri;
  }

  /** Gọi 1 lệnh cần token; token sai/hết hạn thì lấy lại 1 lần. */
  async goi(lenh, params = {}) {
    const token = await this.layToken();
    try {
      return await this.goiTho(lenh, { ...params, token });
    } catch (e) {
      if (!(e instanceof LoiImou) || !MA_LOI_TOKEN.has(e.code)) throw e;
      this.token = null;
      return this.goiTho(lenh, { ...params, token: await this.layToken() });
    }
  }
}

module.exports = { ImouClient, LoiImou, kyImou, MA_LOI_TOKEN };
