"use strict";

/*
 * The dialogs of the plugin.
 *
 * All of them are built on Obsidian's Modal and Setting classes, so they look
 * like the rest of the application.
 */

/** Asks for a single line of text. */
class InputModal extends obsidian.Modal {
  /**
   * @param {import("obsidian").App} app
   * @param {object} options - title, label, value, cta, onSubmit.
   */
  constructor(app, options) {
    super(app);
    this.options = options;
    this.value = options.value || "";
  }

  onOpen() {
    this.titleEl.setText(this.options.title);

    new obsidian.Setting(this.contentEl)
      .setName(this.options.label || "Name")
      .addText((text) =>
        text
          .setValue(this.value)
          .onChange((value) => {
            this.value = value;
          })
          .inputEl.addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
              this.submit();
            }
          })
      );

    new obsidian.Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText(this.options.cta || "Save")
        .setCta()
        .onClick(() => this.submit())
    );
  }

  submit() {
    if (!this.value.trim()) {
      return;
    }

    this.close();
    this.options.onSubmit(this.value.trim());
  }
}

/** Asks the user to confirm a destructive action. */
class ConfirmModal extends obsidian.Modal {
  constructor(app, options) {
    super(app);
    this.options = options;
  }

  onOpen() {
    this.titleEl.setText(this.options.title);

    el("p", { text: this.options.message, parent: this.contentEl });

    new obsidian.Setting(this.contentEl)
      .addButton((button) =>
        button.setButtonText("Cancel").onClick(() => this.close())
      )
      .addButton((button) =>
        button
          .setButtonText(this.options.cta || "Confirm")
          .setWarning()
          .onClick(() => {
            this.close();
            this.options.onConfirm();
          })
      );
  }
}

/** Creates or edits a project: its name, and where its notes come from. */
class ProjectModal extends obsidian.Modal {
  /**
   * @param {object} options - title, cta, project, onSave.
   */
  constructor(app, options) {
    super(app);
    this.options = options;
    this.project = Object.assign({}, options.project);
  }

  onOpen() {
    this.titleEl.setText(this.options.title);
    this.renderForm();
  }

  renderForm() {
    const contentEl = empty(this.contentEl);

    new obsidian.Setting(contentEl).setName("Name").addText((text) =>
      text.setValue(this.project.name).onChange((value) => {
        this.project.name = value;
      })
    );

    new obsidian.Setting(contentEl)
      .setName("Default project")
      .setDesc("Open this project when the plugin starts.")
      .addToggle((toggle) =>
        toggle.setValue(!!this.project.isDefault).onChange((value) => {
          this.project.isDefault = value;
        })
      );

    new obsidian.Setting(contentEl)
      .setName("Notes from")
      .addDropdown((dropdown) =>
        dropdown
          .addOptions({ folder: "Folder", tag: "Tag" })
          .setValue(this.project.dataSource.kind === "tag" ? "tag" : "folder")
          .onChange((kind) => {
            this.project.dataSource =
              kind === "tag"
                ? { kind: "tag", config: { tag: "", hierarchy: false } }
                : { kind: "folder", config: { path: "", recursive: false } };
            this.renderForm();
          })
      );

    if (this.project.dataSource.kind === "tag") {
      this.renderTagSource(contentEl);
    } else {
      this.renderFolderSource(contentEl);
    }

    new obsidian.Setting(contentEl)
      .setName("Default note name")
      .setDesc("Template for the name of new notes, e.g. {{date}}.")
      .addText((text) =>
        text.setValue(this.project.defaultName || "").onChange((value) => {
          this.project.defaultName = value;
        })
      );

    new obsidian.Setting(contentEl)
      .setName("Templates")
      .setDesc("Comma separated paths to the note templates of this project.")
      .addText((text) =>
        text
          .setValue((this.project.templates || []).join(", "))
          .onChange((value) => {
            this.project.templates = value
              .split(",")
              .map((path) => path.trim())
              .filter(Boolean);
          })
      );

    new obsidian.Setting(contentEl).addButton((button) =>
      button
        .setButtonText(this.options.cta)
        .setCta()
        .onClick(() => {
          this.close();
          this.options.onSave(this.project);
        })
    );
  }

  renderFolderSource(contentEl) {
    const folders = this.app.vault
      .getAllLoadedFiles()
      .filter((file) => file instanceof obsidian.TFolder)
      .map((folder) => folder.path);

    new obsidian.Setting(contentEl).setName("Folder").addDropdown((dropdown) => {
      const options = {};
      folders.forEach((path) => {
        options[path] = path === "/" ? "Vault root" : path;
      });

      dropdown
        .addOptions(options)
        .setValue(this.project.dataSource.config.path || "/")
        .onChange((path) => {
          this.project.dataSource = {
            kind: "folder",
            config: Object.assign({}, this.project.dataSource.config, {
              path: path === "/" ? "" : path,
            }),
          };
        });
    });

    new obsidian.Setting(contentEl)
      .setName("Include subfolders")
      .addToggle((toggle) =>
        toggle
          .setValue(!!this.project.dataSource.config.recursive)
          .onChange((recursive) => {
            this.project.dataSource = {
              kind: "folder",
              config: Object.assign({}, this.project.dataSource.config, {
                recursive,
              }),
            };
          })
      );
  }

