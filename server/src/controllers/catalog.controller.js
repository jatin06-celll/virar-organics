import * as catalogService from '../services/catalog.service.js';

export async function getCategories(_req, res) {
  const result = await catalogService.listCategories();
  res.json(result);
}

export async function getProducts(req, res) {
  const result = await catalogService.listPublicProducts(req.query);
  res.json(result);
}

export async function getProductById(req, res) {
  const result = await catalogService.getPublicProductById(req.params.id);
  res.json(result);
}
