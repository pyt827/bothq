import crypto from "node:crypto";

export function computeGithubWebhookSignature(
  rawBody: string | Buffer,
  secret: string
): string {
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(rawBody);
  return `sha256=${hmac.digest("hex")}`;
}

export function verifyGithubWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined
): boolean {
  if (!signatureHeader || !secret) return false;

  const trimmedHeader = signatureHeader.trim();
  if (!trimmedHeader.startsWith("sha256=")) return false;

  const receivedHex = trimmedHeader.slice("sha256=".length);
  if (!/^[a-f0-9]{64}$/i.test(receivedHex)) return false;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "hex");
  const receivedBuf = Buffer.from(receivedHex, "hex");
  if (expectedBuf.length !== receivedBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function extractAgentRoundFromComment(body?: string | null): number {
  if (!body) return 0;
  const regex = /<!--\s*bothq-agent-round:(\d+)\s*-->/g;
  let maxRound = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > maxRound) {
      maxRound = parsed;
    }
  }
  return maxRound;
}
