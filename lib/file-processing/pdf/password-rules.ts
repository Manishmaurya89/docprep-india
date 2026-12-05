/** What people who open a password-protected PDF may do. Kept apart from password.ts so pages can use it without loading a PDF library. */
export interface PdfPermissions {
  print: boolean;
  copy: boolean;
  edit: boolean;
}

export const ALL_ALLOWED: PdfPermissions = { print: true, copy: true, edit: true };

/** AES-256 passwords are UTF-8, but many PDF apps only handle passwords typed on an English keyboard. */
export const PASSWORD_PATTERN = /^[\x20-\x7e]{1,127}$/;
