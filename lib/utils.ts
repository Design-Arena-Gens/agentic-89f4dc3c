export function downloadBase64File(base64: string, filename: string, mime: string) {
  if (!base64) return;
  const link = document.createElement('a');
  link.href = `data:${mime};base64,${base64}`;
  link.download = filename;
  link.click();
}
