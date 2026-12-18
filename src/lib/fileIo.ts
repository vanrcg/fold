export interface SaveTextFileOptions {
  filename: string;
  content: string;
  mimeType: string;
}

export interface PickTextFileOptions {
  accept?: string;
}

export interface PickedTextFile {
  name: string;
  text: string;
}

/**
 * Saves a UTF-8 text file (JSON backup, CSV export, etc.).
 * Web/Desktop uses a Blob anchor download; Android Phase A3 will plug in
 * native Storage Access Framework / Share Sheet here without changing callers.
 */
export async function saveTextFile({
  filename,
  content,
  mimeType,
}: SaveTextFileOptions): Promise<void> {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Opens a user file picker and returns the selected file's name and UTF-8 text,
 * or `null` if the user cancels.
 */
export function pickTextFile(
  options: PickTextFileOptions = {},
): Promise<PickedTextFile | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    if (options.accept) {
      input.accept = options.accept;
    }

    let settled = false;
    const finish = (result: PickedTextFile | null, err?: unknown) => {
      if (settled) return;
      settled = true;
      input.remove();
      if (err !== undefined) {
        reject(err);
      } else {
        resolve(result);
      }
    };

    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      file
        .text()
        .then((text) => finish({ name: file.name, text }))
        .catch((err) => finish(null, err));
    });

    input.addEventListener("cancel", () => finish(null));
    input.click();
  });
}
