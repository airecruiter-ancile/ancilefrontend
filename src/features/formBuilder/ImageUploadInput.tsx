import { CheckCircle2, ImageIcon, Info, Loader2, Plus, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formExampleImageSrc } from '@/features/formBuilder/api';
import type { FormField } from '@/types/domain';

import {
  checkImageFile,
  DEFAULT_MAX_IMAGE_SIZE_MB,
  IMAGE_ACCEPT,
  toImageAnswers,
  useFormImageUploader,
  type FormImageAnswer,
} from './formImages';

/** Where the next picked file goes: a named document, a new free-named
 * image, or in place of an already-uploaded one. */
type PickTarget = { document: string } | { add: true } | { replaceId: string };

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

/**
 * An Image upload field's fill-out control (form-builder-field-enhancements
 * fbe.AC6). With document names: one slot per document, each with an "i"
 * button when the designer attached an example image. Without: an "Add
 * image" list where the respondent names each image. Files are checked
 * (JPG/PNG, size) before upload; the answer holds only the stored ids.
 */
export function ImageUploadInput({
  id,
  field,
  value,
  onChange,
}: {
  id: string;
  field: FormField;
  value: unknown;
  onChange: (answers: FormImageAnswer[]) => void;
}) {
  const uploader = useFormImageUploader();
  const answers = toImageAnswers(value);
  const documents = field.options ?? [];
  const maxMb = field.maxFileSizeMb ?? DEFAULT_MAX_IMAGE_SIZE_MB;

  const inputRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<PickTarget | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [example, setExample] = useState<{ title: string; src: string } | null>(null);

  // Object URLs for thumbnails — from the picked file this session, or
  // loaded back from storage where the host allows it (staff only).
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const previewsRef = useRef(previews);
  previewsRef.current = previews;
  useEffect(() => () => Object.values(previewsRef.current).forEach((url) => URL.revokeObjectURL(url)), []);

  const answerIds = answers.map((a) => a.id).join(',');
  useEffect(() => {
    const load = uploader?.load;
    if (!load || typeof URL.createObjectURL !== 'function') return;
    let cancelled = false;
    for (const imageId of answerIds.split(',').filter(Boolean)) {
      if (previewsRef.current[imageId] || imageId.startsWith('local-')) continue;
      load(imageId)
        .then((blob) => {
          if (!cancelled) setPreviews((p) => ({ ...p, [imageId]: URL.createObjectURL(blob) }));
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [answerIds, uploader]);

  if (!uploader) {
    return (
      <div className="flex h-9 items-center rounded-md border border-dashed px-3 text-sm text-muted-foreground">
        Image upload is not available here.
      </div>
    );
  }

  const pick = (target: PickTarget) => {
    targetRef.current = target;
    setError(null);
    inputRef.current?.click();
  };

  const busyKeyFor = (target: PickTarget): string =>
    'document' in target ? `doc:${target.document}` : 'replaceId' in target ? target.replaceId : 'add';

  const handleFile = async (file: File | undefined) => {
    const target = targetRef.current;
    if (!file || !target) return;
    const problem = checkImageFile(file, field.maxFileSizeMb);
    if (problem) {
      setError(problem);
      return;
    }
    setBusyKey(busyKeyFor(target));
    try {
      const stored = await uploader.upload(file, field.id);
      if (typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(file);
        setPreviews((p) => ({ ...p, [stored.id]: url }));
      }
      if ('document' in target) {
        const next = answers.filter((a) => a.name !== target.document);
        next.push({ name: target.document, ...stored });
        // Keep answers in the designer's document order.
        onChange(documents.flatMap((d) => next.filter((a) => a.name === d)));
      } else if ('replaceId' in target) {
        onChange(answers.map((a) => (a.id === target.replaceId ? { name: a.name, ...stored } : a)));
      } else {
        onChange([...answers, { name: baseName(file.name), ...stored }]);
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Upload failed. Please try again.');
    } finally {
      setBusyKey(null);
    }
  };

  const remove = (imageId: string) => onChange(answers.filter((a) => a.id !== imageId));
  const rename = (imageId: string, name: string) =>
    onChange(answers.map((a) => (a.id === imageId ? { ...a, name } : a)));

  const thumb = (answer: FormImageAnswer | undefined) => (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
      {answer && previews[answer.id] ? (
        <img src={previews[answer.id]} alt="" className="h-full w-full object-cover" />
      ) : answer ? (
        <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
      ) : (
        <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden />
      )}
    </span>
  );

  const uploadButton = (target: PickTarget, label: string, hasImage: boolean) => {
    const busy = busyKey === busyKeyFor(target);
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busyKey !== null}
        onClick={() => pick(target)}
        aria-label={label}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        ) : (
          <Upload className="h-3.5 w-3.5" aria-hidden />
        )}
        {hasImage ? 'Replace' : 'Upload'}
      </Button>
    );
  };

  return (
    <div className="space-y-2">
      <input
        id={id}
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void handleFile(file);
        }}
      />

      {documents.length > 0
        ? documents.map((document, idx) => {
            const answer = answers.find((a) => a.name === document);
            const exampleUrl = field.optionImageUrls?.[idx];
            return (
              <div key={document} className="flex items-center gap-3 rounded-md border bg-background p-2.5">
                {thumb(answer)}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <span className="truncate" title={document}>
                      {document}
                    </span>
                    {exampleUrl && (
                      <button
                        type="button"
                        aria-label={`See an example for ${document}`}
                        className="shrink-0 rounded-full text-primary hover:text-primary/80"
                        onClick={() => setExample({ title: document, src: formExampleImageSrc(exampleUrl) })}
                      >
                        <Info className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {answer ? answer.fileName : `JPG or PNG, up to ${maxMb} MB`}
                  </p>
                </div>
                {uploadButton({ document }, `Upload ${document}`, !!answer)}
                {answer && (
                  <button
                    type="button"
                    aria-label={`Remove the image for ${document}`}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => remove(answer.id)}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            );
          })
        : (
          <>
            {answers.map((answer) => (
              <div key={answer.id} className="flex items-center gap-3 rounded-md border bg-background p-2.5">
                {thumb(answer)}
                <div className="min-w-0 flex-1 space-y-1">
                  <Input
                    aria-label="Image name"
                    placeholder="Name this image, e.g. Driving licence"
                    className="h-8"
                    value={answer.name}
                    onChange={(e) => rename(answer.id, e.target.value)}
                  />
                  <p className="truncate text-xs text-muted-foreground" title={answer.fileName}>
                    {answer.fileName}
                  </p>
                </div>
                {uploadButton({ replaceId: answer.id }, `Replace ${answer.fileName}`, true)}
                <button
                  type="button"
                  aria-label={`Remove ${answer.fileName}`}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => remove(answer.id)}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyKey !== null}
              onClick={() => pick({ add: true })}
            >
              {busyKey === 'add' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden />
              )}
              Add image
            </Button>
            <p className="text-xs text-muted-foreground">JPG or PNG, up to {maxMb} MB each.</p>
          </>
        )}

      {error && <p className="text-xs font-medium text-destructive">{error}</p>}

      <Dialog open={example !== null} onOpenChange={(open) => !open && setExample(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Example — {example?.title}</DialogTitle>
          </DialogHeader>
          {example && (
            <img src={example.src} alt={`Example for ${example.title}`} className="max-h-[calc(var(--vh)*70)] w-full rounded-md object-contain" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
