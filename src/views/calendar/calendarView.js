"use strict";

/*
 * The calendar view.
 *
 * Wires the calendar to the project: it keeps the date the calendar is anchored
 * to, groups the records by day, saves the settings of the view, and turns what
 * the user did into changes to the notes. Dragging a note to another day writes
 * that day to its date field, keeping the time of day it had.
 */

class CalendarView extends ProjectView {
  getViewType() {
    return "calendar";
  }

  getDisplayName() {
    return "Calendar";
  }

  getIcon() {
    return "calendar";
  }

  async onOpen(props) {
    this.props = props;
    this.config = props.config || {};
    this.anchorDate = new Date();

    const containerEl = empty(props.contentEl);
    containerEl.classList.add("projects--calendar-view");

    this.optionsEl = el("div", {
      cls: "projects--calendar-options",
      parent: containerEl,
    });

    this.contentEl = el("div", {
      cls: "projects--calendar-content",
      parent: containerEl,
    });

    this.grid = new CalendarGrid(this.contentEl, this.gridHandlers());
  }

  async onData(result) {
    this.frame = result.data;
    this.fields = this.frame.fields;

    this.render();
  }

  /** Draws the options bar and the calendar for the current anchor date. */
  render() {
    if (!this.frame) {
      return;
    }

    this.dateFields = getFieldsByType(this.fields, DataFieldType.Date);

    this.dateField =
      this.dateFields.find((field) => field.name === this.config.dateField) ||
      this.dateFields[0];

    this.interval = isCalendarInterval(this.config.interval)
      ? this.config.interval
      : "week";

    const firstDayOfWeek = getFirstDayOfWeek(
      (this.props.preferences.locale || {}).firstDayOfWeek
    );

    const dateInterval = computeDateInterval(
      this.anchorDate,
      this.interval,
      firstDayOfWeek
    );

    const dates = generateDates(dateInterval);

    this.grid.render({
      weeks: chunkDates(dates, Math.min(dates.length, 7)),
      groupedRecords: this.dateField
        ? groupRecordsByDate(this.frame.records, this.dateField.name)
        : {},
      checkField: getFieldByName(this.fields, this.config.checkField)
        ? this.config.checkField
        : null,
      readonly: this.props.readonly,
      linkBehavior: (this.props.preferences || {}).linkBehavior,
      getRecordColor: (record) => this.props.getRecordColor(record),
      context: {
        app: this.props.app,
        component: this.props.component,
        clockFormat: (this.props.preferences.locale || {}).clockFormat,
      },
    });

    this.renderOptions(generateTitle(dateInterval));
  }

  /*
   * The options bar above the calendar.
   */

  renderOptions(title) {
    const optionsEl = empty(this.optionsEl);

    const navigationEl = el("div", {
      cls: "projects--calendar-navigation",
      parent: optionsEl,
    });

    navigationEl.appendChild(
      iconButton("chevron-left", "Previous", () =>
        this.moveAnchor(subtractInterval(this.anchorDate, this.interval))
      )
    );

    navigationEl.appendChild(
      textButton("Today", () => this.moveAnchor(new Date()))
    );

    navigationEl.appendChild(
      iconButton("chevron-right", "Next", () =>
        this.moveAnchor(addInterval(this.anchorDate, this.interval))
      )
    );

    el("h2", { cls: "projects--calendar-title", text: title, parent: optionsEl });

    const rightEl = el("div", {
      cls: "projects--calendar-options--right",
      parent: optionsEl,
    });

    rightEl.appendChild(
      this.fieldSelect("Date", this.dateFields, this.config.dateField, (name) =>
        this.updateConfig("dateField", name || null)
      )
    );

    rightEl.appendChild(
      this.fieldSelect(
        "Check",
        getFieldsByType(this.fields, DataFieldType.Boolean),
        this.config.checkField,
        (name) => this.updateConfig("checkField", name || null)
      )
    );

    rightEl.appendChild(
      select(
        CALENDAR_INTERVALS.map((interval) => ({
          label: CALENDAR_INTERVAL_LABELS[interval],
          value: interval,
        })),
        this.interval,
        (interval) => this.updateConfig("interval", interval)
      )
    );
  }

  /** A labelled dropdown of field names, with an empty option. */
  fieldSelect(label, fields, value, onChange) {
    const wrapperEl = el("label", { cls: "projects--calendar-option" });

    el("span", { text: label, parent: wrapperEl });

    const options = [{ label: "None", value: "" }].concat(
      fields.map((field) => ({ label: field.name, value: field.name }))
    );

    wrapperEl.appendChild(select(options, value || "", onChange));

    return wrapperEl;
  }

  moveAnchor(date) {
    this.anchorDate = date;
    this.render();
  }

  /*
   * Saving the settings of this view.
   */

  updateConfig(key, value) {
    const config = Object.assign({}, this.config);

    if (value === null || value === undefined) {
      delete config[key];
    } else {
      config[key] = value;
    }

    this.config = config;
    this.props.saveConfig(config);

    // The settings come back through onData, but the calendar is redrawn right
    // away so that the dropdowns don't lag behind what was picked.
    this.render();
  }

  /*
   * What the calendar reports.
   */

  gridHandlers() {
    return {
      onRecordClick: (record) => {
        new EditNoteModal(this.props.app, this.fields, record, (updated) =>
          this.props.viewApi.updateRecord(updated, this.fields)
        ).open();
      },

      onRecordCheck: (record, checked) => {
        this.props.viewApi.updateRecord(
          updateRecordValues(record, { [this.config.checkField]: checked }),
          this.fields
        );
      },

      onRecordDrop: (date, record) => this.moveRecord(date, record),

      onRecordAdd: (date) => {
        if (!this.dateField) {
          new obsidian.Notice("Select a date field to create calendar events.");
          return;
        }

        if (this.props.readonly) {
          new obsidian.Notice(
            "Can't create calendar events in read-only projects."
          );
          return;
        }

        new CreateNoteModal(
          this.props.app,
          this.props.project,
          (name, templatePath) =>
            this.props.viewApi.addRecord(
              createDataRecord(name, this.props.project, {
                [this.dateField.name]: date,
              }),
              this.fields,
              templatePath
            )
        ).open();
      },
    };
  }

  /**
   * Moves a note to another day, keeping the time of day it had. The value is
   * written with a time only when the field is configured to have one.
   */
  moveRecord(date, record) {
    if (!this.dateField) {
      return;
    }

    const current = record.values[this.dateField.name];
    const time = isDate(current) ? current : new Date(0, 0, 0, 0, 0);

    const moved = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      time.getHours(),
      time.getMinutes()
    );

    const withTime = (this.dateField.typeConfig || {}).time;

    this.props.viewApi.updateRecord(
      updateRecordValues(record, {
        [this.dateField.name]: withTime
          ? formatDatetime(moved)
          : formatDate(moved),
      }),
      this.fields
    );
  }
}
