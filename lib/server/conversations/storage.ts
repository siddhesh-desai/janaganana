import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { query } from "./db";
let storageClient: S3Client | undefined;
const client = () =>
  (storageClient ??= new S3Client({
    endpoint: process.env.AUDIO_STORAGE_ENDPOINT,
    region: process.env.AUDIO_STORAGE_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.AUDIO_STORAGE_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AUDIO_STORAGE_SECRET_ACCESS_KEY!,
    },
  }));
const bucket = () => process.env.AUDIO_STORAGE_BUCKET!;
export async function putAudio(
  id: string,
  epoch: string,
  sequence: number,
  data: Buffer,
) {
  const hash = createHash("sha256").update(data).digest("hex");
  const key = `${id}/${epoch}/${sequence}-${hash}.pcm`;
  const existing = await query(
    "SELECT hash FROM conversation_audio WHERE conversation_id=$1 AND epoch=$2 AND sequence=$3",
    [id, epoch, sequence],
  );
  if (existing.rowCount) {
    if (existing.rows[0].hash !== hash)
      throw new Error("Audio sequence changed");
    return;
  }
  const usage = await query(
    "SELECT COALESCE(sum(size),0)::bigint AS bytes FROM conversation_audio WHERE conversation_id=$1",
    [id],
  );
  if (Number(usage.rows[0].bytes) + data.length > 115200000)
    throw new Error("One-hour audio budget reached");
  await client().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: data,
      ContentType: "application/octet-stream",
    }),
  );
  await query(
    "INSERT INTO conversation_audio(conversation_id,epoch,sequence,object_key,hash,size) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
    [id, epoch, sequence, key, hash, data.length],
  );
}
export async function readAudio(key: string) {
  const r = await client().send(
    new GetObjectCommand({ Bucket: bucket(), Key: key }),
  );
  return Buffer.from(await r.Body!.transformToByteArray());
}
export async function deleteAudio(key: string) {
  await client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}
