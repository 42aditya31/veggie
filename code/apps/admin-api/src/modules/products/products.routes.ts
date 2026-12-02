import {
  ADMIN_API_PREFIX,
  archiveProduct,
  createProduct,
  getProduct,
  listCategories,
  listProducts,
  updateMargins,
  updateProduct,
} from '@vp/admin-contracts';

import { ifMatchOf, setEtag } from '@/plugins/if-match';
import { requireActor } from '@/shared/actor';
import type { ApiInstance } from '@/shared/api-instance';
import { routePath } from '@/shared/route-path';

import type { ProductsService } from './products.service';

/** Categories and products #13–#19 (04 §C.4). */
export function registerProductsRoutes(app: ApiInstance, service: ProductsService): void {
  app.get(
    routePath(listCategories),
    {
      schema: { response: { 200: listCategories.response[200] } },
      config: { permission: listCategories.auth },
    },
    () => service.categories(),
  );

  app.get(
    routePath(listProducts),
    {
      schema: {
        querystring: listProducts.request.query,
        response: { 200: listProducts.response[200] },
      },
      config: { permission: listProducts.auth },
    },
    (req) => service.list(requireActor(req.actor), req.query),
  );

  app.get(
    routePath(getProduct),
    {
      schema: { params: getProduct.request.params, response: { 200: getProduct.response[200] } },
      config: { permission: getProduct.auth },
    },
    async (req, reply) => {
      const product = await service.get(requireActor(req.actor), req.params.id);
      setEtag(reply, product.version);
      return product;
    },
  );

  app.post(
    routePath(createProduct),
    {
      schema: { body: createProduct.request.body, response: { 201: createProduct.response[201] } },
      config: { permission: createProduct.auth },
    },
    async (req, reply) => {
      const product = await service.create(requireActor(req.actor), req.body);
      setEtag(reply, product.version);
      return reply
        .code(201)
        .header('location', `${ADMIN_API_PREFIX}/products/${String(product.id)}`)
        .send(product);
    },
  );

  app.patch(
    routePath(updateProduct),
    {
      schema: {
        params: updateProduct.request.params,
        body: updateProduct.request.body,
        response: { 200: updateProduct.response[200] },
      },
      config: { permission: updateProduct.auth, ifMatch: updateProduct.ifMatch },
    },
    async (req, reply) => {
      const product = await service.update(
        requireActor(req.actor),
        req.params.id,
        ifMatchOf(req),
        req.body,
      );
      setEtag(reply, product.version);
      return product;
    },
  );

  app.post(
    routePath(archiveProduct),
    {
      schema: {
        params: archiveProduct.request.params,
        response: { 200: archiveProduct.response[200] },
      },
      config: { permission: archiveProduct.auth },
    },
    (req) => service.archive(requireActor(req.actor), req.params.id),
  );

  app.post(
    routePath(updateMargins),
    {
      schema: { body: updateMargins.request.body, response: { 200: updateMargins.response[200] } },
      config: { permission: updateMargins.auth },
    },
    (req) => service.updateMargins(requireActor(req.actor), req.body),
  );
}
