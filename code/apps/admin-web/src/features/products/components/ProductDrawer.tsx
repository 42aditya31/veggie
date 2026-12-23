import { useQueryClient } from '@tanstack/react-query';
import {
  CreateProductRequest,
  ProductConflictDetails,
  UpdateProductRequest,
  type CategoriesResponse,
  type ProductDto,
} from '@vp/admin-contracts';
import { formatInr } from '@vp/domain';
import { Icon } from '@vp/ui-tokens/icons';
import { type ReactElement, useState } from 'react';

import { isApiError } from '@/shared/api';
import { Button, ConfirmDialog, Drawer, ErrorState, Skeleton, toastBus } from '@/shared/ui';

import { productKeys } from '../api/keys';
import { useArchiveProduct, useCreateProduct, useUpdateProduct } from '../api/mutations';
import { useProductQuery } from '../api/queries';
import {
  type FormAccess,
  type ProductForm,
  formFromProduct,
  hasUsablePricing,
  isFormDirty,
  mrpExceeded,
  newProductForm,
  previewPrice,
  toCreateRequest,
  toUpdateRequest,
  validateProduct,
} from '../model/product-form';
import { PhotosCard } from './PhotosCard';
import { productIcon } from './product-icon';
import { BasicInfoCard, PricingCard, TrackStockCard } from './ProductCards';
import styles from './Products.module.css';

type Category = CategoriesResponse['items'][number];

export interface ProductAccess extends FormAccess {
  /** "Delete product" (`products:edit_pricing`, edit mode). */
  canDelete: boolean;
}

interface ProductDrawerProps {
  /** A product id, or null for "New product". */
  productId: number | null;
  categories: readonly Category[];
  access: ProductAccess;
  onClose: () => void;
}

type ServerError = { field: 'mrp' | 'line'; message: string } | null;

interface Loaded {
  /** The product the form was built from: its version is the If-Match (a 412 replaces it). */
  base: ProductDto | undefined;
  initial: ProductForm;
  form: ProductForm;
}

/**
 * Product drawer (03 C.7). One Drawer stays mounted from the skeleton (`GET /products/{id}`
 * loading) to the form, so it neither re-animates nor moves focus when the product arrives.
 * Unknown or archived id → "This product was removed from the list." with Close.
 */
