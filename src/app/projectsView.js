"use strict";

/*
 * The Projects view.
 *
 * One workspace leaf that shows a toolbar and, below it, the view that is
 * currently selected. It owns the pipeline from notes to what a view is given:
 *
 *   data source -> data frame -> filter -> sort -> view
 *
 * The data frame is read once when a project is opened, and updated whenever a
 * note of the project is created, changed, renamed or deleted.
 */

const PROJECTS_VIEW_TYPE = "obsidian-projects";

/** How long to wait for more vault changes before reading the notes again. */
const REFRESH_DELAY = 200;

class ProjectsView extends obsidian.ItemView {
  constructor(leaf, plugin) {
    super(leaf);

    this.plugin = plugin;
    this.settings = plugin.settings;
    this.registry = plugin.registry;

    this.projectId = null;
    this.viewId = null;
    this.currentView = null;
    this.frameStore = new Store(emptyDataFrame());
  }

  getViewType() {
    return PROJECTS_VIEW_TYPE;
  }

  getDisplayText() {
    return "Projects";
  }

  getIcon() {
    return "layout";
  }

  async onOpen() {
    const containerEl = empty(this.contentEl);
    containerEl.classList.add("projects--view");

    this.toolbarEl = el("div", { parent: containerEl });
    this.viewEl = el("div", { cls: "projects--view-content", parent: containerEl });

    this.toolbar = new Toolbar(this.toolbarEl, this.toolbarHandlers());

    this.unsubscribeSettings = this.settings.subscribe(() => this.onSettings());
    this.unsubscribeFrame = this.frameStore.subscribe(() => this.renderView());

    this.registerVaultEvents();
  }

  async onClose() {
    if (this.unsubscribeSettings) {
      this.unsubscribeSettings();
    }

    if (this.unsubscribeFrame) {
      this.unsubscribeFrame();
    }

    await this.closeCurrentView();
  }

  /*
   * Reacting to changes.
   */

  /**
   * Called whenever the settings change, which is also how the view learns
   * about a new project or a changed filter. When the project or the source of
   * the project changed, the notes are read again; otherwise only the view is
   * redrawn.
   */
  onSettings() {
    const project = this.resolveProject();

    if (!project) {
      this.projectId = null;
      this.toolbar.render({ projects: [], project: null, view: null, errors: [] });
      empty(this.viewEl);
      return;
    }

    const sourceChanged =
      !this.dataSource ||
      this.projectId !== project.id ||
      JSON.stringify(this.dataSource.project.dataSource) !==
        JSON.stringify(project.dataSource) ||
      JSON.stringify(this.dataSource.project.excludedNotes || []) !==
        JSON.stringify(project.excludedNotes || []);

    this.projectId = project.id;

    if (sourceChanged) {
      this.openDataSource(project);
      this.refresh();
      return;
    }

    this.dataSource.project = project;
    this.dataSource.preferences = this.settings.preferences;
    this.renderView();
  }

  /** Watches the vault so that the table follows what happens to the notes. */
  registerVaultEvents() {
    const onChange = (file, oldPath) => {
      if (!this.dataSource) {
        return;
      }

      const paths = [file.path, oldPath].filter(notEmpty);

      if (paths.some((path) => this.dataSource.includes(path))) {
        this.scheduleRefresh();
      }
    };

    this.registerEvent(this.app.vault.on("create", onChange));
    this.registerEvent(this.app.vault.on("delete", onChange));
    this.registerEvent(this.app.vault.on("rename", onChange));
    this.registerEvent(this.app.metadataCache.on("changed", onChange));
  }

  /** Vault changes tend to arrive in bursts, so they are collected first. */
  scheduleRefresh() {
    window.clearTimeout(this.refreshTimer);

    this.refreshTimer = window.setTimeout(() => this.refresh(), REFRESH_DELAY);
  }

  openDataSource(project) {
    this.dataSource = createDataSource(
      this.plugin.fileSystem,
      project,
      this.settings.preferences
    );

    this.viewApi = new ViewApi(
      this.dataSource,
      this.plugin.dataApi,
      this.frameStore
    );
  }

