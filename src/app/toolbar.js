"use strict";

/*
 * The toolbar at the top of the Projects view.
 *
 * Left: the project. Middle: the views of that project, as tabs. Right: the
 * filter, sort and colour settings of the current view.
 *
 * The toolbar renders itself from scratch on every change, which keeps the code
 * simple: there is one function that turns state into DOM, and no incremental
 * updates to keep in sync.
 */

class Toolbar {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} handlers - Callbacks into the Projects view, see
   *   projectsView.js for the ones that are passed.
   */
  constructor(containerEl, handlers) {
    this.containerEl = containerEl;
    this.handlers = handlers;
    this.state = { projects: [], project: null, view: null, fields: [], errors: [] };
  }

  /** Replaces the state of the toolbar and redraws it. */
  render(state) {
    this.state = Object.assign(this.state, state);

    const containerEl = empty(this.containerEl);
    containerEl.addClass("projects--toolbar");

    this.renderProjects(el("div", { cls: "projects--toolbar-left", parent: containerEl }));
    this.renderViews(el("div", { cls: "projects--toolbar-middle", parent: containerEl }));
    this.renderViewOptions(
      el("div", { cls: "projects--toolbar-right", parent: containerEl })
    );
  }

  renderProjects(parent) {
    const { projects, project } = this.state;

    if (projects.length) {
      parent.appendChild(
        select(
          projects.map((candidate) => ({
            label: candidate.name,
            value: candidate.id,
          })),
          project ? project.id : "",
          (projectId) => this.handlers.onProjectChange(projectId)
        )
      );
    }

    parent.appendChild(
      iconButton("plus", "Add project", () => this.handlers.onProjectAdd())
    );

    if (project) {
      parent.appendChild(
        iconButton("settings", "Project settings", (event) =>
          this.showProjectMenu(event)
        )
      );
    }
  }

  showProjectMenu(event) {
    const menu = new obsidian.Menu();
    const { project } = this.state;

    menu.addItem((item) =>
      item
        .setTitle("Edit project")
        .setIcon("pencil")
        .onClick(() => this.handlers.onProjectEdit(project))
    );

    menu.addItem((item) =>
      item
        .setTitle("Duplicate project")
        .setIcon("copy")
        .onClick(() => this.handlers.onProjectDuplicate(project.id))
    );

    menu.addItem((item) =>
      item
        .setTitle("Archive project")
        .setIcon("archive")
        .onClick(() => this.handlers.onProjectArchive(project.id))
    );

    menu.addItem((item) =>
      item
        .setTitle("Delete project")
        .setIcon("trash-2")
        .onClick(() => this.handlers.onProjectDelete(project.id))
    );

    menu.showAtMouseEvent(event);
  }

  renderViews(parent) {
    const { project, view } = this.state;

    if (!project) {
      return;
    }

    project.views.forEach((candidate) => {
      const tab = el("div", {
        cls: [
          "projects--view-tab",
          candidate.id === (view && view.id) ? "is-active" : null,
        ],
        text: candidate.name,
        parent,
        on: {
          click: () => this.handlers.onViewChange(candidate.id),
          contextmenu: (event) => {
            event.preventDefault();
            this.showViewMenu(event, candidate);
          },
        },
      });

      tab.setAttribute("draggable", "true");
      this.registerViewDrag(tab, candidate);
    });

    parent.appendChild(
      iconButton("plus", "Add view", () => this.handlers.onViewAdd())
    );
  }

  /** Lets the user reorder the view tabs by dragging them. */
  registerViewDrag(tab, view) {
    tab.addEventListener("dragstart", (event) => {
      event.dataTransfer.setData("text/plain", view.id);
      this.draggedViewId = view.id;
    });

    tab.addEventListener("dragover", (event) => {
      event.preventDefault();
    });

    tab.addEventListener("drop", (event) => {
      event.preventDefault();

      const draggedId = this.draggedViewId;

      if (!draggedId || draggedId === view.id) {
        return;
      }

      const ids = this.state.project.views.map((candidate) => candidate.id);
      const from = ids.indexOf(draggedId);
      const to = ids.indexOf(view.id);

      ids.splice(from, 1);
      ids.splice(to, 0, draggedId);

      this.draggedViewId = null;
      this.handlers.onViewSort(ids);
    });
  }

  showViewMenu(event, view) {
    const menu = new obsidian.Menu();

    menu.addItem((item) =>
      item
        .setTitle("Rename view")
        .setIcon("pencil")
        .onClick(() => this.handlers.onViewRename(view))
    );

    menu.addItem((item) =>
      item
        .setTitle("Duplicate view")
        .setIcon("copy")
        .onClick(() => this.handlers.onViewDuplicate(view.id))
    );

    menu.addItem((item) =>
      item
        .setTitle("Delete view")
        .setIcon("trash-2")
        .onClick(() => this.handlers.onViewDelete(view))
    );

    menu.showAtMouseEvent(event);
  }

  renderViewOptions(parent) {
    const { view, errors } = this.state;

    if (errors.length) {
      el("span", {
        cls: ["projects--flair", "projects--flair-error"],
        text: `${errors.length} ${errors.length === 1 ? "error" : "errors"}`,
        parent,
        on: { click: () => this.handlers.onShowErrors(errors) },
      });
    }

    if (!view) {
      return;
    }

    const filterCount = countEnabled(view.filter && view.filter.conditions);
    const sortCount = countEnabled(view.sort && view.sort.criteria);
    const colorCount = countEnabled(
      (view.colors && view.colors.conditions || []).map((rule) => rule.condition)
    );

    parent.appendChild(
      this.optionButton("filter", "Filter", filterCount, () =>
        this.handlers.onEditFilter()
      )
    );
    parent.appendChild(
      this.optionButton("arrow-up-down", "Sort", sortCount, () =>
        this.handlers.onEditSort()
      )
    );
    parent.appendChild(
      this.optionButton("palette", "Colors", colorCount, () =>
        this.handlers.onEditColors()
      )
    );
  }

  /** An icon button that shows how many settings of its kind are active. */
  optionButton(iconName, tooltip, count, onClick) {
    const button = iconButton(iconName, tooltip, onClick);

    if (count > 0) {
      button.addClass("is-active");
      el("span", { cls: "projects--option-count", text: count, parent: button });
    }

    return button;
  }
}

