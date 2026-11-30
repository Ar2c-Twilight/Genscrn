"use strict";

const Genscrn = (() => {
  const root = document.documentElement;
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  // 静态标签和动态提示共用词典；手机画布里的易班文案固定为中文。
  const translations = {
    zh: {
      brand: "図神", yiban: "易班", languageToggle: "EN", qq: "QQ", wechat: "微信", pages: "页面", darkMode: "深色模式", canvasSize: "画布尺寸",
      chatTitle: "聊天标题", messageTime: "消息时间", message: "消息内容", avatarFailed: "无法读取这张图片，请重新选择。",
      avatarCropTitle: "裁切头像", avatarCropConfirm: "使用此头像", cancel: "取消",
      avatarSaveFailed: "无法保存头像，请检查浏览器的本地存储设置或剩余空间。",
      send: "发送", sendAs: name => "以" + name + "的身份发送消息", removeMessage: "删除这条消息",
      number: "学号", name: "姓名", reason: "请假原因", place: "外出地点", clock: "状态栏时间", battery: "电量",
      date: "请假时间", start: "开始时间", end: "结束时间", startHour: "开始小时", endHour: "结束小时", levels: "电量档位",
      invalidRange: "请选择有效的起止时间，结束时间须等于或晚于开始时间。",
      generateScreenshot: "生成截图", screenshotFailed: "图片生成失败，请重试。",
      importRecords: "导入记录", exportRecords: "导出记录",
      copyEmail: "复制邮箱",
      hour24: "显示为24小时制", chatActions: "聊天操作", addTime: "时间", picture: "图片", timeDrag: "点击编辑，拖动调整时间标签的位置", pictureFailed: "无法读取图片，请选择其他图片。", chatSaveFailed: "保存失败，浏览器本地存储空间可能不足。", removeTime: "删除时间标签",
      recordImportFailed: "无法导入。请选择包含学生信息和有效请假记录的 JSON 文件。",
      imported: n => "已导入 " + n + " 条请假记录。",
      edit: value => "修改" + value, remove: n => "删除第" + n + "条请假记录",
      removed: n => "已删除第" + n + "条请假记录", added: n => "已添加第" + n + "条请假记录"
    },
    en: {
      brand: "Genscrn", yiban: "Yiban", languageToggle: "中文", qq: "QQ", wechat: "WeChat", pages: "Pages", darkMode: "Dark mode", canvasSize: "Canvas size",
      chatTitle: "chat title", messageTime: "message time", message: "message", avatarFailed: "Could not read the avatar image.",
      avatarCropTitle: "Crop avatar", avatarCropConfirm: "Use avatar", cancel: "Cancel",
      avatarSaveFailed: "Could not save the avatar. Check your browser’s local storage settings or available space.",
      send: "Send", sendAs: name => "Send a message as " + name, removeMessage: "Delete this message",
      number: "student ID", name: "name", reason: "reason for leave", place: "destination", clock: "status bar time", battery: "battery level",
      date: "leave dates", start: "Start time", end: "End time", startHour: "Start hour", endHour: "End hour", levels: "Battery levels",
      invalidRange: "Choose a valid date range. The end time must be at or after the start time.",
      generateScreenshot: "Generate Screenshot", screenshotFailed: "Could not generate the image. Please try again.",
      importRecords: "Import Records", exportRecords: "Export Records",
      copyEmail: "Copy email address",
      hour24: "Use 24-hour time", chatActions: "Chat actions", addTime: "Time", picture: "Image", timeDrag: "Click to edit or drag to move this timestamp", pictureFailed: "Could not read this image. Choose another image.", chatSaveFailed: "Could not save. Browser storage may be full.", removeTime: "Delete timestamp",
      recordImportFailed: "Could not import. Choose a JSON file with student details and valid leave records.",
      imported: n => "Imported " + n + " leave records.",
      edit: value => "Edit " + value, remove: n => "Delete leave record " + n,
      removed: n => "Deleted leave record " + n, added: n => "Added leave record " + n
    }
  };

  function readPreference(key) {
    try { return localStorage.getItem("genscrn." + key); } catch { return null; }
  }

  function savePreference(key, value) {
    try {
      localStorage.setItem("genscrn." + key, value);
      return true;
    } catch {
      return false;
    }
  }

  // 本地存储被禁用时，用 URL 把所选语言传给刷新后的页面。
  const urlLanguage = new URL(location.href).searchParams.get("lang");
  let lang = ["en", "zh"].includes(urlLanguage) ? urlLanguage : readPreference("language");
  if (!(lang === "en" || lang === "zh")) {
    const preferred = (navigator.languages || [navigator.language]).find(tag => /^(en|zh)\b/i.test(tag));
    lang = preferred?.toLowerCase().startsWith("en") ? "en" : "zh";
  }
  let theme = readPreference("theme");
  let page;
  function t(key, value) {
    const entry = translations[lang][key];
    return typeof entry === "function" ? entry(value) : entry;
  }
  function updateTitle() {
    document.title = t(page) + " · " + t("brand");
  }
  function applyTheme() {
    const dark = theme === "dark" || (theme !== "light" && systemTheme.matches);
    root.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').content = dark ? "#18191b" : "#f4f5f7";
    document.getElementById("theme-toggle")?.setAttribute("aria-pressed", String(dark));
  }
  function applyLanguage() {
    // 只写当前译文，品牌名和按钮的自然宽度就等于实际显示的文字宽度。
    for (const el of document.querySelectorAll("[data-text]")) el.textContent = t(el.dataset.text);
    for (const el of document.querySelectorAll("[data-label]")) el.setAttribute("aria-label", t(el.dataset.label));
    for (const el of document.querySelectorAll("[data-lang]")) el.hidden = el.dataset.lang !== lang;
    const toggle = document.getElementById("language-toggle");
    toggle.lang = lang === "zh" ? "en" : "zh-CN";
    toggle.setAttribute("aria-label", lang === "zh" ? "Switch to English" : "切换到中文");
    updateTitle();
  }

  function setupEmailCopy() {
    const note = document.querySelector(".mail-site-note");
    const content = note.querySelector("[data-lang]:not([hidden])");
    const email = content.querySelector(".contact-email");
    let timer;
    note.querySelector("button").addEventListener("click", async () => {
      let copied = false;
      try {
        await navigator.clipboard.writeText(email.textContent);
        copied = true;
      } catch {
        const range = document.createRange();
        range.selectNodeContents(email);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        copied = document.execCommand("copy");
        if (copied) selection.removeAllRanges();
      }
      note.dataset.feedback = copied ? "copied" : "copyFailed";
      for (const message of content.querySelectorAll("[data-copy]")) message.hidden = message.dataset.copy !== note.dataset.feedback;
      clearTimeout(timer);
      timer = setTimeout(() => {
        delete note.dataset.feedback;
      }, 1500);
    });
  }
  function showPage() {
    // 当前标签页由地址的 hash 决定，刷新和浏览器前进、后退都能还原它。
    const links = Array.from(document.querySelectorAll(".page-links a"));
    const current = links.find(link => link.hash === location.hash) ?? links[0];
    const next = current.hash.slice(1);
    if (page === next) return;
    for (const link of links) {
      if (link === current) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    // 两个模板共用机身和状态栏，仅切换各自的内容及操作按钮。
    if (next !== "wechat") {
      document.getElementById("phone").dataset.template = next;
      document.getElementById("preview-workspace").setAttribute("aria-labelledby", current.id);
      document.querySelectorAll("[data-view]").forEach(el => { el.hidden = el.dataset.view !== next; });
    }
    document.getElementById("preview-action-error").hidden = true;
    page = next;
    updateTitle();
    document.dispatchEvent(new Event("genscrn:pagechange"));
  }

  function setupPageIndicators() {
    const nav = document.querySelector(".page-links");
    function align(link, state) {
      if (!link) return;
      const box = link.getBoundingClientRect();
      nav.style.setProperty("--" + state + "-left", (box.left - nav.getBoundingClientRect().left) + "px");
      nav.style.setProperty("--" + state + "-width", box.width + "px");
    }
    function update() {
      align(nav.querySelector("[aria-current]"), "current");
      align(nav.querySelector("a:hover"), "hover");
    }
    nav.addEventListener("pointerover", event => align(event.target.closest("a"), "hover"));
    document.addEventListener("genscrn:pagechange", update);
    const observer = new ResizeObserver(update);
    for (const link of nav.children) observer.observe(link, { box: "border-box" });
    update();
  }

  // 先设置根节点的语言和主题，等 HTML 解析完成后再更新按钮与可见文案。
  applyTheme();
  root.lang = lang === "zh" ? "zh-CN" : "en";
  document.addEventListener("DOMContentLoaded", () => {
    showPage();
    applyLanguage();
    setupPageIndicators();
    setupEmailCopy();
    applyTheme();
    window.addEventListener("hashchange", showPage);
    systemTheme.addEventListener("change", applyTheme);
    document.getElementById("theme-toggle").addEventListener("click", () => {
      theme = root.dataset.theme === "dark" ? "light" : "dark";
      savePreference("theme", theme);
      applyTheme();
    });
    document.getElementById("language-toggle").addEventListener("click", () => {
      const nextLanguage = lang === "zh" ? "en" : "zh";
      const saved = savePreference("language", nextLanguage);
      if (!saved || urlLanguage !== null) {
        const url = new URL(location.href);
        url.searchParams.set("lang", nextLanguage);
        location.replace(url.href);
      } else {
        location.reload();
      }
    });
  }, { once: true });
  function downloadFile(blob, filename) {
    // PNG 和 JSON 都通过临时 URL 下载；稍后释放，给浏览器留出读取文件的时间。
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  return { t, downloadFile };
})();
