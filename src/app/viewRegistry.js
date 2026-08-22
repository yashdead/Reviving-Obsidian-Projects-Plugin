"use strict";

/*
 * The views the plugin can show.
 *
 * Views register themselves by type. The Projects view looks up the type stored
 * in a view definition, and creates a new instance of it for every view it
 * opens, so that no state leaks between them.
 */

class ViewRegistry {
  constructor() {
    this.constructors = new Map();
  }

  /** @param {Function} ViewClass - A subclass of ProjectView. */
  register(ViewClass) {
    const view = new ViewClass();
    this.constructors.set(view.getViewType(), ViewClass);
  }

  /** Returns one instance of every registered view, for menus and dialogs. */
  list() {
    return Array.from(this.constructors.values()).map(
      (ViewClass) => new ViewClass()
    );
  }

  /** Creates a view of the given type, or null when it isn't registered. */
  create(type) {
    const ViewClass = this.constructors.get(type);
    return ViewClass ? new ViewClass() : null;
  }
}