function countEnabled(entries) {
  return (entries || []).filter(
    (entry) => entry && (entry.enabled === undefined || entry.enabled)
  ).length;
}

/*
 * The dialogs behind the filter, sort and colour buttons. The original plugin
 * showed these as popovers; here they are dialogs, which behave the same but
 * need far less layout code.
 */

/** Edits the filter of a view. */
class FilterModal extends obsidian.Modal {
  constructor(app, fields, filter, onSave) {
    super(app);
    this.fields = fields;
    this.filter = {
      conjunction: (filter && filter.conjunction) || "and",
      conditions: ((filter && filter.conditions) || []).map((condition) =>
        Object.assign({}, condition)
      ),
    };
    this.onSave = onSave;
  }

  onOpen() {
    this.titleEl.setText("Filter");
    this.renderForm();
  }

  renderForm() {
    const contentEl = empty(this.contentEl);

    new obsidian.Setting(contentEl)
      .setName("Match")
      .addDropdown((dropdown) =>
        dropdown
          .addOptions({ and: "All conditions", or: "Any condition" })
          .setValue(this.filter.conjunction)
          .onChange((value) => {
            this.filter.conjunction = value;
          })
      );

    this.filter.conditions.forEach((condition, index) =>
      this.renderCondition(contentEl, condition, index)
    );

    new obsidian.Setting(contentEl)
      .addButton((button) =>
        button.setButtonText("Add condition").onClick(() => {
          this.filter.conditions.push({
            field: this.fields.length ? this.fields[0].name : "",
            operator: "is-not-empty",
            enabled: true,
          });
          this.renderForm();
        })
      )
      .addButton((button) =>
        button
          .setButtonText("Save")
          .setCta()
          .onClick(() => {
            this.close();
            this.onSave(this.filter);
          })
      );
  }

  renderCondition(contentEl, condition, index) {
    const setting = new obsidian.Setting(contentEl);

    setting.addToggle((toggle) =>
      toggle.setValue(condition.enabled !== false).onChange((value) => {
        condition.enabled = value;
      })
    );

    setting.addDropdown((dropdown) => {
      const options = {};
      this.fields.forEach((field) => {
        options[field.name] = field.name;
      });

      dropdown
        .addOptions(options)
        .setValue(condition.field)
        .onChange((value) => {
          condition.field = value;
          condition.operator = "is-not-empty";
          this.renderForm();
        });
    });

    const field = this.fields.find(
      (candidate) => candidate.name === condition.field
    );

    setting.addDropdown((dropdown) => {
      const options = {};

      operatorsForFilterField(field).forEach((operator) => {
        options[operator] = FILTER_OPERATOR_LABELS[operator] || operator;
      });

      dropdown
        .addOptions(options)
        .setValue(condition.operator)
        .onChange((value) => {
          condition.operator = value;
          this.renderForm();
        });
    });

    if (!isUnaryOperator(condition.operator)) {
      setting.addText((text) =>
        text.setValue(condition.value || "").onChange((value) => {
          condition.value = value;
        })
      );
    }

    setting.addExtraButton((button) =>
      button
        .setIcon("trash-2")
        .setTooltip("Remove condition")
        .onClick(() => {
          this.filter.conditions.splice(index, 1);
          this.renderForm();
        })
    );
  }
}

/** Edits the sorting of a view. */
class SortModal extends obsidian.Modal {
  constructor(app, fields, sort, onSave) {
    super(app);
    this.fields = fields;
    this.sort = {
      criteria: ((sort && sort.criteria) || []).map((criteria) =>
        Object.assign({}, criteria)
      ),
    };
    this.onSave = onSave;
  }

