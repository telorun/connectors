# Contract desk

Edit PDF contracts in the browser and save them back: the editor of
[`sdk-pdf`](../sdk-pdf/) over an API that keeps each document as a file. A sample contract is there
to open at once, and documents you upload open beside the upload form.

## Run it

With the [`telo` CLI](https://telo.run) installed, from a checkout of this repository:

```bash
pnpm install
cd pdf-net/demo
telo run ./telo.yaml
```

It opens <http://localhost:8080> in your browser once it listens, and logs the address.

## The license key

The editor needs a key of [sdk.pdf.net](https://sdk.pdf.net). Using one, a trial key included, accepts
the vendor's [CDN license](https://sdk.pdf.net/legal/cdn-license) and [terms](https://sdk.pdf.net/terms).

- **Without one of your own**, the first start requests a trial key from `api.sdk.pdf.net` and keeps the
  answer in `data/trial-key.json`, which later starts use. The request carries nothing of yours but its IP
  address. A trial key marks every page with a watermark, the saved files included, and is not for
  production or for other people to use. `claim_url` in that file claims the key for an account: keep the file to yourself.
- **With your own**, from their [dashboard](https://sdk.pdf.net/dashboard/) under "License keys", set it
  before the start. No trial key is then requested:

  ```bash
  export PDF_LICENSE_KEY=<your license key>
  ```

  A malformed key stops the start, an empty one too: `unset PDF_LICENSE_KEY` goes back to the trial key.

When no trial key can be obtained — no network, or too many requested from yours — the log says why and the
application runs without the editor: you can upload PDFs and download them again. The next start asks again.

| Variable | | Default |
| --- | --- | --- |
| `PDF_LICENSE_KEY` | the license key; it is public, and reaches the browser | none: a trial key |
| `PDF_TRIAL_KEY_DIRECTORY` | the directory `trial-key.json` is kept in | `data` |
| `PDF_TRIAL_KEY_URL` | where a trial key is requested | `https://api.sdk.pdf.net/trial-keys` |
| `PORT` | the port it listens on | `8080` |
| `PUBLIC_URL` | the address it is reached at, an origin such as `https://contracts.example.com`; the browser opens it | none: `http://localhost:<PORT>` |
| `DOCUMENT_ROOT` | the directory the documents are kept in | `data/documents` |

Delete `data/` to start over with a fresh sample and a new trial key.

## Where documents go

The start page and the Review page say this to whoever uploads:

- **Your server.** An uploaded PDF is kept as a file under `DOCUMENT_ROOT`, on the machine running the
  application.
- **pdf.net.** The browser loads the editor from `cdn.sdk.pdf.net` and reports
  each opened document to `license.sdk.pdf.net`: the key, the viewer's IP address and possibly the page's
  address. The PDF and its contents are not sent, by the
  [vendor's license](https://sdk.pdf.net/legal/cdn-license).

## Try this

These need the editor. The upload in step 5 works without it.

1. **Edit and save.** Press "Open the sample contract". Click a line and change it, or press
   "Add text", click on the page and type. Fill in "Client name". Press Save.
2. **Reload the page.** Your changes are there.
3. **Save a stale copy.** Open <http://localhost:8080/documents/sample> in two tabs. Edit and save in the
   first, then edit and save in the second. The second save is refused and its edits stay: "Download my
   version" keeps them as a file, Reload opens what the first tab saved.
4. **Leave with unsaved edits.** Edit, then press Review in the header. The page asks first.
5. **Upload your own.** On Review, choose `sample-contract.pdf` from this directory or any PDF up to
   50 MiB, and press Upload. It opens beside the form, and at `/documents/<id>` with the `doc` of the
   page's address as its id.
6. **Upload another mid-edit.** Edit the document on Review, then upload a second one. The editor keeps
   the first with your edits; Save stores them and then opens the second.

It listens on every network interface, as an application with a public address must, and it has no sign-in:
whoever reaches the port can read and change every document. Put `authentication:` on the `/api/documents`
mount before you run it on a network you do not trust or give it a public address.
