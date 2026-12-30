import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  Edit3,
  Image as ImageIcon,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { createWorker, type Worker } from 'tesseract.js';
import type {
  Category,
  InputSource,
  MerchantRule,
  OcrParseResult,
  Wallet,
} from '@myfin/shared';
import {
  formatIDR,
  parseReceiptText,
  suggestCategory,
  utcIsoToZonedInputs,
  zonedDateTimeToUtcIso,
} from '@myfin/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../services/api';
import { preprocessReceiptImage } from '../features/ocr/imagePreprocess';
import { AmountInput, Button, Card } from '../components/ui';

type ScanPhase = 'select' | 'processing' | 'review';

export function ScanReceiptPage() {
  const { user, notifyDataChanged } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const tz = user?.timezone || 'Asia/Jakarta';

  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const cancelledRef = useRef(false);
  const idempotencyKeyRef = useRef(
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `ocr-${Date.now()}`
  );

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [rules, setRules] = useState<MerchantRule[]>([]);

  const [phase, setPhase] = useState<ScanPhase>('select');
  const [inputSource, setInputSource] = useState<InputSource>('receipt_scan');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [parseResult, setParseResult] = useState<OcrParseResult | null>(null);
  const [showRawText, setShowRawText] = useState(false);

  // Editable review fields
  const nowParts = useMemo(() => utcIsoToZonedInputs(new Date().toISOString(), tz), [tz]);
  const [amountDigits, setAmountDigits] = useState('');
  const [editingAmount, setEditingAmount] = useState(false);
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [date, setDate] = useState(nowParts.date);
  const [time, setTime] = useState(nowParts.time);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [rememberRule, setRememberRule] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api.listWallets(false), api.listCategories(false, 'expense'), api.listMerchantRules()])
      .then(([wRes, cRes, rRes]) => {
        setWallets(wRes.wallets);
        setCategories(cRes.categories);
        setRules(rRes.rules);
        const defW =
          (user?.defaultWalletId && wRes.wallets.some((w) => w.id === user.defaultWalletId)
            ? user.defaultWalletId
            : wRes.wallets[0]?.id) || '';
        setWalletId(defW);
      })
      .catch(() => {});
  }, [user?.defaultWalletId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (workerRef.current) {
        void workerRef.current.terminate();
      }
    };
  }, [previewUrl]);

  const ruleSuggestion = useMemo(() => {
    if (!merchant.trim()) return null;
    return suggestCategory(merchant, rules, categories, 'expense');
  }, [merchant, rules, categories]);

  async function handleFileSelected(file: File | undefined, source: InputSource) {
    if (!file) return;
    cancelledRef.current = false;
    setInputSource(source);
    setOcrError('');
    setParseResult(null);
    setPhase('processing');
    setProgress(8);
    setStatusLabel('Validating & preprocessing image...');

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    try {
      const processed = await preprocessReceiptImage(file);
      if (cancelledRef.current) {
        URL.revokeObjectURL(processed.previewUrl);
        return;
      }

      setPreviewUrl(processed.previewUrl);
      setProgress(22);
      setStatusLabel('Loading local Indonesian + English OCR engine...');

      const worker = await createWorker(['ind', 'eng'], 1, {
        logger: (m) => {
          if (cancelledRef.current) return;
          if (m.status === 'recognizing text') {
            setProgress(Math.min(95, 35 + Math.round((m.progress || 0) * 60)));
            setStatusLabel('Extracting receipt details locally...');
          }
        },
      });
      workerRef.current = worker;

      if (cancelledRef.current) {
        await worker.terminate();
        workerRef.current = null;
        return;
      }

      const result = await worker.recognize(processed.ocrBlob);
      await worker.terminate();
      workerRef.current = null;

      if (cancelledRef.current) return;

      const parsed = parseReceiptText(result.data.text || '', result.data.confidence);
      applyParsedToForm(parsed);
      setProgress(100);
      setPhase('review');
    } catch (err) {
      if (cancelledRef.current) return;
      if (workerRef.current) {
        await workerRef.current.terminate().catch(() => {});
        workerRef.current = null;
      }
      setOcrError(
        err instanceof Error
          ? err.message
          : 'OCR could not read this image. You can fill in the details manually below.'
      );
      setEditingAmount(true);
      setPhase('review');
    }
  }

  function applyParsedToForm(parsed: OcrParseResult) {
    setParseResult(parsed);
    setAmountDigits(parsed.amount ? String(parsed.amount) : '');
    setEditingAmount(!parsed.amount || parsed.isAmountUncertain);
    setMerchant(parsed.merchant || '');
    setDate(parsed.date || nowParts.date);
    setTime(parsed.time || nowParts.time);
    setReferenceNumber(parsed.referenceNumber || '');

    // Auto-match wallet hint if available
    if (parsed.paymentMethodHint && wallets.length > 0) {
      const hint = parsed.paymentMethodHint.toLowerCase();
      const matchedWallet = wallets.find((w) => w.name.toLowerCase().includes(hint));
      if (matchedWallet) {
        setWalletId(matchedWallet.id);
      }
    }

    // Auto-suggest category using deterministic rule engine
    if (parsed.merchant) {
      const sug = suggestCategory(parsed.merchant, rules, categories, 'expense');
      if (sug.categoryId) {
        setCategoryId(sug.categoryId);
      }
    }
  }

  async function handleCancelOcr() {
    cancelledRef.current = true;
    if (workerRef.current) {
      await workerRef.current.terminate().catch(() => {});
      workerRef.current = null;
    }
    setPhase('select');
    setProgress(0);
    setStatusLabel('');
  }

  async function handleConfirm() {
    const amount = Number.parseInt(amountDigits, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setOcrError('Please enter a valid transaction amount before confirming.');
      setEditingAmount(true);
      return;
    }
    if (!walletId) {
      setOcrError('Please select a wallet (create one in Wallets first if empty).');
      return;
    }
    if (!merchant.trim()) {
      setOcrError('Please enter the merchant name before confirming.');
      return;
    }

    setSaving(true);
    setOcrError('');
    try {
      await api.createTransaction({
        transactionType: 'expense',
        amount,
        walletId,
        categoryId: categoryId || null,
        merchant: merchant.trim(),
        transactionDatetime: zonedDateTimeToUtcIso(date, time, tz),
        inputSource,
        receiptReference: referenceNumber.trim() || null,
        idempotencyKey: idempotencyKeyRef.current,
        rememberMerchantRule: rememberRule && Boolean(categoryId),
      });

      // Immediately discard receipt image from memory (privacy by default)
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }

      showToast('Transaksi dikonfirmasi & disimpan.');
      notifyDataChanged();
      navigate('/', { replace: true });
    } catch (err) {
      setOcrError(err instanceof ApiError ? err.message : 'Failed to save transaction.');
    } finally {
      setSaving(false);
    }
  }

  const parsedAmountNum = Number.parseInt(amountDigits || '0', 10);

  return (
    <div className="flex flex-col gap-4 pb-6">
      <header className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={() => (phase === 'review' ? setPhase('select') : navigate(-1))}
          aria-label="Go back"
          className="w-10 h-10 rounded-xl border flex items-center justify-center"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {phase === 'review' ? 'Review Transaction' : 'Scan Receipt'}
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {phase === 'review'
              ? 'OCR Extracted · Please verify before saving'
              : 'Private on-device Indonesian & English OCR'}
          </p>
        </div>
      </header>

      {/* Hidden File Inputs */}
      <input
        ref={screenshotInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0], 'screenshot_scan');
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0], 'receipt_scan');
          e.target.value = '';
        }}
      />

      {phase === 'select' && (
        <div className="flex flex-col gap-4">
          <Card elevated className="p-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold">Choose Receipt or Screenshot</h2>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Works with Livin&apos; by Mandiri, QRIS, GoPay, ShopeePay, DANA, bank transfers, and physical store receipts.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => screenshotInputRef.current?.click()}
                className="min-h-[108px] rounded-2xl border p-4 flex flex-col items-center justify-center gap-2 text-center transition-opacity active:opacity-80"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: 'var(--bg-card)', color: 'var(--accent-primary)' }}
                >
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold">Upload Screenshot</div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  iPhone Photo Library / Files
                </div>
              </button>

              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[108px] rounded-2xl border p-4 flex flex-col items-center justify-center gap-2 text-center transition-opacity active:opacity-80"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: 'var(--bg-card)', color: 'var(--accent-primary)' }}
                >
                  <Camera className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold">Take Receipt Photo</div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Scan physical paper receipt
                </div>
              </button>
            </div>
          </Card>

          <Card className="flex items-start gap-3">
            <Shield className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent-primary)' }} />
            <div className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-main)' }}>100% Local Processing:</strong> Your
              receipt images are processed directly inside your browser via Tesseract.js and are never uploaded to external AI services. Images are discarded automatically after confirmation.
            </div>
          </Card>

          <Button variant="secondary" onClick={() => navigate('/transactions/new')}>
            Enter Transaction Manually Instead
          </Button>
        </div>
      )}

      {phase === 'processing' && (
        <Card elevated className="p-6 flex flex-col items-center text-center gap-4">
          {previewUrl && (
            <div
              className="relative overflow-hidden rounded-2xl border p-2"
              style={{ borderColor: 'var(--edge)', backgroundColor: 'var(--well)' }}
            >
              <img
                src={previewUrl}
                alt="Selected receipt preview"
                className="max-h-52 rounded-xl object-contain opacity-85"
              />
              <div className="mf-laser" aria-hidden="true" />
            </div>
          )}
          <div className="w-full max-w-xs">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span style={{ color: 'var(--muted)' }}>{statusLabel}</span>
              <span className="font-semibold mono">{progress}%</span>
            </div>
            <div className="mf-meter">
              <div style={{ width: `${progress}%` }} />
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void handleCancelOcr()}>
            <X className="w-4 h-4" /> Batalkan Scan
          </Button>
        </Card>
      )}

      {phase === 'review' && (
        <div className="flex flex-col gap-3.5">
          {/* Receipt Preview + Confidence Badge */}
          {previewUrl && (
            <div
              className="relative rounded-2xl border overflow-hidden flex items-center justify-center p-2"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <img
                src={previewUrl}
                alt="Uploaded receipt"
                className="max-h-44 w-auto object-contain rounded-xl"
              />
              {parseResult && (
                <div
                  className="absolute bottom-3 px-3 py-1 rounded-full text-xs font-semibold shadow-md border"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  OCR Confidence {parseResult.confidence}%
                </div>
              )}
            </div>
          )}

          {/* Warnings / Uncertainty Alert */}
          {(ocrError || (parseResult && parseResult.warnings.length > 0)) && (
            <div
              role="alert"
              className="rounded-2xl border p-3.5 flex items-start gap-2.5 text-xs"
              style={{
                backgroundColor: ocrError ? 'var(--color-danger-bg)' : 'var(--color-warning-bg)',
                borderColor: ocrError ? 'var(--color-danger-border)' : 'var(--color-warning-border)',
                color: ocrError ? 'var(--color-expense)' : 'var(--color-warning)',
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                {ocrError && <p className="font-medium">{ocrError}</p>}
                {parseResult?.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
                {parseResult && parseResult.isAmountUncertain && parseResult.amountCandidates.length > 1 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {parseResult.amountCandidates.slice(0, 4).map((c) => (
                      <button
                        key={c.amount}
                        type="button"
                        onClick={() => {
                          setAmountDigits(String(c.amount));
                          setEditingAmount(false);
                        }}
                        className="px-2.5 py-1 rounded-lg border text-xs font-semibold tabular-nums"
                        style={{
                          backgroundColor:
                            String(c.amount) === amountDigits ? 'var(--accent-primary)' : 'var(--bg-surface)',
                          color:
                            String(c.amount) === amountDigits
                              ? 'var(--accent-primary-text)'
                              : 'var(--text-main)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {formatIDR(c.amount)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Prominent Amount Box matching Reference Screen 02 */}
          <Card elevated className="p-4">
            {editingAmount ? (
              <div className="flex flex-col gap-2">
                <label htmlFor="ocr-amount" className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Transaction Amount
                </label>
                <AmountInput
                  id="ocr-amount"
                  value={amountDigits}
                  onChange={setAmountDigits}
                  placeholder="45.000"
                  large
                />
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Extracted Amount
                  </div>
                  <div className="text-3xl font-bold tabular-nums mt-0.5">
                    {formatIDR(parsedAmountNum)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingAmount(true)}
                  aria-label="Edit amount"
                  className="w-10 h-10 rounded-xl border flex items-center justify-center"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
            )}
          </Card>

          {/* Structured Extracted Details Card */}
          <Card className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="ocr-merchant" className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Merchant
              </label>
              <input
                id="ocr-merchant"
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="Enter merchant name"
                className="min-h-[44px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="ocr-cat" className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Category
              </label>
              <select
                id="ocr-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="">Uncategorized</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="ocr-wallet" className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Wallet {parseResult?.paymentMethodHint ? `(detected: ${parseResult.paymentMethodHint})` : ''}
              </label>
              <select
                id="ocr-wallet"
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
              >
                {wallets.length === 0 && <option value="">No wallets — create one first</option>}
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label htmlFor="ocr-date" className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Date
                </label>
                <input
                  id="ocr-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border"
                  style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="ocr-time" className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Time
                </label>
                <input
                  id="ocr-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border"
                  style={{ backgroundColor: 'var(--bg-input)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1" style={{ color: 'var(--text-secondary)' }}>
              <span>Source</span>
              <span className="font-medium" style={{ color: 'var(--text-main)' }}>
                {inputSource === 'receipt_scan' ? 'Receipt Scan' : 'Screenshot Scan'}
              </span>
            </div>
          </Card>

          {/* Auto-categorization rule card */}
          <Card className="flex flex-col gap-2">
            <div className="flex items-start gap-2.5 text-xs">
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent-primary)' }} />
              <div>
                {ruleSuggestion?.categoryId ? (
                  <span>
                    {ruleSuggestion.isUncertain ? 'Suggested via keyword rule: ' : 'Auto-categorized via confirmed rule: '}
                    <strong style={{ color: 'var(--text-main)' }}>
                      {ruleSuggestion.matchedPattern} → {ruleSuggestion.categoryName}
                    </strong>
                  </span>
                ) : (
                  <span style={{ color: 'var(--text-secondary)' }}>
                    No exact rule matched yet. Choose a category above and save it as a rule.
                  </span>
                )}
              </div>
            </div>

            {merchant.trim().length >= 2 && categoryId && (
              <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={rememberRule}
                  onChange={(e) => setRememberRule(e.target.checked)}
                  className="w-4 h-4 rounded"
                />
                <span>Remember "{merchant.trim()}" → selected category</span>
              </label>
            )}

            {parseResult?.rawText && (
              <button
                type="button"
                onClick={() => setShowRawText((v) => !v)}
                className="text-left text-[11px] underline mt-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                {showRawText ? 'Hide raw OCR text' : 'Inspect raw OCR text'}
              </button>
            )}
            {showRawText && parseResult?.rawText && (
              <pre
                className="text-[11px] p-2.5 rounded-xl overflow-x-auto max-h-36 whitespace-pre-wrap"
                style={{ backgroundColor: 'var(--bg-input)', color: 'var(--text-secondary)' }}
              >
                {parseResult.rawText}
              </pre>
            )}
          </Card>

          {/* Bottom Actions matching Reference Screen 02 */}
          <div className="grid grid-cols-[auto_1fr] gap-2.5 pt-1">
            <Button
              variant="secondary"
              size="lg"
              onClick={() =>
                navigate('/transactions/new', {
                  state: {
                    transactionType: 'expense',
                    amount: parsedAmountNum || undefined,
                    merchant,
                    categoryId: categoryId || null,
                    walletId,
                    date,
                    time,
                    inputSource,
                    receiptReference: referenceNumber || null,
                  },
                })
              }
            >
              Edit Details
            </Button>
            <Button size="lg" onClick={() => void handleConfirm()} disabled={saving}>
              <Check className="w-4 h-4 shrink-0" />
              <span>{saving ? 'Saving...' : 'Confirm Transaction'}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
