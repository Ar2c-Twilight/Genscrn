"use strict";

(() => {
  const { pad, displayTime, validRange, duration, appendToday } = LeaveRecords;
  const { t } = Genscrn;
  const state = LeaveRecords.load();
  // 状态栏仅在本次预览内有效；学生信息和请假记录由 LeaveRecords 保存。
  const statusBar = { time: null, battery: 75, hour24: null };
  const batteryLevels = [15, 25, 50, 75, 100];
  const studentFields = ["number", "name"];
  const byId = id => document.getElementById(id);
  const titlebar = document.querySelector(".titlebar");
  const workspace = byId("preview-workspace");
  const phone = byId("phone");
  const recordList = byId("records");
  const chatHistory = phone.querySelector(".qq-history");
  const devices = byId("devices");
  const deviceTabs = [...devices.querySelectorAll("label")];
  const previewActions = workspace.querySelector(".preview-actions");
  const editor = byId("editor");
  const popover = byId("popover");
  const textInput = byId("text-value");
  const messageInput = byId("message-value");
  const messageDraft = byId("qq-draft");
  const sendForm = byId("sendMessage-fields");
  const clockInput = byId("clock-value");
  const clockFormat = byId("clock-24h");
  const batterySlider = byId("battery-slider");
  const batteryStops = byId("battery-stops");
  const removeControls = byId("remove-controls");
  const removeButtons = new WeakMap();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let editing = null;
  let editorFrame = 0;
  let pointer = null;
  let mousePosition = null;
  let hoveredCard = null;
  let hoverFrame = 0;
  let clockTimer;

  function renderClock() {
    clearTimeout(clockTimer);
    const now = new Date();
    const automatic = statusBar.time === null;
    const time = statusBar.time ?? (pad(now.getHours()) + ":" + pad(now.getMinutes()));
    clockFormat.checked = statusBar.hour24 ?? (phone.dataset.device === "iphone");
    const display = clockFormat.checked ? time : (Number(time.slice(0, 2)) % 12 || 12) + time.slice(2);
    byId("clock-display").textContent = display;
    byId("status-clock").setAttribute("aria-label", t("edit", t("clock")) + " · " + display);
    // 对齐下一分钟的边界，避免从打开页面的那一秒开始每分钟都慢一拍。
    if (automatic) {
      clockTimer = setTimeout(renderClock, 60000 - now.getSeconds() * 1000 - now.getMilliseconds());
    }
    return time;
  }

  function renderBattery() {
    const level = statusBar.battery;
    const label = level + "%";
    byId("status-battery").dataset.level = level;
    byId("status-battery").setAttribute("aria-label", t("edit", t("battery")) + " · " + label);
    byId("battery-fill").setAttribute("width", 63 * level / 100);
    byId("android-battery-fill").setAttribute("width", 45 * level / 100);
    phone.querySelector(".android-charge").textContent = label;
    batterySlider.value = level;
    batterySlider.setAttribute("aria-valuetext", label);
    byId("battery-track").style.setProperty("--charge", label);
    for (const button of batteryStops.children) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.level) === level));
    }
  }

  function setBattery(level) {
    statusBar.battery = level;
    renderBattery();
  }

  batterySlider.addEventListener("keydown", event => {
    const index = batteryLevels.indexOf(statusBar.battery);
    let next;
    switch (event.key) {
      case "ArrowLeft": case "ArrowDown": case "PageDown": next = index - 1; break;
      case "ArrowRight": case "ArrowUp": case "PageUp": next = index + 1; break;
      case "Home": next = 0; break;
      case "End": next = batteryLevels.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setBattery(batteryLevels[clamp(next, 0, batteryLevels.length - 1)]);
  });

  for (const level of batteryLevels) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.level = level;
    button.textContent = level + "%";
    button.addEventListener("click", () => setBattery(level));
    batteryStops.append(button);
  }

  function setCardIndex(card, index) {
    card.dataset.index = index;
    card.setAttribute("aria-label", "第" + (index + 1) + "条请假记录");
  }

  function fillCard(card, index) {
    const record = state.records[index];
    const values = {
      ...record,
      start: displayTime(record.start), end: displayTime(record.end),
      duration: duration(record.start, record.end)
    };
    setCardIndex(card, index);
    for (const node of card.querySelectorAll("[data-value]")) {
      node.textContent = values[node.dataset.value];
    }
    for (const node of card.querySelectorAll(".range button")) {
      const label = node.dataset.edit === "start" ? "开始时间" : "结束时间";
      node.setAttribute("aria-label", "修改" + label + " " + node.textContent);
    }
  }

  function addCard(index) {
    const card = byId("record-template").content.firstElementChild.cloneNode(true);
    fillCard(card, index);
    for (const button of card.querySelectorAll("[data-edit]")) {
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-controls", "editor");
    }
    recordList.append(card);
    addRemoveButton(card);
    return card;
  }

  function addRemoveButton(card) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "remove-item";
    button.append(GenscrnIcons.create("x"));
    button.inert = true;
    button.addEventListener("click", () => removeCard(card));
    removeButtons.set(card, button);
    removeControls.append(button);
  }

  // 已进入删除动画的卡片还留在 DOM 中，用 inert 排除它们后再找最后一条。
  function updateLastRibbon() {
    const previous = recordList.querySelector(".ribbon .on-leave");
    const ribbons = recordList.querySelectorAll(".record:not([inert]) .ribbon span");
    const last = ribbons[ribbons.length - 1];
    if (previous === last) return;
    if (previous) {
      previous.classList.remove("on-leave");
      previous.textContent = "已销假";
    }
    if (last) {
      last.classList.add("on-leave");
      last.textContent = "休假中";
    }
  }

  function renderRecords() {
    cardEntranceObserver.disconnect();
    for (const card of recordList.children) {
      cardResizeObserver.unobserve(card);
      removeButtons.get(card).remove();
    }
    recordList.replaceChildren();
    state.records.forEach((_, index) => addCard(index));
    updateLastRibbon();
    scrollToBottom(recordList);
  }

  function scrollToBottom(list, smooth = false) {
    list.scrollTo({ top: list.scrollHeight, behavior: smooth && !reducedMotion.matches ? "smooth" : "instant" });
  }

  function playCardMotion(card, motion, finish) {
    card.dataset.motion = motion;
    const animation = card.getAnimations()[0];
    if (animation) animation.finished.then(finish, finish);
    else finish();
  }

  // 自动滚动可能要经过几张卡片，新卡进入可视区时才开始播放入场动画。
  function observeCardEntrances(list) {
    return new IntersectionObserver((entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || target.dataset.motion !== "pending") continue;
        observer.unobserve(target);
        playCardMotion(target, "enter", () => {
          if (target.dataset.motion === "enter") delete target.dataset.motion;
          positionEditor();
        });
      }
    }, { root: list });
  }

  const cardEntranceObserver = observeCardEntrances(recordList);
  const chatEntranceObserver = observeCardEntrances(chatHistory);

  function revealNewCard(card, list, observer) {
    if (!reducedMotion.matches) {
      card.dataset.motion = "pending";
      observer.observe(card);
    }
    scrollToBottom(list, true);
  }

  function hideRemoveButton() {
    if (!hoveredCard) return;
    const button = removeButtons.get(hoveredCard);
    button.inert = true;
    delete button.dataset.state;
    hoveredCard.removeAttribute("data-remove-visible");
    hoveredCard = null;
  }

  function containsPoint(bounds, point, padding = 0) {
    return point.x >= bounds.left - padding && point.x <= bounds.right + padding &&
      point.y >= bounds.top - padding && point.y <= bounds.bottom + padding;
  }

  // 滚动区从顶栏后方经过，浮层和悬停判定只使用露出来的部分。
  function visibleWorkspaceBounds() {
    const { top, bottom, left, right } = workspace.getBoundingClientRect();
    return { top: Math.max(top, titlebar.getBoundingClientRect().bottom), bottom, left, right };
  }

  function updateHoverZone(element, point, enterPadding, leavePadding) {
    // 滞回：两条边界之间沿用上一次状态。只比较视口坐标，不扩大实际可点击区域。
    const padding = element.hasAttribute("data-pointer-near") ? leavePadding : enterPadding;
    const near = Boolean(point && containsPoint(element.getBoundingClientRect(), point, padding));
    element.toggleAttribute("data-pointer-near", near);
    return near;
  }

  function updatePreviewHover() {
    const point = mousePosition && !workspace.inert && containsPoint(visibleWorkspaceBounds(), mousePosition)
      ? mousePosition : null;
    updateHoverZone(previewActions, point, 96, 120);
    const nearDevices = updateHoverZone(devices, point, 12, 28);
    let nextTab = null;
    if (nearDevices) {
      const [leftTab, rightTab] = deviceTabs;
      const divider = (leftTab.getBoundingClientRect().right + rightTab.getBoundingClientRect().left) / 2;
      // 相邻机型的分界线也保留 4px 余量，横穿标签栏时尺寸提示不会来回跳。
      const previous = devices.querySelector("[data-show-size]");
      nextTab = point.x < divider ? leftTab : rightTab;
      if (previous && Math.abs(point.x - divider) <= 4) nextTab = previous;
    }
    for (const tab of deviceTabs) tab.toggleAttribute("data-show-size", tab === nextTab);
  }

  function queueHoverUpdate() {
    if (hoverFrame) return;
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      updatePreviewHover();
      updateRemoveButton();
    });
  }

  function updateRemoveButton() {
    const hit = pointer && !editing ? document.elementFromPoint(pointer.x, pointer.y) : null;
    // 命中浮动删除按钮或内部的 SVG 路径时，继续保留它所属的卡片。
    const card = hoveredCard && removeButtons.get(hoveredCard)?.contains(hit)
      ? hoveredCard : hit?.closest(".record, .qq-bubble, .qq-picture, .qq-time")?.closest(".record, .qq-row, .qq-time");
    if (!card || card.inert || !card.isConnected || chatHistory.querySelector("[data-dragging]")) {
      hideRemoveButton();
      return;
    }
    const bubble = card.querySelector(".qq-bubble, .qq-picture");
    const bounds = (bubble ?? card).getBoundingClientRect();
    const list = card.parentElement;
    const viewport = list.getBoundingClientRect();
    const workspaceBounds = visibleWorkspaceBounds();
    const visibleTop = Math.max(contentTop(list, viewport), workspaceBounds.top);
    if (bounds.bottom <= visibleTop || bounds.top >= Math.min(viewport.bottom, workspaceBounds.bottom) ||
        bounds.left < workspaceBounds.left || bounds.left >= workspaceBounds.right) {
      hideRemoveButton();
      return;
    }
    const button = removeButtons.get(card);
    const isTime = card.matches(".qq-time");
    const x = isTime ? bounds.left - button.offsetWidth / 2 - 4 : bounds.left;
    button.style.left = Math.max(x, button.offsetWidth / 2) + "px";
    button.style.top = Math.max(bounds.top, visibleTop, workspaceBounds.top + button.offsetHeight / 2) + "px";
    if (hoveredCard !== card) {
      hideRemoveButton();
      hoveredCard = card;
      if (list === chatHistory) card.setAttribute("data-remove-visible", "");
      const label = list === chatHistory ? t(bubble ? "removeMessage" : "removeTime") : t("remove", Number(card.dataset.index) + 1);
      button.setAttribute("aria-label", label);
      button.inert = false;
      button.dataset.state = "visible";
    }
    if (card.dataset.motion === "enter") queueHoverUpdate();
  }

  const cardResizeObserver = new ResizeObserver(() => {
    positionEditor();
    queueHoverUpdate();
  });

  function removeCard(card) {
    if (card !== hoveredCard || card.inert) return;
    pointer = null;
    hideRemoveButton();
    const button = removeButtons.get(card);
    button.dataset.state = "deleted";
    // Let the control finish its own spring even if the card has already collapsed.
    Promise.allSettled(button.getAnimations().map(animation => animation.finished))
      .then(() => button.remove());
    card.inert = true;
    if (card.parentElement === chatHistory) {
      chatEntranceObserver.unobserve(card);
      QQChat.removeMessage(card);
    } else {
      cardEntranceObserver.unobserve(card);
      const index = Number(card.dataset.index);
      state.records.splice(index, 1);
      updateLastRibbon();
      LeaveRecords.save(state);
      recordList.querySelectorAll(".record:not([inert])").forEach(setCardIndex);
      byId("announcement").textContent = t("removed", index + 1);
    }
    card.style.setProperty("--card-height", card.offsetHeight + "px");
    cardResizeObserver.observe(card);
    playCardMotion(card, "exit", () => {
      cardResizeObserver.unobserve(card);
      card.remove();
      positionEditor();
      queueHoverUpdate();
    });
  }

  function setDevice() {
    closeEditor(false);
    const visibleList = phone.dataset.template === "qq" ? chatHistory : recordList;
    const atBottom = visibleList.scrollHeight - visibleList.clientHeight - visibleList.scrollTop < 2;
    phone.dataset.device = devices.querySelector(":checked").value;
    renderClock();
    if (atBottom) visibleList.scrollTop = visibleList.scrollHeight;
    queueHoverUpdate();
  }

  for (const key of ["start", "end"]) {
    const select = byId(key + "-hour");
    for (let i = 0; i < 24; i++) {
      select.add(new Option(pad(i) + ":00", pad(i)));
    }
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  // QQ 列表从标题栏背后开始，只在露出的内容上定位编辑气泡和删除按钮。
  function contentTop(list, bounds) {
    return list === chatHistory ? phone.querySelector(".app-header").getBoundingClientRect().bottom : bounds.top;
  }

  function positionEditor() {
    if (!editing) return;
    const anchor = editing.trigger.getBoundingClientRect();
    const bounds = editing.container.getBoundingClientRect();
    const workspaceBounds = visibleWorkspaceBounds();
    const visibleTop = Math.max(anchor.top, contentTop(editing.container, bounds), workspaceBounds.top);
    const visibleBottom = Math.min(anchor.bottom, bounds.bottom, workspaceBounds.bottom);
    if (visibleBottom <= visibleTop || anchor.right <= workspaceBounds.left || anchor.left >= workspaceBounds.right) {
      closeEditor(false);
      return;
    }

    // visualViewport 给出软键盘弹出或页面缩放后，用户实际看得到的范围。
    const viewport = window.visualViewport;
    const margin = 12;
    const gap = 8;
    const left = (viewport?.offsetLeft ?? 0) + margin;
    const top = (viewport?.offsetTop ?? 0) + margin;
    const right = left + (viewport?.width ?? document.documentElement.clientWidth) - 2 * margin;
    const bottom = top + (viewport?.height ?? window.innerHeight) - 2 * margin;

    popover.style.maxWidth = (right - left) + "px";
    popover.style.maxHeight = (bottom - top - 2) + "px";
    // Placement uses layout dimensions throughout the opening scale animation.
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    const valueBounds = editing.valueNode.getBoundingClientRect();
    const centerX = (valueBounds.left + valueBounds.right) / 2;
    const below = bottom - visibleBottom;
    const above = visibleTop - top;
    const side = below >= height + gap || below >= above ? "below" : "above";
    const x = clamp(centerX - width / 2, left, right - width);
    const y = clamp(side === "below" ? visibleBottom + gap : visibleTop - gap - height, top, bottom - height);
    popover.dataset.side = side;
    popover.style.left = x + "px";
    popover.style.top = y + "px";
    popover.style.setProperty("--tip", clamp(centerX - x, 14, width - 14) + "px");
    // Transforms move the anchor without sending a resize notification.
    if (!editorFrame && editing.valueNode.getAnimations().some(animation => animation.pending || animation.playState === "running")) {
      editorFrame = requestAnimationFrame(() => {
        editorFrame = 0;
        positionEditor();
      });
    }
  }

  function captureEditorUndo(card, valueNode, field, kind) {
    if (kind === "sendMessage" || kind === "chatActions") return;
    if (kind === "clock") {
      const { time, hour24 } = statusBar;
      return () => {
        statusBar.time = time;
        statusBar.hour24 = hour24;
        renderClock();
      };
    }
    if (kind === "battery") {
      const level = statusBar.battery;
      return () => setBattery(level);
    }
    if (!card) {
      const text = valueNode.textContent;
      return () => {
        if (valueNode.textContent !== text) QQChat.updateText(valueNode, text);
      };
    }

    // 学号和姓名会同步到所有记录，因此撤销时要还原每条记录自己的旧值。
    const cards = studentFields.includes(field) ? recordList.querySelectorAll(".record:not([inert])") : [card];
    const snapshots = Array.from(cards, card => {
      const index = Number(card.dataset.index);
      const record = state.records[index];
      const values = kind === "date" ? { start: record.start, end: record.end } : { [field]: record[field] };
      return { card, index, values };
    });
    return () => {
      let changed = false;
      for (const { card, index, values } of snapshots) {
        const record = state.records[index];
        if (Object.entries(values).every(([key, value]) => record[key] === value)) continue;
        Object.assign(record, values);
        fillCard(card, index);
        changed = true;
      }
      if (changed) LeaveRecords.save(state);
    };
  }

  function showEditor(trigger) {
    closeEditor(false);
    hideRemoveButton();
    const field = trigger.dataset.edit;
    const card = trigger.closest(".record");
    const index = card ? Number(card.dataset.index) : null;
    const record = state.records[index];
    const isDate = field === "start" || field === "end";
    const kind = isDate ? "date" : (card || field === "chatTitle" || field === "messageTime" ? "text" : field);
    const valueNode = card ? card.querySelector('[data-value="' + field + '"]') : trigger.firstElementChild;
    const container = trigger.closest(".records, .qq-history, .app-header, .qq-composer");
    editing = { trigger, valueNode, field, index, kind, container, undo: captureEditorUndo(card, valueNode, field, kind) };
    byId("editor-error").hidden = true;
    for (const group of ["text", "message", "sendMessage", "chatActions", "date", "clock", "battery"]) {
      byId(group + "-fields").hidden = group !== kind;
    }
    let label = t("edit", t(isDate ? "date" : field));
    if (kind === "sendMessage") label = t("sendAs", valueNode.textContent);
    if (kind === "chatActions") label = t("chatActions");
    editor.setAttribute("aria-label", label);
    if (isDate) {
      for (const key of ["start", "end"]) {
        byId(key + "-date").value = record[key].slice(0, 10);
        byId(key + "-hour").value = record[key].slice(11, 13);
      }
    } else if (kind === "clock") {
      clockInput.value = renderClock();
      editing.lastClockValue = clockInput.value;
    } else if (kind === "message") {
      messageInput.value = valueNode.textContent;
    } else if (kind === "sendMessage") {
      messageDraft.value = "";
    } else if (kind === "text") {
      byId("text-label").textContent = t(field);
      textInput.value = card ? record[field] : valueNode.textContent;
      textInput.inputMode = field === "number" ? "numeric" : "text";
    }
    trigger.setAttribute("aria-expanded", "true");
    positionEditor();
    if (!editing) return;
    popover.inert = false;
    const first = isDate ? editor : byId(kind + "-fields").querySelector("input, textarea, button");
    first.focus({ preventScroll: true });
    if (kind === "text" || kind === "message") first.select();
  }

  function closeEditor(restoreFocus = true) {
    if (!editing) return;
    const { trigger } = editing;
    editing = null;
    popover.inert = true;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger.focus({ preventScroll: true });
    queueHoverUpdate();
  }

  function showEditorError(message) {
    const editorError = byId("editor-error");
    editorError.textContent = message;
    editorError.hidden = false;
    positionEditor();
  }

  function syncEditor() {
    if (!editing) return;
    const { index, field, kind } = editing;
    if (kind === "sendMessage" || kind === "chatActions") return;
    if (index === null && (kind === "text" || kind === "message")) {
      QQChat.updateText(editing.valueNode, kind === "message" ? messageInput.value : textInput.value);
      positionEditor();
      return;
    }
    if (kind === "clock") {
      if (clockInput.validity.badInput || clockInput.value === editing.lastClockValue) return;
      editing.lastClockValue = clockInput.value;
      const time = clockInput.value || null;
      if (time !== statusBar.time) {
        statusBar.time = time;
        renderClock();
      }
      return;
    }
    if (kind === "battery") {
      const value = Number(batterySlider.value);
      const nearest = batteryLevels.reduce((best, level) =>
        Math.abs(level - value) < Math.abs(best - value) ? level : best);
      setBattery(nearest);
      return;
    }
    const record = state.records[index];
    if (kind === "date") {
      const start = byId("start-date").value + "T" + byId("start-hour").value + ":00";
      const end = byId("end-date").value + "T" + byId("end-hour").value + ":00";
      if (!validRange(start, end)) {
        showEditorError(t("invalidRange"));
        return;
      }
      byId("editor-error").hidden = true;
      if (record.start === start && record.end === end) {
        positionEditor();
        return;
      }
      Object.assign(record, { start, end });
      fillCard(editing.trigger.closest(".record"), index);
    } else {
      // 学号和姓名分别存入每条记录，编辑时同时更新数据和已渲染的卡片。
      const isStudent = studentFields.includes(field);
      if (record[field] === textInput.value) return;
      record[field] = textInput.value;
      if (isStudent) {
        for (const entry of state.records) entry[field] = textInput.value;
        for (const value of recordList.querySelectorAll('.record:not([inert]) [data-value="' + field + '"]')) {
          value.textContent = textInput.value;
        }
      } else {
        editing.valueNode.textContent = textInput.value;
      }
    }
    LeaveRecords.save(state);
    positionEditor();
  }

  clockFormat.addEventListener("change", () => {
    statusBar.hour24 = clockFormat.checked;
    renderClock();
  });

  // 在手机根节点接收字段点击，新增或导入的卡片自然复用同一编辑入口。
  byId("app").addEventListener("click", event => {
    const trigger = event.target.closest("[data-edit]");
    if (trigger) showEditor(trigger);
  });
  const recordsFileInput = byId("records-file-input");
  const importRecordsButton = byId("import-records");
  const previewActionError = byId("preview-action-error");
  importRecordsButton.addEventListener("click", () => {
    previewActionError.hidden = true;
    recordsFileInput.click();
  });
  recordsFileInput.addEventListener("change", async () => {
    const file = recordsFileInput.files[0];
    if (!file) return;
    recordsFileInput.value = "";
    importRecordsButton.disabled = true;
    // 先解析并校验完整文件，成功后才替换数据和卡片。
    let imported;
    try {
      imported = LeaveRecords.parse(await file.text());
    } catch {
      previewActionError.textContent = t("recordImportFailed");
      previewActionError.hidden = false;
      return;
    } finally {
      importRecordsButton.disabled = false;
    }
    dismissOverlays();
    Object.assign(state, imported);
    renderRecords();
    LeaveRecords.save(state);
    byId("announcement").textContent = t("imported", state.records.length);
  });
  byId("export-records").addEventListener("click", () => {
    previewActionError.hidden = true;
    const recordsBlob = new Blob([JSON.stringify(state, null, 2) + "\n"], { type: "application/json" });
    Genscrn.downloadFile(recordsBlob, "Genscrn-records.json");
  });
  byId("submit-leave").addEventListener("click", () => {
    appendToday(state);
    const card = addCard(state.records.length - 1);
    updateLastRibbon();
    LeaveRecords.save(state);
    revealNewCard(card, recordList, cardEntranceObserver);
    byId("announcement").textContent = t("added", state.records.length);
  });

  sendForm.addEventListener("submit", event => {
    event.preventDefault();
    if (editing?.kind !== "sendMessage") return;
    const row = QQChat.appendMessage(editing.trigger.dataset.sendAs, messageDraft.value);
    if (row) revealChatEntry(row);
  });

  function revealChatEntry(row) {
    addRemoveButton(row);
    closeEditor();
    revealNewCard(row, chatHistory, chatEntranceObserver);
  }

  byId("add-chat-time").addEventListener("click", () => {
    let label = renderClock();
    if (!clockFormat.checked) {
      const [hours, minutes] = label.split(":").map(Number);
      const time = new Date();
      time.setHours(hours, minutes);
      label = time.toLocaleTimeString(document.documentElement.lang, { hour: "numeric", minute: "2-digit", hour12: true });
    }
    revealChatEntry(QQChat.appendTime(label));
  });

  const picturePicker = byId("qq-picture-file");
  const pictureButton = byId("add-chat-picture");
  pictureButton.addEventListener("click", () => picturePicker.click());
  picturePicker.addEventListener("change", async () => {
    const file = picturePicker.files[0];
    picturePicker.value = "";
    if (!file) return;
    pictureButton.disabled = true;
    try {
      const row = await QQChat.appendImage(file);
      addRemoveButton(row);
      if (editing?.kind === "chatActions") closeEditor();
      revealNewCard(row, chatHistory, chatEntranceObserver);
    } catch (error) {
      const message = t(error.message === "chatSaveFailed" ? "chatSaveFailed" : "pictureFailed");
      if (editing?.kind === "chatActions") showEditorError(message);
      else {
        previewActionError.textContent = message;
        previewActionError.hidden = false;
      }
    } finally {
      pictureButton.disabled = false;
    }
  });

  document.addEventListener("pointermove", event => {
    pointer = event.pointerType === "touch" ? null : { x: event.clientX, y: event.clientY };
    mousePosition = event.pointerType === "mouse" ? pointer : null;
    queueHoverUpdate();
  });
  function clearHover() {
    mousePosition = null;
    pointer = null;
    updatePreviewHover();
    hideRemoveButton();
  }
  document.addEventListener("pointerout", event => {
    if (!event.relatedTarget) clearHover();
  });
  window.addEventListener("blur", clearHover);
  editor.addEventListener("input", syncEditor);
  editor.addEventListener("change", syncEditor);
  function dismissOverlays() {
    closeEditor(false);
    pointer = null;
    hideRemoveButton();
  }
  let openedChat = false;
  document.addEventListener("genscrn:pagechange", () => {
    dismissOverlays();
    clearHover();
    if (phone.dataset.template === "qq" && !openedChat) {
      scrollToBottom(chatHistory);
      openedChat = true;
    }
  });
  // 在捕获阶段区分外部工具和手机内容，避免关闭气泡的同一次点击误改另一项。
  document.addEventListener("pointerdown", event => {
    if (event.target.closest(".titlebar, .preview-actions, .qq-editable, .qq-picture")) {
      dismissOverlays();
      return;
    }
    if (editing && !popover.contains(event.target) && event.button === 0) event.preventDefault();
  }, true);
  document.addEventListener("click", event => {
    if (editing && !popover.contains(event.target)) {
      if (event.target.closest(".titlebar, .preview-actions, .qq-editable, .qq-picture")) {
        dismissOverlays();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      closeEditor();
    }
  }, true);
  document.addEventListener("focusin", event => {
    if (editing && !popover.contains(event.target)) closeEditor(false);
  });
  document.addEventListener("keydown", event => {
    if (!editing || event.defaultPrevented || event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      editing.undo?.();
      closeEditor();
    } else if (event.key === "Enter" && !(event.shiftKey && event.target.matches?.("textarea"))) {
      if (editing.kind === "chatActions") return;
      event.preventDefault();
      if (editing.kind === "sendMessage") sendForm.requestSubmit();
      else closeEditor();
    }
  });
  document.addEventListener("scroll", () => {
    positionEditor();
    queueHoverUpdate();
  }, true);
  window.visualViewport?.addEventListener("resize", positionEditor);
  window.visualViewport?.addEventListener("scroll", positionEditor);
  window.addEventListener("focus", renderClock);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) renderClock();
  });
  devices.addEventListener("change", setDevice);
  renderBattery();
  setDevice();
  renderRecords();
  Array.from(chatHistory.children).forEach(addRemoveButton);
  const layoutObserver = new ResizeObserver(() => {
    workspace.style.setProperty("--titlebar-height", `${titlebar.offsetHeight}px`);
    positionEditor();
    queueHoverUpdate();
  });
  layoutObserver.observe(workspace, { box: "border-box" });
  layoutObserver.observe(titlebar, { box: "border-box" });
})();
