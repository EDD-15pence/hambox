/**
 * 记录 · 日历月视图（R-02）+ 三框速记 + 当前在看（R-06~R-09）
 *
 * 一天一格，有记录的日子带小圆点，点进去看当天所有条目。
 * 聚合由后端算（`days`：日期 / 条数 / 第一条标题），这里只负责画格子 ——
 * 前端自己按 `entryDate` 分组会多一份「同一天」的定义，早晚和后端对不上。
 *
 * 格子只放日号 + 圆点：7 列在手机上每格不到 100rpx，塞标题会全变成省略号。
 * 标题留给详情页，日历只做索引（§11.2）。
 *
 * 三框速记（R-07）：页面顶部常驻「吃 / 去 / 看」三个框，当天即填即存、
 * 一天可多条。吃/去落 type=day，看落 type=work + progress。
 *
 * 当前在看（R-09）：顶部常驻「当前在看」区，多作品并存，续看复制进度、
 * 标记看完（可反悔撤回）。
 */
var auth = require('../../utils/auth');
var nav = require('../../utils/nav');
var theme = require('../../utils/theme');
var api = require('../../utils/api');
var progress = require('../../utils/entry-progress');

var WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

var MEALS = ['早餐', '午餐', '晚餐', '夜宵'];

function pad2(value) {
  return value < 10 ? '0' + value : '' + value;
}

function monthKey(year, month) {
  return year + '-' + pad2(month);
}

function dateKey(year, month, day) {
  return year + '-' + pad2(month) + '-' + pad2(day);
}

