'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, FolderTree, GripVertical, Pencil, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { AdminShell } from '@/components/admin/AdminShell';
import { MediaUploadField } from '@/components/admin/MediaUploadField';
import { DeleteButton, EmptyState, PageHeader, Pill, mutationError } from '@/components/admin/kit';
import { useApi } from '@/hooks/use-api';
import { apiPatch, apiPost } from '@/lib/api-client';
import { toFaDigits } from '@/lib/fa';
import {
  normalizeIntegerInput,
  parseIntOrZero,
  selectInputOnFocus,
} from '@/lib/numeric-input';
import { transliterateFaToSlug } from '@/lib/slug';
import { cn } from '@/lib/utils';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

/**
 * مدیریت دسته‌بندی‌ها (فاز ۱۴) — ایجاد/ویرایش/حذف و مرتب‌سازی Drag & Drop
 * ترتیب ذخیره‌شده مستقیماً روی صفحه اول و نوار تب فروشگاه اعمال می‌شود.
 */

interface AdminCategory {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  _count: { products: number };
}

export default function AdminCategoriesPage() {
  return (
    <AdminShell>
      <CategoriesContent />
    </AdminShell>
  );
}

function reorderItems<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  const next = list.slice();
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return list;
  next.splice(toIndex, 0, moved);
  return next;
}

