/** Keep the target panel's visible state derived from current settings and target data. */
export function syncTargetPanelVisibility(element, enabled, hasTarget) {
  if (!element?.classList?.toggle) return false;
  const visible = enabled !== false && !!hasTarget;
  element.classList.toggle('hidden', !visible);
  return visible;
}