function todayKey() {
  var now = new Date();
  return dateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** 三框速记的初始空白状态 */
function blankQuick() {
  return {
    eat: '',          // 吃：店名/菜品
    mealIndex: -1,    // 吃：餐次（-1 = 未选）
    go: '',           // 去：地点
    // 看：作品名 + 进度
    watchTitle: '',
    season: '',
    episode: '',
    minute: ''
  };
}

Page({
  data: {
    isDark: false,
    statusBarHeight: nav.STATUS_BAR_HEIGHT,
    navRight: nav.SAFE_RIGHT,
    year: 0,
    month: 0,
    monthLabel: '',
    weekLabels: WEEK_LABELS,
    cells: [],
    total: 0,
    loading: true,
    error: '',
    // 三框速记
    quick: blankQuick(),
    meals: MEALS,
    savingQuick: false,
    // 三框共享的日期（默认今天，切换后三个框都落到这个日期）
    quickDate: '',
    // 当前在看
    watching: [],
    watchingLoading: false,
    // 反悔：标记看完后短暂保留「撤回」入口
    undoFinish: null
  },

  onLoad: function () {
    if (!auth.guard('record')) return;
    var now = new Date();
    this.setData({
      isDark: theme.getTheme(),
      statusBarHeight: nav.STATUS_BAR_HEIGHT,
      navRight: nav.SAFE_RIGHT,
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      quick: blankQuick(),
      quickDate: todayKey()
    });
    this.buildMonth([]);
    this.load();
    this.loadWatching();
  },

  onShow: function () {
    // 从详情页回来时当天可能多了/少了条目，重新拉一次
    if (this.data.year) this.load();
    this.loadWatching();
  },

  onBack: function () {
    wx.navigateBack({
      delta: 1,
      fail: function () { wx.reLaunch({ url: '/pages/index/index' }); }
    });
  },

  /* ---------------- 当前在看（R-09） ---------------- */

  loadWatching: function () {
    var self = this;
    this.setData({ watchingLoading: true });
    api.listWatching()
      .then(function (data) {
        var items = data.items.map(function (it) {
          return {
            id: it.id,
            title: it.title,
            desc: progress.describe({
              season: it.season, episode: it.episode, minute: it.minute
            }),
            season: it.season, episode: it.episode, minute: it.minute
          };
        });
        self.setData({ watchingLoading: false, watching: items });
      })
      .catch(function () {
        self.setData({ watchingLoading: false, watching: [] });
      });
  },

  /** 续看：把该作品名称 + 上次进度复制进「看」框 */
  onContinueWatch: function (e) {
    var id = e.currentTarget.dataset.id;
    var picked = null;
    this.data.watching.forEach(function (w) {
      if (w.id === id) picked = w;
    });
    if (!picked) return;
    this.setData({
      'quick.watchTitle': picked.title,
      'quick.season': picked.season == null ? '' : String(picked.season),
      'quick.episode': picked.episode == null ? '' : String(picked.episode),
      'quick.minute': picked.minute == null ? '' : String(picked.minute)
    });
    wx.vibrateShort({ type: 'light' });
  },

  /** 标记看完：改 status=finished，短暂保留反悔入口 */
  onFinishWatch: function (e) {
    var id = e.currentTarget.dataset.id;
    var self = this;
    api.updateEntry(id, { progress: JSON.stringify({ status: 'finished' }) })
      .then(function () {
        var finished = null;
        self.data.watching.forEach(function (w) {
          if (w.id === id) finished = w;
        });
        self.loadWatching();
        if (finished) {
          self.setData({ undoFinish: finished });
          // 8 秒后自动清掉反悔入口
          clearTimeout(this._undoTimer);
          this._undoTimer = setTimeout(function () {
            self.setData({ undoFinish: null });
          }, 8000);
        }
      })
      .catch(function (err) {
        wx.showToast({ title: (err && err.message) || '没标记上', icon: 'none' });
      });
  },

  /** 反悔：误点看完后撤回，恢复为在看 */
  onUndoFinish: function () {
    var self = this;
    var undo = this.data.undoFinish;
    if (!undo) return;
    var p = {
      status: 'watching',
      season: undo.season, episode: undo.episode, minute: undo.minute
    };
    api.updateEntry(undo.id, { progress: progress.serialize(p) })
      .then(function () {
        self.setData({ undoFinish: null });
        self.loadWatching();
      })
      .catch(function (err) {
        wx.showToast({ title: (err && err.message) || '没撤回', icon: 'none' });
      });
  },

  /* ---------------- 三框速记（R-07 / R-08） ---------------- */

  onQuickInput: function (e) {
    var field = e.currentTarget.dataset.field;
    if (!field) return;
    var patch = {};
    patch['quick.' + field] = e.detail.value;
    this.setData(patch);
  },

  onMealPick: function (e) {
    this.setData({ 'quick.mealIndex': Number(e.detail.value) });
  },

  /** 三框共享日期：选一个日期，三个框的记录都落到这一天 */
  onQuickDatePick: function (e) {
    this.setData({ quickDate: e.detail.value });
  },

  /** 吃 / 去 各存一条 type=day */
  saveDayQuick: function (e) {
    var kind = e.currentTarget.dataset.kind;  // 'eat' | 'go'
    if (this.data.savingQuick) return;
    var q = this.data.quick;
    var self = this;

    var title = '';
    var comment = '';
    var entryDate = this.data.quickDate || todayKey();

    if (kind === 'eat') {
      title = String(q.eat || '').trim();
      if (!title) { wx.showToast({ title: '写点吃的', icon: 'none' }); return; }
      if (q.mealIndex >= 0) comment = MEALS[q.mealIndex];
    } else if (kind === 'go') {
      title = String(q.go || '').trim();
      if (!title) { wx.showToast({ title: '写个去处', icon: 'none' }); return; }
    } else {
      return;
    }

    this.setData({ savingQuick: true });
    api.createEntry({
      entryDate: entryDate,
      type: 'day',
      title: title,
      comment: comment
    }).then(function () {
      // 只清本框，不整页清空（一天可多条）
      var patch = { savingQuick: false };
      if (kind === 'eat') {
        patch['quick.eat'] = '';
        patch['quick.mealIndex'] = -1;
      } else {
        patch['quick.go'] = '';
      }
      self.setData(patch);
      self.load();
      wx.vibrateShort({ type: 'light' });
    }).catch(function (err) {
      self.setData({ savingQuick: false });
      wx.showToast({ title: (err && err.message) || '没记上', icon: 'none' });
    });
  },

  /** 看：存一条 type=work + progress */
  saveWatchQuick: function () {
    if (this.data.savingQuick) return;
    var q = this.data.quick;
    var self = this;

    var title = String(q.watchTitle || '').trim();
    if (!title) { wx.showToast({ title: '写个作品名', icon: 'none' }); return; }

    var p = {
      status: 'watching',
      season: q.season === '' ? null : Number(q.season),
      episode: q.episode === '' ? null : Number(q.episode),
      minute: q.minute === '' ? null : Number(q.minute)
    };
    // 全空就不带进度数字，仍记为「在看」空进度
    var progressJson = progress.serialize(p);

    this.setData({ savingQuick: true });
    api.createEntry({
      entryDate: this.data.quickDate || todayKey(),
      type: 'work',
      title: title,
      progress: progressJson
    }).then(function () {
      self.setData({
        savingQuick: false,
        'quick.watchTitle': '',
        'quick.season': '',
        'quick.episode': '',
        'quick.minute': ''
      });
      self.load();
      self.loadWatching();
      wx.vibrateShort({ type: 'light' });
    }).catch(function (err) {
      self.setData({ savingQuick: false });
      wx.showToast({ title: (err && err.message) || '没记上', icon: 'none' });
    });
  },

  /** 「看」的作品名从「当前在看」下拉选 */
  onWatchTitlePick: function (e) {
    var index = Number(e.detail.value);
    var watching = this.data.watching;
    if (index < 0 || index >= watching.length) return;
    this.setData({ 'quick.watchTitle': watching[index].title });
  },

  /** 按当前年月铺格子。6 行还是 5 行由「首日偏移 + 当月天数」算，不写死 */
  buildMonth: function (days) {
    var year = this.data.year;
    var month = this.data.month;
    if (!year || !month) return;

    var firstWeekday = new Date(year, month - 1, 1).getDay();
    var dayCount = new Date(year, month, 0).getDate();
    var rows = Math.ceil((firstWeekday + dayCount) / 7);
    var today = todayKey();

    var countByDate = {};
    (days || []).forEach(function (item) {
      countByDate[item.date] = item.count;
    });

    var cells = [];
    for (var i = 0; i < rows * 7; i += 1) {
      var day = i - firstWeekday + 1;
      var inMonth = day >= 1 && day <= dayCount;
      var cell = {
        key: 'c' + i,
        inMonth: inMonth,
        day: inMonth ? day : '',
        date: inMonth ? dateKey(year, month, day) : '',
        count: 0,
        isToday: false
      };
      if (inMonth) {
        cell.count = countByDate[cell.date] || 0;
        cell.isToday = cell.date === today;
      }
      cells.push(cell);
    }

    this.setData({
      cells: cells,
      monthLabel: year + ' 年 ' + month + ' 月'
    });
  },

  load: function () {
    var self = this;
    this.setData({ loading: true, error: '' });
    api.listEntriesByMonth(monthKey(this.data.year, this.data.month))
      .then(function (data) {
        self.setData({ loading: false, total: data.total });
        self.buildMonth(data.days);
      })
      .catch(function (err) {
        self.setData({
          loading: false,
          total: 0,
          error: (err && err.message) || '没拉到记录'
        });
        self.buildMonth([]);
      });
  },

  onRetry: function () {
    this.load();
  },

  onPrevMonth: function () {
    var year = this.data.year;
    var month = this.data.month - 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    this.setData({ year: year, month: month });
    this.buildMonth([]);
    this.load();
  },

  onNextMonth: function () {
    var year = this.data.year;
    var month = this.data.month + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    this.setData({ year: year, month: month });
    this.buildMonth([]);
    this.load();
  },

  /** 空的格子也能点：选个日期直接开始记 */
  onPickDay: function (e) {
    var date = e.currentTarget.dataset.date;
    if (!date) return;
    wx.navigateTo({ url: '/pages/record/day?date=' + date });
  },

  onGoAnswer: function () {
    wx.navigateTo({ url: '/pages/answer/index' });
  }
});
