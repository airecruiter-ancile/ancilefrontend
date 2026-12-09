import { useMemo } from 'react';

import {
  fetchFormImage,
  uploadExternalFormImage,
  useUploadFormImageMutation,
} from '@/features/formBuilder/api';
import { parseApiError } from '@/lib/api/apiError';

import type { FormImageUploader } from './formImages';

/** Staff hosts (internal onboarding wizard, edit response): uploads with the
 * staff session and can load stored images back for thumbnails. */
export function useStaffFormImageUploader(): FormImageUploader {
  const [uploadFormImage] = useUploadFormImageMutation();
  return useMemo(
    () => ({
      upload: async (file, fieldId) => {
        try {
          return await uploadFormImage({ file, fieldId }).unwrap();
        } catch (err) {
          throw new Error(parseApiError(err, 'Upload failed. Please try again.').message);
        }
      },
      load: (imageId) => fetchFormImage(imageId),
    }),
    [uploadFormImage],
  );
}

/** The public registration page: upload only — it can't read images back. */
export const publicFormImageUploader: FormImageUploader = {
  upload: uploadExternalFormImage,
};
