# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub's
[private vulnerability reporting](https://github.com/jjcrouch07/pdf-canvas-notes-app/security/advisories/new)
rather than a public issue. Include the steps to reproduce and the app version. This is a personal project, so there is
no guaranteed response time, but reports are read and taken seriously.

## Scope and design

- The app works offline. It makes no network requests and has no accounts, telemetry or sync.
- Notebooks are plain files in a folder you choose. File access goes through Tauri's fs and dialog plugins; the
  permissions the window holds are listed in `src-tauri/capabilities/default.json`.
- PDFs are opened locally with PDF.js.

## Please keep personal data out of reports

Do not attach real student, staff, parent, health or other personal information to issues, pull requests, screenshots
or sample files. Use invented data. Anything that looks like personal data may be deleted.
