"use strict";

const GenscrnIcons = (() => {
  const namespace = "http://www.w3.org/2000/svg";
  const defaults = {
    xmlns: namespace,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true"
  };

  function svgElement(tag, attributes) {
    const element = document.createElementNS(namespace, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function create(name, attrs = {}) {
    const attributes = { ...defaults, "data-lucide": name, ...attrs };
    const svg = svgElement("svg", attributes);
    for (const [tag, props] of LucideIcons[name]) svg.append(svgElement(tag, props));
    return svg;
  }

  for (const root of [document, ...Array.from(document.querySelectorAll("template"), t => t.content)]) {
    for (const placeholder of root.querySelectorAll("i[data-lucide]")) {
      const attrs = Object.fromEntries(Array.from(placeholder.attributes, attr => [attr.name, attr.value]));
      placeholder.replaceWith(create(placeholder.dataset.lucide, attrs));
    }
  }

  return { create };
})();
