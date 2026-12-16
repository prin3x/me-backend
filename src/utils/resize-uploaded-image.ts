import {
  CallHandler,
  ExecutionContext,
  Logger,
  NestInterceptor,
  Type,
  mixin,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import { Observable, from } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import * as sharp from 'sharp';

const logger = new Logger('ResizeUploadedImage');

/** Formats we re-encode in their own format. GIF (may be animated) and SVG
 *  are left alone, as is anything that isn't an image (e.g. PDFs). */
const RESIZABLE = new Set(['jpeg', 'png', 'webp']);

/** Images that already fit are still re-compressed above this size. */
const HEAVY_BYTES = 1024 * 1024;

export type ResizeResult =
  | {
      status: 'resized';
      before: number;
      after: number;
      width: number;
      height: number;
    }
  | { status: 'unchanged'; reason: string };

/**
 * Shrinks an uploaded image in place so it fits inside maxSize × maxSize,
 * keeping its format and file name (the path is stored in the database).
 * Photos are turned upright using their EXIF orientation first.
 *
 * Images that already fit and are under 1 MB are left untouched. Never
 * throws: if anything goes wrong the original upload is kept, and the file
 * is only replaced when the new version is actually smaller.
 */
export async function resizeUploadedImage(
  filePath: string,
  maxSize: number,
): Promise<ResizeResult> {
  let tmpPath: string | undefined;
  try {
    const input = await fs.readFile(filePath);
    const meta = await sharp(input).metadata();
    if (!meta.format || !RESIZABLE.has(meta.format)) {
      return {
        status: 'unchanged',
        reason: `format ${meta.format ?? 'unknown'}`,
      };
    }
    // Leave images that already fit and aren't heavy exactly as uploaded:
    // re-encoding a fine JPEG would only cost quality for a few bytes.
    const fits =
      (meta.width ?? Infinity) <= maxSize &&
      (meta.height ?? Infinity) <= maxSize;
    if (fits && input.length <= HEAVY_BYTES) {
      return { status: 'unchanged', reason: 'already small' };
    }

    let pipeline = sharp(input)
      .rotate() // apply EXIF orientation, then drop it
      .resize({
        width: maxSize,
        height: maxSize,
        fit: 'inside',
        withoutEnlargement: true,
      });
    if (meta.format === 'jpeg') {
      pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
    } else if (meta.format === 'png') {
      pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
    } else {
      pipeline = pipeline.webp({ quality: 80 });
    }

    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    if (data.length >= input.length) {
      return { status: 'unchanged', reason: 'already small' };
    }

    // Write next to the original, then swap, so a crash never leaves a
    // half-written image behind.
    tmpPath = `${filePath}.resizing`;
    await fs.writeFile(tmpPath, data);
    await fs.rename(tmpPath, filePath);
    tmpPath = undefined;
    return {
      status: 'resized',
      before: input.length,
      after: data.length,
      width: info.width,
      height: info.height,
    };
  } catch (e) {
    logger.warn(
      `Kept original ${filePath}: ${e instanceof Error ? e.message : e}`,
    );
    if (tmpPath) await fs.unlink(tmpPath).catch(() => undefined);
    return { status: 'unchanged', reason: 'error' };
  }
}

/** All files multer attached to the request (single, array or fields). */
function uploadedFiles(req: any): Express.Multer.File[] {
  const files: Express.Multer.File[] = [];
  if (req?.file) files.push(req.file);
  if (Array.isArray(req?.files)) files.push(...req.files);
  else if (req?.files && typeof req.files === 'object') {
    for (const list of Object.values(req.files)) {
      if (Array.isArray(list)) files.push(...(list as Express.Multer.File[]));
    }
  }
  return files;
}

/**
 * Interceptor that resizes images saved by a preceding FileInterceptor /
 * FileFieldsInterceptor before the route handler runs:
 *
 *   @UseInterceptors(FileInterceptor('image'), ResizeUploadedImages(400))
 */
export function ResizeUploadedImages(maxSize: number): Type<NestInterceptor> {
  class ResizeUploadedImagesInterceptor implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
      const req = context.switchToHttp().getRequest();
      const files = uploadedFiles(req).filter((f) => f?.path);
      return from(
        Promise.all(
          files.map(async (file) => {
            const result = await resizeUploadedImage(file.path, maxSize);
            if (result.status === 'resized') {
              file.size = result.after;
              logger.log(
                `${file.path}: ${Math.round(
                  result.before / 1024,
                )} KB → ${Math.round(result.after / 1024)} KB (${
                  result.width
                }×${result.height})`,
              );
            }
          }),
        ),
      ).pipe(switchMap(() => next.handle()));
    }
  }
  return mixin(ResizeUploadedImagesInterceptor);
}

/** Longest side, in pixels, per kind of upload. */
export const IMAGE_MAX_SIZE = {
  staffPhoto: 400, // shown as 50px avatars and on the profile page
  content: 1600, // posts, rooms, editor images (matches the existing-upload shrink)
  banner: 1600, // home-page carousel, shown full width
} as const;
