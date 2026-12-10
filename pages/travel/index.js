/**
 * 旅游助手（§23 / TR-05 + TR-06）
 *
 * 场景：周末临时想出去玩，把「去哪个城市」的纠结压成「一次选 → 一张对比表」。
 * 第一期只对比两维：天气（未来 7 天）+ 自驾成本（距离/耗时/过路费/油费/合计）。
 *
 * 数据来自后端三个接口（TR-02~TR-04）：城市表 / 天气 / 自驾，第三方 key 全在后端。
 * 后端约定「外部失败 → degraded:true + 空数据」，所以页面按 degraded 逐格降级，
 * 某维无数据只显示「暂无数据」，不会整表报错。
 */
var auth = require('../../utils/auth');
var nav = require('../../utils/nav');
var theme = require('../../utils/theme');
var api = require('../../utils/api');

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
    // 城市搜索弹层（出发地选择与候选城市选择共用一套，靠 pickerMode 区分）
    cityQuery: '',
    cityPickerOn: false,
    cityLoading: false,
    matchedCities: [],
    maxCities: MAX_CITIES,
    pickerMode: 'candidate',   // 'candidate' 选候选城市（多选）| 'from' 选出发地（单选）
    // 对比结果
    comparing: false,
    rows: [],
    fuelConsumption: '',
    fuelPrice: '',
    // 成本说明弹层 / 路线弹层
    detailRow: null,
    routeRow: null,
  },

  onLoad: function () {
    if (!auth.guard('travel')) return;
    this.setData({
      isDark: theme.getTheme(),
      statusBarHeight: nav.STATUS_BAR_HEIGHT,
      navRight: nav.SAFE_RIGHT,
      from: '杭州',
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

  onFromTap: function () {
    this.openCityPicker('from');
  },

  /* ---------------- 城市搜索弹层（出发地单选 / 候选城市多选 共用） ---------------- */

  openCityPicker: function (mode) {
    mode = mode || 'candidate';
    this.setData({ cityPickerOn: true, cityQuery: '', pickerMode: mode });
    this.filterCities('');
  },

  closeCityPicker: function () {
    this.setData({ cityPickerOn: false, cityQuery: '', matchedCities: [] });
  },

  onCityQuery: function (e) {
    var q = e.detail.value;
    this.setData({ cityQuery: q });
    this.filterCities(q);
  },

  onClearCityQuery: function () {
    this.setData({ cityQuery: '' });
    this.filterCities('');
  },

  filterCities: function (q) {
    q = String(q || '').trim();
    var selected = this.data.cities;
    var from = this.data.from;
    var mode = this.data.pickerMode;
    var self = this;
    this.setData({ cityLoading: true });
    api.travelCities(q).then(function (items) {
      var matched = items.map(function (c) {
        var sel = mode === 'from' ? (c.name === from) : (selected.indexOf(c.name) >= 0);
        return { name: c.name, selected: sel };
      });
      self.setData({ matchedCities: matched, cityLoading: false });
    }).catch(function () {
      // 城市表拉不到（断网/后端没起）：清空列表，让空态提示兜底
      self.setData({ matchedCities: [], cityLoading: false });
    });
  },

  onToggleCity: function (e) {
    var name = e.currentTarget.dataset.name;
    if (!name) return;

    // 出发地模式：单选，选完直接关闭弹层
    if (this.data.pickerMode === 'from') {
      this.setData({ from: name, cityPickerOn: false, cityQuery: '', matchedCities: [] });
      wx.vibrateShort({ type: 'light' });
      return;
    }

    // 候选城市模式：多选，≤5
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
    this.setData({
      cities: cities,
      matchedCities: this.data.matchedCities.map(function (c) {
        return { name: c.name, selected: cities.indexOf(c.name) >= 0 };
      }),
    });
  },

  onRemoveCity: function (e) {
    var name = e.currentTarget.dataset.name;
    var cities = this.data.cities.filter(function (c) { return c !== name; });
    this.setData({
      cities: cities,
      matchedCities: this.data.matchedCities.map(function (c) {
        return { name: c.name, selected: cities.indexOf(c.name) >= 0 };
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

    // 每个候选城市并发拉「天气 + 自驾」两维，谁挂谁降级，互不影响
    var jobs = cities.map(function (city) {
      var weatherP = api.travelWeather(city, 7).catch(function () {
        return { city: city, degraded: true, reason: 'network', days: [] };
      });
      var driveP = api.travelDrive(from, city).catch(function () {
        return { from: from, to: city, degraded: true, reason: 'network', drive: null };
      });
      return Promise.all([weatherP, driveP]).then(function (rs) {
        return buildRow(city, rs[0], rs[1]);
      });
    });

    Promise.all(jobs).then(function (rows) {
      // 从第一行有数据的城市取油耗/油价口径，供表格底部说明展示
      var fc = '', fp = '';
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].fuelConsumption !== '') { fc = rows[i].fuelConsumption; fp = rows[i].fuelPrice; break; }
      }
      self.setData({ comparing: false, rows: rows, fuelConsumption: fc, fuelPrice: fp });
    }).catch(function () {
      // Promise.all 里每项都已各自 catch，理论上到不了这里；兜底清空
      self.setData({ comparing: false, rows: [] });
    });
  },

  onNoop: function () {},

  /* ---------------- 详情弹层 ---------------- */

  onShowDetail: function (e) {
    var city = e.currentTarget.dataset.city;
    if (!city) return;
    var row = null;
    for (var i = 0; i < this.data.rows.length; i++) {
      if (this.data.rows[i].city === city) { row = this.data.rows[i]; break; }
    }
    if (!row) return;
    this.setData({ detailRow: row });
  },

  onCloseDetail: function () {
    this.setData({ detailRow: null });
  },

  onShowRoute: function (e) {
    var city = e.currentTarget.dataset.city;
    if (!city) return;
    var row = null;
    for (var i = 0; i < this.data.rows.length; i++) {
      if (this.data.rows[i].city === city) { row = this.data.rows[i]; break; }
    }
    if (!row) return;
    this.setData({ routeRow: row });
  },

  onCloseRoute: function () {
    this.setData({ routeRow: null });
  },
});

/* ============================================================
 * 结果组装（把后端返回拼成表格一行的展示数据）
 * ============================================================ */

/**
 * 一个城市 → 表格一列。
 * 天气和自驾各自独立降级：天气没数据不影响自驾数字，反之亦然。
 */
function buildRow(city, weather, drive) {
  var wDegraded = !weather || weather.degraded;
  var dDegraded = !drive || drive.degraded || !drive.drive;

  var days = [];
  var headIcon = '';
  var headText = '';
  var headTemp = '';
  if (!wDegraded && weather.days && weather.days.length) {
    days = weather.days.map(function (d) {
      return {
        date: shortDate(d.date),
        text: d.text,
        icon: iconOf(d.text),
        temp: d.tempMin + '~' + d.tempMax + '°',
      };
    });
    var today = weather.days[0];
    headIcon = iconOf(today.text);
    headText = today.text;
    headTemp = today.tempMin + '~' + today.tempMax + '°';
  }

  var d = drive && drive.drive ? drive.drive : null;

  return {
    city: city,
    weatherDegraded: wDegraded,
    weatherIcon: headIcon,
    weatherText: headText,
    temp: headTemp,
    days: days,
    driveDegraded: dDegraded,
    distance: d ? d.distance_km : '',
    duration: d ? d.duration_min : '',
    toll: d ? d.tolls : '',
    oil: d ? d.fuel_cost : '',
    total: d ? d.total : '',
    fuelConsumption: d ? d.fuel_consumption : '',
    fuelPrice: d ? d.fuel_price : '',
    steps: d && d.steps ? d.steps : [],
  };
}

function iconOf(w) {
  var t = String(w || '');
  if (t.indexOf('雨') !== -1) return '🌧';
  if (t.indexOf('雪') !== -1) return '🌨';
  if (t.indexOf('阴') !== -1) return '☁️';
  if (t.indexOf('多云') !== -1) return '⛅';
  if (t.indexOf('晴') !== -1) return '☀️';
  if (t.indexOf('雾') !== -1 || t.indexOf('霾') !== -1) return '🌫';
  return '🌤';
}

/** `2026-12-09` → `12/09`，表格里更紧凑 */
function shortDate(d) {
  var s = String(d || '');
  var m = s.match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!m) return s;
  return m[1] + '/' + m[2];
}