  /** Reads every note of the project. */
  async refresh() {
    if (!this.dataSource) {
      return;
    }

    try {
      this.frameStore.set(await this.dataSource.queryAll());
    } catch (error) {
      new obsidian.Notice(String(error.message || error));
      this.frameStore.set(emptyDataFrame());
    }
  }

  /*
   * Drawing.
   */

  renderView() {
    const project = this.resolveProject();

    if (!project) {
      return;
    }

    const view = this.resolveView(project);
    const frame = this.frameStore.get();

    this.toolbar.render({
      projects: this.settings.projects,
      project,
      view,
      fields: frame.fields,
      errors: frame.errors || [],
    });

    if (!view) {
      empty(this.viewEl);
      return;
    }

    this.showView(project, view).then(() => this.sendData(project, view, frame));
  }

  /** Creates the view instance when the selected view changed. */
  async showView(project, view) {
    if (this.currentView && this.currentViewId === view.id) {
      return;
    }

    await this.closeCurrentView();

    const instance = this.registry.create(view.type);

    if (!instance) {
      el("div", {
        cls: "projects--missing-view",
        text: `Unknown view type: ${view.type}`,
        parent: empty(this.viewEl),
      });
      return;
    }

    this.currentView = instance;
    this.currentViewId = view.id;

    await instance.onOpen(this.viewProps(project, view));
  }

  async closeCurrentView() {
    if (!this.currentView) {
      return;
    }

    await this.currentView.onClose();

    this.currentView = null;
    this.currentViewId = null;

    empty(this.viewEl);
  }

  /** Filters and sorts the frame, and hands it to the view. */
  sendData(project, view, frame) {
    if (!this.currentView) {
      return;
    }

    // The callbacks the views hold on to need the current colours and sort,
    // not the ones the view was opened with.
    this.viewDefinition = view;

    this.currentView.setConfig(view.config || {});

    const filter = view.filter || { conjunction: "and", conditions: [] };
    const sort = view.sort || { criteria: [] };

    const filtered = applyFilter(frame, filter);

    // Without a sort of its own, a view shows its records in a stable order.
    const criteria = sort.criteria.filter((entry) => entry.enabled);
    const sorted = applySort(
      filtered,
      criteria.length ? sort : { criteria: [{ field: "path", order: "asc", enabled: true }] }
    );

    this.currentView.onData({
      data: sorted,
      hasFilter: filter.conditions.length > 0,
      hasSort: criteria.length > 0,
    });
  }

  /** Everything a view is given when it opens. */
  viewProps(project, view) {
    return {
      contentEl: empty(this.viewEl),
      viewId: view.id,
      project,
      viewApi: this.viewApi,
      readonly: this.dataSource.readonly(),
      config: view.config || {},
      preferences: this.settings.preferences,
      app: this.app,
      component: this,
      saveConfig: (config) =>
        this.settings.updateViewConfig(project.id, view.id, config),
      saveProjectFieldConfig: (fieldName, existingFields, config) =>
        this.settings.updateFieldConfig(
          project.id,
          fieldName,
          existingFields,
          config
        ),
      deleteProjectFieldConfig: (fieldName) =>
        this.settings.deleteFieldConfig(project.id, fieldName),
      getRecordColor: (record) =>
        getRecordColor((this.viewDefinition || view).colors, record),
      sortRecords: (records) =>
        sortRecords(
          records,
          (this.viewDefinition || view).sort || { criteria: [] }
        ),
      getRecord: (recordId) =>
        this.frameStore
          .get()
          .records.find((record) => record.id === recordId),
    };
  }

  /*
   * Which project and view are shown.
   */

  resolveProject() {
    const projects = this.settings.projects;

    if (!projects.length) {
      return null;
    }

    return (
      projects.find((project) => project.id === this.projectId) ||
      projects.find((project) => project.isDefault) ||
      projects[0]
    );
  }

