/**
 * entry-progress 单测（node utils/entry-progress.test.js）
 *
 * 进度是「看」的核心数据，序列化/解析一旦对不上，续看会复制错进度、
 * 标记看完会丢字段。所以把边界钉死：空进度、只有状态、全字段、坏 JSON。
 */

var assert = require('assert');
var progress = require('./entry-progress');

var cases = [];

function test(name, fn) {
  cases.push({ name: name, fn: fn });
}

// ---------- 序列化 ----------

test('全空 → 带 watching 状态（只填作品名也要能进「当前在看」）', function () {
  assert.strictEqual(progress.serialize({}), '{"status":"watching"}');
  assert.strictEqual(
    progress.serialize({ season: null, episode: null, minute: null, status: 'watching' }),
    '{"status":"watching"}'
  );
});

test('只有状态 watching → 带 watching 状态', function () {
  assert.strictEqual(progress.serialize({ status: 'watching' }), '{"status":"watching"}');
});

test('只有状态 finished → 保留状态', function () {
  assert.strictEqual(progress.serialize({ status: 'finished' }), '{"status":"finished"}');
});

test('有集数 → 带 status', function () {
  var s = progress.serialize({ season: 2, episode: 3, status: 'watching' });
  var o = JSON.parse(s);
  assert.strictEqual(o.season, 2);
  assert.strictEqual(o.episode, 3);
  assert.strictEqual(o.status, 'watching');
});

test('字符串数字转整数', function () {
  var s = progress.serialize({ episode: '3', minute: '12' });
  var o = JSON.parse(s);
  assert.strictEqual(o.episode, 3);
  assert.strictEqual(o.minute, 12);
});

test('非法数字（abc）忽略 → 只剩 watching 状态', function () {
  var s = progress.serialize({ episode: 'abc' });
  assert.strictEqual(s, '{"status":"watching"}');
});

// ---------- 解析 ----------

test('空串 → 全空 + watching', function () {
  var p = progress.parse('');
  assert.strictEqual(p.season, null);
  assert.strictEqual(p.episode, null);
  assert.strictEqual(p.minute, null);
  assert.strictEqual(p.status, 'watching');
});

test('坏 JSON → 全空兜底', function () {
  var p = progress.parse('不是json');
  assert.strictEqual(p.episode, null);
  assert.strictEqual(p.status, 'watching');
});

test('finished 状态解析正确', function () {
  var p = progress.parse('{"status":"finished","episode":10}');
  assert.strictEqual(p.status, 'finished');
  assert.strictEqual(p.episode, 10);
});

test('非对象 → 兜底', function () {
  var p = progress.parse('"纯字符串"');
  assert.strictEqual(p.episode, null);
});

// ---------- describe ----------

test('describe 组合', function () {
  assert.strictEqual(
    progress.describe({ season: 2, episode: 3, minute: 12 }),
    '第 2 季 · 第 3 集 · 12 分钟'
  );
});

test('describe 缺字段只说不缺的', function () {
  assert.strictEqual(progress.describe({ episode: 5 }), '第 5 集');
  assert.strictEqual(progress.describe({}), '');
});

// ---------- 运行 ----------

var failed = 0;
cases.forEach(function (c) {
  try {
    c.fn();
    console.log('  ✓ ' + c.name);
  } catch (e) {
    failed += 1;
    console.log('  ✗ ' + c.name);
    console.log('    ' + e.message);
  }
});

console.log('\n' + (cases.length - failed) + '/' + cases.length + ' 通过');
process.exit(failed ? 1 : 0);
