// Languages that identify a framework template, most specific first
const TEMPLATE_BY_LANGUAGE = [
  ['svelte', 'svelte'],
  ['vue', 'vue'],
  ['solid-jsx', 'solid'],
  ['preact-jsx', 'preact'],
  ['lit', 'lit'],
  ['jsx', 'react'],
  ['tsx', 'react'],
  ['typescript', 'typescript'],
];

/** Paths of the files that were edited or added since the originals. */
export function changedFiles(files, originals) {
  const text = (content) => content.replace(/\r\n/g, '\n');
  return files
    .filter((file) => {
      const original = originals.find(({ path }) => path === file.path);
      return !original || text(original.content) !== text(file.content);
    })
    .map((file) => file.path);
}

/**
 * Work out which starter template a project came from, for projects that don't
 * record one: those saved before it was stored, or opened from an older link.
 * Always returns a key, falling back to the plain HTML + CSS + JS template.
 */
export function detectTemplate(files, templates, blankFiles) {
  const languages = new Set(files.map((file) => file.language));
  const framework = TEMPLATE_BY_LANGUAGE.find(([language]) => languages.has(language));
  if (framework) return framework[1];

  // The remaining templates share the same languages, so go by the files that
  // are still exactly as the template supplied them.
  const unchanged = (originals) =>
    originals.filter((original) =>
      files.some((file) => file.path === original.path && file.content === original.content),
    ).length;

  if (files.length === blankFiles.length && unchanged(blankFiles) === files.length) {
    return 'blank';
  }

  let best = 'vanilla';
  let bestCount = unchanged(templates.vanilla.files);
  for (const [key, template] of Object.entries(templates)) {
    const count = unchanged(template.files);
    if (count > bestCount) [best, bestCount] = [key, count];
  }
  return best;
}
