import { createContext, useContext } from 'react';

import { generateId } from '@/lib/uuid';
import type { FormField } from '@/types/domain';

/** An image stored privately by the backend — never a path or URL. */
export interface StoredFormImage {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
}

/** One Image upload answer entry: a document name plus the stored image. */
export interface FormImageAnswer extends StoredFormImage {
  name: string;
}

/**
 * How an Image upload field sends and (optionally) reads back images — differs
 * per host: staff (Bearer, internal wizard / edit response), the public
 * registration page (unauthenticated route, cannot read back), and Preview
 * (nothing leaves the browser).
 */
export interface FormImageUploader {
  upload(file: File, fieldId: string): Promise<StoredFormImage>;
  /** Staff only — loads a stored image to show its thumbnail. */
  load?(imageId: string): Promise<Blob>;
}

export const FormImageUploadContext = createContext<FormImageUploader | null>(null);

export function useFormImageUploader(): FormImageUploader | null {
  return useContext(FormImageUploadContext);
}

/** Preview's uploader: keeps the file in the browser and returns a local id. */
export const localFormImageUploader: FormImageUploader = {
  upload: (file) =>
    Promise.resolve({
      id: `local-${generateId()}`,
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    }),
};

export const DEFAULT_MAX_IMAGE_SIZE_MB = 5;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png'];
export const IMAGE_ACCEPT = ACCEPTED_TYPES.join(',');

/** Why a picked file can't be uploaded to this field, or null when it can. */
export function checkImageFile(file: File, maxFileSizeMb: number | null | undefined): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return 'Only JPG, JPEG and PNG images are accepted.';
  }
  const maxMb = maxFileSizeMb ?? DEFAULT_MAX_IMAGE_SIZE_MB;
  if (file.size > maxMb * 1024 * 1024) {
    return `Each image must be ${maxMb} MB or smaller.`;
  }
  return null;
}

export function isFormImageAnswer(value: unknown): value is FormImageAnswer {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as FormImageAnswer).id === 'string' &&
    typeof (value as FormImageAnswer).fileName === 'string'
  );
}

export function toImageAnswers(value: unknown): FormImageAnswer[] {
  return Array.isArray(value) ? value.filter(isFormImageAnswer) : [];
}

/**
 * The validation problem with an Image upload answer, or null. With document
 * names, a required field needs an image for every document; without them,
 * at least one image. Every image needs a name either way.
 */
export function imageAnswerProblem(f: FormField, value: unknown, enforceRequired = f.required): string | null {
  const answers = toImageAnswers(value);
  if (answers.some((a) => a.name.trim() === '')) {
    return `Name every image in ${f.label}.`;
  }
  if (!enforceRequired) return null;
  const documents = f.options ?? [];
  if (documents.length > 0) {
    const uploaded = new Set(answers.map((a) => a.name));
    return documents.every((d) => uploaded.has(d)) ? null : `Upload an image for every document in ${f.label}.`;
  }
  return answers.length > 0 ? null : `${f.label} is required`;
}
