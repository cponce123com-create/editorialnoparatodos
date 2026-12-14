const activeUIListeners = new WeakMap();
function bindUIEvent(element, type, listener) {
  let types = activeUIListeners.get(element);
  if (!types) {
    types = new Map();
    activeUIListeners.set(element, types);
  }
  const old = types.get(type);
  if (old) element.removeEventListener(type, old);
  const action = type === "click" ? "data-action" : "data-" + type + "-action";
  element.removeAttribute?.(action);
  element.removeAttribute?.("data-" + type + "-args");
  if (!listener) {
    types.delete(type);
    return;
  }
  const callback = function (event) {
    try {
      const value = listener.call(this, event);
      if (value === false) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (value?.catch)
        value.catch((err) => {
          if (typeof notify === "function") notify(err);
          else console.error(err);
        });
    } catch (err) {
      if (typeof notify === "function") notify(err);
      else console.error(err);
    }
  };
  types.set(type, callback);
  element.addEventListener(type, callback);
}
