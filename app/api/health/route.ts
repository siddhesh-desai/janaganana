export function GET() {
  return Response.json({
    status: "ok",
    version: "0.1.0",
    extraction: "local-rules-v1",
    cloudExtraction: false,
    syntheticOnly: true,
  });
}