export function ProductDrawer({
  productId,
  categories,
  access,
  onClose,
}: ProductDrawerProps): ReactElement {
  const client = useQueryClient();
  const product = useProductQuery(productId);
  const create = useCreateProduct();
  const update = useUpdateProduct();
  const archive = useArchiveProduct();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<ServerError>(null);
  const [confirm, setConfirm] = useState<'discard' | 'delete' | null>(null);

  // The form starts once its source is here: the product (edit) or the categories (new).
  const firstCategory = categories[0];
  if (loaded === null) {
    if (productId === null && firstCategory !== undefined) {
      const fresh = newProductForm(firstCategory.id);
      setLoaded({ base: undefined, initial: fresh, form: fresh });
    } else if (productId !== null && product.isSuccess && product.isFetchedAfterMount) {
      // Only the copy fetched for this opening: an older cached one would carry an old version.
      const fresh = formFromProduct(product.data);
      setLoaded({ base: product.data, initial: fresh, form: fresh });
    }
  }

  const failed = productId !== null && loaded === null && product.isError;
  const removed = failed && isApiError(product.error) && product.error.code === 'NOT_FOUND';
  const title = productId === null ? 'New product' : 'Edit product';

  if (loaded === null) {
    return (
      <Drawer
        title={title}
        icon="leaf"
        width={720}
        onClose={onClose}
        footer={
          failed ? (
            <>
              <span className={styles.spacer} />
              <Button variant="secondary" size={44} onClick={onClose}>
                Close
              </Button>
            </>
          ) : undefined
        }
      >
        {removed ? <p className={styles.removed}>This product was removed from the list.</p> : null}
        {failed && !removed ? (
          <ErrorState
            onRetry={() => void product.refetch()}
            requestId={isApiError(product.error) ? product.error.requestId : null}
          />
        ) : null}
        {failed ? null : (
          <div className={styles.formGrid} aria-hidden="true">
            <Skeleton width="100%" height={320} />
            <Skeleton width="100%" height={320} />
          </div>
        )}
      </Drawer>
    );
  }

  const { base, initial, form } = loaded;
  const price = previewPrice(form, base, access.canPrice);
  const clientError = validateProduct(form, access, price, base ? initial : undefined);
  const shownError = (attempted ? clientError : null) ?? serverError?.message ?? null;
  const saving = create.isPending || update.isPending;
  const categoryName = categories.find((c) => c.id === (base?.categoryId ?? 0))?.name ?? '';

  const change = (patch: Partial<ProductForm>) => {
    setLoaded((current) =>
      current ? { ...current, form: { ...current.form, ...patch } } : current,
    );
    setServerError(null);
  };

  const requestClose = () => {
    if (isFormDirty(form, initial)) setConfirm('discard');
    else onClose();
  };

  const onSaveError = (error: unknown) => {
    if (!isApiError(error)) return;
    if (error.code === 'PRECONDITION_FAILED') {
      const details = ProductConflictDetails.safeParse(error.details);
      if (details.success) {
        const latest = details.data.current;
        client.setQueryData(productKeys.detail(latest.id), latest);
        const fresh = formFromProduct(latest);
        setLoaded({ base: latest, initial: fresh, form: fresh });
        setAttempted(false);
      }
      toastBus.show({ tone: 'info', text: 'Updated elsewhere. Showing the latest.' });
      return;
    }
    if (error.code === 'PRODUCT_ARCHIVED' || error.code === 'NOT_FOUND') {
      toastBus.show({ tone: 'error', text: error.message });
      onClose();
      return;
    }
    if (error.code === 'MRP_BELOW_PRICE') {
      setServerError({ field: 'mrp', message: error.message });
      return;
    }
    // Network and server faults are toasted globally; other refusals go on the error line.
    if (error.status < 500 && !['NETWORK', 'FORBIDDEN', 'UNAUTHENTICATED'].includes(error.code)) {
      setServerError({ field: 'line', message: error.message });
    }
  };

  const onSave = () => {
    setAttempted(true);
    if (clientError !== null || saving) return;
    if (base === undefined) {
      const body = CreateProductRequest.safeParse(toCreateRequest(form));
      if (!body.success) {
        setServerError({ field: 'line', message: body.error.issues[0]?.message ?? '' });
        return;
      }
      void create.mutateAsync(body.data).then((saved) => {
        toastBus.show({
          text: `${saved.name} added · selling at ${formatInr(saved.pricePaise)}`,
        });
        onClose();
      }, onSaveError);
      return;
    }
    const body = UpdateProductRequest.safeParse(toUpdateRequest(form, base, access));
    if (!body.success) {
      setServerError({ field: 'line', message: body.error.issues[0]?.message ?? '' });
      return;
    }
    if (Object.keys(body.data).length === 0) {
      onClose();
      return;
    }
    void update
      .mutateAsync({ id: base.id, version: base.version, body: body.data })
      .then((saved) => {
        toastBus.show({ text: `Saved · selling at ${formatInr(saved.pricePaise)}` });
        onClose();
      }, onSaveError);
  };

  const onDelete = () => {
    if (base === undefined) return;
    void archive.mutateAsync(base.id).then(
      () => {
        toastBus.show({ text: `${base.name} removed` });
        onClose();
      },
      (error: unknown) => {
        setConfirm(null);
        if (
          isApiError(error) &&
          (error.code === 'NOT_FOUND' || error.code === 'PRODUCT_ARCHIVED')
        ) {
          toastBus.show({ tone: 'error', text: error.message });
          onClose();
        }
      },
    );
  };

  return (
    <Drawer
      title={base ? 'Edit product' : 'New product'}
      sub={
        base
          ? `${categoryName} · ID ${String(base.id)} · changes go live on the POS`
          : 'Fill the basics. Photos can come later.'
      }
      icon={productIcon(base?.icon ?? 'leaf')}
      width={720}
      onClose={requestClose}
      footer={
        <>
          {base && access.canDelete ? (
            <Button
              variant="dangerGhost"
              size={44}
              onClick={() => {
                setConfirm('delete');
              }}
            >
              Delete product
            </Button>
          ) : null}
          <span className={styles.spacer} />
          <Button variant="secondary" size={44} onClick={requestClose}>
            Cancel
          </Button>
          <Button size={44} loading={saving} disabled={shownError !== null} onClick={onSave}>
            Save product
          </Button>
        </>
      }
    >
      <div className={styles.formGrid}>
        <div className={styles.column}>
          <BasicInfoCard form={form} categories={categories} onChange={change} />
          <PhotosCard
            productName={form.name}
            icon={productIcon(base?.icon ?? 'leaf')}
            photos={form.photos}
            savedIds={new Set(base?.photos.map((p) => p.fileId) ?? [])}
            onChange={(photos) => {
              change({ photos });
            }}
          />
        </div>
        <div className={styles.column}>
          <PricingCard
            form={form}
            canPrice={access.canPrice}
            price={price}
            showEarn={hasUsablePricing(form)}
            mrpInvalid={mrpExceeded(form, price) || serverError?.field === 'mrp'}
            onChange={change}
          >
            {shownError === null ? null : (
              <p className={styles.errorLine} role="alert">
                <Icon name="xCircle" />
                {shownError}
              </p>
            )}
          </PricingCard>
          <TrackStockCard form={form} canStock={access.canStock} onChange={change} />
        </div>
      </div>
      {confirm === 'discard' ? (
        <ConfirmDialog
          title="Discard changes?"
          body="Your changes to this product are not saved."
          confirmLabel="Discard"
          tone="danger"
          onConfirm={onClose}
          onCancel={() => {
            setConfirm(null);
          }}
        />
      ) : null}
      {confirm === 'delete' && base ? (
        <ConfirmDialog
          title={`Delete ${base.name}?`}
          body="It disappears from Admin and the POS. Past bills keep it."
          confirmLabel="Delete product"
          tone="danger"
          busy={archive.isPending}
          onConfirm={onDelete}
          onCancel={() => {
            setConfirm(null);
          }}
        />
      ) : null}
    </Drawer>
  );
}
