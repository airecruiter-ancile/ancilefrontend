import { Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  useRegenerateProductKeyMutation,
  useRegenerateProductSecretMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { copyToClipboard } from '@/lib/clipboard';
import type { Product } from '@/types/domain';

// ---- Mask helper -----------------------------------------------------------

function mask(value: string, visible = 3): string {
  if (!value) return '';
  return value.slice(0, visible) + '•'.repeat(14);
}

// ---- Icon button with tooltip ---------------------------------------------

function IconButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  spinning,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
}) {
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8 shrink-0"
            onClick={onClick}
            disabled={disabled}
          >
            <Icon className={`h-4 w-4${spinning ? ' animate-spin' : ''}`} />
            <span className="sr-only">{label}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// ---- Masked credential row ------------------------------------------------

function CredentialRow({
  label,
  value,
  onRegenerate,
  isRegenerating,
}: {
  label: string;
  value: string;
  onRegenerate?: () => void;
  isRegenerating?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const dispatch = useAppDispatch();

  const copy = () => {
    copyToClipboard(value)
      .then(() => {
        dispatch(toastPushed({ variant: 'success', message: `${label} copied.` }));
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {
        dispatch(toastPushed({ variant: 'destructive', message: `Couldn't copy ${label.toLowerCase()}.` }));
      });
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Label className="flex-1">{label}</Label>
      </div>
      <div className="flex items-center gap-1">
        <Input
          readOnly
          value={revealed ? value : mask(value)}
          className="flex-1 font-mono text-xs"
        />
        <IconButton
          icon={revealed ? EyeOff : Eye}
          label={revealed ? 'Hide' : 'Reveal'}
          onClick={() => setRevealed((r) => !r)}
        />
        {copied ? (
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-8 w-8 shrink-0 bg-white hover:bg-white"
            disabled
          >
            <Check size={36} color="#15803d" strokeWidth={3} />
            <span className="sr-only">Copied</span>
          </Button>
        ) : (
          <IconButton icon={Copy} label="Copy to clipboard" onClick={copy} />
        )}
        {onRegenerate && (
          <IconButton
            icon={RefreshCw}
            label={`Regenerate ${label}`}
            onClick={onRegenerate}
            disabled={isRegenerating}
            spinning={isRegenerating}
          />
        )}
      </div>
    </div>
  );
}

// ---- Component -------------------------------------------------------------

interface Props {
  open: boolean;
  onClose: () => void;
  product: Product;
}

export function ProductDetailsDialog({ open, onClose, product }: Props) {
  const dispatch = useAppDispatch();
  const [regenerateKey, { isLoading: isRegeneratingKey }] = useRegenerateProductKeyMutation();
  const [regenerateSecret, { isLoading: isRegeneratingSecret }] = useRegenerateProductSecretMutation();

  const [newKey, setNewKey] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);

  const handleClose = () => {
    setNewKey(null);
    setNewSecret(null);
    onClose();
  };

  const handleRegenerateKey = async () => {
    try {
      const result = await regenerateKey(product.numericId).unwrap();
      setNewKey(result.productKey);
      dispatch(toastPushed({ variant: 'success', message: 'Product key regenerated.' }));
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Failed to regenerate product key.' }));
    }
  };

  const handleRegenerateSecret = async () => {
    try {
      const result = await regenerateSecret(product.numericId).unwrap();
      setNewSecret(result.productSecret);
      dispatch(
        toastPushed({
          variant: 'success',
          message: 'Secret regenerated. Copy it now — it will never be shown again.',
        }),
      );
    } catch {
      dispatch(toastPushed({ variant: 'destructive', message: 'Failed to regenerate secret.' }));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Product Credentials — {product.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {(product.productKey || newKey) && (
            <CredentialRow
              label="Product Key"
              value={newKey ?? product.productKey ?? ''}
              onRegenerate={handleRegenerateKey}
              isRegenerating={isRegeneratingKey}
            />
          )}

          {(product.productSecretHash || newSecret) && (
            <CredentialRow
              label="Product Secret"
              value={newSecret ?? product.productSecretHash ?? ''}
              onRegenerate={handleRegenerateSecret}
              isRegenerating={isRegeneratingSecret}
            />
          )}

          {!product.productKey && !newKey && !product.productSecretHash && !newSecret && (
            <p className="text-sm text-muted-foreground">No credentials available.</p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" onClick={handleClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
