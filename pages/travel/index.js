/**
 * 旅游助手（TR-05 前端骨架）
 *
 * 场景：周末临时想出去玩，把「去哪个城市」的纠结压成「一次选 → 一张对比表」。
 * 第一期只对比两维：天气（未来 7 天）+ 自驾成本（距离/耗时/过路费/油费/合计）。
 *
 * 本页当前是**骨架 + 假数据**：选出发地 / 多选候选城市 / 选日期 → 出对比表，
 * 交互全部调通；天气和自驾的真实数据由 TR-02 / TR-03 后端接口补上（TR-06）。
 * 假数据只为让你在真机上看清布局与深浅色，接口就绪后替换 `buildMockRows`。
 */
var auth = require('../../utils/auth');
var nav = require('../../utils/nav');
var theme = require('../../utils/theme');

/** 内置常用城市表（TR-04 的本地打底数据，先放在前端供骨架用；后端就绪后以后端为准） */
var CITIES = [
  { name: '杭州', locationId: '101210101' },
  { name: '上海', locationId: '101020100' },
  { name: '南京', locationId: '101190101' },
  { name: '苏州', locationId: '101190401' },
  { name: '宁波', locationId: '101210401' },
  { name: '合肥', locationId: '101220101' },
  { name: '厦门', locationId: '101230201' },
  { name: '福州', locationId: '101230101' },
  { name: '黄山', locationId: '101221701' },
  { name: '绍兴', locationId: '101210501' },
  { name: '嘉兴', locationId: '101210301' },
  { name: '湖州', locationId: '101210201' },
  { name: '温州', locationId: '101210701' },
  { name: '金华', locationId: '101210901' },
  { name: '舟山', locationId: '101211101' },
];

var MAX_CITIES = 5;

Page({
  data: {
    isDark: false,
    statusBarHeight: nav.STATUS_BAR_HEIGHT,
    navRight: nav.SAFE_RIGHT,
    // 出发地 / 候选城市 / 日期
    from: '',
    cities: [],
    date: '',
    dateLabel: '',
    // 城市搜索（本地过滤）
    cityQuery: '',
    cityPickerOn: false,
    matchedCities: [],
    maxCities: MAX_CITIES,
    // 对比结果
    comparing: false,
    rows: [],
    // 搜索建议（出发地选择）
    fromPickerOn: false,
  },

  onLoad: function () {
    if (!auth.guard('travel')) return;
    this.setData({
      isDark: theme.getTheme(),
      statusBarHeight: nav.STATUS_BAR_HEIGHT,
      navRight: nav.SAFE_RIGHT,
    });
  },

  onBack: function () {
    wx.navigateBack({
      delta: 1,
      fail: function () { wx.reLaunch({ url: '/pages/index/index' }); },
    });
  },

  onToggleTheme: function () {
    this.setData({ isDark: theme.toggleTheme() });
  },

  /* ---------------- 出发地 ---------------- */

  onFromInput: function (e) {
    this.setData({ from: e.detail.value });
  },

  /* ---------------- 候选城市（多选，≤5） ---------------- */

  openCityPicker: function () {
    this.setData({ cityPickerOn: true, cityQuery: '' });
    this.filterCities('');
  },

  closeCityPicker: function () {
    this.setData({ cityPickerOn: false, cityQuery: '' });
  },

  onCityQuery: function (e) {
    var q = e.detail.value;
    this.setData({ cityQuery: q });
    this.filterCities(q);
  },

  filterCities: function (q) {
    q = String(q || '').trim();
    var selected = this.data.cities;
    var matched = (q
      ? CITIES.filter(function (c) { return c.name.indexOf(q) !== -1; })
      : CITIES.slice()
    ).map(function (c) {
      return { name: c.name, locationId: c.locationId, selected: selected.indexOf(c.name) >= 0 };
    });
    this.setData({ matchedCities: matched });
  },

  onToggleCity: function (e) {
    var name = e.currentTarget.dataset.name;
    if (!name) return;
    var cities = this.data.cities.slice();
    var idx = cities.indexOf(name);
    var adding = idx < 0;
    if (adding) {
      if (cities.length >= MAX_CITIES) {
        wx.showToast({ title: '最多选 ' + MAX_CITIES + ' 个城市', icon: 'none' });
        return;
      }
      cities.push(name);
    } else {
      cities.splice(idx, 1);
    }
    wx.vibrateShort({ type: 'light' });
    // 已选标签 + 列表选中态一起刷新，列表里每个城市的 selected 标记同步重算
    var self = this;
    this.setData({
      cities: cities,
      matchedCities: this.data.matchedCities.map(function (c) {
        return { name: c.name, locationId: c.locationId, selected: cities.indexOf(c.name) >= 0 };
      }),
    });
  },

  onRemoveCity: function (e) {
    var name = e.currentTarget.dataset.name;
    var cities = this.data.cities.filter(function (c) { return c !== name; });
    this.setData({
      cities: cities,
      matchedCities: this.data.matchedCities.map(function (c) {
        return { name: c.name, locationId: c.locationId, selected: cities.indexOf(c.name) >= 0 };
      }),
    });
  },

  /* ---------------- 日期（单日） ---------------- */

  onPickDate: function (e) {
    var value = e.detail.value;
    if (!value) return;
    this.setData({
      date: value,
      dateLabel: value.replace(/-/g, '/'),
    });
  },

  /* ---------------- 对比 ---------------- */

  onCompare: function () {
    var from = String(this.data.from || '').trim();
    var cities = this.data.cities;
    if (!from) {
      wx.showToast({ title: '先选出发地', icon: 'none' });
      return;
    }
    if (!cities.length) {
      wx.showToast({ title: '至少选一个候选城市', icon: 'none' });
      return;
    }
    this.setData({ comparing: true });
    var self = this;
    // 骨架阶段用假数据撑起对比表；接口就绪后这里改成并发拉 weather + drive
    setTimeout(function () {
      self.setData({
        comparing: false,
        rows: buildMockRows(from, cities, self.data.date),
      });
    }, 500);
  },

  onNoop: function () {},
});

/* ============================================================
 * 假数据（TR-06 接真接口后删除）
 * ============================================================ */

function buildMockRows(from, cities, date) {
  var weathers = ['晴', '多云', '小雨', '阴', '晴'];
  var temps = ['8~16°', '6~14°', '5~11°', '7~15°', '9~17°'];
  return cities.map(function (name, i) {
    var dist = 120 + i * 78;
    var toll = 25 + i * 18;
    var oil = Math.round(dist * 0.08 * 8 * 10) / 10; // 距离×8L/100km×8元/L
    return {
      city: name,
      weatherIcon: iconOf(weathers[i % weathers.length]),
      weatherText: weathers[i % weathers.length],
      temp: temps[i % temps.length],
      days: ['周三', '周四', '周五', '周六', '周日', '周一', '周二']
        .map(function (d, j) { return { w: d, t: weathers[(i + j) % weathers.length] }; }),
      distance: dist,
      duration: Math.round(dist / 80 * 60), // 分钟，按 80km/h 估
      toll: toll,
      oil: oil,
      total: Math.round((toll + oil) * 10) / 10,
      degraded: false,
    };
  });
}

function iconOf(w) {
  if (w === '小雨') return '🌧';
  if (w === '阴') return '☁️';
  if (w === '多云') return '⛅';
  if (w === '雪' || w === '雨') return '🌧';
  return '☀️';
}
