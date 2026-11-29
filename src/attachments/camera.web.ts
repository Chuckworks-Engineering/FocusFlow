/** No camera capture in the browser build: files (including photos) are added with the file chooser. */
import type { PickedFile } from './types';

export const cameraAvailable = false;

export async function takePhoto(): Promise<PickedFile | null> {
  return null;
}