  onOpen() {
    this.titleEl.setText("Sort");
    this.renderForm();
  }

  renderForm() {
    const contentEl = empty(this.contentEl);

    this.sort.criteria.forEach((criteria, index) => {
      const setting = new obsidian.Setting(contentEl);

      setting.addToggle((toggle) =>
        toggle.setValue(criteria.enabled !== false).onChange((value) => {
          criteria.enabled = value;
        })
      );

      setting.addDropdown((dropdown) => {
        const options = {};
        this.fields.forEach((field) => {
          options[field.name] = field.name;
        });

        dropdown
          .addOptions(options)
          .setValue(criteria.field)
          .onChange((value) => {
            criteria.field = value;
          });
      });

      setting.addDropdown((dropdown) =>
        dropdown
          .addOptions({ asc: "Ascending", desc: "Descending" })
          .setValue(criteria.order)
          .onChange((value) => {
            criteria.order = value;
          })
      );

      setting.addExtraButton((button) =>
        button
          .setIcon("arrow-up")
          .setTooltip("Move up")
          .onClick(() => {
            if (index > 0) {
              const [moved] = this.sort.criteria.splice(index, 1);
              this.sort.criteria.splice(index - 1, 0, moved);
              this.renderForm();
            }
          })
      );

      setting.addExtraButton((button) =>
        button
          .setIcon("trash-2")
          .setTooltip("Remove")
          .onClick(() => {
            this.sort.criteria.splice(index, 1);
            this.renderForm();
          })
      );
    });

    new obsidian.Setting(contentEl)
      .addButton((button) =>
        button.setButtonText("Add criteria").onClick(() => {
          this.sort.criteria.push({
            field: this.fields.length ? this.fields[0].name : "",
            order: "asc",
            enabled: true,
          });
          this.renderForm();
        })
      )
      .addButton((button) =>
        button
          .setButtonText("Save")
          .setCta()
          .onClick(() => {
            this.close();
            this.onSave(this.sort);
          })
      );
  }
}

/** Edits the colour rules of a view. */
class ColorsModal extends obsidian.Modal {
  constructor(app, fields, colors, onSave) {
    super(app);
    this.fields = fields;
    this.colors = {
      conditions: ((colors && colors.conditions) || []).map((rule) => ({
        color: rule.color,
        condition: Object.assign({}, rule.condition),
      })),
    };
    this.onSave = onSave;
  }

  onOpen() {
    this.titleEl.setText("Colors");
    this.renderForm();
  }

  renderForm() {
    const contentEl = empty(this.contentEl);

    this.colors.conditions.forEach((rule, index) => {
      const setting = new obsidian.Setting(contentEl);

      setting.addToggle((toggle) =>
        toggle.setValue(rule.condition.enabled !== false).onChange((value) => {
          rule.condition.enabled = value;
        })
      );

      setting.addColorPicker((picker) =>
        picker.setValue(rule.color || "#a882ff").onChange((value) => {
          rule.color = value;
        })
      );

      setting.addDropdown((dropdown) => {
        const options = {};
        this.fields.forEach((field) => {
          options[field.name] = field.name;
        });

        dropdown
          .addOptions(options)
          .setValue(rule.condition.field)
          .onChange((value) => {
            rule.condition.field = value;
            rule.condition.operator = "is-not-empty";
            this.renderForm();
          });
      });

      const field = this.fields.find(
        (candidate) => candidate.name === rule.condition.field
      );

      setting.addDropdown((dropdown) => {
        const options = {};

        operatorsForFilterField(field).forEach((operator) => {
          options[operator] = FILTER_OPERATOR_LABELS[operator] || operator;
        });

        dropdown
          .addOptions(options)
          .setValue(rule.condition.operator)
          .onChange((value) => {
            rule.condition.operator = value;
            this.renderForm();
          });
      });

      if (!isUnaryOperator(rule.condition.operator)) {
        setting.addText((text) =>
          text.setValue(rule.condition.value || "").onChange((value) => {
            rule.condition.value = value;
          })
        );
      }

      setting.addExtraButton((button) =>
        button
          .setIcon("trash-2")
          .setTooltip("Remove")
          .onClick(() => {
            this.colors.conditions.splice(index, 1);
            this.renderForm();
          })
      );
    });

    new obsidian.Setting(contentEl)
      .addButton((button) =>
        button.setButtonText("Add color").onClick(() => {
          this.colors.conditions.push({
            color: "#a882ff",
            condition: {
              field: this.fields.length ? this.fields[0].name : "",
              operator: "is-not-empty",
              enabled: true,
            },
          });
          this.renderForm();
        })
      )
      .addButton((button) =>
        button
          .setButtonText("Save")
          .setCta()
          .onClick(() => {
            this.close();
            this.onSave(this.colors);
          })
      );
  }
}

/** The operators offered for a field, taking repeated fields into account. */
function operatorsForFilterField(field) {
  if (!field) {
    return FILTER_OPERATORS.base;
  }

  return operatorsForType(field.repeated ? DataFieldType.List : field.type);
}
