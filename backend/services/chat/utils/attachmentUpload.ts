import Busboy from "@fastify/busboy";
import type { Request } from "express";
import path from "node:path";
import { PDFParse } from "pdf-parse";

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENT_TEXT = 80_000;
export const MAX_ATTACHMENTS_PER_TURN = 3;

export type ParsedAttachment = {
  name: string;
  kind: "document" | "image";
  mimeType: string;
  size: number;
  extractedText: string;
  pageCount?: number;
  buffer?: Buffer;
};

export class AttachmentInputError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function safeName(value: string) {
  const name = path.basename(value).replace(/[\u0000-\u001f<>:"/\\|?*]+/g, "_").trim();
  return name.slice(0, 160) || "attachment";
}

function isTextFile(name: string, mimeType: string) {
  const extension = path.extname(name).toLowerCase();
  return mimeType.startsWith("text/") || mimeType === "application/json" ||
    [".txt", ".md", ".markdown", ".csv", ".json", ".log"].includes(extension);
}

function isPdfFile(name: string, mimeType: string) {
  return mimeType === "application/pdf" || path.extname(name).toLowerCase() === ".pdf";
}

function isImageFile(name: string, mimeType: string) {
  return ["image/jpeg", "image/png", "image/webp"].includes(mimeType) ||
    /\.(jpe?g|png|webp)$/i.test(name);
}

function validImageBytes(buffer: Buffer, mimeType: string) {
  if (mimeType === "image/jpeg") return buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (mimeType === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
}

async function extractText(buffer: Buffer, name: string, mimeType: string) {
  if (isImageFile(name, mimeType)) {
    const normalizedMime = /\.jpe?g$/i.test(name) ? "image/jpeg" : /\.png$/i.test(name) ? "image/png" : /\.webp$/i.test(name) ? "image/webp" : mimeType;
    if (!validImageBytes(buffer, normalizedMime)) throw new AttachmentInputError("This file is not a valid JPEG, PNG or WebP image.");
    return { text: "", kind: "image" as const, mimeType: normalizedMime, buffer };
  }
  if (isPdfFile(name, mimeType)) {
    if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new AttachmentInputError("This file is not a valid PDF.");
    }
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      const pages = result.pages
        .map((page) => `[Page ${page.num}]\n${page.text.trim()}`)
        .filter((page) => page.length > 8);
      return { text: pages.join("\n\n").trim(), pageCount: result.total, kind: "document" as const, mimeType: "application/pdf" };
    } catch {
      throw new AttachmentInputError("This PDF could not be read. Password-protected or image-only PDFs are not supported yet.");
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  }

  if (!isTextFile(name, mimeType)) {
    throw new AttachmentInputError("Only PDF, TXT, Markdown, CSV, JSON, JPEG, PNG and WebP files are supported.");
  }
  if (buffer.includes(0)) throw new AttachmentInputError("This text file contains unsupported binary data.");
  return { text: buffer.toString("utf8").trim(), kind: "document" as const, mimeType };
}

async function readMultipart(req: Request) {
  return new Promise<{ name: string; mimeType: string; buffer: Buffer }>((resolve, reject) => {
    let fileCount = 0;
    let fieldCount = 0;
    let fileName = "";
    let mimeType = "application/octet-stream";
    let chunks: Buffer[] = [];
    let size = 0;
    let failed = false;
    const contentType = req.get("content-type");
    if (!contentType) {
      reject(new AttachmentInputError("Upload the attachment as multipart form data."));
      return;
    }
    const parser = Busboy({
      headers: { ...req.headers, "content-type": contentType },
      limits: { files: 1, fields: 2, fileSize: MAX_ATTACHMENT_BYTES },
    });
    const fail = (error: Error) => {
      if (failed) return;
      failed = true;
      reject(error);
    };
    parser.on("field", () => {
      fieldCount += 1;
      if (fieldCount > 2) fail(new AttachmentInputError("Too many form fields."));
    });
    parser.on("file", (field, stream, filename, _encoding, fileMimeType) => {
      fileCount += 1;
      if (field !== "file" || fileCount > 1) {
        stream.resume();
        fail(new AttachmentInputError("Send exactly one file in the file field."));
        return;
      }
      fileName = safeName(filename);
      mimeType = (fileMimeType || "application/octet-stream").toLowerCase();
      stream.on("limit", () => fail(new AttachmentInputError("Attachments must be 5 MB or smaller.", 413)));
      stream.on("data", (chunk: Buffer) => {
        size += chunk.length;
        chunks.push(chunk);
      });
    });
    parser.once("filesLimit", () => fail(new AttachmentInputError("Send one attachment at a time.")));
    parser.once("error", (error) => fail(error instanceof Error ? error : new Error("Multipart upload failed")));
    parser.once("finish", () => {
      if (failed) return;
      if (!fileName || !size) {
        fail(new AttachmentInputError("Choose a non-empty file."));
        return;
      }
      resolve({ name: fileName, mimeType, buffer: Buffer.concat(chunks) });
    });
    req.pipe(parser);
  });
}

export async function parseAttachmentUpload(req: Request): Promise<ParsedAttachment> {
  const contentType = req.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data")) {
    throw new AttachmentInputError("Upload the attachment as multipart form data.");
  }
  const file = await readMultipart(req);
  const extracted = await extractText(file.buffer, file.name, file.mimeType);
  if (extracted.kind === "document" && !extracted.text) throw new AttachmentInputError("No readable text was found in this file.");
  if (extracted.text.length > MAX_ATTACHMENT_TEXT) {
    throw new AttachmentInputError("This file contains too much text. Please upload a smaller document or split it into parts.", 413);
  }
  return {
    name: file.name,
    kind: extracted.kind,
    mimeType: extracted.mimeType,
    size: file.buffer.length,
    extractedText: extracted.text,
    pageCount: extracted.pageCount,
    ...(extracted.kind === "image" ? { buffer: extracted.buffer } : {}),
  };
}
