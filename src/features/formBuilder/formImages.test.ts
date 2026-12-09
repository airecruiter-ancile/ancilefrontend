// Spec: .ai-context/specs/form-builder-field-enhancements.spec.md (fbe.UT11)
import { describe, expect, it } from 'vitest';

import { checkImageFile, imageAnswerProblem } from './formImages';
import type { FormField } from '@/types/domain';

function file(type: string, sizeMb: number): File {
  const f = new File(['x'], 'scan', { type });
  Object.defineProperty(f, 'size', { value: sizeMb * 1024 * 1024 });
  return f;
}

const IMAGE = { id: 'u', fileName: 'a.png', mimeType: 'image/png', size: 1 };

function imageField(overrides: Partial<FormField> = {}): FormField {
  return { id: 'img', type: 'image', kind: 'input', label: 'Documents', required: false, colSpan: 12, ...overrides };
}

describe('checkImageFile', () => {
  it('accepts a PNG or JPEG within the limit', () => {
    expect(checkImageFile(file('image/png', 4.9), 5)).toBeNull();
    expect(checkImageFile(file('image/jpeg', 1), undefined)).toBeNull();
  });

  it('rejects other types', () => {
    expect(checkImageFile(file('image/gif', 1), 5)).toMatch(/JPG, JPEG and PNG/);
    expect(checkImageFile(file('application/pdf', 1), 5)).toMatch(/JPG, JPEG and PNG/);
  });

  it('rejects files over the field limit (default 5 MB)', () => {
    expect(checkImageFile(file('image/png', 6), undefined)).toMatch(/5 MB/);
    expect(checkImageFile(file('image/png', 6), 10)).toBeNull();
  });
});

describe('imageAnswerProblem (fbe.UT09, fbe.UT10)', () => {
  const withDocs = imageField({ required: true, options: ['Aadhaar card', 'PAN card'] });

  it('requires every document when the field is required', () => {
    expect(imageAnswerProblem(withDocs, [{ name: 'Aadhaar card', ...IMAGE }])).toMatch(/every document/);
    expect(
      imageAnswerProblem(withDocs, [
        { name: 'Aadhaar card', ...IMAGE },
        { name: 'PAN card', ...IMAGE, id: 'v' },
      ]),
    ).toBeNull();
  });

  it('allows any subset when optional', () => {
    expect(imageAnswerProblem({ ...withDocs, required: false }, [])).toBeNull();
  });

  it('without documents: needs at least one image when required, and a name for each', () => {
    const free = imageField({ required: true });
    expect(imageAnswerProblem(free, [])).toMatch(/required/);
    expect(imageAnswerProblem(free, [{ name: '  ', ...IMAGE }])).toMatch(/Name every image/);
    expect(imageAnswerProblem(free, [{ name: 'Licence', ...IMAGE }])).toBeNull();
  });
});
