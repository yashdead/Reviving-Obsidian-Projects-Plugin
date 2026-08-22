"use strict";

/*
 * The settings store.
 *
 * Holds the current settings and offers one method per change the interface can
 * make. Every method produces a new settings object rather than modifying the
 * existing one, so subscribers can compare what they got.
 *
 * The plugin subscribes to this store and saves to disk on every change.
 */

class SettingsStore extends Store {
  constructor(settings) {
    super(settings || Object.assign({}, DEFAULT_SETTINGS));
  }

  get projects() {
    return this.get().projects;
  }

  get preferences() {
    return this.get().preferences;
  }

  getProject(projectId) {
    return this.projects.find((project) => project.id === projectId);
  }

  updatePreferences(preferences) {
    this.set(Object.assign({}, this.get(), { preferences }));
  }

  addProject(project) {
    this.setProjects(this.withSingleDefault(this.projects, project).concat(project));
  }

  updateProject(project) {
    this.setProjects(
      this.withSingleDefault(this.projects, project).map((existing) =>
        existing.id === project.id ? project : existing
      )
    );
  }

  deleteProject(projectId) {
    this.setProjects(this.projects.filter((project) => project.id !== projectId));
  }

  /** Copies a project, and returns the id of the copy. */
  duplicateProject(projectId) {
    const project = this.getProject(projectId);

    if (!project) {
      return null;
    }

    const copy = Object.assign({}, project, {
      id: uuid(),
      name: nextUniqueName(
        project.name + " copy",
        this.projects.map((existing) => existing.name)
      ),
      views: project.views.map((view) => Object.assign({}, view, { id: uuid() })),
    });

    this.setProjects(this.projects.concat(copy));

    return copy.id;
  }

  archiveProject(projectId) {
    const project = this.getProject(projectId);

    if (!project) {
      return;
    }

    this.set(
      Object.assign({}, this.get(), {
        projects: this.projects.filter((existing) => existing.id !== projectId),
        archives: this.get().archives.concat(project),
      })
    );
  }

  restoreArchive(archiveId) {
    const archive = this.get().archives.find(
      (project) => project.id === archiveId
    );

    if (!archive) {
      return;
    }

    this.set(
      Object.assign({}, this.get(), {
        projects: this.projects.concat(
          Object.assign({}, archive, {
            name: nextUniqueName(
              archive.name,
              this.projects.map((project) => project.name)
            ),
          })
        ),
        archives: this.get().archives.filter(
          (project) => project.id !== archiveId
        ),
      })
    );
  }

  deleteArchive(archiveId) {
    this.set(
      Object.assign({}, this.get(), {
        archives: this.get().archives.filter(
          (project) => project.id !== archiveId
        ),
      })
    );
  }

  /**
   * Stores the per-field settings of a project, e.g. that a date field includes
   * a time. Settings for fields that no longer exist are dropped.
   */
  updateFieldConfig(projectId, fieldName, existingFields, config) {
    this.mapProject(projectId, (project) => {
      const fieldConfig = {};

      Object.entries(project.fieldConfig || {}).forEach(([name, value]) => {
        if (existingFields.includes(name)) {
          fieldConfig[name] = value;
        }
      });

      fieldConfig[fieldName] = config;

      return Object.assign({}, project, { fieldConfig });
    });
  }

  deleteFieldConfig(projectId, fieldName) {
    this.mapProject(projectId, (project) => {
      const fieldConfig = Object.assign({}, project.fieldConfig);
      delete fieldConfig[fieldName];
      return Object.assign({}, project, { fieldConfig });
    });
  }

  addView(projectId, view) {
    this.mapProject(projectId, (project) =>
      Object.assign({}, project, { views: project.views.concat(view) })
    );
  }

  updateView(projectId, view) {
    this.mapViews(projectId, (existing) =>
      existing.id === view.id ? view : existing
    );
  }

  /** Stores the view specific settings, e.g. the column widths of a table. */
  updateViewConfig(projectId, viewId, config) {
    this.mapViews(projectId, (view) =>
      view.id === viewId ? Object.assign({}, view, { config }) : view
    );
  }

  renameView(projectId, viewId, name) {
    this.mapViews(projectId, (view) =>
      view.id === viewId ? Object.assign({}, view, { name }) : view
    );
  }

  sortViews(projectId, viewIds) {
    this.mapProject(projectId, (project) =>
      Object.assign({}, project, {
        views: viewIds
          .map((id) => project.views.find((view) => view.id === id))
          .filter(notEmpty),
      })
    );
  }

  /** Copies a view, and returns the id of the copy. */
  duplicateView(projectId, viewId) {
    const project = this.getProject(projectId);
    const view = project && project.views.find((v) => v.id === viewId);

    if (!view) {
      return null;
    }

    const copy = Object.assign({}, view, {
      id: uuid(),
      name: nextUniqueName(
        view.name + " copy",
        project.views.map((existing) => existing.name)
      ),
    });

    this.mapProject(projectId, (current) =>
      Object.assign({}, current, { views: current.views.concat(copy) })
    );

    return copy.id;
  }

  deleteView(projectId, viewId) {
    this.mapProject(projectId, (project) =>
      Object.assign({}, project, {
        views: project.views.filter((view) => view.id !== viewId),
      })
    );
  }

  setProjects(projects) {
    this.set(Object.assign({}, this.get(), { projects }));
  }

  mapProject(projectId, fn) {
    this.setProjects(
      this.projects.map((project) =>
        project.id === projectId ? fn(project) : project
      )
    );
  }

  mapViews(projectId, fn) {
    this.mapProject(projectId, (project) =>
      Object.assign({}, project, { views: project.views.map(fn) })
    );
  }

  /** Only one project can be the default one. */
  withSingleDefault(projects, project) {
    if (!project.isDefault) {
      return projects;
    }

    return projects.map((existing) =>
      Object.assign({}, existing, { isDefault: false })
    );
  }
}
