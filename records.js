"use strict";

const LeaveRecords = (() => {
  const storageKey = "daily-leave.preview.v1";
  // 学号用字符串保留前导零。每条记录都有自己的学号和姓名字段。
  const defaultStudent = { number: "12345678", name: "蔡徐坤" };
  const leaveExamples = [
    { reason: "回家探亲", place: "家中" },
    { reason: "身体不适，就医检查", place: "市区医院" },
    { reason: "办理个人证件", place: "政务服务中心" },
    { reason: "处理家庭事务", place: "亲属家中" },
    { reason: "参加校外面试", place: "市区招聘单位" },
    { reason: "参加资格考试", place: "市区考点" }
  ];
  const pad = value => String(value).padStart(2, "0");
  const dateKey = date => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
  const dateHourKey = date => dateKey(date) + "T" + pad(date.getHours()) + ":00";
  const displayTime = iso => iso.slice(0, 13).replaceAll("-", "/").replace("T", " ");
  const randomInteger = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

  function validHour(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(value)) return false;
    // Date 会自动把 2 月 30 日推到 3 月，转回本地日期比对才能识别这种输入。
    const date = new Date(value);
    return dateHourKey(date) === value;
  }

  function validRange(start, end) {
    return validHour(start) && validHour(end) && end >= start;
  }

  function duration(start, end) {
    const hours = (new Date(end) - new Date(start)) / 3600000;
    return Math.floor(hours / 24) + "天" + (hours % 24) + "小时";
  }

  function generateDefaults(now = new Date()) {
    const examples = [...leaveExamples];
    const hour = now.getHours();
    const atHour = (dayOffset, localHour) => {
      const date = new Date(now);
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() + dayOffset);
      date.setHours(localHour, 0, 0, 0);
      return dateHourKey(date);
    };
    const makeRecord = (start, end) => {
      // 每次抽取一组原因和地点，避免生成不相干或重复的组合。
      const [details] = examples.splice(randomInteger(0, examples.length - 1), 1);
      return { ...defaultStudent, start, end, ...details };
    };
    const olderDay = -randomInteger(12, 18);
    const recentDay = -randomInteger(3, 8);
    // 最后一条默认显示「休假中」，因此起止时间要覆盖首次打开时的本地时间。
    const currentStart = hour < 8 ? atHour(-1, randomInteger(16, 20))
      : atHour(0, randomInteger(8, Math.min(hour, 11)));
    const currentEnd = hour >= 21 ? atHour(1, randomInteger(8, 11))
      : atHour(0, randomInteger(Math.max(hour + 1, 17), 21));
    return {
      records: [
        makeRecord(atHour(olderDay, randomInteger(8, 11)), atHour(olderDay + randomInteger(0, 2), randomInteger(16, 21))),
        makeRecord(atHour(recentDay, randomInteger(8, 11)), atHour(recentDay + randomInteger(0, 1), randomInteger(16, 21))),
        makeRecord(currentStart, currentEnd)
      ]
    };
  }

  // 新记录继承上一条的身份、原因和地点；空列表使用默认身份和一组随机示例。
  function appendToday(state, now = new Date()) {
    const day = dateKey(now);
    const last = state.records[state.records.length - 1] ?? {
      ...defaultStudent,
      ...leaveExamples[randomInteger(0, leaveExamples.length - 1)]
    };
    state.records.push({ ...last, start: day + "T08:00", end: day + "T20:00" });
  }

  // 本地存储和 JSON 导入共用这一入口，只保留可编辑字段；时长和角标由页面计算。
  function readRecords(data) {
    if (!Array.isArray(data?.records)) throw new Error("Invalid leave records");
    const records = data.records.map(record => {
      if (!record || !validRange(record.start, record.end)) throw new Error("Invalid leave record dates");
      // 旧版把身份放在顶层 student。迁移时只补齐记录缺失的字段。
      const { number = data.student?.number, name = data.student?.name, start, end, reason, place } = record;
      if (![number, name, reason, place].every(value => typeof value === "string")) {
        throw new Error("Invalid leave record fields");
      }
      return { number, name, start, end, reason, place };
    });
    return { records };
  }

  function parse(text) {
    return readRecords(JSON.parse(text.replace(/^\uFEFF/, "")));
  }

  function load() {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored === null) {
        const defaults = generateDefaults();
        save(defaults);
        return defaults;
      }
      const saved = JSON.parse(stored);
      const state = readRecords(saved);
      if ("student" in saved || "statusBar" in saved) save(state);
      return state;
    } catch {
      // 本地存储不可用或旧数据无效时，当前预览仍可使用临时示例。
      return generateDefaults();
    }
  }

  function save(state) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // The current page still holds a usable in-memory copy.
    }
  }
  return { pad, dateKey, displayTime, validRange, duration, appendToday, parse, load, save };
})();
