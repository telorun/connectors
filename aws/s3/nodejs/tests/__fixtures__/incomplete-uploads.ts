import { ListMultipartUploadsCommand } from "@aws-sdk/client-s3";
import type { KindRef, ResourceContext } from "@telorun/sdk";
import type { S3BucketResource } from "../../src/s3-bucket-controller.js";

interface CountManifest {
  metadata: { name: string };
  bucket: S3BucketResource | KindRef<S3BucketResource>;
}

class CountUploads {
  constructor(
    private readonly manifest: CountManifest,
    private readonly ctx: ResourceContext,
  ) {}

  async invoke({ prefix }: { prefix: string }): Promise<{ count: number }> {
    const { name } = this.manifest.metadata;
    const bucket = this.ctx.resolveRef(
      this.manifest.bucket,
      (value): value is S3BucketResource =>
        typeof (value as S3BucketResource | undefined)?.getClient === "function",
      () => `IncompleteUploads.Count "${name}": 'bucket'`,
      "S3.Bucket",
    );
    const { Uploads = [] } = await bucket
      .getClient()
      .send(new ListMultipartUploadsCommand({ Bucket: bucket.bucketName, Prefix: prefix }));
    return { count: Uploads.length };
  }
}

export const Count = {
  create: async (resource: CountManifest, ctx: ResourceContext): Promise<CountUploads> =>
    new CountUploads(resource, ctx),
};
