"use strict";

(() => {
  const screenshotButton = document.getElementById("generate-screenshot");
  const previewActionError = document.getElementById("preview-action-error");
  const hoverMotionQuery = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");

  screenshotButton.addEventListener("pointermove", event => {
    if (!hoverMotionQuery.matches || event.pointerType !== "mouse") return;
    const bounds = screenshotButton.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - .5;
    const y = (event.clientY - bounds.top) / bounds.height - .5;
    screenshotButton.style.setProperty("--pull-x", (x * 10).toFixed(1) + "px");
    screenshotButton.style.setProperty("--pull-y", (y * 8).toFixed(1) + "px");
  });
  screenshotButton.addEventListener("pointerleave", () => {
    screenshotButton.style.removeProperty("--pull-x");
    screenshotButton.style.removeProperty("--pull-y");
  });

  // 只克隆屏幕并复制滚动位置。在隐藏副本上测量原尺寸，避免预览缩放影响 PNG。
  function clonePhoneForScreenshot(phone) {
    const phoneClone = document.createElement("div");
    phoneClone.className = "phone screenshot-source";
    phoneClone.dataset.device = phone.dataset.device;
    phoneClone.dataset.template = phone.dataset.template;
    phoneClone.lang = phone.lang;
    phoneClone.inert = true;
    const screen = phone.querySelector(".screen").cloneNode(true);
    for (const node of screen.querySelectorAll('[data-device]:not([data-device="' + phone.dataset.device + '"])')) node.remove();
    // 副本只测量当前模板，编辑与删除控件不属于成图。
    for (const node of screen.querySelectorAll('[hidden], :is(.record, .qq-row, .qq-time)[data-motion="exit"]')) node.remove();
    for (const node of screen.querySelectorAll("[id]")) node.removeAttribute("id");
    for (const node of screen.querySelectorAll("[aria-expanded]")) node.removeAttribute("aria-expanded");
    for (const card of screen.querySelectorAll(":is(.record, .qq-row, .qq-time)[data-motion]")) card.removeAttribute("data-motion");
    phoneClone.append(screen);
    document.body.append(phoneClone);
    const listSelector = phone.dataset.template === "qq" ? ".qq-history" : ".records";
    screen.querySelector(listSelector).scrollTop = phone.querySelector(listSelector).scrollTop;
    return phoneClone;
  }

  function fillBox(ctx, node) {
    const box = node.getBoundingClientRect();
    ctx.fillStyle = getComputedStyle(node).backgroundColor;
    ctx.fillRect(box.x, box.y, box.width, box.height);
  }

  function clipBox(ctx, node) {
    const box = node.getBoundingClientRect();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.width, box.height);
    ctx.clip();
  }

  function useFont(ctx, node) {
    const style = getComputedStyle(node);
    ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    ctx.fillStyle = style.color;
    ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
  }

  // Range 提供浏览器实际排出的行框，长地点换行时 Canvas 也能逐行对齐。
  function drawText(ctx, node) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!text.data.trim() || text.parentElement.closest(".ribbon")) continue;
      useFont(ctx, text.parentElement);
      const metrics = ctx.measureText(text.data);
      function drawLine(value, box) {
        const baseline = box.y + (box.height + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
        const line = text.parentElement.closest(".qq-bubble") ? value.replace(/\n/g, "") : value.replace(/\s+/gu, " ").trim();
        ctx.fillText(line, box.x, baseline);
        if (text.parentElement.matches(".qq-address")) ctx.fillRect(box.x, baseline + 1, ctx.measureText(line).width, 1);
      }
      range.selectNodeContents(text);
      if (range.getClientRects().length === 1) {
        drawLine(text.data, range.getBoundingClientRect());
        continue;
      }
      let start = 0, offset = 0, lineBox;
      for (const character of text.data) {
        range.setStart(text, offset);
        range.setEnd(text, offset + character.length);
        const box = range.getBoundingClientRect();
        if (box.width && (!lineBox || box.top >= lineBox.bottom)) {
          if (lineBox) drawLine(text.data.slice(start, offset), lineBox);
          start = offset;
          lineBox = box;
        }
        offset += character.length;
      }
      if (lineBox) drawLine(text.data.slice(start), lineBox);
    }
  }

  function drawChevron(ctx, node, points) {
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const matrix = new DOMMatrix(style.transform);
    const w = parseFloat(style.width), h = parseFloat(style.height);
    ctx.save();
    ctx.translate(box.x + box.width / 2, box.y + box.height / 2);
    ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, 0, 0);
    ctx.strokeStyle = style.color;
    ctx.lineWidth = parseFloat(style.borderLeftWidth) || parseFloat(style.borderRightWidth);
    ctx.beginPath();
    points.forEach(([x, y], index) => {
      const px = x * (w - ctx.lineWidth) / 2, py = y * (h - ctx.lineWidth) / 2;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  // 从预览中的状态栏 SVG 读取图形、颜色和实时电量。
  function drawStatusIcon(ctx, svg) {
    const box = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    ctx.save();
    ctx.translate(box.x, box.y);
    ctx.scale(box.width / view.width, box.height / view.height);
    for (const shape of svg.children) {
      const style = getComputedStyle(shape);
      const path = new Path2D(shape.getAttribute("d") || "");
      if (shape.localName === "rect") {
        path.roundRect(shape.x.baseVal.value, shape.y.baseVal.value, shape.width.baseVal.value,
          shape.height.baseVal.value, Math.min(shape.rx.baseVal.value, shape.width.baseVal.value / 2));
      }
      if (style.fill !== "none") {
        ctx.fillStyle = style.fill;
        ctx.globalAlpha = Number(style.fillOpacity);
        ctx.fill(path, style.fillRule);
      }
      if (style.stroke !== "none") {
        ctx.strokeStyle = style.stroke;
        ctx.globalAlpha = Number(style.strokeOpacity);
        ctx.lineWidth = parseFloat(style.strokeWidth);
        ctx.stroke(path);
      }
    }
    ctx.restore();
  }

  // 先按角标外框裁切，再应用文字标签的旋转矩阵，斜带就只露出右下角。
  function drawRibbon(ctx, ribbon) {
    const label = ribbon.firstElementChild;
    const style = getComputedStyle(label);
    const box = label.getBoundingClientRect();
    const matrix = new DOMMatrix(style.transform);
    const w = parseFloat(style.width), h = parseFloat(style.height);
    ctx.save();
    clipBox(ctx, ribbon);
    ctx.translate(box.x + box.width / 2, box.y + box.height / 2);
    ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, 0, 0);
    ctx.fillStyle = style.backgroundColor;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    useFont(ctx, label);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label.textContent, 0, 0);
    ctx.restore();
  }

  function drawImage(ctx, image) {
    const box = image.getBoundingClientRect();
    ctx.drawImage(image, box.x, box.y, box.width, box.height);
  }

  function roundedBox(ctx, node, radius) {
    const box = node.getBoundingClientRect();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, radius);
    ctx.fillStyle = getComputedStyle(node).backgroundColor;
    ctx.fill();
  }

  function drawChatHeader(ctx, screen) {
    const nav = screen.querySelector(".qq-navigation");
    for (const img of nav.querySelectorAll("img")) drawImage(ctx, img);
    const title = nav.querySelector(".qq-title");
    ctx.save();
    clipBox(ctx, title);
    drawText(ctx, title);
    ctx.restore();
  }

  function drawChat(ctx, screen) {
    const history = screen.querySelector(".qq-history");
    const viewport = history.getBoundingClientRect();
    ctx.save();
    clipBox(ctx, history);
    fillBox(ctx, history);
    for (const row of history.children) {
      const box = row.getBoundingClientRect();
      if (box.bottom <= viewport.top || box.top >= viewport.bottom) continue;
      if (row.matches(".qq-time")) { drawText(ctx, row); continue; }
      const avatar = row.querySelector(".qq-avatar");
      ctx.save();
      roundedBox(ctx, avatar, avatar.getBoundingClientRect().width / 2);
      ctx.clip();
      drawImage(ctx, avatar.querySelector("img"));
      ctx.restore();
      const bubble = row.lastElementChild;
      ctx.save();
      roundedBox(ctx, bubble, parseFloat(getComputedStyle(bubble).borderRadius));
      if (bubble.matches(".qq-picture")) {
        ctx.clip();
        drawImage(ctx, bubble);
      } else drawText(ctx, bubble);
      ctx.restore();
    }
    ctx.restore();
    const composer = screen.querySelector(".qq-composer");
    fillBox(ctx, composer);
    const input = composer.querySelector(".qq-input-surface");
    roundedBox(ctx, input, parseFloat(getComputedStyle(input).borderRadius));
    for (const img of composer.querySelectorAll("img")) drawImage(ctx, img);
  }

  function blurChatBackdrop(ctx, header, screenOrigin, scale) {
    if (!("filter" in ctx)) return;
    const blur = parseFloat(getComputedStyle(header).getPropertyValue("--qq-header-blur")) * scale;
    if (!Number.isFinite(blur) || blur <= 0) return;

    // 滤镜以成图像素采样。保留标题栏下方的真实内容，屏幕外则复制最靠近的边缘像素。
    const padding = Math.ceil(4 * blur);
    const source = ctx.canvas;
    const width = source.width;
    const headerBottom = Math.ceil((header.getBoundingClientRect().bottom - screenOrigin.y) * scale);
    const height = Math.min(source.height, headerBottom + padding);
    const padded = document.createElement("canvas");
    padded.width = width + 2 * padding;
    padded.height = height + 2 * padding;
    const backdrop = padded.getContext("2d");
    backdrop.imageSmoothingEnabled = false;
    backdrop.drawImage(source, 0, 0, width, height, padding, padding, width, height);
    backdrop.drawImage(source, 0, 0, 1, height, 0, padding, padding, height);
    backdrop.drawImage(source, width - 1, 0, 1, height, padding + width, padding, padding, height);
    // 横向补齐后再复制整行，四个角也会取最近的有效像素。
    backdrop.drawImage(padded, 0, padding, padded.width, 1, 0, 0, padded.width, padding);
    backdrop.drawImage(padded, 0, padding + height - 1, padded.width, 1, 0, padding + height, padded.width, padding);

    ctx.save();
    clipBox(ctx, header);
    ctx.filter = "blur(" + blur + "px)";
    ctx.drawImage(padded, screenOrigin.x - padding / scale, screenOrigin.y - padding / scale,
      padded.width / scale, padded.height / scale);
    ctx.restore();
  }

  function renderScreenshot(screen) {
    // 布局以 CSS 像素测量；在 Canvas 上统一放大三倍，文字和图形使用同一坐标系。
    const scale = 3;
    const canvas = document.createElement("canvas");
    canvas.width = screen.clientWidth * scale;
    canvas.height = screen.clientHeight * scale;
    const ctx = canvas.getContext("2d", { alpha: false });
    const origin = screen.getBoundingClientRect();
    ctx.scale(scale, scale);
    ctx.translate(-origin.x, -origin.y);
    fillBox(ctx, screen);

    const header = screen.querySelector(".app-header");
    const isChat = screen.closest(".phone").dataset.template === "qq";
    if (isChat) {
      drawChat(ctx, screen);
      blurChatBackdrop(ctx, header, origin, scale);
    }
    fillBox(ctx, header);
    const status = header.querySelector(".status");
    drawText(ctx, status);
    for (const img of status.querySelectorAll("img")) drawImage(ctx, img);
    for (const svg of status.querySelectorAll("svg")) drawStatusIcon(ctx, svg);
    if (isChat) {
      drawChatHeader(ctx, screen);
      return canvas;
    }
    drawText(ctx, header.querySelector(".navigation"));
    drawChevron(ctx, header.querySelector(".back"), [[-1, -1], [-1, 1], [1, 1]]);
    const more = header.querySelector(".more");
    const dot = more.getBoundingClientRect();
    ctx.fillStyle = getComputedStyle(more).backgroundColor;
    const spacing = parseFloat(getComputedStyle(more).fontSize) / 2;
    for (const dx of [-spacing, 0, spacing]) {
      ctx.beginPath();
      ctx.arc(dot.x + dot.width / 2 + dx, dot.y + dot.height / 2, dot.width / 2, 0, Math.PI * 2);
      ctx.fill();
    }

    const recordList = screen.querySelector(".records");
    const visible = recordList.getBoundingClientRect();
    ctx.save();
    clipBox(ctx, recordList);
    fillBox(ctx, recordList);
    for (const card of recordList.children) {
      const box = card.getBoundingClientRect();
      if (box.bottom <= visible.top || box.top >= visible.bottom) continue;
      ctx.save();
      clipBox(ctx, card);
      fillBox(ctx, card);
      drawText(ctx, card);
      drawChevron(ctx, card.querySelector(".details i"), [[-1, -1], [1, -1], [1, 1]]);
      drawRibbon(ctx, card.querySelector(".ribbon"));
      ctx.restore();
    }
    ctx.restore();

    const submit = screen.querySelector(".submit");
    const box = submit.getBoundingClientRect();
    const style = getComputedStyle(submit);
    const angle = parseFloat(style.getPropertyValue("--submit-angle")) * Math.PI / 180;
    const dx = Math.sin(angle), dy = -Math.cos(angle);
    const radius = (Math.abs(dx) * box.width + Math.abs(dy) * box.height) / 2;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const gradient = ctx.createLinearGradient(x - dx * radius, y - dy * radius, x + dx * radius, y + dy * radius);
    gradient.addColorStop(0, style.getPropertyValue("--submit-start").trim());
    gradient.addColorStop(1, style.getPropertyValue("--submit-end").trim());
    ctx.fillStyle = gradient;
    ctx.fillRect(box.x, box.y, box.width, box.height);
    drawText(ctx, submit);
    return canvas;
  }

  screenshotButton.addEventListener("click", async () => {
    if (screenshotButton.disabled) return;
    screenshotButton.disabled = true;
    previewActionError.hidden = true;
    let phoneClone;
    try {
      phoneClone = clonePhoneForScreenshot(document.getElementById("phone"));
      // 等待图像和字体就绪再测量，避免首次导出缺图或使用不同字宽。
      await Promise.all([document.fonts.ready, ...Array.from(phoneClone.querySelectorAll("img"), img => img.decode())]);
      const canvas = renderScreenshot(phoneClone.querySelector(".screen"));
      const pngBlob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!pngBlob) throw new Error("PNG encoding failed");
      const prefix = phoneClone.dataset.template === "qq" ? "Genscrn-QQ-" : "Genscrn-";
      Genscrn.downloadFile(pngBlob, prefix + phoneClone.dataset.device + "-" + Date.now() + ".png");
    } catch (cause) {
      console.error("Screenshot export failed", cause);
      previewActionError.textContent = Genscrn.t("screenshotFailed");
      previewActionError.hidden = false;
    } finally {
      phoneClone?.remove();
      screenshotButton.disabled = false;
    }
  });
})();
