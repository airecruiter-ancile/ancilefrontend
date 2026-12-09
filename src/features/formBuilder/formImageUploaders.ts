import { useMemo } from 'react';

import { useAppSelector } from '@/app/hooks';
import { selectAccessToken } from '@/features/auth/authSlice';
import {
  fetchFormImage,
  uploadExternalFormImage,
  useUploadFormImageMutation,
} from '@/features/formBuilder/api';
import { parseApiError } from '@/lib/api/apiError';

import type { FormImageUploader } from './formImages';

/** Staff hosts (internal onboarding wizard, edit response): uploads with the
 * session's Bearer token and can load stored images back for thumbnails. */
export function useStaffFormImageUploader(): FormImageUploader {
  const [uploadFormImage] = useUploadFormImageMutation();
  const accessToken = useAppSelector(selectAccessToken);
  return useMemo(
    () => ({
      upload: async (file, fieldId) => {
        try {
          return await uploadFormImage({ file, fieldId }).unwrap();
        } catch (err) {
          throw new Error(parseApiError(err, 'Upload failed. Please try again.').message);
        }
      },
      load: (imageId) => fetchFormImage(accessToken, imageId),
    }),
    [uploadFormImage, accessToken],
  );
}

/** The public registration page: upload only — it can't read images back. */
export const publicFormImageUploader: FormImageUploader = {
  upload: uploadExternalFormImage,
};
