---
sidebar_label: Deploying
---

# Deploying

Telo ships no Lambda-specific packaging tool. The flow is `telo install` + `cp` + `zip` (or `docker build`), then your usual AWS deploy tool.

Working examples to start from: [`examples/aws/lambda/`](https://github.com/telorun/telo/tree/main/examples/aws/lambda) (one per handler kind, plus a multi-kind setup).

## One Lambda

**1. Author the manifest** with one `Telo.Application`, your handler resources, and one `Lambda.Function` listing them as `handlers:`. Name the Function `main`: that is what the bootstraps call. Leave it out of `targets:` — it is called once per event, not started, and `telo check` rejects it there.

```yaml
kind: Telo.Application
metadata: { name: my-lambda, version: 1.0.0 }
imports:
  Lambda: oci://ghcr.io/telorun/aws/lambda@0.9.0
---
kind: Lambda.HttpApi
metadata: { name: Web }
routes: [ ... ]
---
kind: Lambda.Function
metadata: { name: main }
handlers:
  - !ref Web
```

**2. Install dependencies** hermetically into `.telo/npm/`:

```bash
telo install ./telo.yaml
```

Same command Telo uses for any deployment — pre-downloads everything the manifest depends on, so the Lambda never hits the network at boot.

**3. Pick a runtime model and copy the matching bootstrap.**

**Managed Node (`nodejs24.x`)** — AWS invokes your exported handler per event:

```bash
cp node_modules/@telorun/lambda/managed.mjs ./index.mjs
```

Point AWS at `index.handler`. Use this unless you have a specific reason not to.

**Custom (`provided.al2023` or container image)** — the bootstrap runs the event loop itself, after starting whatever the application lists in `targets:`:

```bash
cp node_modules/@telorun/lambda/custom.mjs ./bootstrap
chmod +x ./bootstrap
```

**The manifest is identical** in both cases — you can swap models by recopying the other bootstrap and redeploying.

**4. Package.**

Zip target:

```bash
zip -r function.zip telo.yaml index.mjs .telo node_modules
```

Swap `index.mjs` for `bootstrap` if you copied the custom bootstrap.

Image target:

```dockerfile
FROM telorun/lambda-node-managed:latest
COPY telo.yaml ${LAMBDA_TASK_ROOT}/
COPY .telo/ ${LAMBDA_TASK_ROOT}/.telo/
```

`telorun/lambda-node-managed` (and `telorun/lambda-node-custom` for the custom variant) extends the AWS Lambda base image with Telo's runtime pre-installed at `${LAMBDA_TASK_ROOT}`. Your Dockerfile only adds the manifest and the install root. The `-node-` segment flags the kernel runtime baked in, reserving the namespace for future `telorun/lambda-rust-*` images. Pin to an exact version (`telorun/lambda-node-managed:1.0.0`) for reproducible builds; `latest` rolls with each `@telorun/lambda` release.

**5. Deploy** with `aws lambda update-function-code`, SAM, CDK, Terraform, Serverless, or your own pipeline. The deployment template's job:

- Set the AWS runtime (`nodejs24.x` for managed, `provided.al2023` for custom).
- Configure event source mappings (API Gateway, SQS event source mapping, EventBridge target, etc.) matching the handler kinds in your manifest.
- Set the IAM role with the permissions your handlers need.
- For container images: point the image URI at your ECR repo (built from the Dockerfile above).

## Multiple Lambdas in one project

Each Lambda is its own AWS function with its own ARN, IAM role, and scaling profile. Write **one Telo.Application manifest per Lambda** and package each independently — Telo doesn't ship a one-image-many-Lambdas mode.

```
project/
├── apps/
│   ├── webhook-receiver/
│   │   └── telo.yaml
│   └── order-processor/
│       └── telo.yaml
└── shared/
    └── biz-logic/         # imported via an imports: entry from both apps
```

Run the five-step flow above per app. Shared code goes through an `imports:` entry (in the manifest) or a Lambda Layer (on the AWS side).

## SAM example (managed mode)

```yaml
Resources:
  WebhookReceiver:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: ./apps/webhook-receiver/build/
      Handler: index.handler
      Runtime: nodejs24.x
      Events:
        HttpApi:
          Type: HttpApi
          Properties:
            ApiId: !Ref WebApi
            Method: ANY
            Path: /{proxy+}
```

The build step (run before `sam deploy`):

```bash
cd apps/webhook-receiver
telo install ./telo.yaml
mkdir -p ./build
cp node_modules/@telorun/lambda/managed.mjs ./build/index.mjs
cp -r telo.yaml .telo node_modules ./build/
```

## Upgrading from 0.15 and earlier

`Lambda.Function` used to be a service that polled AWS itself under a custom runtime. It is now an operation, and the polling lives in the bootstrap:

- Remove the Function from `targets:`.
- Custom runtime: copy `custom.mjs` again. A `bootstrap` from an earlier version exits without serving an event.

## Known limitations

- **SnapStart** isn't supported.
- **`targets:` under a managed runtime** — `managed.mjs` initialises resources but does not run targets; only the custom bootstrap does.
- **Lambda Extensions** — only basic `SIGTERM` handling is wired up; no log-shipping or OpenTelemetry extension hooks yet.
