"use strict";

const QQChat = (() => {
  const storageKey = "genscrn.qq.v1";
  const avatarSize = 128;
  const princeName = "阿尔萨斯";
  const initial = {
    title: "吉安娜",
    avatars: { left: "", right: "" },
    messages: [
      { side: "left", text: "阿尔萨斯，港口的钟响了三遍。你打算什么时候出发？" },
      { time: "下午3:39" },
      { side: "right", text: "天亮就走。船长说北风再大一点，今天就出不了港了。" },
      { side: "left", text: "那就把干披风带上。你昨晚把它落在地图桌旁了。" },
      { side: "right", text: "我还以为你会先问我打算去哪儿。" },
      { side: "left", text: "你把地图折了两次，洛丹伦刚好露在最上面。下次想瞒我，记得换一种折法。" },
      { side: "right", text: "下次我直接告诉你。要是你愿意，回来以后我们再走一趟南边的海岸。" },
      { side: "left", text: "好。到了先写信，别等回来才说。" },
      { side: "right", text: "我答应你，吉安娜。" }
    ]
  };
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey));
      if (typeof data?.title === "string" && ["left", "right"].every(side =>
        typeof data.avatars?.[side] === "string" && (!data.avatars[side] || data.avatars[side].startsWith("data:image/png;base64,"))) &&
        Array.isArray(data.messages) && data.messages.every(m => m && (typeof m.time === "string" ||
          (["left", "right"].includes(m.side) && (typeof m.text === "string" ||
            (typeof m.image === "string" && /^data:image\/(webp|png);base64,/.test(m.image))))))) return data;
    } catch { /* 本地存储不可用时仍可在当前页面编辑。 */ }
    return initial;
  }
  const chat = load();
  const history = document.querySelector(".qq-history");
  const title = document.querySelector(".qq-title-text");
  const senders = document.querySelectorAll("[data-send-as]");
  const template = document.getElementById("qq-message-template");
  const defaultAvatars = { left: template.dataset.leftAvatar, right: template.dataset.rightAvatar };
  const picker = document.getElementById("qq-avatar-file");
  const cropDialog = document.getElementById("qq-avatar-crop");
  const cropForm = document.getElementById("qq-avatar-crop-form");
  const cropImage = document.getElementById("qq-avatar-crop-image");
  const cropConfirm = document.getElementById("qq-avatar-crop-confirm");
  const cropError = document.getElementById("qq-avatar-crop-error");
  const messagesByRow = new WeakMap();
  let avatarSide;
  let activeCrop;

  function save(state = chat) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  // 用文本节点渲染用户输入；参考图里的地址只模拟链接外观。
  function displayMessage(bubble, text) {
    bubble.replaceChildren();
    for (const part of text.split(/(100\.89\.31\.41)/)) {
      if (part === "100.89.31.41") {
        const link = document.createElement("span");
        link.className = "qq-address";
        link.textContent = part;
        bubble.append(link);
      } else bubble.append(part);
    }
  }

  function renderTitle() {
    title.textContent = chat.title;
    for (const button of senders) {
      button.querySelector(".qq-sender-name").textContent = button.dataset.sendAs === "left" ? chat.title.trim() || initial.title : princeName;
    }
  }

  function setMessageSide(row, side) {
    row.dataset.side = side;
    const avatar = row.querySelector(".qq-avatar");
    avatar.setAttribute("aria-label", "更换" + (side === "left" ? "左" : "右") + "侧头像");
    avatar.querySelector("img").src = chat.avatars[side] || defaultAvatars[side];
  }

  function renderMessage(message) {
    if (typeof message.time === "string") {
      const stamp = document.getElementById("qq-time-template").content.firstElementChild.cloneNode(true);
      stamp.title = Genscrn.t("timeDrag");
      stamp.firstElementChild.textContent = message.time;
      messagesByRow.set(stamp, message);
      history.append(stamp);
      return stamp;
    }
    const row = template.content.firstElementChild.cloneNode(true);
    setMessageSide(row, message.side);
    messagesByRow.set(row, message);
    if (message.image) {
      const picture = new Image(message.width, message.height);
      picture.className = "qq-picture";
      picture.draggable = false;
      picture.alt = Genscrn.t("picture");
      picture.src = message.image;
      row.querySelector(".qq-bubble").replaceWith(picture);
    } else {
      displayMessage(row.querySelector(".qq-message-text"), message.text);
    }
    history.append(row);
    return row;
  }

  renderTitle();
  chat.messages.forEach(renderMessage);

  function updateText(valueNode, text) {
    if (valueNode.contains(title)) {
      chat.title = text;
      renderTitle();
    } else if (valueNode.parentElement.matches(".qq-time")) {
      messagesByRow.get(valueNode.parentElement).time = text;
      valueNode.textContent = text;
    } else {
      messagesByRow.get(valueNode.closest(".qq-row")).text = text;
      displayMessage(valueNode, text);
    }
    save();
  }

  // 底部输入区只选择发送方，提交时才把草稿追加到该侧的消息列表。
  function appendMessage(side, draft) {
    const text = draft.trim();
    if (!text || (side !== "left" && side !== "right")) return;
    return appendEntry({ side, text });
  }

  function appendEntry(message) {
    const messages = [...chat.messages, message];
    if (!save({ ...chat, messages }) && message.image) {
      throw new Error("chatSaveFailed");
    }
    chat.messages = messages;
    return renderMessage(message);
  }

  async function appendImage(file) {
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return appendEntry({ side: "right", image: canvas.toDataURL("image/webp", .9), width: canvas.width, height: canvas.height });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function removeMessage(row) {
    chat.messages.splice(chat.messages.indexOf(messagesByRow.get(row)), 1);
    save();
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let drag;
  let dragFrame = 0;
  let suppressClick = false;

  function startDrag() {
    const { entry, handle, startX, startY } = drag;
    const box = entry.getBoundingClientRect();
    const style = getComputedStyle(entry);
    const ghost = entry.cloneNode(true);
    ghost.classList.add("qq-drag-preview");
    ghost.inert = true;
    ghost.removeAttribute("data-motion");
    ghost.removeAttribute("data-remove-visible");
    Object.assign(ghost.style, {
      width: box.width / drag.scale + "px", font: style.font, fontSize: style.fontSize, color: style.color
    });
    const duration = style.getPropertyValue("--motion-pop").trim();
    drag.spring = {
      duration: parseFloat(duration) * (duration.endsWith("ms") ? 1 : 1000),
      easing: style.getPropertyValue("--ease-out").trim()
    };
    const handleBox = handle.getBoundingClientRect();
    drag.grabX = startX - handleBox.left;
    drag.centerOffsetX = handleBox.width / 2 - drag.grabX;
    drag.bubble = ghost.querySelector(".qq-bubble, .qq-picture");
    drag.grabY = startY - box.top;
    drag.originalNext = entry.nextElementSibling;
    drag.ghost = ghost;
    document.body.append(ghost);
    // 捕获交给稳定的列表；原消息在文档流中移动，为松手位置占位。
    history.setPointerCapture(drag.id);
    entry.setAttribute("data-dragging", "");
    suppressClick = true;
  }

  function placeEntry(before) {
    const { entry, scale, spring } = drag;
    if (before === entry || before === entry.nextElementSibling) return;
    const rows = reduceMotion.matches ? [] : Array.from(history.children).filter(row => row !== entry && !row.inert);
    const tops = rows.map(row => row.getBoundingClientRect().top);
    history.insertBefore(entry, before);
    for (const [i, row] of rows.entries()) {
      for (const motion of row.getAnimations()) if (motion.id === "qq-reorder") motion.cancel();
      const dy = (tops[i] - row.getBoundingClientRect().top) / scale;
      if (Math.abs(dy) > .5) row.animate([{ translate: "0 " + dy + "px" }, { translate: "0 0" }],
        { id: "qq-reorder", ...spring });
    }
  }

  function updateDrag() {
    cancelAnimationFrame(dragFrame);
    const { entry, ghost, x, y, grabX, grabY, scale } = drag;
    const bounds = history.getBoundingClientRect();
    let left = x - grabX;
    if (drag.bubble) {
      const distance = x + drag.centerOffsetX - (bounds.left + bounds.width / 2);
      const side = distance < 0 ? "left" : "right";
      if (distance !== 0 && side !== ghost.dataset.side) setMessageSide(ghost, side);
      // 翻转整行后，仍让气泡内最初抓住的点贴着指针。
      left -= drag.bubble.offsetLeft * scale;
    }
    ghost.style.transform = "translate(" + left + "px, " + (y - grabY) + "px) scale(" + scale + ")";
    const top = Math.max(bounds.top, history.closest(".app").querySelector(".app-header").getBoundingClientRect().bottom, 0);
    const bottom = Math.min(bounds.bottom, window.innerHeight);
    if (x >= bounds.left && x <= bounds.right && y >= top - 28 && y <= bottom + 28) {
      const step = y < top + 28 ? -8 : y > bottom - 28 ? 8 : 0;
      const previous = history.scrollTop;
      history.scrollTop += step;
      if (history.scrollTop !== previous) dragFrame = requestAnimationFrame(updateDrag);
    }
    // 用布局中点判定插槽，绕开气泡让位动画的视觉偏移。
    const center = Math.max(top, Math.min(bottom, y - grabY + ghost.offsetHeight * scale / 2));
    const localY = history.scrollTop + (center - bounds.top) / scale;
    const before = Array.from(history.children).find(row =>
      row !== entry && !row.inert && localY < row.offsetTop + row.offsetHeight / 2);
    placeEntry(before ?? null);
  }

  history.addEventListener("pointerdown", event => {
    const handle = event.target.closest(".qq-time, .qq-bubble, .qq-picture");
    if (drag || event.button !== 0 || !event.isPrimary) return;
    suppressClick = false;
    if (!handle) return;
    const entry = handle.closest(".qq-row, .qq-time");
    if (entry.inert) return;
    drag = { entry, handle, id: event.pointerId, startX: event.clientX, startY: event.clientY,
      scale: history.getBoundingClientRect().width / history.offsetWidth };
    handle.setPointerCapture(event.pointerId);
  });
  history.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
      startDrag();
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    updateDrag();
  });

  function endDrag(event) {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.id)) return;
    const { entry, ghost, originalNext, spring } = drag;
    if (event.type === "lostpointercapture" && ghost && event.target !== history) return;
    if (ghost) {
      let commit = event.type === "pointerup";
      if (commit) {
        drag.x = event.clientX;
        drag.y = event.clientY;
        updateDrag();
        const side = ghost.dataset.side;
        const changedSide = side !== entry.dataset.side;
        if (entry.nextElementSibling !== originalNext || changedSide) {
          const original = messagesByRow.get(entry);
          const dropped = changedSide ? { ...original, side } : original;
          const messages = Array.from(history.children).filter(row => !row.inert)
            .map(row => row === entry ? dropped : messagesByRow.get(row));
          commit = save({ ...chat, messages });
          if (commit) {
            chat.messages = messages;
            if (changedSide) {
              messagesByRow.set(entry, dropped);
              setMessageSide(entry, side);
            }
          } else {
            const error = document.getElementById("preview-action-error");
            error.textContent = Genscrn.t("chatSaveFailed");
            error.hidden = false;
          }
        }
      }
      cancelAnimationFrame(dragFrame);
      if (!commit) placeEntry(originalNext?.parentElement === history ? originalNext : null);
      entry.removeAttribute("data-dragging");
      if (commit && !reduceMotion.matches) {
        const from = ghost.getBoundingClientRect(), to = entry.getBoundingClientRect();
        const motion = ghost.animate([{ translate: "0 0" },
          { translate: (to.left - from.left) + "px " + (to.top - from.top) + "px" }],
          spring);
        entry.animate([{ opacity: 0 }, { opacity: 0 }], spring);
        motion.finished.then(() => ghost.remove(), () => ghost.remove());
      } else ghost.remove();
    }
    drag = null;
  }
  history.addEventListener("pointerup", endDrag);
  history.addEventListener("lostpointercapture", endDrag);
  history.addEventListener("pointercancel", endDrag);
  window.addEventListener("blur", endDrag);
  document.addEventListener("genscrn:pagechange", endDrag);
  history.addEventListener("click", event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  history.addEventListener("click", event => {
    const row = event.target.closest(".qq-row");
    if (!row || row.inert || activeCrop) return;
    if (event.target.closest(".qq-avatar")) {
      avatarSide = row.dataset.side;
      picker.click();
    }
  });

  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file || !avatarSide || activeCrop) return;

    // 锁定这次选择的头像侧别，原图只通过临时 URL 交给裁切界面。
    const session = { side: avatarSide, url: URL.createObjectURL(file), cropper: null };
    activeCrop = session;
    cropConfirm.disabled = true;
    cropError.hidden = true;
    cropDialog.showModal();
    cropImage.src = session.url;
    try {
      await cropImage.decode();
      if (activeCrop !== session || !cropDialog.open) return;
      session.cropper = new Cropper(cropImage, {
        aspectRatio: 1,
        viewMode: 1,
        dragMode: "move",
        minContainerWidth: 0,
        minContainerHeight: 0,
        ready() {
          if (activeCrop === session && cropDialog.open) cropConfirm.disabled = false;
        }
      });
    } catch {
      if (activeCrop === session && cropDialog.open) showCropError("avatarFailed");
    }
  });

  function showCropError(key) {
    cropError.textContent = Genscrn.t(key);
    cropError.hidden = false;
  }

  cropForm.addEventListener("submit", event => {
    event.preventDefault();
    if (cropConfirm.disabled || !activeCrop?.cropper) return;
    const { cropper, side } = activeCrop;
    let src;
    try {
      let canvas = cropper.getCroppedCanvas({
        width: avatarSize,
        height: avatarSize,
        imageSmoothingQuality: "high"
      });
      if (!canvas?.width || !canvas.height) throw new Error("Empty avatar crop");
      // 裁切框的位置可带小数。若库返回的画布尺寸经过取整，最后统一归到 128 × 128。
      if (canvas.width !== avatarSize || canvas.height !== avatarSize) {
        const square = document.createElement("canvas");
        square.width = square.height = avatarSize;
        const context = square.getContext("2d");
        context.imageSmoothingQuality = "high";
        context.drawImage(canvas, 0, 0, avatarSize, avatarSize);
        canvas = square;
      }
      src = canvas.toDataURL("image/png");
    } catch {
      showCropError("avatarFailed");
      return;
    }

    // 先落盘再更新同侧画面，存储失败时原头像仍然可用。
    const avatars = { ...chat.avatars, [side]: src };
    if (!save({ ...chat, avatars })) {
      showCropError("avatarSaveFailed");
      return;
    }
    chat.avatars = avatars;
    for (const img of history.querySelectorAll('[data-side="' + side + '"] .qq-avatar img')) img.src = src;
    cropDialog.close();
  });

  document.getElementById("qq-avatar-crop-cancel").addEventListener("click", () => cropDialog.close());
  cropDialog.addEventListener("close", () => {
    if (!activeCrop) return;
    activeCrop.cropper?.destroy();
    cropImage.removeAttribute("src");
    URL.revokeObjectURL(activeCrop.url);
    activeCrop = null;
  });
  return { updateText, appendMessage, appendTime: time => appendEntry({ time }), appendImage, removeMessage };
})();