  renderTagSource(contentEl) {
    new obsidian.Setting(contentEl)
      .setName("Tag")
      .setDesc("Notes with this tag, e.g. #project.")
      .addText((text) =>
        text
          .setValue(this.project.dataSource.config.tag || "")
          .onChange((value) => {
            const tag = value.startsWith("#") || value === "" ? value : "#" + value;
            this.project.dataSource = {
              kind: "tag",
              config: Object.assign({}, this.project.dataSource.config, { tag }),
            };
          })
      );

    new obsidian.Setting(contentEl)
      .setName("Include subtags")
      .addToggle((toggle) =>
        toggle
          .setValue(!!this.project.dataSource.config.hierarchy)
          .onChange((hierarchy) => {
            this.project.dataSource = {
              kind: "tag",
              config: Object.assign({}, this.project.dataSource.config, {
                hierarchy,
              }),
            };
          })
      );
  }
}

/** Asks for the name and type of a new view. */
class AddViewModal extends obsidian.Modal {
  /**
   * @param {Array<ProjectView>} views - The available view types.
   * @param {Function} onSave - Called with a new view definition.
   */
  constructor(app, project, views, onSave) {
    super(app);
    this.project = project;
    this.views = views;
    this.onSave = onSave;
    this.type = views.length ? views[0].getViewType() : "table";
    this.name = "";
  }

  onOpen() {
    this.titleEl.setText("New view");

    new obsidian.Setting(this.contentEl).setName("Name").addText((text) =>
      text.setValue(this.name).onChange((value) => {
        this.name = value;
      })
    );

    new obsidian.Setting(this.contentEl).setName("Type").addDropdown((dropdown) => {
      const options = {};
      this.views.forEach((view) => {
        options[view.getViewType()] = view.getDisplayName();
      });

      dropdown
        .addOptions(options)
        .setValue(this.type)
        .onChange((value) => {
          this.type = value;
        });
    });

    new obsidian.Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(() => {
          const view = this.views.find(
            (candidate) => candidate.getViewType() === this.type
          );

          const name = nextUniqueName(
            this.name.trim() || (view ? view.getDisplayName() : this.type),
            this.project.views.map((existing) => existing.name)
          );

          this.close();
          this.onSave(createView(this.type, name));
        })
    );
  }
}

/** Asks for the name and template of a new note. */
class CreateNoteModal extends obsidian.Modal {
  constructor(app, project, onSave) {
    super(app);
    this.project = project;
    this.onSave = onSave;
    this.name = interpolateTemplate(project.defaultName || "", "Untitled");
    this.templatePath = (project.templates || [])[0] || "";
  }

  onOpen() {
    this.titleEl.setText("New note");

    new obsidian.Setting(this.contentEl).setName("Name").addText((text) => {
      text.setValue(this.name).onChange((value) => {
        this.name = value;
      });

      text.inputEl.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          this.submit();
        }
      });
    });

    const templates = this.project.templates || [];

    if (templates.length) {
      new obsidian.Setting(this.contentEl)
        .setName("Template")
        .addDropdown((dropdown) => {
          const options = { "": "None" };
          templates.forEach((path) => {
            options[path] = baseName(path);
          });

          dropdown
            .addOptions(options)
            .setValue(this.templatePath)
            .onChange((value) => {
              this.templatePath = value;
            });
        });
    }

    new obsidian.Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(() => this.submit())
    );
  }

  submit() {
    if (!this.name.trim()) {
      return;
    }

    this.close();
    this.onSave(this.name.trim(), this.templatePath);
  }
}

/** Shows every field of a record as a form, for editing outside the grid. */
class EditNoteModal extends obsidian.Modal {
  constructor(app, fields, record, onSave) {
    super(app);
    this.fields = fields;
    this.record = { id: record.id, values: Object.assign({}, record.values) };
    this.onSave = onSave;
  }

