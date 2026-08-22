"use strict";

/*
 * A tiny observable value, replacing Svelte's writable stores.
 *
 * Subscribers are called immediately with the current value, and again after
 * every set() or update(). The returned unsubscribe function stops that.
 */

class Store {
  constructor(value) {
    this._value = value;
    this._subscribers = new Set();
  }

  /** Returns the current value. */
  get() {
    return this._value;
  }

  /** Replaces the value and notifies subscribers. */
  set(value) {
    this._value = value;
    this._notify();
  }

  /**
   * Replaces the value with the result of calling `fn` with the current value.
   */
  update(fn) {
    this.set(fn(this._value));
  }

  /**
   * Registers a subscriber. It is called right away with the current value.
   *
   * @returns {Function} Call to unsubscribe.
   */
  subscribe(subscriber) {
    this._subscribers.add(subscriber);
    subscriber(this._value);
    return () => {
      this._subscribers.delete(subscriber);
    };
  }

  _notify() {
    this._subscribers.forEach((subscriber) => subscriber(this._value));
  }
}
