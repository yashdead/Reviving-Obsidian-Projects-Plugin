"use strict";

/*
 * The gallery view.
 *
 * A grid of cards, one per note, each showing a cover image and below it the
 * name of the note and the fields the view is configured to include. Clicking a
 * card either opens the note or the editing dialog, the same way a card on the
 * board does.
 */

/** The width of a card when the view does not configure one. */
const DEFAULT_GALLERY_CARD_WIDTH = 300;

class GalleryView extends ProjectView {
  getViewType() {
    return "gallery";
  }

  getDisplayName() {
    return "Gallery";
  }

  getIcon() {
    return "layout-grid";
  }

  async onOpen(props) {
    this.props = props;
    this.config = props.config || {};

    const containerEl = empty(props.contentEl);
    containerEl.classList.add("projects--gallery-view");

    this.optionsEl = el("div", {
      cls: "projects--gallery-options",
      parent: containerEl,
    });

    this.contentEl = el("div", {
      cls: "projects--gallery-content",
      parent: containerEl,
    });
  }

  async onData(result) {
    this.frame = result.data;
    this.fields = this.frame.fields;

    this.render();
  }

  render() {
    if (!this.frame) {
      return;
    }

    this.coverField = getFieldByName(this.fields, this.config.coverField);

    this.renderOptions();
    this.renderGrid();
  }

  /*
   * The cards.
   */

  renderGrid() {
    const contentEl = empty(this.contentEl);
    const records = this.frame.records;

    if (!records.length) {
      el("div", {
        cls: "projects--gallery-empty",
        text: "This project doesn't have any notes yet.",
        parent: contentEl,
      });
      return;
    }

    const cardWidth = this.config.cardWidth || DEFAULT_GALLERY_CARD_WIDTH;

    const gridEl = el("section", {
      cls: "projects--gallery--grid",
      style: {
        "grid-template-columns": `repeat(auto-fill, minmax(${cardWidth}px, 1fr))`,
      },
      parent: contentEl,
    });

    records.forEach((record) => {
      gridEl.appendChild(this.renderCard(record));
    });

    if (!this.props.readonly) {
      gridEl.appendChild(
        iconButton("plus", "New note", () => this.addRecord())
      );
    }
  }

  renderCard(record) {
    const cardEl = el("div", { cls: "projects--gallery--card" });

    const mediaEl = el("div", {
      cls: "projects--gallery--card__media",
      on: { click: (event) => this.openRecord(record, event) },
      parent: cardEl,
    });

    const coverPath = getCoverRealPath(this.props.app, record, this.coverField);

    if (coverPath) {
      el("img", {
        attr: { src: coverPath, alt: baseName(record.id) },
        style: { "object-fit": this.config.fitStyle || "cover" },
        parent: mediaEl,
      });
    } else {
      mediaEl.appendChild(icon("image", "projects--gallery--card__placeholder"));
    }

    const bodyEl = el("div", {
      cls: "projects--gallery--card__body",
      parent: cardEl,
    });

    const color = this.props.getRecordColor(record);
    const itemEl = el("div", { cls: "projects--color-item", parent: bodyEl });

    if (color) {
      el("div", {
        cls: "projects--color-item--bar",
        style: { "background-color": color },
        parent: itemEl,
      });
    }

    const layoutEl = el("div", { cls: "projects--card-layout", parent: itemEl });
    const headerEl = el("div", { cls: "projects--card-header", parent: layoutEl });

    renderCardTitle(headerEl, record, {
      app: this.props.app,
      linkBehavior: (this.props.preferences || {}).linkBehavior,
      onEdit: (entry) => this.editRecord(entry),
    });

    const includeFields = this.config.includeFields || [];

    renderCardFields(
      layoutEl,
      this.fields.filter((field) => includeFields.includes(field.name)),
      record,
      {
        app: this.props.app,
        component: this.props.component,
        clockFormat: (this.props.preferences.locale || {}).clockFormat,
      }
    );

    return cardEl;
  }

  /*
   * The options bar above the grid.
   */

  renderOptions() {
    const optionsEl = empty(this.optionsEl);

    const textFields = getFieldsByType(this.fields, DataFieldType.String);

    const coverEl = el("label", {
      cls: "projects--gallery-option",
      parent: optionsEl,
    });

    el("span", { text: "Cover", parent: coverEl });

    coverEl.appendChild(
      select(
        [{ label: "None", value: "" }].concat(
          textFields.map((field) => ({ label: field.name, value: field.name }))
        ),
        this.config.coverField || "",
        (name) => this.updateConfig("coverField", name || null)
      )
    );

    optionsEl.appendChild(
      select(
        [
          { label: "Fill", value: "cover" },
          { label: "Fit", value: "contain" },
        ],
        this.config.fitStyle || "cover",
        (fitStyle) => this.updateConfig("fitStyle", fitStyle)
      )
    );

    optionsEl.appendChild(
      textButton("Include fields", (event) => {
        const menu = new obsidian.Menu();
        const included = this.config.includeFields || [];

        this.fields.forEach((field) => {
          menu.addItem((item) =>
            item
              .setTitle(field.name)
              .setIcon(fieldIcon(field))
              .setChecked(included.includes(field.name))
              .onClick(() => this.toggleIncludedField(field.name))
          );
        });

        menu.showAtMouseEvent(event);
      })
    );

    optionsEl.appendChild(
      iconButton("settings", "Gallery settings", () => {
        new GallerySettingsModal(this.props.app, this.config, (config) => {
          this.config = config;
          this.props.saveConfig(config);
          this.render();
        }).open();
      })
    );
  }

  toggleIncludedField(name) {
    const included = new Set(this.config.includeFields || []);

    if (included.has(name)) {
      included.delete(name);
    } else {
      included.add(name);
    }

    this.updateConfig("includeFields", Array.from(included));
  }

  updateConfig(key, value) {
    const config = Object.assign({}, this.config);

    if (value === null || value === undefined) {
      delete config[key];
    } else {
      config[key] = value;
    }

    this.config = config;
    this.props.saveConfig(config);

    // The settings come back through onData, but the grid is redrawn right away
    // so that the dropdowns don't lag behind what was picked.
    this.render();
  }

  /*
   * The notes.
   */

  /** Clicking the cover of a card, where a modifier click does the opposite. */
  openRecord(record, event) {
    const newLeaf = event.metaKey || event.ctrlKey;
    const linkBehavior = (this.props.preferences || {}).linkBehavior;

    if ((linkBehavior === "open-editor") !== newLeaf) {
      this.editRecord(record);
    } else {
      this.props.app.workspace.openLinkText(record.id, "", true);
    }
  }

  editRecord(record) {
    new EditNoteModal(this.props.app, this.fields, record, (updated) =>
      this.props.viewApi.updateRecord(updated, this.fields)
    ).open();
  }

  addRecord() {
    new CreateNoteModal(
      this.props.app,
      this.props.project,
      (name, templatePath) =>
        this.props.viewApi.addRecord(
          createDataRecord(name, this.props.project, {}),
          this.fields,
          templatePath
        )
    ).open();
  }
}