function CategoriesContent() {
  const { data, loading, error, reload } = useApi<{ categories: AdminCategory[]; total: number }>(
    '/api/admin/categories'
  );
  const [items, setItems] = useState<AdminCategory[]>([]);
  const [editing, setEditing] = useState<AdminCategory | null>(null);
  const [creating, setCreating] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  // نگه‌داری refs برای جلوگیری از خواندن state قدیمی در رویدادهای pointer
  const itemsRef = useRef<AdminCategory[]>([]);
  const draggedIdRef = useRef<string | null>(null);
  const dragOverIdRef = useRef<string | null>(null);
  const savingOrderRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    savingOrderRef.current = savingOrder;
  }, [savingOrder]);

  // همگام‌سازی لیست محلی با پاسخ سرور
  useEffect(() => {
    if (data?.categories) {
      setItems(data.categories);
    }
  }, [data]);

  const persistOrder = useCallback(async (nextItems: AdminCategory[], prevItems: AdminCategory[]) => {
    setItems(nextItems.map((item, idx) => ({ ...item, sortOrder: idx })));
    setSavingOrder(true);
    try {
      await apiPost('/api/admin/categories/reorder', { ids: nextItems.map((c) => c.id) });
      toast.success('اولویت نمایش دسته‌بندی‌ها ذخیره شد');
    } catch (e) {
      setItems(prevItems);
      toast.error(mutationError(e));
    } finally {
      setSavingOrder(false);
    }
  }, []);

  // پایان/لغو Drag & Drop — سازگار با لمس موبایل و ماوس دسکتاپ
  const finishPointerDrag = useCallback(() => {
    const sourceId = draggedIdRef.current;
    const targetId = dragOverIdRef.current;
    draggedIdRef.current = null;
    dragOverIdRef.current = null;
    setDraggedId(null);
    setDragOverId(null);

    if (!sourceId || !targetId || sourceId === targetId || savingOrderRef.current) return;
    const current = itemsRef.current;
    const fromIndex = current.findIndex((c) => c.id === sourceId);
    const toIndex = current.findIndex((c) => c.id === targetId);
    if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return;
    const nextItems = reorderItems(current, fromIndex, toIndex);
    void persistOrder(nextItems, current);
  }, [persistOrder]);

  useEffect(() => {
    if (!draggedId) return;

    const onPointerMove = (e: PointerEvent) => {
      if (!draggedIdRef.current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const card = el?.closest<HTMLElement>('[data-category-card-id]');
      const targetId = card?.dataset.categoryCardId ?? null;
      if (targetId && targetId !== dragOverIdRef.current) {
        dragOverIdRef.current = targetId;
        setDragOverId(targetId);
      }
    };

    const onPointerUp = () => finishPointerDrag();
    const onPointerCancel = () => {
      draggedIdRef.current = null;
      dragOverIdRef.current = null;
      setDraggedId(null);
      setDragOverId(null);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [draggedId, finishPointerDrag]);

  const startPointerDrag = (e: React.PointerEvent<HTMLButtonElement>, categoryId: string) => {
    if (savingOrderRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    draggedIdRef.current = categoryId;
    dragOverIdRef.current = categoryId;
    setDraggedId(categoryId);
    setDragOverId(categoryId);
  };

  const moveToPosition = (fromIndex: number, targetPosition1Based: number) => {
    if (savingOrder) return;
    const clamped = Math.min(items.length, Math.max(1, targetPosition1Based));
    const toIndex = clamped - 1;
    if (toIndex === fromIndex) return;
    const nextItems = reorderItems(items, fromIndex, toIndex);
    void persistOrder(nextItems, items);
  };

  const moveByStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (savingOrder || target < 0 || target >= items.length) return;
    const nextItems = reorderItems(items, index, target);
    void persistOrder(nextItems, items);
  };

  const toggleActive = async (c: AdminCategory) => {
    try {
      await apiPatch(`/api/admin/categories/${c.id}`, { isActive: !c.isActive });
      reload();
    } catch (e) {
      toast.error(mutationError(e));
    }
  };

  return (
    <div>
      <PageHeader
        title="دسته‌بندی‌ها"
        desc="با کشیدن دستگیره یا وارد کردن عدد اولویت (۱ = اول)، ترتیب نمایش در فروشگاه را تنظیم کنید"
        action={
          <div className="flex items-center gap-2">
            {savingOrder && (
              <span className="flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-[11px] font-bold text-brand-700">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />
                در حال ذخیره ترتیب…
              </span>
            )}
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-[12px] font-black text-white hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" aria-hidden />
              دسته جدید
            </button>
          </div>
        }
      />

      {loading ? (
        <div className="shimmer h-64 rounded-3xl" aria-label="در حال بارگذاری" />
      ) : error || !data ? (
        <EmptyState icon={FolderTree} title="دریافت دسته‌ها ناموفق بود" hint={error ?? undefined} />
      ) : (
        <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3', draggedId && 'select-none')}>
          {items.map((c, index) => {
            const isDragging = draggedId === c.id;
            const isDropTarget = dragOverId === c.id && draggedId !== c.id;
            return (
              <div
                key={c.id}
                data-category-card-id={c.id}
                className={cn(
                  'rounded-3xl border bg-white p-4 shadow-card transition-all',
                  isDragging
                    ? 'scale-[0.98] border-brand-400 opacity-50 ring-2 ring-brand-300/60'
                    : isDropTarget
                      ? 'scale-[1.01] border-brand-500 bg-brand-50/40 ring-2 ring-brand-500/40'
                      : 'border-cream-200'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex shrink-0 flex-col items-center gap-1.5">
                      <button
                        type="button"
                        onPointerDown={(e) => startPointerDrag(e, c.id)}
                        disabled={savingOrder}
                        className={cn(
                          'flex h-9 w-9 touch-none cursor-grab items-center justify-center rounded-xl border border-cream-200 bg-cream-50 text-ink-500 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 active:cursor-grabbing',
                          savingOrder && 'cursor-wait opacity-50'
                        )}
                        title="بکشید و رها کنید تا ترتیب عوض شود (موبایل و دسکتاپ)"
                        aria-label={`جابه‌جایی «${c.title}» با کشیدن`}
                      >
                        <GripVertical className="h-4 w-4" aria-hidden />
                      </button>
                      <PriorityOrderInput
                        value={index + 1}
                        max={items.length}
                        disabled={savingOrder}
                        title={c.title}
                        onCommit={(pos) => moveToPosition(index, pos)}
                      />
                    </div>
                    {c.imageUrl ? (
                      <img
                        src={c.imageUrl}
                        alt={`دسته ${c.title}`}
                        draggable={false}
                        className="h-12 w-12 shrink-0 rounded-2xl object-cover"
                      />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cream-100 text-ink-400">
                        <FolderTree className="h-5 w-5" aria-hidden />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-black text-ink-900">{c.title}</p>
                      <p dir="ltr" className="truncate text-right font-mono text-[10px] text-ink-400">
                        /{c.slug}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Pill tone={c.isActive ? 'green' : 'ink'}>{c.isActive ? 'فعال' : 'غیرفعال'}</Pill>
                    <Pill tone="brand">{toFaDigits(c._count.products)} محصول</Pill>
                  </div>
                </div>
                {c.description && (
                  <p className="mt-2 line-clamp-2 text-[11px] leading-5 text-ink-500">{c.description}</p>
                )}
                <div className="mt-3 flex items-center justify-between border-t border-dashed border-cream-200 pt-3">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-ink-600">
                      <Switch checked={c.isActive} onCheckedChange={() => void toggleActive(c)} />
                      فعال
                    </label>
                    <div className="flex items-center gap-0.5 border-r border-cream-200 pr-2">
                      <button
                        type="button"
                        onClick={() => moveByStep(index, -1)}
                        disabled={savingOrder || index === 0}
                        aria-label={`انتقال «${c.title}» به قبل`}
                        title="جلوتر در نمایش"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-cream-100 text-ink-600 hover:bg-cream-200 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveByStep(index, 1)}
                        disabled={savingOrder || index === items.length - 1}
                        aria-label={`انتقال «${c.title}» به بعد`}
                        title="عقب‌تر در نمایش"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-cream-100 text-ink-600 hover:bg-cream-200 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditing(c)}
                      className="flex h-8 items-center gap-1 rounded-lg bg-cream-100 px-2.5 text-[11px] font-bold text-ink-600 hover:bg-cream-200"
                    >
                      <Pencil className="h-3 w-3" aria-hidden />
                      ویرایش
                    </button>
                    <DeleteButton
                      path={`/api/admin/categories/${c.id}`}
                      confirmText={`دسته «${c.title}» حذف شود؟ اگر محصول داشته باشد حذف رد می‌شود.`}
                      onDeleted={reload}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(creating || editing) && (
        <CategoryFormDialog
          category={editing ?? undefined}
          defaultSortOrder={items.length}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

/**
 * ورودی عدد اولویت مستقیم روی کارت دسته‌بندی (۱ = اولین نمایش)
 * با Enter یا خروج از فیلد، دسته به جایگاه جدید منتقل و ذخیره می‌شود.
 */
function PriorityOrderInput({
  value,
  max,
  disabled,
  title,
  onCommit,
}: {
  value: number;
  max: number;
  disabled: boolean;
  title: string;
  onCommit: (targetPosition1Based: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const cleaned = normalizeIntegerInput(draft);
    if (!cleaned) {
      setDraft(String(value));
      return;
    }
    const num = parseIntOrZero(cleaned);
    const clamped = Math.min(max, Math.max(1, num || 1));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <input
      type="text"
      dir="ltr"
      inputMode="numeric"
      value={draft}
      disabled={disabled}
      onFocus={selectInputOnFocus}
      onChange={(e) => setDraft(normalizeIntegerInput(e.target.value))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          e.currentTarget.blur();
        }
      }}
      title={`اولویت نمایش «${title}» (۱ تا ${toFaDigits(max)}) — عدد را تغییر دهید و Enter بزنید`}
      aria-label={`اولویت نمایش «${title}»`}
      className="h-7 w-9 rounded-lg border border-cream-200 bg-cream-50 text-center text-[11px] font-black text-ink-700 outline-none transition-colors focus:border-brand-500 focus:bg-white focus:ring-1 focus:ring-brand-200 disabled:opacity-50"
    />
  );
}

function CategoryFormDialog({
  category,
  defaultSortOrder,
  onClose,
  onSaved,
}: {
  category?: AdminCategory;
  defaultSortOrder: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = !!category;
  const [form, setForm] = useState({
    slug: category?.slug ?? '',
    title: category?.title ?? '',
    description: category?.description ?? '',
    imageUrl: category?.imageUrl ?? '',
    icon: category?.icon ?? '',
    sortOrder: String(category?.sortOrder ?? defaultSortOrder),
    isActive: category?.isActive ?? true,
  });
  const [slugLocked, setSlugLocked] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  const canSave = form.title.trim().length >= 2 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug);

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        slug: form.slug,
        title: form.title,
        description: form.description || null,
        imageUrl: form.imageUrl || null,
        icon: form.icon || null,
        sortOrder: parseIntOrZero(form.sortOrder),
        isActive: form.isActive,
      };
      if (isEdit) {
        await apiPatch(`/api/admin/categories/${category.id}`, payload);
        toast.success('دسته‌بندی به‌روزرسانی شد');
      } else {
        await apiPost('/api/admin/categories', payload);
        toast.success('دسته‌بندی ساخته شد');
      }
      onSaved();
    } catch (e) {
      toast.error(mutationError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-right">
            {isEdit ? `ویرایش «${category.title}»` : 'دسته‌بندی جدید'}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cf-title">عنوان *</Label>
              <Input
                id="cf-title"
                value={form.title}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    title: nextTitle,
                    slug: slugLocked ? prev.slug : transliterateFaToSlug(nextTitle),
                  }));
                }}
                className="h-9 text-[12.5px]"
                placeholder="مثلاً پسته"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="cf-slug">اسلاگ *</Label>
                <button
                  type="button"
                  onClick={() => {
                    const generated = transliterateFaToSlug(form.title);
                    if (!generated) {
                      toast.error('ابتدا عنوان دسته‌بندی را وارد کنید');
                      return;
                    }
                    setForm((prev) => ({ ...prev, slug: generated }));
                    setSlugLocked(false);
                  }}
                  className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-brand-700 transition-colors hover:bg-brand-50"
                  title="تولید خودکار اسلاگ از روی عنوان"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden />
                  تولید خودکار
                </button>
              </div>
              <Input
                id="cf-slug"
                dir="ltr"
                value={form.slug}
                onChange={(e) => {
                  setSlugLocked(true);
                  setForm({
                    ...form,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, ''),
                  });
                }}
                className="h-9 text-left font-mono text-[12px]"
                placeholder="pistachio"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cf-img">تصویر دسته‌بندی</Label>
            {/* آپلود با کشیدن/کلیک — ذخیره در storage/media/categories/ */}
            <MediaUploadField
              value={form.imageUrl}
              onChange={(url) => setForm({ ...form, imageUrl: url })}
              ariaLabel="تصویر دسته‌بندی"
              kind="categories"
              aspect="square"
              emptyHint="تصویر مربع دسته — PNG/JPG/WebP تا ۵ مگابایت"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cf-desc">توضیح</Label>
            <Textarea
              id="cf-desc"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="min-h-16 text-[12px]"
              rows={2}
            />
          </div>
          <div className="grid grid-cols-2 items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cf-order">اولویت نمایش (عدد کمتر = اول)</Label>
              <Input
                id="cf-order"
                type="text"
                dir="ltr"
                inputMode="numeric"
                value={form.sortOrder}
                onFocus={selectInputOnFocus}
                onChange={(e) => setForm({ ...form, sortOrder: normalizeIntegerInput(e.target.value) })}
                className="h-9 text-center text-[12px]"
                placeholder="0"
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-[12px] font-bold text-ink-700">
              <Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} />
              فعال
            </label>
          </div>
        </div>
        <DialogFooter className="flex-row-reverse gap-2">
          <button
            type="button"
            onClick={() => void save()}
            disabled={!canSave || saving}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-5 text-[12.5px] font-black text-white hover:bg-brand-700 disabled:opacity-40"
          >
            {saving && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />}
            {isEdit ? 'ذخیره' : 'ایجاد'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl border border-cream-200 px-4 text-[12px] font-bold text-ink-600 hover:bg-cream-100"
          >
            انصراف
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
