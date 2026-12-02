// Between the CV editor and the CV workspace's sidebar (Publish CV, the live status).

let editor: { publish: () => void } | null = null;

/** The open CV editor registers itself, so "Publish CV" saves its edits first. */
export function registerEditor(e: { publish: () => void } | null) {
  editor = e;
}

/** Ask the open editor to publish; false when no editor is open. */
export function publishFromEditor(): boolean {
  if (!editor) return false;
  editor.publish();
  return true;
}

/** The CV was saved or published: status displays refresh. */
export const cvChanged = () => window.dispatchEvent(new Event('cv-changed'));
