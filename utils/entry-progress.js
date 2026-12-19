/**
 * 「看」的进度解析/序列化（R-06）
 *
 * progress 存的是 `{"season":2,"episode":3,"minute":12,"status":"watching"}`
 * 这种结构化 JSON，跟 meta 的键值行数组是两回事，所以单独一个模块，
 * 别跟 entry-meta.js 混。
 *
 * 进度三字段都是可选整数，status ∈ watching / finished。
 * 序列化时：三字段都为空且没有 status，就返回空串（当「没有进度」处理），
 * 后端把空串当无进度，不会存一个 `{"status":"watching"}` 空壳。
 */

/**
 * progress JSON 文本 → 结构对象。坏 JSON 一律当空对象兜底。
 * @param {string} text
 * @returns {{season: number|null, episode: number|null, minute: number|null, status: string}}
 */
function parse(text) {
  var empty = { season: null, episode: null, minute: null, status: 'watching' };
  if (!text) return empty;
  var raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return empty;
  }
  if (!raw || typeof raw !== 'object') return empty;
  return {
    season: raw.season == null ? null : raw.season,
    episode: raw.episode == null ? null : raw.episode,
    minute: raw.minute == null ? null : raw.minute,
    status: raw.status === 'finished' ? 'finished' : 'watching'
  };
}

/**
 * 结构对象 → JSON 文本。全空返回空串。
 * @param {{season:number|null, episode:number|null, minute:number|null, status:string}} p
 * @returns {string}
 */
function serialize(p) {
  p = p || {};
  var season = toInt(p.season);
  var episode = toInt(p.episode);
  var minute = toInt(p.minute);
  var status = p.status === 'finished' ? 'finished' : 'watching';
  if (season === null && episode === null && minute === null) {
    // 没有任何进度数字：finished 也要记状态，否则就是纯空
    return status === 'finished' ? JSON.stringify({ status: 'finished' }) : '';
  }
  var out = { status: status };
  if (season !== null) out.season = season;
  if (episode !== null) out.episode = episode;
  if (minute !== null) out.minute = minute;
  return JSON.stringify(out);
}

/** 字符串/数字 → 整数；空串/NaN/null → null */
function toInt(v) {
  if (v === null || v === undefined || v === '') return null;
  var n = parseInt(v, 10);
  return isNaN(n) ? null : n;
}

/**
 * 进度 → 一句人话，例如「第二季 第 3 集 12 分钟」。
 * 哪个字段有值就说哪个，都空返回空串。
 */
function describe(p) {
  p = p || {};
  var parts = [];
  if (p.season != null) parts.push('第 ' + p.season + ' 季');
  if (p.episode != null) parts.push('第 ' + p.episode + ' 集');
  if (p.minute != null) parts.push(p.minute + ' 分钟');
  return parts.join(' · ');
}

module.exports = {
  parse: parse,
  serialize: serialize,
  describe: describe
};
