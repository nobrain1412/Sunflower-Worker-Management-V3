/**
 * Client gọi Tuya Cloud OpenAPI (IoT Core) — ký HMAC-SHA256, lấy/làm mới token.
 *
 * ⚠ CHƯA KIỂM CHỨNG với khoá thật. Những chỗ đánh dấu [CHƯA KIỂM CHỨNG] phải đối
 * chiếu lại với tài liệu Tuya (developer.tuya.com → Cloud Development → API Reference)
 * khi có Access ID / Access Secret. Xem KHOA_CONG_TUYA.md ở thư mục gốc.
 *
 * Không dùng thư viện ngoài: Node 20 có sẵn fetch + crypto.
 */
const crypto = require('crypto');

const SHA256_RONG = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
// Token hết hạn sớm hơn thực tế 2 phút để không gửi token sắp chết
const BIEN_AN_TOAN_MS = 2 * 60 * 1000;
// [CHƯA KIỂM CHỨNG] Mã lỗi Tuya báo token hỏng/hết hạn → lấy token mới rồi thử lại 1 lần
const MA_LOI_TOKEN = new Set([1010, 1011, 1012]);

function sha256Hex(s) {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

// Ghép path + query sắp xếp theo tên khoá (Tuya ký trên chuỗi này).
// Giá trị ở đây chỉ là số/mã ASCII nên không cần encode.
function ghepUrl(path, query = {}) {
  const keys = Object.keys(query).filter((k) => query[k] !== undefined && query[k] !== null).sort();
  if (!keys.length) return path;
  return `${path}?${keys.map((k) => `${k}=${query[k]}`).join('&')}`;
}

/**
 * Chữ ký Tuya (kiểu ký mới từ 2021) [CHƯA KIỂM CHỨNG chi tiết với tài liệu]:
 *   stringToSign = METHOD \n SHA256(body) \n (headers ký thêm, để trống) \n url
 *   lấy token:   sign = HMAC_SHA256(client_id + t + nonce + stringToSign, secret)
 *   gọi nghiệp vụ: sign = HMAC_SHA256(client_id + access_token + t + nonce + stringToSign, secret)
 *   → hex viết HOA.
 */
function kyYeuCau({ clientId, secret, accessToken = '', t, nonce = '', method, url, body = '' }) {
  const bodyHash = body ? sha256Hex(body) : SHA256_RONG;
  const stringToSign = [method.toUpperCase(), bodyHash, '', url].join('\n');
  return crypto
    .createHmac('sha256', secret)
    .update(clientId + accessToken + t + nonce + stringToSign, 'utf8')
    .digest('hex')
    .toUpperCase();
}

class LoiTuya extends Error {
  constructor(message, { code = null, status = null } = {}) {
    super(message);
    this.name = 'LoiTuya';
    this.tuyaCode = code;
    this.httpStatus = status;
  }
}

class TuyaClient {
  /**
   * @param {object} o
   * @param {string} o.accessId     Access ID / Client ID của project Tuya
   * @param {string} o.accessSecret Access Secret / Client Secret
   * @param {string} o.baseUrl      VD https://openapi.tuyaus.com (theo data center)
   * @param {Function} [o.fetchImpl] để test
   * @param {Function} [o.now]       để test
   * @param {Function} [o.onApiCall] gọi sau mỗi lần gửi request (đếm hạn mức)
   */
  constructor({ accessId, accessSecret, baseUrl, fetchImpl, now, onApiCall, timeoutMs = 15000 }) {
    this.accessId = accessId;
    this.accessSecret = accessSecret;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetch = fetchImpl || globalThis.fetch;
    this.now = now || Date.now;
    this.onApiCall = onApiCall || (async () => {});
    this.timeoutMs = timeoutMs;
    this.token = null; // { accessToken, refreshToken, hetHanLuc }
  }

  async _gui(method, url, { coToken }) {
    const t = String(this.now());
    const nonce = crypto.randomUUID();
    const accessToken = coToken ? this.token.accessToken : '';
    const headers = {
      client_id: this.accessId,
      t,
      nonce,
      sign_method: 'HMAC-SHA256',
      sign: kyYeuCau({ clientId: this.accessId, secret: this.accessSecret, accessToken, t, nonce, method, url }),
    };
    if (coToken) headers.access_token = accessToken;

    await this.onApiCall();
    let res;
    try {
      res = await this.fetch(this.baseUrl + url, {
        method, headers, signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new LoiTuya(`Không gọi được Tuya: ${err.message}`);
    }
    let json;
    try { json = await res.json(); } catch { throw new LoiTuya(`Tuya trả về không phải JSON (HTTP ${res.status})`, { status: res.status }); }
    if (!res.ok || json.success === false) {
      throw new LoiTuya(`Tuya báo lỗi ${json.code ?? res.status}: ${json.msg ?? 'không rõ'}`, { code: json.code ?? null, status: res.status });
    }
    return json.result;
  }

  _luuToken(r) {
    // [CHƯA KIỂM CHỨNG] result: { access_token, refresh_token, expire_time (giây), uid }
    if (!r || !r.access_token) throw new LoiTuya('Tuya không trả access_token');
    this.token = {
      accessToken: r.access_token,
      refreshToken: r.refresh_token || null,
      hetHanLuc: this.now() + Number(r.expire_time || 3600) * 1000 - BIEN_AN_TOAN_MS,
    };
  }

  async layToken() {
    if (this.token && this.now() < this.token.hetHanLuc) return this.token.accessToken;
    if (this.token?.refreshToken) {
      try {
        // [CHƯA KIỂM CHỨNG] GET /v1.0/token/{refresh_token}
        this._luuToken(await this._gui('GET', `/v1.0/token/${this.token.refreshToken}`, { coToken: false }));
        return this.token.accessToken;
      } catch { this.token = null; }
    }
    // [CHƯA KIỂM CHỨNG] GET /v1.0/token?grant_type=1 (chế độ "simple mode" cho project cloud)
    this._luuToken(await this._gui('GET', ghepUrl('/v1.0/token', { grant_type: 1 }), { coToken: false }));
    return this.token.accessToken;
  }

  // Gọi API nghiệp vụ GET. Token hỏng → lấy token mới, thử lại đúng 1 lần.
  async get(path, query = {}) {
    const url = ghepUrl(path, query);
    await this.layToken();
    try {
      return await this._gui('GET', url, { coToken: true });
    } catch (err) {
      if (!(err instanceof LoiTuya) || !MA_LOI_TOKEN.has(Number(err.tuyaCode))) throw err;
      this.token = null;
      await this.layToken();
      return this._gui('GET', url, { coToken: true });
    }
  }
}

module.exports = { TuyaClient, LoiTuya, kyYeuCau, ghepUrl, sha256Hex, SHA256_RONG };
