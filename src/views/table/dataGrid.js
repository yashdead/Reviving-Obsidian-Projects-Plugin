"use strict";

/*
 * The grid.
 *
 * Draws a header row, one row per record and a footer with the button that adds
 * a record. The grid knows nothing about projects or notes: it is given columns,
 * rows and a set of callbacks, and reports back what the user did.
 *
 * Layout is done with flexbox rather than a table element, because the original
 * plugin did the same and its styling relies on it: every row is a flex row of
 * fixed width cells, the first column and the pinned columns are sticky.
 *
 * Rendering is done in one pass. Editing a cell replaces the contents of that
 * one cell, and everything else is redrawn from the state given to render().
 */

class DataGrid {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} handlers - See tableView.js for the callbacks passed.
   */
  constructor(containerEl, handlers) {
    this.containerEl = containerEl;
    this.handlers = handlers;

    this.columns = [];
    this.rows = [];
    this.readonly = false;

    // The cell that has focus, as [column index, row index]. Both are indexes
    // into the visible columns and the rows, or -1 for no selection.
    this.activeCell = [-1, -1];

    // Cell elements by row and column index, used for keyboard navigation.
    this.cellEls = [];
  }

  /**
   * Replaces the contents of the grid.
   *
   * @param {object} state - columns, rows, readonly, context, colorModel.
   */
  render(state) {
    Object.assign(this, state);

    this.visibleColumns = this.columns.filter((column) => !column.hide);
    this.cellEls = [];

    const containerEl = empty(this.containerEl);
    containerEl.classList.add("projects--grid");
    containerEl.setAttribute("role", "grid");
    containerEl.setAttribute("aria-colcount", this.visibleColumns.length + 1);
    containerEl.setAttribute("aria-rowcount", this.rows.length + 2);

    this.renderHeader(containerEl);
    this.rows.forEach((row, index) => this.renderRow(containerEl, row, index));
    this.renderFooter(containerEl);
  }

  renderHeader(containerEl) {
    const rowEl = el("div", {
      cls: ["projects--grid-row", "projects--grid-header"],
      attr: { role: "row", "aria-rowindex": 1 },
      parent: containerEl,
    });

    // The empty cell above the row numbers.
    el("div", {
      cls: ["projects--grid-cell", "projects--grid-corner"],
      attr: { role: "columnheader" },
      parent: rowEl,
    });

    this.visibleColumns.forEach((column, index) =>
      this.renderColumnHeader(rowEl, column, index)
    );
  }

  renderColumnHeader(rowEl, column, index) {
    const headerEl = el("div", {
      cls: [
        "projects--grid-cell",
        "projects--grid-column-header",
        column.pinned ? "is-pinned" : null,
      ],
      attr: {
        role: "columnheader",
        "aria-colindex": index + 2,
        draggable: "true",
      },
      style: { width: column.width + "px" },
      parent: rowEl,
    });

    headerEl.appendChild(icon(fieldIcon(column)));
    headerEl.setAttribute("aria-label", fieldDisplayText(column));

    el("span", {
      cls: "projects--grid-column-name",
      text: column.field,
      parent: headerEl,
    });

    headerEl.appendChild(
      iconButton("vertical-three-dots", "Column options", (event) =>
        this.createColumnMenu(column).showAtMouseEvent(event)
      )
    );

    this.registerColumnDrag(headerEl, column);
    this.registerResizer(headerEl, column);
  }

  /** Lets the user reorder columns by dragging their headers. */
  registerColumnDrag(headerEl, column) {
    headerEl.addEventListener("dragstart", (event) => {
      this.draggedColumn = column.field;
      event.dataTransfer.setData("text/plain", column.field);
    });

    headerEl.addEventListener("dragover", (event) => {
      event.preventDefault();
      headerEl.classList.add("is-drop-target");
    });

    headerEl.addEventListener("dragleave", () => {
      headerEl.classList.remove("is-drop-target");
    });

    headerEl.addEventListener("drop", (event) => {
      event.preventDefault();
      headerEl.classList.remove("is-drop-target");

      const dragged = this.draggedColumn;
      this.draggedColumn = null;

      if (!dragged || dragged === column.field) {
        return;
      }

      const fields = this.columns.map((candidate) => candidate.field);
      const from = fields.indexOf(dragged);
      const to = fields.indexOf(column.field);

      fields.splice(from, 1);
      fields.splice(to, 0, dragged);

      this.handlers.onColumnSort(fields);
    });
  }

  /** Adds the handle on the right edge of a header that resizes the column. */
  registerResizer(headerEl, column) {
    const handle = el("span", {
      cls: "projects--grid-resizer",
      parent: headerEl,
    });

    handle.addEventListener("mousedown", (event) => {
      // Without this the resize would also start a column drag.
      event.stopPropagation();
      event.preventDefault();

      const startX = event.pageX;
      const startWidth = column.width;

      const resize = (moveEvent) => {
        const width = Math.max(
          MINIMUM_COLUMN_WIDTH,
          startWidth + moveEvent.pageX - startX
        );

        headerEl.style.width = width + "px";
        this.setColumnWidth(column.field, width);
      };

      const stopResize = (upEvent) => {
        window.removeEventListener("mousemove", resize);
        window.removeEventListener("mouseup", stopResize);

        const width = Math.max(
          MINIMUM_COLUMN_WIDTH,
          startWidth + upEvent.pageX - startX
        );

        this.handlers.onColumnResize(column.field, width);
      };

      window.addEventListener("mousemove", resize);
      window.addEventListener("mouseup", stopResize);
    });
  }

  /** Resizes the cells of a column while its handle is being dragged. */
  setColumnWidth(field, width) {
    const index = this.visibleColumns.findIndex(
      (column) => column.field === field
    );

    if (index < 0) {
      return;
    }

    this.visibleColumns[index].width = width;

    this.cellEls.forEach((row) => {
      if (row[index]) {
        row[index].style.width = width + "px";
      }
    });
  }

  renderRow(containerEl, { rowId, row }, rowIndex) {
    const rowEl = el("div", {
      cls: "projects--grid-row",
      attr: { role: "row", "aria-rowindex": rowIndex + 2 },
      parent: containerEl,
    });

    this.renderRowHeader(rowEl, rowId, row, rowIndex);

    const cells = [];

    this.visibleColumns.forEach((column, columnIndex) => {
      cells.push(
        this.renderCell(rowEl, rowId, row, column, rowIndex, columnIndex)
      );
    });

    this.cellEls.push(cells);
  }

  /** The first cell of a row: its number, a drag handle and its colour. */
  renderRowHeader(rowEl, rowId, row, rowIndex) {
    const headerEl = el("div", {
      cls: ["projects--grid-cell", "projects--grid-row-header"],
      attr: { role: "rowheader" },
      parent: rowEl,
    });

    el("span", {
      cls: "projects--row-drag-handle",
      attr: { "aria-label": "Drag to reorder" },
      parent: headerEl,
    });

    el("span", {
      cls: "projects--grid-row-number",
      text: rowIndex + 1,
      parent: headerEl,
    });

    const color = this.colorModel ? this.colorModel(rowId) : null;

    el("span", {
      cls: "projects--grid-row-color",
      style: { "background-color": color || "transparent" },
      parent: headerEl,
    });

    headerEl.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.createRowMenu(rowId, row).showAtMouseEvent(event);
    });

    this.registerRowDrag(headerEl, rowId);
  }

  /**
   * Lets the user reorder rows by dragging the handle in the row header. The
   * rows follow the pointer as it moves, and the new order is reported when the
   * pointer is released.
   */
  registerRowDrag(headerEl, rowId) {
    const handle = headerEl.querySelector(".projects--row-drag-handle");

    handle.addEventListener("pointerdown", (event) => {
      event.preventDefault();

      const containerEl = this.containerEl;
      containerEl.classList.add("projects--is-dragging-row");

      const onPointerMove = (moveEvent) => {
        const target = document.elementFromPoint(
          moveEvent.clientX,
          moveEvent.clientY
        );

        const hoveredEl = target ? target.closest('[role="row"]') : null;

        if (!hoveredEl || !containerEl.contains(hoveredEl)) {
          return;
        }

        const hoveredIndex =
          parseInt(hoveredEl.getAttribute("aria-rowindex"), 10) - 2;

        const draggedIndex = this.rows.findIndex(
          (candidate) => candidate.rowId === rowId
        );

        if (
          draggedIndex < 0 ||
          hoveredIndex < 0 ||
          hoveredIndex >= this.rows.length ||
          hoveredIndex === draggedIndex
        ) {
          return;
        }

        const rows = this.rows.slice();
        const [moved] = rows.splice(draggedIndex, 1);
        rows.splice(hoveredIndex, 0, moved);

        this.render({ rows });
        containerEl.classList.add("projects--is-dragging-row");
      };

      const onPointerUp = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);

        containerEl.classList.remove("projects--is-dragging-row");

        this.handlers.onRowOrder(this.rows.map((row) => row.rowId));
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    });
  }

  renderCell(rowEl, rowId, row, column, rowIndex, columnIndex) {
    const value = row[column.field];

    const cellEl = el("div", {
      cls: [
        "projects--grid-cell",
        "projects--grid-value-cell",
        column.pinned ? "is-pinned" : null,
      ],
      attr: {
        role: "gridcell",
        "aria-colindex": columnIndex + 2,
        tabindex: "0",
      },
      style: { width: column.width + "px" },
      parent: rowEl,
    });

    const context = this.cellContext(rowId, row, column);

    renderCellValue(cellEl, column, value, context);

    cellEl.addEventListener("click", () =>
      this.setActiveCell(columnIndex, rowIndex)
    );

    cellEl.addEventListener("dblclick", () => {
      if (column.editable && !this.readonly) {
        this.editCell(cellEl, rowId, row, column, value);
      }
    });

    cellEl.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.createCellMenu(rowId, row, column).showAtMouseEvent(event);
    });

    cellEl.addEventListener("keydown", (event) =>
      this.handleCellKeyDown(event, cellEl, rowId, row, column, value, rowIndex, columnIndex)
    );

    return cellEl;
  }

  /** What a cell renderer needs besides the value itself. */
  cellContext(rowId, row, column) {
    return Object.assign({}, this.context, {
      sourcePath: row["path"] || "",
      onChange: (value) => this.changeValue(rowId, row, column, value),
    });
  }

  handleCellKeyDown(
    event,
    cellEl,
    rowId,
    row,
    column,
    value,
    rowIndex,
    columnIndex
  ) {
    switch (event.key) {
      case "Enter":
        if (column.editable && !this.readonly) {
          event.preventDefault();
          this.editCell(cellEl, rowId, row, column, value);
        }
        break;
      case "ArrowLeft":
        event.preventDefault();
        this.setActiveCell(columnIndex - 1, rowIndex);
        break;
      case "ArrowRight":
        event.preventDefault();
        this.setActiveCell(columnIndex + 1, rowIndex);
        break;
      case "ArrowUp":
        event.preventDefault();
        this.setActiveCell(columnIndex, rowIndex - 1);
        break;
      case "ArrowDown":
        event.preventDefault();
        this.setActiveCell(columnIndex, rowIndex + 1);
        break;
      case "Tab":
        event.preventDefault();
        this.moveToNextCell(columnIndex, rowIndex, event.shiftKey ? -1 : 1);
        break;
      default:
        break;
    }
  }

  /** Moves the selection, staying inside the grid. */
  setActiveCell(columnIndex, rowIndex) {
    const column = clamp(columnIndex, 0, this.visibleColumns.length - 1);
    const row = clamp(rowIndex, 0, this.rows.length - 1);

    const previous = this.cellAt(this.activeCell[0], this.activeCell[1]);

    if (previous) {
      previous.classList.remove("is-selected");
    }

    this.activeCell = [column, row];

    const cellEl = this.cellAt(column, row);

    if (cellEl) {
      cellEl.classList.add("is-selected");
      cellEl.focus();
      cellEl.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  /** Tab moves to the next cell, wrapping to the next or previous row. */
  moveToNextCell(columnIndex, rowIndex, direction) {
    const next = columnIndex + direction;

    if (next < 0) {
      this.setActiveCell(this.visibleColumns.length - 1, rowIndex - 1);
      return;
    }

    if (next >= this.visibleColumns.length) {
      this.setActiveCell(0, rowIndex + 1);
      return;
    }

    this.setActiveCell(next, rowIndex);
  }

  cellAt(columnIndex, rowIndex) {
    const row = this.cellEls[rowIndex];
    return row ? row[columnIndex] : null;
  }

  /**
   * Replaces the contents of a cell with its editor. The editor reports the new
   * value when it loses focus; Escape restores the value as it was.
   */
  editCell(cellEl, rowId, row, column, value) {
    let committed = false;

    const commit = (next) => {
      if (committed) {
        return;
      }

      committed = true;
      cellEl.classList.remove("is-editing");

      if (next === value) {
        empty(cellEl);
        renderCellValue(cellEl, column, value, this.cellContext(rowId, row, column));
        return;
      }

      this.changeValue(rowId, row, column, next);
    };

    const editorEl = createCellEditor(
      column,
      value,
      this.cellContext(rowId, row, column),
      commit
    );

    if (!editorEl) {
      return;
    }

    empty(cellEl);
    cellEl.classList.add("is-editing");
    cellEl.appendChild(editorEl);

    const inputEl = editorEl.querySelector("input") || editorEl;

    inputEl.focus();

    if (inputEl.select) {
      inputEl.select();
    }

    inputEl.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        committed = true;
        cellEl.classList.remove("is-editing");
        empty(cellEl);
        renderCellValue(cellEl, column, value, this.cellContext(rowId, row, column));
        cellEl.focus();
        return;
      }

      if (event.key === "Enter") {
        event.stopPropagation();
        inputEl.blur();
        cellEl.focus();
      }
    });
  }

  changeValue(rowId, row, column, value) {
    const values = Object.assign({}, row);
    values[column.field] = value;

    this.handlers.onRowChange(rowId, values);
  }

  renderFooter(containerEl) {
    const rowEl = el("div", {
      cls: ["projects--grid-row", "projects--grid-footer"],
      attr: { role: "row", "aria-rowindex": this.rows.length + 2 },
      parent: containerEl,
    });

    if (this.readonly) {
      return;
    }

    const buttonEl = el("div", {
      cls: "projects--grid-footer-button",
      parent: rowEl,
      on: { click: () => this.handlers.onRowAdd() },
    });

    buttonEl.appendChild(icon("plus"));
    el("span", { text: "New", parent: buttonEl });
  }

  createColumnMenu(column) {
    const menu = new obsidian.Menu();
    const editable = !!column.editable && !this.readonly;

    menu.addItem((item) =>
      item
        .setTitle("Configure field")
        .setIcon("settings")
        .onClick(() => this.handlers.onColumnConfigure(column, editable))
    );

    if (!this.readonly) {
      menu.addItem((item) =>
        item
          .setTitle("Insert left")
          .setIcon("arrow-left")
          .onClick(() => this.handlers.onColumnInsert(column.field, 0))
      );

      menu.addItem((item) =>
        item
          .setTitle("Insert right")
          .setIcon("arrow-right")
          .onClick(() => this.handlers.onColumnInsert(column.field, 1))
      );
    }

    menu.addSeparator();

    menu.addItem((item) =>
      item
        .setTitle(column.pinned ? "Unpin field" : "Pin field")
        .setIcon(column.pinned ? "pin-off" : "pin")
        .onClick(() => this.handlers.onColumnPin(column))
    );

    menu.addItem((item) =>
      item
        .setTitle("Hide field")
        .setIcon("eye-off")
        .onClick(() => this.handlers.onColumnHide(column))
    );

    if (editable) {
      menu.addItem((item) =>
        item
          .setTitle("Delete field")
          .setIcon("trash")
          .setWarning(true)
          .onClick(() => this.handlers.onColumnDelete(column.field))
      );
    }

    return menu;
  }

  createRowMenu(rowId, row) {
    const menu = new obsidian.Menu();

    menu.addItem((item) =>
      item
        .setTitle("Edit note")
        .setIcon("edit")
        .onClick(() => this.handlers.onRowEdit(rowId, row))
    );

    if (!this.readonly) {
      menu.addSeparator();

      menu.addItem((item) =>
        item
          .setTitle("Delete note")
          .setIcon("trash")
          .setWarning(true)
          .onClick(() => this.handlers.onRowDelete(rowId))
      );
    }

    return menu;
  }

  createCellMenu(rowId, row, column) {
    const menu = new obsidian.Menu();

    if (column.editable && !this.readonly) {
      menu.addItem((item) =>
        item
          .setTitle("Clear value")
          .setIcon("x")
          .onClick(() => this.changeValue(rowId, row, column, null))
      );
    }

    return menu;
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
