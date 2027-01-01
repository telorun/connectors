# The editor

`SdkPdf.editor` draws a PDF editor over a document your application serves.

## The vendor's licence

The editing code is the closed-source PDF SDK of PDF Dot Net LLC, and you use it under their
licence, not this module's: the
[PDF SDK CDN License](https://sdk.pdf.net/legal/cdn-license) and their
[terms](https://sdk.pdf.net/terms), both accepted by loading a page with a license key.

- **A license key is required.** Get one on the [vendor's dashboard](https://sdk.pdf.net/dashboard/),
  under "License keys".
- **The key is public**: it ships to the browser, so it is a variable, never a secret.
- **A trial key marks every document with a watermark**, the bytes you save included. It has the same
  form as any other key, and may not be used in production or made available to end users.
- **The vendor may also watermark documents** when usage passes your plan's allowance or fees are unpaid.
- **The Free plan is supported.** On Enterprise the SDK ships inside a private package,
  which no public module may carry: build and publish a copy of this module over that package.

What the page does with the vendor's servers:

| Host | |
| --- | --- |
| `cdn.sdk.pdf.net` | the SDK's script and stylesheet, fetched on every page load that opens a document. There is no offline use |
| `license.sdk.pdf.net` | told of each document opened, by license key, with what any request carries: the viewer's IP address and, where the browser sends it, the page's address. The document and its contents are not sent. Tell your users where the law requires it |

**The SDK is in beta and its version is not pinned.** A page runs the newest release of major version
1 at its next load, so a vendor release can change the editor with no release of yours.

A page serving a `Content-Security-Policy` must admit:

| Directive | Sources |
| --- | --- |
| `script-src`, `style-src` | `https://cdn.sdk.pdf.net` |
| `connect-src` | `https://license.sdk.pdf.net`, and `https://cdn.sdk.pdf.net` for the console to say why a license key was refused |
| `img-src` | `blob:` `data:` |

## Placing it

Place it as any component is placed, on a page, in a drawer or under a tab:

```yaml
- kind: Ui.Placement
  fill: true
  element:
    kind: Ui.Component
    component: !ref SdkPdf.editor
    props:
      url: { path: "/api/documents/{id}", pathParams: { id: !cel "params.id" } }
      licenseKey: !cel "variables.pdfLicenseKey"
```

| Prop | |
| --- | --- |
| `url` | the document's address, a `Ui.RequestTarget`: `telo check` holds its path variables, and each value is percent-encoded. While it does not resolve, the editor says "No document is chosen" |
| `licenseKey` | the vendor's key. An open document keeps the key it was opened with; another one applies at the next opening |

Under `fill: true` the editor takes the room left on the page, else it is `40rem` tall. Declare the
key's variable with the module's shape, so a malformed one stops the application from starting:

```yaml
variables:
  pdfLicenseKey: { env: PDF_LICENSE_KEY, type: string, $ref: "telo://SdkPdf/LicenseKey" }
```

## Where to keep the documents

- **On one host**: `BlobFs.Store`, a directory.
- **On several hosts**: `S3.Bucket`, with `Blob.Put` and `Blob.Get` in place of `BlobFs.Put` and
  `BlobFs.Get`. A directory keeps its promise only among processes on one filesystem.

Both refuse a conditional write the document has moved past, which the editor depends on.

## The routes it needs

The editor sends two requests to `url`: a `GET`, answered `200` with an `ETag`, and a `PUT` carrying
`If-Match`, answered `204` with the new `ETag` or `412`. The `PUT` must be answered at `url` itself: a
redirect is a failed save. This is a whole API for it, with an upload
route in front:

```yaml
# POST creates a document under a fresh id; GET answers its bytes with their
# ETag; PUT replaces them only while the document still holds the ETag sent.
kind: Http.Api
metadata: { name: documentsApi }
routes:
  - request:
      path: /
      method: POST
      schema: { body: { x-telo-type: { name: Telo.Stream, of: Telo.Bytes } } }
    maxBodyBytes: 53477376            # the part bound plus room for the multipart envelope
    inputs:
      id: !cel "uuidv4()"
      body: !cel "request.body"
      contentType: !cel "request.headers['content-type']"
    handler:
      kind: Telo.Sequence
      inputType:
        kind: Telo.JsonSchema
        schema:
          type: object
          required: [id, body, contentType]
          properties:
            id: { type: string }
            body: { x-telo-type: { name: Telo.Stream, of: Telo.Bytes } }
            contentType: { type: string }
      steps:
        - name: part
          invoke: { kind: Multipart.ReadPart }
          inputs:
            input: !cel "inputs.body"
            contentType: !cel "inputs.contentType"
            name: file
            maxPartBytes: 52428800
        - name: stored
          invoke: { kind: BlobFs.Put, store: !ref documents }
          inputs:
            key: !interpolate "documents/${{ inputs.id }}"
            content: !cel "steps.part.result.content"
            contentType: application/pdf
            maxBytes: 52428800
      outputs: { id: !cel "inputs.id" }
    returns:
      - status: 201
        headers: { Location: !interpolate "/api/documents/${{ result.id }}" }
        content:
          application/json: { body: { id: !cel "result.id" } }
    catches:
      - when: !cel "error.code == 'ERR_MULTIPART_PART_MISSING' || error.code == 'ERR_MULTIPART_MALFORMED'"
        status: 400
        content: { application/problem+json: {} }
      - when: !cel "error.code == 'ERR_MULTIPART_LIMIT_EXCEEDED' || error.code == 'ERR_BLOB_TOO_LARGE'"
        status: 413
        content: { application/problem+json: {} }
  - request:
      path: "/{id}"
      method: GET
      schema:
        params:
          type: object
          required: [id]
          properties: { id: { type: string, pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*(/[A-Za-z0-9][A-Za-z0-9._-]*)*$" } }
    inputs: { key: !interpolate "documents/${{ request.params.id }}", maxBytes: 104857600 }
    handler: { kind: BlobFs.Get, store: !ref documents }
    returns:
      - status: 200
        mode: stream
        headers: { ETag: !cel "result.etag" }
        content: { application/pdf: { encoder: { kind: Octet.Encoder } } }
    catches:
      - { when: !cel "error.code == 'ERR_BLOB_NOT_FOUND'", status: 404, content: { application/problem+json: {} } }
      - { when: !cel "error.code == 'ERR_BLOB_TOO_LARGE'", status: 500, content: { application/problem+json: {} } }
  - request:
      path: "/{id}"
      method: PUT
      schema:
        params:
          type: object
          required: [id]
          properties: { id: { type: string, pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*(/[A-Za-z0-9][A-Za-z0-9._-]*)*$" } }
        headers: { type: object, required: [if-match], properties: { if-match: { type: string, minLength: 1 } } }
        body: { x-telo-type: { name: Telo.Stream, of: Telo.Bytes } }
    maxBodyBytes: 104857600           # twice the upload bound: every incremental save appends
    inputs:
      key: !interpolate "documents/${{ request.params.id }}"
      content: !cel "request.body"
      contentType: application/pdf
      maxBytes: 104857600
      ifMatch: !cel "request.headers['if-match']"
    handler: { kind: BlobFs.Put, store: !ref documents }
    returns:
      - status: 204
        headers: { ETag: !cel "result.etag" }
    catches:
      - { when: !cel "error.code == 'ERR_BLOB_PRECONDITION_FAILED'", status: 412, content: { application/problem+json: {} } }
      - { when: !cel "error.code == 'ERR_BLOB_TOO_LARGE'", status: 413, content: { application/problem+json: {} } }
```

`BlobFs` is `blob-fs`, `Multipart` `multipart` and `Octet` `octet-codec`. The server streams PDF
bodies instead of refusing their media type:

```yaml
kind: Http.Server
metadata: { name: server }
listen:
  port: !cel "ports.http"
contentTypeParsers:
  - { contentType: application/pdf, stream: true }
mounts:
  - { path: /api/documents, mount: !ref documentsApi }
```

- **Put `authentication:` on the documents mount.** The recipe leaves it out for brevity: as written,
  whoever reaches the application reads and replaces every document.
- **`If-Match` is required and never empty.** Left out or empty, the `PUT` is a `400` naming the header;
  an optional one would let a client replace a document it has not seen.
- **`If-Match` is read as `Crud.Api` reads it**: `*`, or a list of entity-tags compared strongly. A weak
  tag never matches, so **a proxy that weakens entity-tags** (one compressing responses, often) **makes
  every save a `412`**.
- **The `PUT` takes twice the upload's bound.** A save appends to the file, so a document grows each time
  it is opened, edited and saved.

An upload form beside the editor, which follows the page's `?doc=`:

```yaml
kind: Ui.Page
metadata: { name: review }
path: /review
title: Review
query: { doc: { type: string } }
children:
  - kind: Ui.Columns
    children:
      - kind: Ui.Form
        model:
          kind: Telo.JsonSchema
          schema:
            type: object
            required: [file]
            properties:
              file: { title: Contract, x-telo-type: { name: Telo.Stream, of: Telo.Bytes } }
        fields:
          - { kind: Ui.FileField, property: file, display: dropzone, mediaTypes: [application/pdf], maxBytes: 52428800 }
        onSubmit:
          mutation:
            kind: Ui.Mutation
            inputModel:
              kind: Telo.JsonSchema
              schema:
                type: object
                required: [file]
                properties: { file: { x-telo-type: { name: Telo.Stream, of: Telo.Bytes } } }
            outputModel:
              kind: Telo.JsonSchema
              schema: { type: object, required: [id], properties: { id: { type: string } } }
            url: /api/documents
          label: Upload
          inputs: { file: !cel "values.file" }
        onSuccess:
          - { kind: Ui.Navigate, href: { path: !ref review, queryParams: { doc: !cel "result.id" } } }
      - kind: Ui.Placement
        fill: true
        element:
          kind: Ui.Component
          component: !ref SdkPdf.editor
          props:
            url: { path: "/api/documents/{id}", pathParams: { id: !cel "has(query.doc) ? query.doc : ''" } }
            licenseKey: !cel "variables.pdfLicenseKey"
```

## What it does

**Editing.** Text, annotations and form fields are changed in place. The bar holds Save, Undo, Redo,
and the tools Select and Add text. It is not configured from the manifest, and its texts are English.

**Unsaved edits** hold the page as an unsaved form does: another page, another value of its path
variables, closing the drawer or opening another record in it asks first. Choosing to leave drops them.

**A save** sends the PDF's bytes, never field values or annotations as data. It appends the changes to
the file. Sign last: a digital signature made before an edit may no longer be valid, and with a trial key
a text edit was seen to break one. One save runs at a time;
editing goes on meanwhile, and an edit made during a save stays unsaved. "Download my version" is offered
while one is in flight.

**Every request has a deadline**: 30 seconds for the address to answer a read, and 15 minutes for the
document itself, loaded or saved. One that passes counts as no answer. Leaving or discarding the
document stops the editor sending anything more for it; a `PUT` already sent may still be stored.

**A conflict** (`412`): someone else saved the document. The edits are kept and Save is off. "Download
my version" writes them to a file; Reload drops them and opens the stored document.

**Any other failed save** keeps the edits and says "The document could not be saved" with the status,
offering Retry and "Download my version". A save whose answer was lost may have been stored, so the
next one first reads the address's `ETag`: unchanged, it sends the document as it is now; changed, it
repeats the lost save, which the store answers as the save it was, and then sends the edits made since.

**A repeat that is not stored** and is not a `412` brings Reload beside Retry and "Download my version":
the stored document is no longer the one last loaded or saved here. Reload drops the edits and opens it.
After no answer, a `5xx`, a `401`, a `408` or a `429` the save may still be the stored one, so Retry reads the `ETag`
and repeats it again. After any other answer Retry sends the document as it is now under the `ETag` of
the last load or save, which is a `412` unless the stored document is that one again.

**Another document chosen while edits are unsaved** (the page's query moved on): the editor keeps the
one it has, says "The page now shows another document", and offers Discard and "Download my version". A
save goes to the document the edits were made in, and then the chosen one opens.

**A document it cannot open:**

| It says | When |
| --- | --- |
| No document is chosen | `url` does not resolve |
| This document does not exist | a `404` |
| This address cannot save documents | a `200` with no `ETag` |
| This file is not a PDF document | the SDK cannot open the bytes, a password-protected PDF included |
| The document could not be loaded, with the status and Retry | anything else |
| The PDF SDK could not be loaded | the vendor's servers cannot be reached, or refuse the license key; the browser's console says which. Reload the page to try again |
