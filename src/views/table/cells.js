"use strict";

/*
 * How the value of a cell is shown, and how it is edited.
 *
 * Every field type has a renderer with two functions: `read` draws the value,
 * and `edit` returns the control used to change it. A type without an `edit`
 * function is shown but can't be changed from the grid.
 *
 * The `context` passed around holds what a cell needs besides its value: the
 * app, the Obsidian component to attach child renderers to, the path of the note
 * the value belongs to so that relative links resolve, the clock format, and an
 * `onChange` callback for the controls that are always live, like checkboxes.
 */

/** Draws the value of a cell. */
function renderCellValue(parent, column, value, context) {
  const renderer = cellRenderer(column, value);
  renderer.read(parent, column, value, context);
}

/**
 * Returns the control used to edit a cell, or null when the type has no editor.
 * `commit` is called with the new value when the control loses focus.
 */
function createCellEditor(column, value, context, commit) {
  const renderer = cellRenderer(column, value);

  if (!renderer.edit) {
    return null;
  }

  return renderer.edit(column, value, context, commit);
}

/** Picks the renderer for a column, falling back to plain text. */
function cellRenderer(column, value) {
  if (column.repeated && isOptionalList(value)) {
    return LIST_CELL;
  }

  if (column.type === DataFieldType.Boolean && isOptionalBoolean(value)) {
    return BOOLEAN_CELL;
  }

  if (column.type === DataFieldType.Number && isOptionalNumber(value)) {
    return NUMBER_CELL;
  }

  if (column.type === DataFieldType.Date && isOptionalDate(value)) {
    return DATE_CELL;
  }

  if (column.type === DataFieldType.String && isOptionalString(value)) {
    return TEXT_CELL;
  }

  return READONLY_CELL;
}

/** Shows a value the table has no editor for, e.g. a field of mixed types. */
const READONLY_CELL = {
  read(parent, _column, value) {
    if (isEmptyValue(value)) {
      return;
    }

    el("div", { cls: "projects--cell-text", text: String(value), parent });
  },
};

const TEXT_CELL = {
  read(parent, column, value, context) {
    const typeConfig = column.typeConfig || {};

    const node = el("div", {
      cls: ["projects--cell-text", typeConfig.wrapText ? "is-wrapped" : null],
      parent,
    });

    if (!value) {
      return;
    }

    if (typeConfig.richText) {
      renderMarkdown(context.component, node, String(value), context.sourcePath);
      registerLinkHandlers(node, context);
      return;
    }

    node.textContent = String(value);
  },

  edit(column, value, context, commit) {
    const typeConfig = column.typeConfig || {};
    const options = typeConfig.options || [];

    const input = el("input", {
      cls: "projects--cell-input",
      attr: { type: "text", value: value === null || value === undefined ? "" : String(value) },
    });

    input.addEventListener("blur", () => commit(input.value || null));

    if (!options.length) {
      return input;
    }

    // A datalist gives the same suggestions as the original autocomplete, while
    // still allowing values that aren't in the list. It has to sit next to the
    // input, so both are wrapped in one element.
    const listId = "projects-options-" + uuid();
    const list = el("datalist", { attr: { id: listId } });

    options.forEach((option) => {
      el("option", { attr: { value: option }, parent: list });
    });

    input.setAttribute("list", listId);

    return el("span", { cls: "projects--cell-editor" }, [input, list]);
  },
};

const NUMBER_CELL = {
  read(parent, _column, value) {
    el("div", {
      cls: ["projects--cell-text", "projects--cell-number"],
      text: isNumber(value) ? String(value) : "",
      parent,
    });
  },

  edit(_column, value, _context, commit) {
    const input = el("input", {
      cls: "projects--cell-input",
      attr: { type: "number", value: isNumber(value) ? String(value) : "" },
    });

    input.addEventListener("blur", () =>
      commit(input.value === "" ? null : Number(input.value))
    );

    return input;
  },
};

const BOOLEAN_CELL = {
  read(parent, column, value, context) {
    const input = el("input", {
      cls: "projects--cell-checkbox",
      attr: { type: "checkbox" },
      parent,
    });

    input.checked = value === true;
    input.disabled = !column.editable;

    input.addEventListener("change", () => {
      context.onChange(input.checked);
    });
  },
};

const DATE_CELL = {
  read(parent, column, value, context) {
    el("div", {
      cls: "projects--cell-text",
      text: isDate(value)
        ? formatDateForDisplay(
            value,
            !!(column.typeConfig || {}).time,
            context.clockFormat
          )
        : "",
      parent,
    });
  },

  edit(column, value, _context, commit) {
    const withTime = !!(column.typeConfig || {}).time;

    const input = el("input", {
      cls: "projects--cell-input",
      attr: {
        type: withTime ? "datetime-local" : "date",
        value: isDate(value) ? (withTime ? formatDatetime(value) : formatDate(value)) : "",
      },
    });

    input.addEventListener("blur", () =>
      commit(input.value ? parseDate(input.value) : null)
    );

    return input;
  },
};

const LIST_CELL = {
  read(parent, column, value, context) {
    const node = el("div", { cls: "projects--cell-tags", parent });

    (value || []).filter(notEmpty).forEach((entry) => {
      const tag = el("span", { cls: "projects--tag", parent: node });

      if ((column.typeConfig || {}).richText) {
        renderMarkdown(context.component, tag, String(entry), context.sourcePath);
        registerLinkHandlers(tag, context);
      } else {
        tag.textContent = String(entry);
      }
    });
  },

  edit(_column, value, _context, commit) {
    const input = el("input", {
      cls: "projects--cell-input",
      attr: {
        type: "text",
        value: isList(value) ? value.filter(notEmpty).join(", ") : "",
      },
    });

    input.addEventListener("blur", () => {
      const entries = input.value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);

      commit(entries.length ? entries : null);
    });

    return input;
  },
};

/** Opens internal links in rendered Markdown, and shows their page preview. */
function registerLinkHandlers(node, context) {
  node.addEventListener("click", (event) => {
    const target = event.target;
    const anchor = target.tagName === "A" ? target : target.closest("a");

    if (!anchor) {
      return;
    }

    event.stopPropagation();

    if (!anchor.classList.contains("internal-link")) {
      return;
    }

    event.preventDefault();

    const href = anchor.getAttribute("href");

    if (href) {
      const newLeaf = event.button === 1 || event.ctrlKey || event.metaKey;
      context.app.workspace.openLinkText(href, context.sourcePath, newLeaf);
    }
  });

  node.addEventListener("mouseover", (event) => {
    const target = event.target;
    const anchor = target.tagName === "A" ? target : target.closest("a");

    if (!anchor || !anchor.classList.contains("internal-link")) {
      return;
    }

    context.app.workspace.trigger("hover-link", {
      event,
      source: "projects",
      hoverParent: node,
      targetEl: anchor,
      linktext: anchor.getAttribute("href"),
      sourcePath: context.sourcePath,
    });
  });
}
