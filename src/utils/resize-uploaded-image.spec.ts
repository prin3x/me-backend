import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { lastValueFrom, of } from 'rxjs';
import * as sharp from 'sharp';
import {
  ResizeUploadedImages,
  resizeUploadedImage,
} from './resize-uploaded-image';

/** Random-pixel image (compresses badly, like a real photo). */
function noise(width: number, height: number) {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 7919) % 251;
  return sharp(raw, { raw: { width, height, channels: 3 } });
}

describe('resizeUploadedImage', () => {
  let dir: string;
  const file = (name: string) => path.join(dir, name);

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'resize-test-'));
  });
  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('shrinks a large photo to fit, keeping its format and path', async () => {
    const p = file('big.jpg');
    await noise(3000, 2000).jpeg({ quality: 95 }).toFile(p);
    const before = (await fs.stat(p)).size;

    const result = await resizeUploadedImage(p, 1200);

    expect(result.status).toBe('resized');
    const meta = await sharp(p).metadata();
    expect(meta.format).toBe('jpeg');
    expect([meta.width, meta.height]).toEqual([1200, 800]);
    expect((await fs.stat(p)).size).toBeLessThan(before);
    expect(await fs.readdir(dir)).toEqual(['big.jpg']); // no temp file left
  });

  it('turns sideways phone photos upright (EXIF orientation)', async () => {
    const p = file('phone.jpg');
    // Stored landscape 3000×2000 with "rotate 90°" in EXIF = portrait photo.
    await noise(3000, 2000)
      .jpeg({ quality: 95 })
      .withMetadata({ orientation: 6 })
      .toFile(p);

    await resizeUploadedImage(p, 1200);

    const meta = await sharp(p).metadata();
    expect([meta.width, meta.height]).toEqual([800, 1200]);
    expect(meta.orientation).toBeUndefined();
  });

  it('keeps PNG as PNG', async () => {
    const p = file('big.png');
    await noise(2000, 2000).png().toFile(p);
    await resizeUploadedImage(p, 400);
    const meta = await sharp(p).metadata();
    expect(meta.format).toBe('png');
    expect([meta.width, meta.height]).toEqual([400, 400]);
  });

  it('leaves an already-small image alone', async () => {
    const p = file('small.png');
    await sharp({
      create: { width: 50, height: 50, channels: 3, background: '#336699' },
    })
      .png()
      .toFile(p);
    const before = await fs.readFile(p);

    const result = await resizeUploadedImage(p, 400);

    expect(result.status).toBe('unchanged');
    expect(await fs.readFile(p)).toEqual(before);
  });

  it('re-compresses a heavy photo that already fits (over 1 MB)', async () => {
    const p = file('heavy.jpg');
    await noise(1150, 1150).jpeg({ quality: 100 }).toFile(p);
    const before = (await fs.stat(p)).size;
    expect(before).toBeGreaterThan(1024 * 1024);

    const result = await resizeUploadedImage(p, 1200);

    expect(result.status).toBe('resized');
    const meta = await sharp(p).metadata();
    expect([meta.width, meta.height]).toEqual([1150, 1150]); // size kept
    expect((await fs.stat(p)).size).toBeLessThan(before);
  });

  it('leaves a small JPEG untouched (no needless quality loss)', async () => {
    const p = file('avatar.jpg');
    await noise(300, 300).jpeg({ quality: 95 }).toFile(p);
    const before = await fs.readFile(p);
    const result = await resizeUploadedImage(p, 400);
    expect(result).toEqual({ status: 'unchanged', reason: 'already small' });
    expect(await fs.readFile(p)).toEqual(before);
  });

  it('skips GIFs (may be animated)', async () => {
    const p = file('anim.gif');
    await noise(800, 800).gif().toFile(p);
    const before = await fs.readFile(p);
    const result = await resizeUploadedImage(p, 100);
    expect(result).toEqual({ status: 'unchanged', reason: 'format gif' });
    expect(await fs.readFile(p)).toEqual(before);
  });

  it('never breaks an upload: non-images and corrupt files are kept', async () => {
    const pdf = file('form.pdf');
    await fs.writeFile(pdf, '%PDF-1.4 not really an image');
    const broken = file('broken.jpg');
    await fs.writeFile(broken, Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));

    await expect(resizeUploadedImage(pdf, 400)).resolves.toMatchObject({
      status: 'unchanged',
    });
    await expect(resizeUploadedImage(broken, 400)).resolves.toMatchObject({
      status: 'unchanged',
    });
    expect((await fs.readFile(pdf)).toString()).toContain('%PDF');
    expect((await fs.readFile(broken)).length).toBe(6);
    expect((await fs.readdir(dir)).sort()).toEqual(['broken.jpg', 'form.pdf']);
  });

  it('interceptor resizes every uploaded file before the handler runs', async () => {
    const a = file('image.jpg');
    const b = file('home.jpg');
    await noise(2400, 1600).jpeg({ quality: 95 }).toFile(a);
    await noise(2400, 1600).jpeg({ quality: 95 }).toFile(b);
    const req = {
      files: {
        image: [{ path: a, size: 0 }],
        homeImage: [{ path: b, size: 0 }],
      },
    };
    const context: any = { switchToHttp: () => ({ getRequest: () => req }) };
    let sizesSeenByHandler: number[] = [];
    const next = {
      handle: () => {
        sizesSeenByHandler = [
          req.files.image[0].size,
          req.files.homeImage[0].size,
        ];
        return of('ok');
      },
    };

    const Interceptor = ResizeUploadedImages(1200);
    const result = await lastValueFrom(
      await new Interceptor().intercept(context, next),
    );

    expect(result).toBe('ok');
    expect((await sharp(a).metadata()).width).toBe(1200);
    expect((await sharp(b).metadata()).width).toBe(1200);
    // file.size is updated for the handler
    expect(sizesSeenByHandler.every((s) => s > 0)).toBe(true);
  });
});
