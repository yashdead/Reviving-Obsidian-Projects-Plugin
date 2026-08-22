"use strict";

/*
 * The calendar itself: a header naming the weekdays, and below it one row per
 * week of days holding the notes of that day.
 *
 * A note is moved to another day by dragging it there, using the drag and drop
 * events of the browser rather than the drag and drop library the original
 * used. As on the board, the grid only draws what it is given and reports what
 * the user did.
 */

class CalendarGrid {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} handlers - Everything the calendar reports:
   *   onRecordClick(record)
   *   onRecordCheck(record, checked)
   *   onRecordDrop(date, record)
   *   onRecordAdd(date)
   */
  constructor(containerEl, handlers) {
    this.containerEl = containerEl;
    this.handlers = handlers;

    this.dragRecord = null;

    this.rootEl = el("div", { cls: "projects--calendar", parent: containerEl });
  }

  /**
   * Draws the calendar.
   *
   * @param {object} props
   *   weeks: rows of days, each day a Date,
   *   groupedRecords: the records of each day, keyed by `2024-03-17`,
   *   checkField: name of the boolean field shown as a checkbox, or null,
   *   readonly, linkBehavior, context,
   *   getRecordColor(record)
   */
  render(props) {
    this.props = props;

    const rootEl = empty(this.rootEl);
    const weeks = props.weeks;
    const columns = weeks.length ? weeks[0].length : 0;

    rootEl.appendChild(this.renderWeekHeader(weeks.length ? weeks[0] : []));

    weeks.forEach((week) => {
      const weekEl = el("div", {
        cls: "projects--calendar--week",
        style: { height: `${100 / weeks.length}%` },
        parent: rootEl,
      });

      week.forEach((date) => {
        weekEl.appendChild(this.renderDay(date, 100 / columns));
      });
    });
  }

  renderWeekHeader(week) {
    const headerEl = el("div", { cls: "projects--calendar--week-header" });

    week.forEach((date) => {
      el("div", {
        cls: [
          "projects--calendar--weekday",
          isWeekend(date) ? "weekend" : null,
        ],
        text: weekdayName(date),
        style: { width: `${100 / week.length}%` },
        parent: headerEl,
      });
    });

    return headerEl;
  }

  /*
   * Days.
   */

  renderDay(date, width) {
    const dayEl = el("div", {
      cls: ["projects--calendar--day", isWeekend(date) ? "weekend" : null],
      style: { width: `${width}%` },
      on: {
        dblclick: () => this.handlers.onRecordAdd(date),
        contextmenu: (event) => this.showDayMenu(event, date),
      },
    });

    el("span", {
      cls: [
        "projects--calendar--date",
        isSameDay(date, new Date()) ? "today" : null,
      ],
      text: String(date.getDate()),
      parent: dayEl,
    });

    const eventsEl = el("div", {
      cls: "projects--calendar--events",
      parent: dayEl,
    });

    (this.props.groupedRecords[formatDate(date)] || []).forEach((record) => {
      eventsEl.appendChild(this.renderEvent(record));
    });

    this.registerDayDrop(dayEl, date);

    return dayEl;
  }

  showDayMenu(event, date) {
    if (this.props.readonly) {
      return;
    }

    new obsidian.Menu()
      .addItem((item) =>
        item
          .setTitle("New note")
          .setIcon("file-plus")
          .onClick(() => this.handlers.onRecordAdd(date))
      )
      .showAtMouseEvent(event);
  }

  /** Dropping a note on a day moves it to that day. */
  registerDayDrop(dayEl, date) {
    dayEl.addEventListener("dragover", (event) => {
      if (!this.dragRecord) {
        return;
      }

      event.preventDefault();
      dayEl.classList.add("is-drop-target");
    });

    dayEl.addEventListener("dragleave", () => {
      dayEl.classList.remove("is-drop-target");
    });

    dayEl.addEventListener("drop", (event) => {
      if (!this.dragRecord) {
        return;
      }

      event.preventDefault();
      dayEl.classList.remove("is-drop-target");

      const record = this.dragRecord;
      this.dragRecord = null;

      this.handlers.onRecordDrop(date, record);
    });
  }

  /*
   * The notes of a day.
   */

  renderEvent(record) {
    const eventEl = el("div", {
      cls: "projects--calendar--event",
      attr: { draggable: !this.props.readonly },
    });

    const color = this.props.getRecordColor(record);

    if (color) {
      el("span", {
        cls: "projects--calendar--event-color",
        style: { "background-color": color },
        parent: eventEl,
      });
    }

    this.renderCheckbox(eventEl, record);

    const titleEl = el("span", {
      cls: "projects--calendar--event-title",
      parent: eventEl,
    });

    renderCardTitle(titleEl, record, {
      app: this.props.context.app,
      linkBehavior: this.props.linkBehavior,
      onEdit: (entry) => this.handlers.onRecordClick(entry),
    });

    eventEl.addEventListener("dragstart", (event) => {
      this.dragRecord = record;
      event.dataTransfer.effectAllowed = "move";
      // Firefox needs the drag to carry something to start at all.
      event.dataTransfer.setData("text/plain", record.id);
    });

    eventEl.addEventListener("dragend", () => {
      this.dragRecord = null;
    });

    return eventEl;
  }

  /**
   * The checkbox of a note. A note that doesn't have the configured field yet
   * only shows one while the pointer is over it, the way the original did.
   */
  renderCheckbox(eventEl, record) {
    const field = this.props.checkField;

    if (!field) {
      return;
    }

    const value = record.values[field];

    if (!isBoolean(value) && !isEmptyValue(value)) {
      return;
    }

    const checkbox = el("input", {
      cls: [
        "projects--calendar--event-checkbox",
        isEmptyValue(value) ? "projects--on-hover" : null,
      ],
      attr: { type: "checkbox", checked: value === true },
      on: {
        click: (event) => event.stopPropagation(),
        change: (event) =>
          this.handlers.onRecordCheck(record, event.currentTarget.checked),
      },
      parent: eventEl,
    });

    checkbox.checked = value === true;
  }
}
