# SDK.PDF.NET editor

A PDF editor for [`Ui`](https://hub.telo.run/module/oci/ghcr.io/telorun/ui/) pages, over the
[PDF SDK of pdf.net](https://sdk.pdf.net). It opens a document from an address of your own API,
edits its text, annotations and form fields in place, and saves it back with `If-Match`, so an
edit someone else saved meanwhile is never overwritten.

**It needs a license key from the vendor**, and loads the vendor's code from their servers when a
page opens. Read [what you accept and what leaves the page](docs/editor.md#the-vendors-licence)
before you ship it.

```yaml
kind: Telo.Application
metadata: { name: ContractDesk, version: 1.0.0 }
imports:
  Ui: oci://ghcr.io/telorun/ui@<version>
  SdkPdf: oci://ghcr.io/telorun/pdf-net/sdk-pdf@<version>
variables:
  pdfLicenseKey: { env: PDF_LICENSE_KEY, type: string, $ref: "telo://SdkPdf/LicenseKey" }
---
kind: Ui.Page
metadata: { name: document }
path: "/documents/{id}"
title: Contract
children:
  - kind: Ui.Placement
    fill: true
    element:
      kind: Ui.Component
      component: !ref SdkPdf.editor
      props:
        url: { path: "/api/documents/{id}", pathParams: { id: !cel "params.id" } }
        licenseKey: !cel "variables.pdfLicenseKey"
```

## What it exports

| Name | |
| --- | --- |
| `SdkPdf.editor` | the editor, a `Ui.ComponentExport`: `component: !ref SdkPdf.editor` on a `Ui.Component`. Both its props are required: `url`, the document's address, and `licenseKey` |
| `SdkPdf.LicenseKey` | the shape of a license key, 48 hexadecimal digits: `$ref: "telo://SdkPdf/LicenseKey"` on the variable holding yours |

It declares no kind.

## More

- [The editor](docs/editor.md) — the licence, the routes it needs, what it does on a load, a save and a conflict, and its limits.
- [`pdf-net/demo`](https://github.com/telorun/connectors/tree/main/pdf-net/demo) — an application to run: an upload form beside the editor, and a page per document.
