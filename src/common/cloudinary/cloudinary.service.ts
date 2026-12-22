import { Injectable, Logger } from '@nestjs/common';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import * as fs from 'fs';

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);
  private isConfigured = false;

  constructor() {
    this.init();
  }

  private init() {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    const cloudinaryUrl = process.env.CLOUDINARY_URL;

    if (cloudinaryUrl && !cloudinaryUrl.includes('<') && !cloudinaryUrl.includes('>')) {
      try {
        new URL(cloudinaryUrl);
        cloudinary.config();
        this.isConfigured = true;
        this.logger.log('Cloudinary successfully initialized via CLOUDINARY_URL.');
        return;
      } catch (e) {
        this.logger.warn('Failed to parse CLOUDINARY_URL, checking individual variables...');
      }
    }

    if (cloudName && apiKey && apiSecret && !cloudName.includes('<') && !cloudName.includes('>')) {
      cloudinary.config({
        cloud_name: cloudName.trim(),
        api_key: apiKey.trim(),
        api_secret: apiSecret.trim(),
        secure: true,
      });
      this.isConfigured = true;
      this.logger.log(`Cloudinary successfully initialized for cloud: ${cloudName}`);
    } else {
      this.logger.warn(
        'Cloudinary environment variables not detected or contain unreplaced placeholders. Falling back to disk storage.',
      );
    }
  }

  async upload(
    filePath: string,
    folder = 'medshift/general',
    resourceType: 'image' | 'raw' | 'auto' = 'auto',
  ): Promise<string | null> {
    // Re-check configuration dynamically in case env was loaded late
    if (!this.isConfigured) {
      this.init();
    }

    if (!this.isConfigured) {
      return null;
    }

    try {
      const result: UploadApiResponse = await cloudinary.uploader.upload(filePath, {
        folder,
        resource_type: resourceType,
        use_filename: true,
        unique_filename: true,
      });

      // Cleanup local temp file after successful remote upload to preserve disk space
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (err) {
        this.logger.warn(`Could not unlink temp local upload file: ${filePath}`);
      }

      return result.secure_url;
    } catch (error) {
      this.logger.error('Failed to upload file to Cloudinary:', error);
      return null;
    }
  }

  /** Removes a stored asset by its delivery URL. Used when an account is erased. */
  async destroyByUrl(url?: string): Promise<void> {
    const match = url?.match(
      /res\.cloudinary\.com\/[^/]+\/(image|raw|video)\/upload\/(?:v\d+\/)?(.+)$/,
    );
    if (!this.isConfigured || !match) return;
    const [, resourceType, path] = match;
    const publicId = decodeURIComponent(
      resourceType === 'raw' ? path : path.replace(/\.[^./]+$/, ''),
    );
    try {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: resourceType,
        invalidate: true,
      });
    } catch (error) {
      this.logger.error('Failed to delete Cloudinary asset', error);
    }
  }
}
