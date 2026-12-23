/** Hand the viewer a file. Inside a claude.ai preview the page may not download directly. */
export async function save(filename, blob) {
  const host = window.claude?.use ? await window.claude.use('downloads') : null;
  if (host) return host.save({ filename, data: blob });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
