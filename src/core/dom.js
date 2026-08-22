"use strict";

/*
 * Minimal DOM helpers.
 *
 * The original plugin used Svelte to describe its user interface. Since we
 * build the DOM by hand, these helpers keep the view code close to the shape of
 * the markup it produces.
 */

/**
 * Creates an element.
 *
 * @param {string} tag - Tag name, e.g. "div".
 * @param {object} [options] - Optional properties:
 *   cls: string or array of class names,
 *   text: text content,
 *   attr: object of attributes,
 *   style: object of inline styles,
 *   on: object of event listeners, e.g. { click: handler },
 *   parent: element to append the new element to.
 * @param {Array<Node>} [children] - Child nodes to append.
 * @returns {HTMLElement}
 */
function el(tag, options, children) {
  const node = document.createElement(tag);
  const opts = options || {};

  if (opts.cls) {
    const classes = Array.isArray(opts.cls) ? opts.cls : [opts.cls];
    classes.filter(Boolean).forEach((cls) => node.classList.add(cls));
  }

  if (opts.text !== undefined && opts.text !== null) {
    node.textContent = String(opts.text);
  }

  if (opts.attr) {
    Object.entries(opts.attr).forEach(([name, value]) => {
      if (value === false || value === null || value === undefined) {
        return;
      }
      node.setAttribute(name, value === true ? "" : String(value));
    });
  }

  if (opts.style) {
    Object.entries(opts.style).forEach(([name, value]) => {
      if (value !== null && value !== undefined) {
        node.style.setProperty(name, String(value));
      }
    });
  }

  if (opts.on) {
    Object.entries(opts.on).forEach(([event, listener]) => {
      node.addEventListener(event, listener);
    });
  }

  (children || []).forEach((child) => {
    if (child) {
      node.appendChild(child);
    }
  });

  if (opts.parent) {
    opts.parent.appendChild(node);
  }

  return node;
}

/** Removes all children of an element. */
function empty(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
  return node;
}

/**
 * Creates a button showing one of Obsidian's built-in icons.
 *
 * @param {string} icon - Icon name, e.g. "plus".
 * @param {string} tooltip - Accessible label and tooltip.
 * @param {Function} onClick
 * @returns {HTMLElement}
 */
function iconButton(icon, tooltip, onClick) {
  const button = el("div", {
    cls: ["clickable-icon", "projects--icon-button"],
    attr: { "aria-label": tooltip, role: "button", tabindex: "0" },
    on: {
      click: onClick,
      keydown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick(event);
        }
      },
    },
  });

  obsidian.setIcon(button, icon);

  return button;
}

/** Creates an inline icon element. */
function icon(name, cls) {
  const node = el("span", { cls: ["projects--icon"].concat(cls || []) });
  obsidian.setIcon(node, name);
  return node;
}

/**
 * Creates a labelled button in the style of Obsidian's toolbar buttons.
 */
function textButton(label, onClick, options) {
  const opts = options || {};
  return el(
    "button",
    {
      cls: ["projects--button"].concat(opts.variant === "primary" ? "mod-cta" : []),
      text: label,
      on: { click: onClick },
    },
    []
  );
}

/**
 * Creates a native select element.
 *
 * @param {Array<{label: string, value: string}>} options
 * @param {string} value - Currently selected value.
 * @param {Function} onChange - Called with the new value.
 */
function select(options, value, onChange) {
  const node = el("select", {
    cls: "dropdown",
    on: {
      change: (event) => onChange(event.currentTarget.value),
    },
  });

  options.forEach((option) => {
    el("option", {
      text: option.label,
      attr: { value: option.value, selected: option.value === value },
      parent: node,
    });
  });

  node.value = value;

  return node;
}

/**
 * Renders a Markdown string into a container using Obsidian's renderer. Used
 * for fields configured as rich text, and for the internal links that the
 * "name" field is made of.
 */
function renderMarkdown(component, container, markdown, sourcePath) {
  obsidian.MarkdownRenderer.render(
    component.app,
    markdown,
    container,
    sourcePath || "",
    component
  );
}
