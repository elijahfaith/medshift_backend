import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { CloudinaryService } from './cloudinary/cloudinary.service';
import { inProduction } from './config/env';

const uploadDir = join(process.cwd(), 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

export const IMAGE_FILES = /\.(jpg|jpeg|png|webp|heic|heif)$/i;
export const CV_FILES = /\.(pdf|doc|docx)$/i;
export const DOCUMENT_FILES = /\.(pdf|jpg|jpeg|png)$/i;

export function singleFile(allowed: RegExp, maxMb: number, message: string) {
  return FileInterceptor('file', {
    storage: diskStorage({
      destination: uploadDir,
      filename: (_req, file, cb) =>
        cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) =>
      allowed.test(file.originalname)
        ? cb(null, true)
        : cb(new BadRequestException(message), false),
  });
}

/** Stores an upload on Cloudinary. Local disk is a development fallback only: Render wipes it. */
export async function storeUpload(
  cloudinary: CloudinaryService,
  req: any,
  file: any,
  folder: string,
  type: 'image' | 'auto',
): Promise<string> {
  if (!file) throw new BadRequestException('A file is required.');
  const url = await cloudinary.upload(file.path, folder, type);
  if (url) return url;
  if (inProduction()) {
    fs.rmSync(file.path, { force: true });
    throw new ServiceUnavailableException(
      'File storage is unavailable right now. Please try again shortly.',
    );
  }
  return `${req.protocol}://${req.get('host')}/uploads/${file.filename}`;
}