  resolveView(project) {
    if (!project.views.length) {
      return null;
    }

    return (
      project.views.find((view) => view.id === this.viewId) || project.views[0]
    );
  }

  /** Opens a project, and optionally one of its views, from the outside. */
  async show(projectId, viewId) {
    this.projectId = projectId;
    this.viewId = viewId || null;

    this.onSettings();
  }

  /*
   * What the toolbar reports.
   */

  toolbarHandlers() {
    return {
      onProjectChange: (projectId) => {
        this.projectId = projectId;
        this.viewId = null;
        this.onSettings();
      },

      onProjectAdd: () => {
        new ProjectModal(this.app, {
          title: "New project",
          cta: "Create",
          project: createProject(this.settings.projects),
          onSave: (project) => {
            this.settings.addProject(project);
            this.projectId = project.id;
            this.viewId = null;
            this.onSettings();
          },
        }).open();
      },

      onProjectEdit: (project) => {
        new ProjectModal(this.app, {
          title: "Edit project",
          cta: "Save",
          project,
          onSave: (updated) => this.settings.updateProject(updated),
        }).open();
      },

      onProjectDuplicate: (projectId) => {
        const copyId = this.settings.duplicateProject(projectId);

        if (copyId) {
          this.projectId = copyId;
          this.viewId = null;
          this.onSettings();
        }
      },

      onProjectArchive: (projectId) => {
        this.settings.archiveProject(projectId);
        this.projectId = null;
        this.viewId = null;
      },

      onProjectDelete: (projectId) => {
        const project = this.settings.getProject(projectId);

        new ConfirmModal(this.app, {
          title: "Delete project",
          message: `Delete the project "${project.name}"? The notes of the project are kept.`,
          cta: "Delete",
          onConfirm: () => {
            this.settings.deleteProject(projectId);
            this.projectId = null;
            this.viewId = null;
          },
        }).open();
      },

      onViewChange: (viewId) => {
        this.viewId = viewId;
        this.renderView();
      },

      onViewAdd: () => {
        const project = this.resolveProject();

        new AddViewModal(this.app, project, this.registry.list(), (view) => {
          this.settings.addView(project.id, view);
          this.viewId = view.id;
        }).open();
      },

      onViewRename: (view) => {
        new InputModal(this.app, {
          title: "Rename view",
          value: view.name,
          onSubmit: (name) =>
            this.settings.renameView(this.projectId, view.id, name),
        }).open();
      },

      onViewDuplicate: (viewId) => {
        const copyId = this.settings.duplicateView(this.projectId, viewId);

        if (copyId) {
          this.viewId = copyId;
        }
      },

      onViewDelete: (view) => {
        new ConfirmModal(this.app, {
          title: "Delete view",
          message: `Delete the view "${view.name}"?`,
          cta: "Delete",
          onConfirm: () => {
            this.viewId = null;
            this.settings.deleteView(this.projectId, view.id);
          },
        }).open();
      },

      onViewSort: (viewIds) => this.settings.sortViews(this.projectId, viewIds),

      onEditFilter: () => {
        const view = this.resolveView(this.resolveProject());

        new FilterModal(
          this.app,
          this.frameStore.get().fields,
          view.filter,
          (filter) =>
            this.settings.updateView(
              this.projectId,
              Object.assign({}, view, { filter })
            )
        ).open();
      },

      onEditSort: () => {
        const view = this.resolveView(this.resolveProject());

        new SortModal(this.app, this.frameStore.get().fields, view.sort, (sort) =>
          this.settings.updateView(
            this.projectId,
            Object.assign({}, view, { sort })
          )
        ).open();
      },

      onEditColors: () => {
        const view = this.resolveView(this.resolveProject());

        new ColorsModal(
          this.app,
          this.frameStore.get().fields,
          view.colors,
          (colors) =>
            this.settings.updateView(
              this.projectId,
              Object.assign({}, view, { colors })
            )
        ).open();
      },

      onShowErrors: (errors) =>
        new InspectorModal(this.app, "Notes with errors", errors).open(),
    };
  }
}