  onOpen() {
    this.titleEl.setText(displayName(this.record.values["name"]) || "Edit note");

    this.fields
      .filter((field) => !field.derived)
      .forEach((field) => this.renderField(field));

    new obsidian.Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText("Save")
        .setCta()
        .onClick(() => {
          this.close();
          this.onSave(this.record);
        })
    );
  }

  renderField(field) {
    const setting = new obsidian.Setting(this.contentEl).setName(field.name);
    const value = this.record.values[field.name];

    const setValue = (next) => {
      this.record.values[field.name] = next;
    };

    if (field.repeated) {
      setting.addText((text) =>
        text
          .setPlaceholder("Comma separated")
          .setValue(isList(value) ? value.join(", ") : "")
          .onChange((next) =>
            setValue(
              next
                .split(",")
                .map((entry) => entry.trim())
                .filter(Boolean)
            )
          )
      );
      return;
    }

    switch (field.type) {
      case DataFieldType.Boolean:
        setting.addToggle((toggle) =>
          toggle.setValue(value === true).onChange(setValue)
        );
        break;
      case DataFieldType.Number:
        setting.addText((text) => {
          text.inputEl.type = "number";
          text
            .setValue(isNumber(value) ? String(value) : "")
            .onChange((next) => setValue(next === "" ? null : Number(next)));
        });
        break;
      case DataFieldType.Date:
        setting.addText((text) => {
          const withTime = !!(field.typeConfig && field.typeConfig.time);
          text.inputEl.type = withTime ? "datetime-local" : "date";
          text
            .setValue(
              isDate(value)
                ? withTime
                  ? formatDatetime(value)
                  : formatDate(value)
                : ""
            )
            .onChange((next) => setValue(next ? parseDate(next) : null));
        });
        break;
      default:
        setting.addText((text) =>
          text
            .setValue(value === null || value === undefined ? "" : String(value))
            .onChange((next) => setValue(next === "" ? null : next))
        );
        break;
    }
  }
}

/** Creates a new field, or renames and reconfigures an existing one. */
class FieldModal extends obsidian.Modal {
  /**
   * @param {object} options - title, cta, field, existingFields, editable,
   *   onSave. When `field` has no name the dialog creates a field.
   */
  constructor(app, options) {
    super(app);
    this.options = options;
    this.field = createDataField(options.field || {});
    this.editable = options.editable !== false;
  }

  onOpen() {
    this.titleEl.setText(this.options.title);
    this.renderForm();
  }

  renderForm() {
    const contentEl = empty(this.contentEl);

    new obsidian.Setting(contentEl).setName("Name").addText((text) =>
      text
        .setValue(this.field.name)
        .setDisabled(!this.editable)
        .onChange((value) => {
          this.field.name = value;
        })
    );

    new obsidian.Setting(contentEl).setName("Type").addDropdown((dropdown) =>
      dropdown
        .addOptions({
          [DataFieldType.String]: "Text",
          [DataFieldType.Number]: "Number",
          [DataFieldType.Boolean]: "Checkbox",
          [DataFieldType.Date]: "Date",
        })
        .setValue(
          this.field.type === DataFieldType.Unknown
            ? DataFieldType.String
            : this.field.type
        )
        .setDisabled(!this.editable)
        .onChange((value) => {
          this.field.type = value;
          this.renderForm();
        })
    );

    new obsidian.Setting(contentEl)
      .setName("List")
      .setDesc("The field holds several values.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.field.repeated)
          .setDisabled(!this.editable)
          .onChange((value) => {
            this.field.repeated = value;
          })
      );

    if (this.field.type === DataFieldType.Date) {
      this.renderTypeConfigToggle(
        contentEl,
        "time",
        "Include time",
        "Store a time of day along with the date."
      );
    }

    if (this.field.type === DataFieldType.String) {
      this.renderTypeConfigToggle(
        contentEl,
        "richText",
        "Rich text",
        "Render the value as Markdown."
      );
      this.renderTypeConfigToggle(
        contentEl,
        "wrapText",
        "Wrap text",
        "Show long values on several lines."
      );

      new obsidian.Setting(contentEl)
        .setName("Options")
        .setDesc("Comma separated values to choose from.")
        .addText((text) =>
          text
            .setValue(((this.field.typeConfig || {}).options || []).join(", "))
            .onChange((value) => {
              this.setTypeConfig(
                "options",
                value
                  .split(",")
                  .map((option) => option.trim())
                  .filter(Boolean)
              );
            })
        );
    }

    new obsidian.Setting(contentEl).addButton((button) =>
      button
        .setButtonText(this.options.cta)
        .setCta()
        .onClick(() => {
          if (!this.field.name.trim()) {
            return;
          }

          this.close();
          this.options.onSave(this.field);
        })
    );
  }

  renderTypeConfigToggle(contentEl, name, label, description) {
    new obsidian.Setting(contentEl)
      .setName(label)
      .setDesc(description)
      .addToggle((toggle) =>
        toggle
          .setValue(!!(this.field.typeConfig || {})[name])
          .onChange((value) => this.setTypeConfig(name, value))
      );
  }

  setTypeConfig(name, value) {
    this.field.typeConfig = Object.assign({}, this.field.typeConfig, {
      [name]: value,
    });
  }
}

/** Lists the notes that could not be read, with the error for each. */
class InspectorModal extends obsidian.Modal {
  constructor(app, title, errors) {
    super(app);
    this.title = title;
    this.errors = errors;
  }

  onOpen() {
    this.titleEl.setText(this.title);

    const list = el("ul", { cls: "projects--inspector", parent: this.contentEl });

    this.errors.forEach((error) => {
      const item = el("li", { parent: list });
      el("strong", { text: error.recordId, parent: item });
      el("div", { cls: "projects--inspector-message", text: error.message, parent: item });
    });
  }
}
